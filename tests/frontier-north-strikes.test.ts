import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { distance } from '../game/cards'
import { discard } from '../game/shared'

test('身份#503 奔袭 · 弃置两张缩短距离，下一张杀可多选两名，命中三人只摸五张',()=>{
  const g=arena(503,8)
  const a=give(g,0,'闪'),b=give(g,0,'杀'),c=give(g,0,'杀')
  run(g,{k:'playPhase',seat:0})
  batch(g,a,b)
  assert.equal(distance(g,0,3),1)
  assert.equal(distance(g,0,4),2)
  choose(g,'card:'+c,'seat:3')
  assert.ok(!ids(g).includes('target:4'))
  choose(g,'target:1','target:2')
  assert.ok([1,2,3].every(i=>g.players[i].hp===3))
  assert.equal(g.players[0].hand.length,5)
  assert.equal(g.turn.northBenxi.next,false)
  conserved(g)
})
test('身份#503 奔袭 · 首张无中生有也可增加目标，不造成伤害不摸五张',()=>{
  const g=arena(503)
  const a=give(g,0,'闪'),b=give(g,0,'无中生有')
  run(g,{k:'playPhase',seat:0})
  batch(g,a);choose(g,'card:'+b,'target:2')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(g.players[2].hand.length,2)
  conserved(g)
})
test('身份#563 孤厉/骜肆 · 全部手牌当杀无视藤甲，补到上限后只可对受伤者继续用杀',()=>{
  const g=arena(563)
  const a=give(g,0,'杀'),b=give(g,0,'无中生有')
  give(g,1,'藤甲','equip')
  run(g,{k:'play',seat:0})
  choose(g,'skill:孤厉','seat:1','invoke')
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.equal(g.players[0].hand.length,4)
  assert.equal(g.players[0].hp,3)
  assert.equal(g.players[1].hp,3)
  assert.ok(!ids(g).includes('skill:孤厉'))
  g.decision=null
  play(g,give(g,0,'杀'))
  assert.ok(ids(g).includes('seat:1')&&!ids(g).includes('seat:4'))
  conserved(g)
})
test('身份#580 伺怠 · 基本牌全付，包含闪先弃牌，包含桃的杀命中后降低上限',()=>{
  for(const defend of [false,true]){
    const g=arena(580)
    const a=give(g,0,'闪'),b=give(g,0,'桃'),trick=give(g,0,'决斗')
    const dodge=give(g,1,'闪'),cost=give(g,1,'杀')
    run(g,{k:'play',seat:0})
    choose(g,'skill:伺怠','seat:1')
    if(defend)choose(g,'card:'+cost,'card:'+dodge)
    else pick(g,'pass')
    assert.equal(g.players[1].hp,defend?4:3)
    assert.equal(g.players[1].maxHp,defend?4:3)
    assert.ok(!ids(g).includes('skill:伺怠'))
    assert.ok(g.discard.includes(a)&&g.discard.includes(b)&&g.players[0].hand.includes(trick))
    conserved(g)
  }
})
test('身份#580 竭御 · 记录他人伤害牌目标次数，取得不同名基本牌并重置',()=>{
  const g=arena(580)
  for(const name of ['杀','闪','桃','酒'])discard(g,give(g,0,name))
  run(g,{k:'slash',from:1,to:0,name:'杀',physicals:[]},{k:'endPhase',seat:0})
  pick(g,'invoke')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(new Set(g.players[0].hand.map(id=>g.cards[id].name)).size,2)
  assert.equal(g.players[0].flags.northDefenses,0)
  conserved(g)
})
test('身份#630 催进 · 范围内他人杀可弃牌加伤，未命中时补牌并反伤，远处不能触发',()=>{
  for(const [from,dodge] of [[1,true],[1,false],[2,false]] as const){
    const g=arena(630),cost=give(g,0,'决斗')
    const defense=dodge?give(g,3,'闪'):undefined
    run(g,{k:'slash',from,to:3,name:'杀',physicals:[]})
    if(from===1)pick(g,'card:'+cost)
    if(defense!=null)pick(g,'card:'+defense)
    assert.equal(g.players[from].hp,dodge?3:4)
    assert.equal(g.players[3].hp,from===2?3:dodge?4:2)
    assert.equal(g.players[0].hand.length,dodge||from===2?1:0)
    conserved(g)
  }
})
test('身份#642 镇军 · 仅选择非黑色杀，按真实伤害量摸牌；拒绝后可对其攻击范围内角色伤害',()=>{
  for(const accept of [true,false]){
    const g=arena(642)
    const red=give(g,0,'杀','hand','方块'),black=give(g,1,'杀','hand','黑桃')
    run(g,{k:'playPhase',seat:0})
    choose(g,'card:'+red,'target:1')
    if(accept){
      pick(g,'target:2')
      assert.ok(!ids(g).includes('card:'+black))
      pick(g,'card:'+red)
    }else{
      pick(g,'pass')
      assert.ok(!ids(g).includes('target:3'))
      pick(g,'target:2')
    }
    assert.equal(g.players[2].hp,3)
    assert.equal(g.players[0].hand.length,accept?2:0)
    assert.equal(g.players[1].hand.includes(red),!accept)
    conserved(g)
  }
})
