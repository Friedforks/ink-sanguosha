import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run } from '../game/card-test-support'
import { distance } from '../game/cards'
import { applyCardBatch, getDecision, view } from '../game/engine'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, reload } from './mobile-identity-fixture'

function choose(g:Game,...tokens:string[]){
  for(const token of tokens) pick(g,token)
}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const start=(g:Game)=>run(g,{k:'playPhase',seat:1})

test('身份#60 谋溃 · 摸牌后被闪抵消须受反弃，未发动则无反弃',()=>{
  for(const accept of [true,false]){
    const g=board(60)
    const dodge=give(g,2,'闪')
    const armor=give(g,1,'八卦阵','equip')
    play(g,give(g,1,'杀'),1)
    choose(g,'seat:2',accept?'draw':'pass',card(dodge))
    if(accept){
      assert.equal(getDecision(g)?.seat,2)
      assert.ok(!has(g,'pass'))
      pick(g,card(armor))
    }
    assert.equal(g.players[2].hp,4)
    assert.equal(g.players[1].hand.length,Number(accept))
    assert.equal(g.discard.includes(armor),accept)
    assert.equal(getDecision(g),null)
    checkCardOwnership(g)
  }
})

test('身份#60 谋溃 · 指定目标时弃其唯一的闪，命中后不反弃',()=>{
  const g=board(60)
  const dodge=give(g,2,'闪'),kept=give(g,1,'桃')
  play(g,give(g,1,'杀'),1)
  choose(g,'seat:2','discard','hand')
  assert.ok(g.discard.includes(dodge))
  assert.equal(g.players[2].hp,3)
  assert.deepEqual(g.players[1].hand,[kept])
  checkCardOwnership(g)
})

test('身份#178 忠勇 · 取得实体闪时不能再杀，转给第三人才能追杀原目标',()=>{
  for(const recipient of [1,3]){
    const g=board(178)
    const dodge=give(g,2,'闪'),follow=give(g,1,'杀')
    play(g,give(g,1,'杀'),1)
    choose(g,'seat:2',card(dodge))
    assert.ok(!has(g,'target:2'))
    pick(g,'target:'+recipient)
    assert.ok(g.players[recipient].hand.includes(dodge))
    if(recipient===3)pick(g,card(follow))
    assert.equal(getDecision(g),null)
    assert.equal(g.players[2].hp,recipient===3?3:4)
    assert.equal(g.players[1].hand.includes(follow),recipient===1)
    assert.equal(g.turn.slashes,1)
    checkCardOwnership(g)
  }
})

test('身份#214 伏骑 · 按对方向我的距离限制闪与无懈，逆向距离不算',()=>{
  for(const defended of [false,true]){
    const g=board(214)
    if(defended)give(g,1,'绝影','equip')
    assert.equal(distance(g,1,2),1)
    assert.equal(distance(g,2,1),defended?2:1)
    const dodge=give(g,2,'闪')
    play(g,give(g,1,'杀'),1)
    pick(g,'seat:2')
    if(defended)pick(g,card(dodge))
    assert.equal(g.players[2].hp,defended?4:3)
    assert.equal(g.players[2].hand.includes(dodge),!defended)
    checkCardOwnership(g)
    const h=board(214)
    if(defended)give(h,1,'绝影','equip')
    const counter=give(h,2,'无懈可击')
    play(h,give(h,1,'决斗'),1)
    pick(h,'seat:2')
    if(defended)pick(h,card(counter))
    assert.equal(h.players[2].hp,defended?4:3)
    assert.equal(h.players[2].hand.includes(counter),!defended)
    checkCardOwnership(h)
  }
})

test('身份#214 骄恣 · 手牌唯一最多才增加造成与受到的伤害，体力流失不加',()=>{
  for(const tied of [true,false])for(const incoming of [true,false]){
    const g=board(214)
    give(g,1,'闪')
    if(tied)give(g,3,'杀')
    const to=incoming?1:2,hp=g.players[to].hp
    run(g,{k:'damage',from:incoming?2:1,to,n:1,name:'决斗'})
    assert.equal(g.players[to].hp,hp-(tied?1:2))
    const before=g.players[1].hp
    run(g,{k:'loseHp',to:1,n:1})
    assert.equal(g.players[1].hp,before-1)
    checkCardOwnership(g)
  }
})

