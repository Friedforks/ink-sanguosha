import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { ruleFor } from '../game/military'
import { getDecision } from '../game/engine'

test('身份#508 连环 · 梅花可重复重铸，转化铁索限一次，扣血仅弃未横置目标手牌',()=>{
  const g=arena(508)
  const [a,b,c]=[0,1,2].map(()=>give(g,0,'杀','hand','梅花'))
  const d=give(g,1,'杀'),e=give(g,2,'杀')
  g.players[2].flags.chained=true
  run(g,{k:'play',seat:0})
  choose(g,'recast:'+a,'lianhuan:'+b,'seat:1','seat:2','invoke')
  assert.equal(g.players[0].hp,2)
  assert.ok(g.discard.includes(d)&&g.players[2].hand.includes(e))
  assert.ok(!ids(g).includes('lianhuan:'+c)&&ids(g).includes('recast:'+c))
  assert.equal(g.players[1].flags.chained,true)
  assert.equal(g.players[2].flags.chained,false)
  conserved(g)
})
test('身份#508 涅槃/连环 · 濒死复原并清空三区，升级后铁索可选三人，无须失去体力',()=>{
  const g=arena(508),p=g.players[0]
  const old=[give(g,0,'杀'),give(g,0,'青釭剑','equip'),give(g,0,'乐不思蜀','judge')]
  p.flags.flipped=p.flags.chained=true
  run(g,{k:'damage',from:3,to:0,n:3})
  pick(g,'skill:涅槃')
  assert.ok(old.every(id=>g.discard.includes(id)))
  assert.equal(p.hp,2)
  assert.equal(p.hand.length,2)
  assert.ok(!p.flags.flipped&&!p.flags.chained&&p.flags.nirvanaUsed)
  const losses=[1,2,3].map(i=>give(g,i,'杀'))
  play(g,give(g,0,'铁索连环'))
  choose(g,'seat:1','seat:2','seat:3','confirm')
  assert.equal(p.hp,2)
  assert.ok(losses.every(id=>g.discard.includes(id)))
  conserved(g)
})
test('身份#511 眩惑/恩怨 · 标记在赠牌后生效，每批只拿一张，至多五次，给回三张后解除',()=>{
  const g=arena(511),card=give(g,0,'杀')
  run(g,{k:'play',seat:0})
  choose(g,'skill:眩惑','card:'+card,'target:1','end')
  assert.ok(g.players[1].hand.includes(card))
  g.phase='摸牌阶段';run(g,{k:'draw',seat:1,n:1})
  assert.equal(g.players[0].hand.length,0)
  g.phase='出牌阶段'
  for(let i=0;i<6;i++)run(g,{k:'draw',seat:1,n:2})
  assert.equal(g.players[0].hand.length,5)
  assert.equal(g.players[1].flags.northGlare.received,5)
  run(g,{k:'turnPreparation',seat:0})
  batch(g,...g.players[0].hand.slice(0,3))
  assert.equal(g.players[1].flags.northGlare,undefined)
  assert.equal(g.players[1].hand.length,12)
  conserved(g)
})
test('身份#511 恩怨 · 未满三张时流失体力并令施加者回复',()=>{
  const g=arena(511),card=give(g,0,'闪')
  g.players[0].hp=1
  run(g,{k:'play',seat:0})
  choose(g,'skill:眩惑','card:'+card,'target:1','end')
  run(g,{k:'turnPreparation',seat:0})
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[0].hp,2)
  assert.equal(g.players[1].flags.northGlare,undefined)
  conserved(g)
})
test('身份#514 苦肉/诈降 · 赠桃流失两点得四甲，前两张杀不限距离次数且不能响应，后续正常',()=>{
  const g=arena(514)
  const gift=give(g,0,'桃'),dodge=give(g,2,'闪')
  const [a,b,c]=[1,2,3].map(()=>give(g,0,'杀'))
  run(g,{k:'playPhase',seat:0})
  choose(g,'card:'+gift,'target:1')
  assert.equal(g.players[0].hp,2)
  assert.equal(g.players[0].flags.frontierArmor,4)
  choose(g,'card:'+a,'seat:2','card:'+b,'seat:2')
  assert.equal(g.players[2].hp,2)
  assert.ok(g.players[2].hand.includes(dodge))
  assert.equal(g.turn.slashes,0)
  pick(g,'card:'+c)
  assert.ok(!ids(g).includes('seat:2'))
  choose(g,'seat:1','end')
  const before=g.players[0].hand.length
  run(g,{k:'drawPhase',seat:0})
  assert.equal(g.players[0].hand.length,before+4)
  conserved(g)
})
test('身份#553 怃戎 · 双方各自暗选，四个结果与不足两牌跳过下次摸牌',()=>{
  for(const act of ['suppress','appease'])for(const reply of ['obey','fight']){
    const g=arena(553)
    give(g,0,'闪');give(g,1,'闪')
    run(g,{k:'play',seat:0})
    choose(g,'skill:怃戎','target:1',act)
    assert.ok(g.decision?.privateToActor)
    assert.ok(!JSON.stringify(getDecision(g)).includes(act))
    pick(g,reply)
    if(reply==='fight'){
      assert.equal(g.players[act==='suppress'?1:0].hp,3)
      assert.equal(g.players[0].hand.length,2)
    }else if(act==='suppress'){
      pick(g,'hand')
      assert.equal(g.players[1].hand.length,2)
      assert.equal(g.players[0].hand.length,0)
    }else{
      pick(g,'end')
      run(g,{k:'drawPhase',seat:1})
      assert.equal(g.players[1].hand.length,1)
      assert.equal(g.players[1].flags.northSkipDraw,undefined)
    }
    assert.ok(!ids(g).includes('skill:怃戎'))
    conserved(g)
  }
})
test('身份#553 矢志 · 一体力时闪只能作为普通杀',()=>{
  const g=arena(553)
  g.players[0].hp=1
  const a=give(g,0,'闪')
  play(g,a);pick(g,'seat:1')
  assert.equal(g.players[1].hp,3)
  assert.ok(g.discard.includes(a))
  conserved(g)
})
test('身份#556 国色 · 方块入判定区，拆除后再转化，四次共用上限',()=>{
  const g=arena(556)
  const [a,b,c]=[1,2,3].map(()=>give(g,0,'闪','hand','方块'))
  run(g,{k:'play',seat:0})
  for(const id of [a,b]){
    choose(g,'guose:'+id,'seat:2')
    assert.ok(g.players[2].judge.includes(id))
    choose(g,'skill:国色','target:2')
    assert.ok(g.discard.includes(id))
  }
  assert.equal(g.players[0].hand.length,5)
  assert.ok(!ids(g).includes('guose:'+c))
  conserved(g)
})
test('身份#556 流离 · 红桃转移杀再标记另一席，使用者不可选，额外阶段只执行一次',()=>{
  const g=arena(556)
  const a=give(g,0,'闪','hand','红桃')
  run(g,{k:'slash',from:1,to:0,name:'杀',physicals:[]})
  choose(g,'liuli:'+a,'seat:4')
  assert.equal(g.players[4].hp,3)
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2')
  g.active=2
  run(g,{k:'turnPreparation',seat:2})
  assert.equal(g.players[2].hand.length,0)
  assert.equal(g.players[2].flags.northLiuli,undefined)
  pick(g,'end')
  assert.equal(g.players[2].hand.length,2)
  conserved(g)
})
test('身份#564 奋励/平寇 · 并列最多可跳阶段，三段全跳伤三人并随机取得装备',()=>{
  const g=arena(564)
  const w=give(g,0,'青釭剑','equip')
  run(g,{k:'drawPhase',seat:0},{k:'playPhase',seat:0},{k:'discardPhase',seat:0},{k:'nextTurn',seat:0})
  choose(g,'invoke','invoke','invoke','target:2','target:3','target:4')
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'done')
  assert.ok([2,3,4].every(i=>g.players[i].hp===3))
  assert.equal(g.players[0].hand.length,1)
  assert.ok(g.players[0].equip.includes(w))
  assert.ok(!['基本','锦囊','延时'].includes(ruleFor(g.cards[g.players[0].hand[0]].name).type))
  conserved(g)
})
