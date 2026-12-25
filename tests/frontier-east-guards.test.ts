import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,top,reload} from './mobile-identity-fixture'
import {find,give,pick,run,conserved} from '../game/card-test-support'
import {distance,inAttackRange,playable} from '../game/cards'
import {fireHandLimit} from '../game/fire'

test('身份#308 狂骨/奇谋 · 远距原本不触发，逐点选择回复和摸牌，限定与额外杀次数',()=>{
  const g=board(308),p=g.players[1]
  const slash=give(g,1,'杀')
  run(g,{k:'damage',from:1,to:3,n:1,name:'决斗'})
  assert.equal(g.decision,null)
  run(g,{k:'play',seat:1})
  pick(g,'skill:奇谋')
  pick(g,'pass')
  pick(g,'skill:奇谋')
  pick(g,'hp:2')
  assert.equal(p.hp,2)
  assert.equal(distance(g,1,3),1)
  assert.ok(!options(g).some(o=>o.id==='skill:奇谋'))
  g.turn.slashes=2
  assert.equal(playable(g,1,'杀',[slash]),true)
  g.turn.slashes=3
  assert.equal(playable(g,1,'杀',[slash]),false)
  pick(g,'end')
  run(g,{k:'damage',from:1,to:3,n:2,name:'决斗'})
  pick(g,'heal')
  pick(g,'draw')
  assert.equal(p.hp,3)
  assert.equal(p.hand.length,2)
  g.turn={slashes:0}
  assert.equal(distance(g,1,3),2)
  run(g,{k:'play',seat:1})
  assert.ok(!options(g).some(o=>o.id==='skill:奇谋'))
  conserved(g)
})

test('身份#310 据守/解围 · 翻面摸四后自动装备，正面时弃手牌并移动装备，装备用作无懈',()=>{
  const g=board(310),p=g.players[1]
  const shield=find(g,'藤甲'),cost=find(g,'闪')
  top(g,shield,cost)
  run(g,{k:'endPhase',seat:1})
  pick(g,'invoke')
  assert.equal(p.hand.length,4)
  assert.equal(p.flags.flipped,true)
  pick(g,card(shield))
  assert.ok(p.equip.includes(shield))
  const weapon=give(g,2,'青釭剑','equip')
  run(g,{k:'windFlip',seat:1})
  pick(g,card(cost))
  pick(g,'move:'+weapon)
  pick(g,'target:1')
  assert.ok(p.equip.includes(weapon))
  assert.ok(g.discard.includes(cost))
  assert.equal(p.flags.flipped,false)
  run(g,{k:'response',seat:1,from:2,name:'无懈可击',prompt:'无懈可击',success:[{k:'draw',seat:3,n:1}],failure:[]})
  pick(g,'jiewei:'+weapon)
  assert.ok(g.discard.includes(weapon))
  assert.equal(g.players[3].hand.length,1)
  conserved(g)
})

test('身份#366 弓骑/解烦 · 有坐骑时无限攻击范围，弃非基本牌、限定技弃武器与助摸',()=>{
  const g=board(366)
  const mount=give(g,1,'的卢','equip'),cost=give(g,1,'无中生有'),basic=give(g,1,'杀')
  const gear=give(g,3,'藤甲','equip'),blade=give(g,2,'青釭剑','equip')
  assert.equal(inAttackRange(g,1,3),true)
  assert.equal(inAttackRange(g,1,3,[mount]),false)
  run(g,{k:'play',seat:1})
  pick(g,'skill:弓骑')
  assert.ok(!options(g).some(o=>o.id===card(basic)))
  pick(g,card(cost))
  pick(g,'target:3')
  pick(g,card(gear))
  assert.ok(g.discard.includes(cost)&&g.discard.includes(gear))
  assert.ok(!options(g).some(o=>o.id==='skill:弓骑'))
  pick(g,'skill:解烦')
  pick(g,'target:3')
  let n=0
  for(let i=0;i<5&&options(g).some(o=>o.id==='draw');i++){
    if(g.decision?.seat===2)pick(g,card(blade))
    else{pick(g,'draw');n++}
  }
  assert.ok(g.discard.includes(blade))
  assert.ok(n>=1)
  assert.equal(g.players[3].hand.length,n)
  assert.ok(!options(g).some(o=>o.id==='skill:解烦'))
  conserved(g)
})

