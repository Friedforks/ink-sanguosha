import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {view} from '../game/engine'
import {distance} from '../game/cards'
import {discard,order} from '../game/shared'

test('身份#429 镇庭/尽瘁 · 背水接杀、弃牌和摸牌，交换座次不交换身份，未失体力时永久移除背水',()=>{
  let g=board(429)
  const oldId=g.players[1].heroId,other=g.players[2].heroId,lost=give(g,3,'桃')
  top(g,find(g,'桃'))
  run(g,{k:'cardCommit',from:3,name:'杀',costs:[give(g,3,'杀')],chosen:[2]})
  pick(g,'both')
  assert.ok(g.discard.includes(lost))
  assert.equal(g.players[1].hp,2)
  assert.equal(g.players[2].hp,4)
  assert.equal(g.players[1].hand.length,1)
  assert.equal(g.players[1].flags.eastGuardCount,1)
  g.players[1].hp=1
  run(g,{k:'play',seat:1})
  pick(g,'skill:尽瘁');pick(g,'target:2')
  g=reload(g)
  assert.deepEqual(order(g,0),[0,2,1,3,4])
  assert.equal(g.players[1].heroId,oldId)
  assert.equal(g.players[2].heroId,other)
  assert.equal(g.players[1].maxHp,4)
  assert.ok(!options(g).some(o=>o.id==='skill:尽瘁'))
  g.stack=[];g.decision=null;g.turn={}
  give(g,3,'闪')
  run(g,{k:'cardCommit',from:3,name:'乐不思蜀',costs:[give(g,3,'乐不思蜀')],chosen:[2]})
  assert.ok(!options(g).some(o=>o.id==='both'))
  pick(g,'draw')
  assert.equal(g.players[2].judge.length,1)
  conserved(g)
})

test('身份#429 尽瘁 · 正数差额按体力流失结算，仍保留背水能力',()=>{
  const g=board(429)
  g.players[1].flags.eastGuardCount=1
  run(g,{k:'play',seat:1})
  pick(g,'skill:尽瘁');pick(g,'target:4')
  assert.equal(g.players[1].hp,1)
  assert.equal(g.players[1].maxHp,3)
  assert.equal(g.players[1].flags.eastGuardChanged,undefined)
})

test('身份#430 尚义/俭衣 · 先给对方看，后自行挑牌，旁观不可见，他人回合捡回被弃的防具',()=>{
  const g=board(430),cost=give(g,1,'杀'),mine=give(g,1,'闪'),his=give(g,2,'桃')
  run(g,{k:'play',seat:1})
  pick(g,'skill:尚义');pick(g,card(cost));pick(g,'target:2')
  assert.equal(g.decision?.seat,2)
  assert.doesNotMatch(JSON.stringify(view(g,4)),/尚义 · .的手牌/)
  pick(g,'continue');pick(g,card(his))
  assert.deepEqual(g.players[1].hand,[mine,his])
  g.stack=[];g.decision=null;g.active=2
  const vest=give(g,2,'藤甲','equip')
  discard(g,vest)
  run(g,{k:'nextTurn',seat:2})
  pick(g,card(vest))
  assert.ok(g.players[1].hand.includes(vest))
  conserved(g)
})

test('身份#431 缓图 · 交牌跳摸，本轮一次，结束阶段可选两条支援路线',()=>{
  for(const heal of [true,false]){
    const g=board(431),gift=give(g,1,'桃')
    g.active=2;g.players[2].hp=3
    run(g,{k:'drawPhase',seat:2})
    pick(g,card(gift))
    assert.deepEqual(g.players[2].hand,[gift])
    run(g,{k:'endPhase',seat:2})
    pick(g,heal?'heal':'give')
    if(!heal)for(let i=0;i<2;i++)pick(g,card(g.players[1].hand[i]))
    assert.equal(g.players[2].hp,heal?4:3)
    assert.equal(g.players[2].hand.length,3)
    assert.equal(g.players[1].hand.length,heal?0:1)
    assert.equal(g.players[1].flags.eastYanpuPlanRound,g.round)
    conserved(g)
  }
})

