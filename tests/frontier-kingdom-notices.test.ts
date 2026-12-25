import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { getDecision,view } from '../game/engine'
import { distance } from '../game/cards'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#28 神速 · 暗置副将零装备可跳过出牌，对远处目标出杀；放弃时不明置',()=>{
  for(const use of [true,false]){
    const g=arena(28,true,true)
    const hp=g.players[2].hp
    run(g,{k:'playPhase',seat:0})
    assert.equal(g.decision?.privateToActor,true)
    assert.equal(view(g,1).players[0].kingdom?.deputyId,undefined)
    assert.ok(ids(g).includes('target:2'))
    pick(g,use?'target:2':'pass')
    assert.equal(g.players[2].hp,hp-Number(use))
    assert.equal(g.players[0].kingdom?.deputyShown,use)
    assert.equal(!!g.turn.enteredPlay,!use)
    assert.ok(!g.turn.skipDraw)
    conserved(g)
  }
})
test('国战#28 神速 · 跳过判定和摸牌后仍可第二次跳过出牌',()=>{
  const g=arena(28)
  const hp=g.players[2].hp
  run(g,{k:'judgmentPhase',seat:0},{k:'drawPhase',seat:0},{k:'playPhase',seat:0})
  choose(g,'target:2','target:2')
  assert.equal(g.players[2].hp,hp-2)
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})
test('国战#34 强袭 · 伤害来源为自己，武器可代替，取消和重复发动受限',()=>{
  for(const pay of [true,false]){
    const g=arena(34)
    const w=give(g,0,'贯石斧','equip')
    const [me,foe]=g.players.map(p=>p.hp)
    run(g,{k:'play',seat:0})
    choose(g,'skill:强袭','lose','cancel')
    assert.equal(g.players[0].hp,me)
    choose(g,'skill:强袭',pay?'card:'+w:'lose')
    assert.equal(ids(g).includes('target:2'),!pay)
    pick(g,'target:1')
    assert.equal(g.players[1].hp,foe-1)
    assert.equal(g.players[0].hp,me-Number(!pay))
    assert.equal(g.events?.some(e=>e.type==='damage'&&e.from===0&&e.to===0)??false,!pay)
    assert.equal(g.discard.includes(w),pay)
    assert.ok(!ids(g).includes('skill:强袭'))
    conserved(g)
  }
})
test('国战#87 奋迅/短兵 · 阶段开始可明置并指定远席，无须弃牌，随后杀可多选一人',()=>{
  const g=arena(87,true)
  const slash=give(g,0,'杀')
  const hp=g.players.map(p=>p.hp)
  run(g,{k:'playPhase',seat:0})
  assert.equal(distance(g,0,2),2)
  pick(g,'target:2')
  assert.equal(distance(g,0,2),1)
  assert.equal(distance(g,2,0),2)
  assert.ok(!ids(g).includes('skill:奋迅'))
  choose(g,'card:'+slash,'seat:2','seat:1')
  assert.equal(g.players[2].hp,hp[2]-1)
  assert.equal(g.players[1].hp,hp[1]-1)
  conserved(g)
})
test('国战#88 狂斧 · 可获得随机手牌、弃置装备或拒绝明置，禁止选取判定区',()=>{
  for(const action of ['take','discard','pass']){
    const g=arena(88,true)
    const hand=give(g,1,'桃'), w=give(g,1,'贯石斧','equip'), j=give(g,1,'乐不思蜀','judge')
    play(g,give(g,0,'杀'))
    pick(g,'seat:1')
    assert.ok(!ids(g).some(o=>o.includes(String(hand))))
    pick(g,action)
    if(action!=='pass'){
      assert.deepEqual(ids(g),['hand','visible:'+w])
      pick(g,action==='take'?'hand':'visible:'+w)
    }
    assert.equal(g.players[0].kingdom?.headShown,action!=='pass')
    assert.equal(g.players[0].hand.includes(hand),action==='take')
    assert.equal(g.discard.includes(w),action==='discard')
    assert.ok(g.players[1].judge.includes(j))
    conserved(g)
  }
})
test('国战#88 狂斧 · 只有手牌时仍能触发，伤害传导不重复触发',()=>{
  for(const chain of [false,true]){
    const g=arena(88)
    const id=give(g,1,'桃')
    run(g,{k:'damage',name:'杀',from:0,to:1,n:1,chain})
    if(!chain)choose(g,'take','hand')
    assert.ok(!getDecision(g))
    assert.equal(g.players[0].hand.includes(id),!chain)
    conserved(g)
  }
})
test('国战#318 随势/死谏 · 友方阵亡可弃尽手牌触发死谏，空手只能失去体力',()=>{
  for(const pay of ['lose','discard','empty']){
    const g=arena(318)
    const first=pay==='empty'?null:give(g,0,'桃'), hp=g.players[0].hp
    const foe=give(g,1,'杀')
    run(g,{k:'forestDeath',to:4,from:null,direct:true})
    if(pay!=='empty')pick(g,pay)
    if(pay==='discard')choose(g,'target:1','hand')
    assert.equal(g.players[0].hp,hp-Number(pay!=='discard'))
    if(first!==null)assert.equal(g.discard.includes(first),pay==='discard')
    assert.equal(g.discard.includes(foe),pay==='discard')
    assert.ok(!g.players[4].alive)
    conserved(g)
  }
})
test('国战#318 随势 · 同阵营造成濒死才能摸一张，暗将可拒绝明置',()=>{
  for(const source of [1,4]){
    const g=arena(318)
    g.players[2].hp=1
    run(g,{k:'damage',from:source,to:2,n:1,name:'杀'})
    assert.equal(g.players[0].hand.length,Number(source===4))
    conserved(g)
  }
  const g=arena(318,true)
  g.players[2].hp=1
  run(g,{k:'damage',from:4,to:2,n:1,name:'杀'})
  assert.equal(view(g,null).players[0].kingdom?.head,null)
  pick(g,'pass')
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})