test('身份#368 权计/自立 · 多点受伤逐次置权，出牌结束手牌超体力再置权，觉醒获得排异',()=>{
  let g=board(368)
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  const powers:number[]=[]
  for(let i=0;i<2;i++){
    pick(g,'invoke')
    const id=g.players[1].hand[0]
    powers.push(id)
    pick(g,card(id))
  }
  assert.equal(fireHandLimit(g,1),4)
  for(let i=0;i<3;i++)give(g,1,'杀')
  run(g,{k:'play',seat:1})
  pick(g,'end')
  pick(g,'invoke')
  g=reload(g)
  const p=g.players[1]
  const last=p.hand[0]
  pick(g,card(last))
  assert.deepEqual(p.flags.mobilePower,[...powers,last])
  run(g,{k:'startTurn',seat:1})
  pick(g,'heal')
  assert.equal(p.hp,3)
  assert.equal(p.maxHp,3)
  assert.ok(p.flags.gainedSkills.includes('排异'))
  pick(g,'skill:排异')
  pick(g,card(last))
  pick(g,'target:2')
  assert.ok(g.discard.includes(last))
  assert.equal(g.players[2].hand.length,2)
  const all=[...g.pile,...g.discard,...g.table,...p.flags.mobilePower,...g.players.flatMap(v=>[...v.hand,...v.equip,...v.judge])]
  assert.deepEqual(all.sort((a,b)=>a-b),g.cards.map(c=>c.id))
})

test('身份#371 安恤 · 他人决定取得装备或随机手牌，区分额外摸牌、相等时不能再选',()=>{
  for(const kind of ['hand','equip'] as const){
    const g=board(371)
    const id=give(g,3,kind==='equip'?'藤甲':'桃',kind)
    run(g,{k:'play',seat:1})
    pick(g,'skill:安恤')
    pick(g,'target:2')
    pick(g,'target:3')
    assert.equal(g.decision?.seat,2)
    pick(g,kind==='hand'?'hand':card(id))
    assert.ok(g.players[2].hand.includes(id))
    assert.equal(g.players[1].hand.length,Number(kind==='hand'))
    pick(g,'draw')
    assert.equal(g.players[3].hand.length,1)
    assert.ok(!options(g).some(o=>o.id==='skill:安恤'))
    conserved(g)
  }
})

test('身份#371 追忆 · 死亡后不能选择杀手，存活者摸三并回复一点',()=>{
  const g=board(371)
  g.players[3].hp--
  run(g,{k:'damage',from:2,to:1,n:3,name:'杀'})
  assert.equal(g.players[1].alive,false)
  assert.ok(!options(g).some(o=>o.id==='target:2'||o.id==='target:1'))
  pick(g,'target:3')
  assert.equal(g.players[3].hand.length,3)
  assert.equal(g.players[3].hp,g.players[3].maxHp)
  conserved(g)
})

test('身份#381 义从/趫猛 · 体力决定双向距离，黑杀命中弃装备，仅坐骑回手',()=>{
  for(const equip of ['的卢','青釭剑']){
    const g=board(381),p=g.players[1]
    assert.equal(distance(g,1,3),1)
    p.hp=1
    assert.equal(distance(g,1,3),2)
    assert.equal(distance(g,3,1),4)
    p.hp=4
    const gear=give(g,3,equip,'equip'),slash=give(g,1,'杀','hand','梅花')
    run(g,{k:'play',seat:1})
    pick(g,card(slash))
    pick(g,'seat:3')
    pick(g,card(gear))
    assert.equal(p.hand.includes(gear),equip==='的卢')
    assert.equal(g.discard.includes(gear),equip==='青釭剑')
    conserved(g)
  }
})

test('身份#393 夺刀/暗箭 · 受非杀伤害也能取武器，远距杀禁闪和增伤分别结算',()=>{
  for(const choice of ['deny','bonus']){
    const g=board(393),p=g.players[1]
    const blade=give(g,2,'青釭剑','equip')
    run(g,{k:'damage',from:2,to:1,n:1,name:'火攻'})
    pick(g,'invoke')
    assert.deepEqual(p.hand,[blade])
    const slash=give(g,1,'杀'),hp=g.players[3].hp
    if(choice==='deny')give(g,3,'闪')
    run(g,{k:'play',seat:1})
    pick(g,card(blade))
    pick(g,card(slash))
    pick(g,'seat:3')
    pick(g,choice)
    assert.equal(g.players[3].hp,hp-(choice==='deny'?1:2))
    assert.equal(g.players[3].hand.length,Number(choice==='deny'))
    conserved(g)
  }
})

test('身份#308 狂骨 · 自己火攻阵亡后传导仍结算，后续无来源伤害不可继承狂骨',()=>{
  const g=board(308),p=g.players[1],other=g.players[2]
  p.hp=1;p.flags.chained=other.flags.chained=true
  const fire=give(g,1,'火攻'),cost=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  for(const id of [card(fire),'seat:1',card(cost),card(cost)])pick(g,id)
  assert.equal(p.alive,false)
  assert.equal(other.hp,other.maxHp-1)
  assert.equal(g.decision,null)
  assert.equal(g.events?.some(e=>e.type==='skill'&&e.label==='狂骨'),false)
  assert.equal(g.events?.find(e=>e.type==='damage'&&e.to===2)?.from,undefined)
  conserved(g)
})