test('身份#431 避祸 · 普通回复不触发，脱离濒死时摸三张牌，距离增益仅持续本轮',()=>{
  const g=board(431),p=g.players[2]
  p.hp=2
  run(g,{k:'heal',to:2,n:1})
  assert.equal(options(g).length,0)
  p.hp=0
  run(g,{k:'heal',to:2,n:1})
  pick(g,'invoke')
  assert.equal(p.hand.length,3)
  assert.equal(distance(g,3,2),6)
  g.round++
  assert.equal(distance(g,3,2),1)
  p.hp=0
  run(g,{k:'heal',to:2,n:1})
  assert.equal(options(g).length,0)
  conserved(g)
})

test('身份#432 慎行/秉壹 · 异色弃牌摸二，当前体力限制次数，异色同类展示也能使多人摸牌',()=>{
  const g=board(432),a=give(g,1,'桃'),b=give(g,1,'杀','hand','黑桃')
  g.players[1].hp=1
  top(g,find(g,'闪'),find(g,'杀','梅花'))
  run(g,{k:'play',seat:1})
  pick(g,'skill:慎行');pick(g,card(a));pick(g,'pass')
  assert.deepEqual(g.players[1].hand,[a,b])
  pick(g,'skill:慎行');pick(g,card(a));pick(g,card(b))
  assert.equal(g.players[1].hand.length,2)
  assert.ok(!options(g).some(o=>o.id==='skill:慎行'))
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:1})
  pick(g,'invoke');pick(g,'target:2');pick(g,'target:4')
  assert.equal(g.players[2].hand.length,1)
  assert.equal(g.players[4].hand.length,1)
  conserved(g)
})

test('身份#433 窃听/献州 · 用牌未伤人仍能窃听两张，获得一张，献装备选择治疗',()=>{
  const g=board(433)
  give(g,1,'藤甲','equip')
  g.players[1].hp=2
  run(g,{k:'play',seat:1})
  pick(g,'skill:献州');pick(g,'target:2');pick(g,'heal')
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[2].hand.length,1)
  g.active=2;g.stack=[];g.decision=null
  give(g,2,'杀');give(g,2,'桃')
  run(g,{k:'nextTurn',seat:2})
  pick(g,'look')
  assert.equal(options(g).length,2)
  const chosen=Number(options(g)[0].id.split(':')[1])
  pick(g,card(chosen))
  assert.ok(g.players[1].hand.includes(chosen))
  assert.equal(g.players[2].hand.length,2)
  conserved(g)
})

test('身份#434 谮毁 · 指定另一合法目标，合击或获得牌并换使用者，杀次数仅计算一次',()=>{
  for(const take of [false,true]){
    const g=board(434),slash=give(g,1,'杀'),gift=give(g,2,'桃')
    run(g,{k:'play',seat:1})
    pick(g,card(slash));pick(g,'seat:0')
    pick(g,'target:2');pick(g,take?'take':'join')
    if(take)pick(g,'hand')
    assert.equal(g.players[1].hand.includes(gift),take)
    assert.equal(g.players[2].hp,take?4:3)
    assert.equal(g.players[0].hp,g.players[0].maxHp-1)
    assert.equal(g.turn.slashes,1)
    assert.equal(g.events?.find(e=>e.type==='damage'&&e.to===0)?.from,take?2:1)
    conserved(g)
  }
})

test('身份#434 骄矜 · 仅男性来源可弃装备牌免除整次伤害，拒绝时不会重复询问',()=>{
  const g=board(434),armor=give(g,1,'藤甲')
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  pick(g,card(armor))
  assert.equal(g.players[1].hp,3)
  assert.ok(g.discard.includes(armor))
  give(g,1,'青釭剑','equip')
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  pick(g,'pass')
  assert.equal(g.players[1].hp,2)
  run(g,{k:'damage',from:1,to:1,n:1,name:'杀'})
  assert.equal(g.players[1].hp,1)
  conserved(g)
})