test('身份#247 凤魄/马术 · 只统计目标方块手牌，选择前不公开数量，首张杀后决斗不再触发',()=>{
  for(const option of ['draw','damage','pass']){
    const g=board(247,1,{3:2})
    assert.equal(distance(g,1,3),1)
    assert.equal(distance(g,3,1),2)
    give(g,3,'桃','hand','方块')
    give(g,3,'闪','hand','方块')
    give(g,3,'酒','hand','黑桃')
    give(g,3,'贯石斧','equip','方块')
    const slash=give(g,1,'杀')
    const duel=give(g,1,'决斗')
    play(g,slash,1)
    pick(g,'seat:3')
    assert.equal(view(g,1).players[3].hand,undefined)
    assert.doesNotMatch(getDecision(g)!.prompt,/2张|两张/)
    pick(g,option)
    pick(g,'pass')
    assert.equal(g.players[3].hp,option==='damage'?1:3)
    assert.equal(g.players[1].hand.length,option==='draw'?3:1)
    play(g,duel,1)
    pick(g,'seat:2')
    assert.equal(getDecision(g),null)
    assert.equal(g.players[2].hp,3)
    checkCardOwnership(g)
  }
})

test('身份#247 凤魄 · 自己回合的非出牌阶段使用杀不触发',()=>{
  const g=board(247)
  give(g,2,'桃','hand','方块')
  const slash=give(g,1,'杀')
  g.phase='准备阶段'
  run(g,{k:'cardCommit',from:1,name:'杀',chosen:[2],costs:[slash]})
  assert.equal(getDecision(g),null)
  assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})

test('身份#317 双刃 · 胜者能对同势力另一人出杀且不计次，平点或败北结束出牌',()=>{
  for(const rank of [3,7,11]){
    const g=board(317,1,{3:2})
    const own=contestCard(g,1,rank),other=contestCard(g,2,7)
    const attack=give(g,1,'杀')
    start(g)
    const pass=reload(g)
    pick(pass,'pass')
    assert.ok(has(pass,card(attack)))
    choose(g,'target:2',card(own),card(other))
    if(rank>7){
      assert.ok(has(g,'target:2')&&has(g,'target:3'))
      assert.ok(!has(g,'target:0'))
      pick(g,'target:3')
      assert.equal(g.players[3].hp,3)
      assert.equal(g.turn.slashes,0)
      assert.ok(has(g,card(attack)))
    }else assert.equal(getDecision(g),null)
    assert.ok(g.discard.includes(own)&&g.discard.includes(other))
    checkCardOwnership(g)
  }
})

test('身份#76 援护 · 武器弃距离一角色区域牌，防具摸一，坐骑回一，放弃保留装备',()=>{
  for(const gear of ['青釭剑','八卦阵','绝影']){
    const g=board(76,1,{3:2})
    const id=give(g,1,gear)
    const enemy=give(g,3,'八卦阵','equip')
    g.players[2].hp=3
    run(g,{k:'endPhase',seat:1})
    const pass=reload(g)
    pick(pass,'pass')
    assert.deepEqual(pass.players[1].hand,[id])
    choose(g,card(id),'target:2')
    assert.deepEqual(g.players[2].equip,[id])
    if(gear==='青釭剑'){
      assert.ok(!has(g,'target:2'))
      choose(g,'target:3',card(enemy))
      assert.ok(g.discard.includes(enemy))
    }
    assert.equal(g.players[2].hand.length,Number(gear==='八卦阵'))
    assert.equal(g.players[2].hp,gear==='绝影'?4:3)
    checkCardOwnership(g)
  }
})

test('身份#71 离魂/闭月 · 只选男性，翻面取手牌，按结束出牌时体力批量归还，闭月可拒绝',()=>{
  const g=board(71,1,{3:7})
  const cost=give(g,1,'闪')
  const armor=give(g,1,'八卦阵','equip')
  const stolen=['杀','杀','桃'].map(name=>give(g,2,name))
  give(g,3,'闪')
  start(g)
  choose(g,'skill:离魂',card(cost))
  assert.ok(!has(g,'target:3'))
  pick(g,'target:2')
  assert.ok(g.players[1].flags.flipped)
  assert.deepEqual(g.players[2].hand,[])
  assert.deepEqual(g.players[1].hand,stolen)
  assert.ok(!has(g,'skill:离魂'))
  g.players[2].hp=2
  pick(g,'end')
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,1,token,[armor]),null)
  const h=applyCardBatch(reload(g),1,token,[armor,stolen[0]])!
  assert.ok(h)
  assert.deepEqual([...h.players[2].hand].sort(),[armor,stolen[0]].sort())
  assert.deepEqual(h.players[1].hand,stolen.slice(1))
  run(h,{k:'endPhase',seat:1})
  const decline=reload(h)
  pick(decline,'pass')
  assert.equal(decline.players[1].hand.length,2)
  pick(h,'invoke')
  assert.equal(h.players[1].hand.length,3)
  checkCardOwnership(h)
})

