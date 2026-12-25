import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {distance,inAttackRange} from '../game/cards'
import {effectiveSuit,skill} from '../game/shared'

test('身份#311 天香/红颜 · 黑桃手牌按红桃支付，保留原伤害来源或改为失去体力并赠牌',()=>{
  for(const loss of [true,false]){
    const g=board(311),cost=give(g,1,'杀','hand','黑桃')
    assert.equal(effectiveSuit(g,1,cost),'红桃')
    g.players[3].hp=3
    run(g,{k:'damage',from:2,to:1,name:'决斗',n:2})
    pick(g,card(cost));pick(g,(loss?'loss:':'damage:')+3)
    assert.equal(g.players[1].hp,3)
    assert.equal(g.players[3].hp,2)
    assert.equal(g.players[3].hand.length,loss?1:2)
    if(loss)assert.ok(g.players[3].hand.includes(cost))
    else assert.equal(g.events?.find(e=>e.type==='damage'&&e.to===3)?.from,2)
    conserved(g)
  }
})

test('身份#311 红颜 · 可改他人红桃判定与自己的黑桃判定，实体花色不变，不能改方块',()=>{
  for(const [seat,suit] of [[2,'红桃'],[1,'黑桃'],[2,'方块']] as const){
    let g=board(311)
    const judge=g.pile.find(i=>g.cards[i].suit===suit&&g.cards[i].name!=='乐不思蜀')!
    const delay=give(g,seat,'乐不思蜀','judge')
    top(g,judge)
    run(g,{k:'delayed',seat,card:delay})
    if(suit!=='方块'){
      assert.equal(g.decision?.seat,1)
      g=reload(g)
      pick(g,'suit:梅花')
    }
    assert.equal(g.turn.skipPlay,true)
    assert.equal(g.turn.judgeAs?.[judge],undefined)
    assert.equal(g.cards[judge].suit,suit)
    conserved(g)
  }
})

test('身份#391 据辽/讨灭 · 其他角色距离按势力增加，标记后互在范围，背水取牌赠人并增伤后移除',()=>{
  const g=board(391),obj=give(g,3,'青釭剑','equip')
  const n=new Set(g.players.map(p=>p.faction)).size
  assert.equal(distance(g,2,1),n)
  assert.equal(inAttackRange(g,1,3),false)
  run(g,{k:'damage',from:3,to:1,n:1,name:'决斗'})
  pick(g,'invoke')
  assert.equal(inAttackRange(g,1,3),true)
  assert.equal(inAttackRange(g,3,1),true)
  run(g,{k:'damage',from:1,to:3,n:1,name:'决斗'})
  pick(g,'both');pick(g,card(obj));pick(g,'target:4')
  assert.equal(g.players[3].hp,2)
  assert.equal(g.players[1].flags.eastGrudge,undefined)
  assert.equal(inAttackRange(g,1,3),false)
  assert.ok(g.players[4].hand.includes(obj))
  assert.equal(options(g).length,0)
  conserved(g)
})

test('身份#444 烈弓 · 记录来牌和出牌花色，亮顶增伤封闪，重连不丢限制，结算清空',()=>{
  let g=board(444)
  const hit=give(g,2,'杀','hand','黑桃'),dodge=give(g,2,'闪','hand','方块')
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[hit],chosen:[1]})
  assert.deepEqual(g.players[1].flags.eastQuiver,['黑桃'])
  const arrow=give(g,1,'火杀','hand','方块')
  const shown=find(g,'杀','黑桃')
  top(g,shown)
  g.turn.slashes=0
  run(g,{k:'play',seat:1})
  pick(g,card(arrow));pick(g,'seat:2')
  g=reload(g)
  pick(g,'invoke')
  assert.equal(g.players[2].hp,2)
  assert.ok(g.players[2].hand.includes(dodge))
  assert.ok(g.discard.includes(shown))
  assert.equal(g.events?.find(e=>e.type==='damage'&&e.to===2)?.nature,undefined)
  assert.equal(g.players[1].flags.eastQuiver,undefined)
  conserved(g)
})

test('身份#444 烈弓 · 装备武器时保留属性，选择不发动时保留已记录花色',()=>{
  const g=board(444)
  give(g,1,'青釭剑','equip')
  const flame=give(g,1,'火杀')
  run(g,{k:'play',seat:1})
  pick(g,card(flame));pick(g,'seat:2');pick(g,'pass')
  assert.equal(g.events?.find(e=>e.type==='damage')?.nature,'fire')
  assert.deepEqual(g.players[1].flags.eastQuiver,[g.cards[flame].suit])
  conserved(g)
})

test('身份#445 宴诛/兴学 · 接受全部装备后失去宴诛，按体力上限选择并交给另一入选者或置顶',()=>{
  const g=board(445),weapon=give(g,2,'青釭剑','equip'),armor=give(g,2,'藤甲','equip')
  g.players[1].hp=1
  run(g,{k:'play',seat:1})
  pick(g,'skill:宴诛');pick(g,'target:2');pick(g,'all')
  assert.deepEqual(g.players[1].hand,[weapon,armor])
  assert.equal(skill(g,1,'宴诛',true),false)
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:2');pick(g,'target:3');pick(g,'done')
  const first=g.players[2].hand[0]
  pick(g,card(first));pick(g,'target:3')
  assert.equal(g.players[3].hand.length,2)
  pick(g,card(first));pick(g,'top')
  assert.equal(g.pile.at(-1),first)
  assert.equal(g.players[2].hand.length,0)
  conserved(g)
})

test('身份#445 诏缚 · 只有主公才将相距一的目标纳入其他吴将攻击范围',()=>{
  const g=board(445,0)
  g.players[3].faction='吴'
  assert.equal(distance(g,3,1),2)
  assert.equal(inAttackRange(g,3,1),true)
  g.players[0].role='反贼'
  assert.equal(inAttackRange(g,3,1),false)
})

test('身份#492 渐营/矢北 · 2/3 三护甲开局，护甲抵消受伤仍触发矢北，转基本牌继承花色',()=>{
  const g=board(492),p=g.players[1]
  assert.deepEqual([p.hp,p.maxHp,p.flags.frontierArmor],[2,3,3])
  run(g,{k:'damage',from:3,to:1,n:1,name:'决斗'})
  assert.deepEqual([p.hp,p.flags.frontierArmor],[3,2])
  run(g,{k:'damage',from:3,to:1,n:1,name:'决斗'})
  assert.deepEqual([p.hp,p.flags.frontierArmor],[2,1])
  const a=give(g,1,'桃'),b=give(g,1,'杀','hand','黑桃')
  run(g,{k:'play',seat:1})
  pick(g,card(a))
  pick(g,'skill:渐营');pick(g,card(b));pick(g,'as:酒')
  pick(g,'invoke')
  assert.equal(g.turn.wine,1)
  assert.equal(p.hand.length,1)
  assert.equal(g.turn.jianying.suit,g.cards[a].suit)
  assert.equal(g.cards[b].suit,'黑桃')
  assert.ok(!options(g).some(o=>o.id==='skill:渐营'))
  conserved(g)
})
