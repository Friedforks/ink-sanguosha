import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { getDecision,view } from '../game/engine'
import { canSlash } from '../game/cards'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#324 锋矢 · 在场人数门槛排除死亡和暂离，单槽移除仍在场',()=>{
  const g=arena(324)
  g.players[4].alive=false
  g.players[3].flags.kgRemovedSlots=['deputy']
  assert.ok(canSlash(g,0,2))
  g.turn.kgAbsent=[3]
  assert.equal(canSlash(g,0,2),false)
  delete g.turn.kgAbsent
  assert.ok(canSlash(g,0,2))
})

test('国战#26 烈弓 · 单条件封闪，手牌同时满足两项才加伤，拒绝发动仍可闪避',()=>{
  for(const [n,yes,damage] of [[1,true,1],[2,true,2],[2,false,0],[4,true,1]] as const){
    const g=arena(26)
    g.players[0].hp=2
    give(g,0,'贯石斧','equip')
    const hp=g.players[1].hp,dodge=give(g,1,'闪')
    for(let i=1;i<n;i++)give(g,1,'杀')
    play(g,give(g,0,'杀'))
    choose(g,'seat:1',yes?'invoke':'pass')
    if(!yes)pick(g,'card:'+dodge)
    assert.equal(g.players[1].hp,hp-damage)
    assert.equal(g.players[1].hand.includes(dodge),yes)
    conserved(g)
  }
})
test('国战#324 穿心/锋矢 · 首牌跨距离，异势力同明暗弃两张后移除副将，乘势仅一次',()=>{
  const g=arena(324)
  const a=give(g,2,'杀'),b=give(g,2,'青釭剑','equip')
  const original=g.players[2].kingdom!.deputy
  assert.ok(canSlash(g,0,2))
  play(g,give(g,0,'杀'));pick(g,'seat:2')
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.deepEqual(g.players[2].flags.kgRemovedSlots,['deputy'])
  assert.equal(g.players[2].kingdom!.deputy,original)
  assert.equal(view(g,2).players[2].kingdom!.deputyId,undefined)
  assert.ok(!canSlash(g,0,2))
  const c=give(g,3,'闪'),d=give(g,3,'贯石斧','equip')
  run(g,{k:'damage',from:0,to:3,name:'决斗',n:1})
  assert.ok(g.discard.includes(c)&&g.discard.includes(d))
  assert.equal(g.players[3].flags.kgRemovedSlots,undefined)
  conserved(g)
})
test('国战#324 锋矢 · 处于围攻关系时替换为不可响应，第二张牌不享受',()=>{
  const g=arena(324)
  g.players[2].role=g.players[0].role
  g.players[1].kingdom!.deputyShown=false
  assert.ok(!canSlash(g,0,2))
  const dodge=give(g,1,'闪'),hp=g.players[1].hp
  play(g,give(g,0,'杀'));pick(g,'seat:1')
  assert.equal(g.players[1].hp,hp-1)
  assert.ok(g.discard.includes(dodge))
  assert.equal(g.players[1].flags.kgRemovedSlots,undefined)
  g.turn.slashes=0
  const next=give(g,1,'闪')
  play(g,give(g,0,'杀'));choose(g,'seat:1','card:'+next)
  assert.equal(g.players[1].hp,hp-1)
  conserved(g)
})
test('国战#325 尚义 · 双向手牌仅本人查看，限弃一张黑牌，取消不消耗次数',()=>{
  const g=arena(325)
  const own=give(g,0,'闪'),black=give(g,1,'杀','hand','黑桃'),red=give(g,1,'闪')
  run(g,{k:'play',seat:0})
  choose(g,'skill:尚义','pass','skill:尚义','target:1')
  assert.equal(g.decision?.seat,1)
  assert.equal(g.decision?.privateToActor,true)
  assert.deepEqual(g.decision?.skillContext?.revealed,[own])
  choose(g,'ok','hand')
  assert.equal(g.decision?.seat,0)
  assert.ok(!ids(g).includes('card:'+red))
  assert.ok(!view(g,2).reveals?.some(r=>r.cards.some(c=>[own,red,black].includes(c.id))))
  pick(g,'card:'+black)
  assert.ok(g.discard.includes(black))
  assert.ok(!ids(g).includes('skill:尚义'))
  conserved(g)
})
test('国战#325 尚义 · 观看两张暗将后第三席仍然不知，记忆区私有',()=>{
  const g=arena(325)
  give(g,0,'杀')
  const pair=g.players[2].kingdom!
  pair.headShown=pair.deputyShown=false
  g.players[2].role=g.players[2].hero=g.players[2].faction=''
  run(g,{k:'play',seat:0})
  choose(g,'skill:尚义','target:2','ok','hidden')
  assert.ok(g.decision?.prompt.includes(pair.head)&&g.decision.prompt.includes(pair.deputy))
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'ok')
  const shown=view(g,1).players[2].kingdom!
  assert.ok(!shown.head&&!shown.deputy&&!shown.headId&&!shown.deputyId)
  conserved(g)
})
test('国战#325 鸟翔 · 红杀或发起围攻需要双闪，黑杀在队列外只需一闪',()=>{
  for(const [siege,suit,twice] of [[true,'黑桃',true],[false,'方块',true],[false,'黑桃',false]] as const){
    const g=arena(325)
    g.players[3].role='蜀'
    if(siege)g.players[2].role=g.players[0].role
    const a=give(g,1,'闪'),b=give(g,1,'闪'),hp=g.players[1].hp
    play(g,give(g,0,'杀','hand',suit))
    choose(g,'seat:1','card:'+a)
    assert.equal(!!getDecision(g),twice)
    if(twice)pick(g,'card:'+b)
    assert.equal(g.players[1].hp,hp)
    conserved(g)
  }
})