test('身份#100 燃殇 · 火焰每点累积一燃，雷伤不计，结束阶段持续流失体力',()=>{
  const g=board(100)
  const p=g.players[1],hp=p.hp
  run(g,{k:'damage',from:2,to:1,n:2,nature:'fire',name:'火攻'},
    {k:'damage',from:2,to:1,n:1,nature:'thunder',name:'杀'})
  assert.equal(p.flags.ranshang,2)
  assert.equal(p.hp,hp-3)
  for(const lost of [5,7]){
    run(g,{k:'endPhase',seat:1})
    assert.equal(p.hp,hp-lost)
    assert.equal(p.flags.ranshang,2)
  }
  checkCardOwnership(g)
})

test('身份#100 悍勇 · 体力必须严格小于轮数，万箭与南蛮均可令整张牌增伤',()=>{
  for(const name of ['万箭齐发','南蛮入侵'])for(const action of ['invoke','pass','equal']){
    const g=board(100,1,{3:2})
    g.round=4
    g.players[1].hp=action==='equal'?4:3
    const hp=g.players.map(p=>p.hp)
    play(g,give(g,1,name),1)
    if(action!=='equal')pick(g,action)
    assert.equal(getDecision(g),null)
    for(const i of [0,2,3,4])assert.equal(g.players[i].hp,hp[i]-(action==='invoke'?2:1))
    checkCardOwnership(g)
  }
})

test('身份#211 抚蛮 · 同一阶段每人一次，仅受赠者使用对应实体牌时摸牌',()=>{
  const g=board(211)
  const gift=give(g,1,'杀'),other=give(g,1,'杀')
  const native=give(g,2,'杀')
  give(g,2,'诸葛连弩','equip')
  start(g)
  choose(g,'skill:抚蛮',card(gift),'target:2')
  assert.ok(g.players[2].hand.includes(gift))
  choose(g,'skill:抚蛮',card(other))
  assert.ok(!has(g,'target:2'))
  assert.ok(!has(g,'target:1'))
  choose(g,'target:3','end')
  assert.equal(g.players[1].hand.length,0)
  g.active=2
  play(g,native,2)
  pick(g,'seat:1')
  assert.equal(g.players[1].hand.length,0)
  const reward=g.pile.at(-1)!
  play(g,gift,2)
  pick(g,'seat:1')
  assert.deepEqual(g.players[1].hand,[reward])
  checkCardOwnership(g)
})

test('身份#354 执义 · 回合外打出的杀可在该回合结束时再用或摸一，不提供没用过的牌',()=>{
  const g=board(354)
  g.active=2
  const slash=give(g,1,'杀')
  run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[]})
  pick(g,card(slash))
  run(g,{k:'endPhase',seat:2})
  assert.equal(getDecision(g)?.seat,1)
  assert.deepEqual(options(g).map(o=>o.id).sort(),['draw','use:杀'])
  const draw=reload(g)
  pick(draw,'draw')
  assert.equal(draw.players[1].hand.length,1)
  choose(g,'use:杀','seat:2')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].hand.length,0)
  assert.equal(getDecision(g),null)
  checkCardOwnership(g)
})

test('身份#354 执义 · 只使用装备不发动，使用雷杀可重放原属性且不占通常次数',()=>{
  const g=board(354)
  play(g,give(g,1,'青釭剑'),1)
  run(g,{k:'endPhase',seat:1})
  assert.equal(getDecision(g),null)
  const h=board(354)
  play(h,give(h,1,'雷杀'),1)
  pick(h,'seat:2')
  run(h,{k:'endPhase',seat:1})
  assert.ok(!has(h,'use:杀'))
  choose(h,'use:雷杀','seat:2')
  assert.equal(h.players[2].hp,2)
  checkCardOwnership(h)
})
