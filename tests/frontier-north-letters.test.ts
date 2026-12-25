import test from 'node:test'
import assert from 'node:assert/strict'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { discard } from '../game/shared'
import { view } from '../game/engine'

test('身份#590 谦逊/连营 · 谦逊暂扣后回合结束收回，连营只向发动者展示，移去牌名虚拟决斗',()=>{
  const g=arena(590)
  const a=give(g,0,'闪')
  g.active=1
  play(g,give(g,1,'决斗'),1)
  choose(g,'seat:0','card:'+a)
  assert.ok(g.players[0].flags.westPiles.谦逊.includes(a))
  assert.equal(g.players[0].hp,2)
  assert.deepEqual(g.players[0].flags.northNames,['决斗'])
  const top=g.pile.at(-1)!
  run(g,{k:'nextTurn',seat:1})
  assert.ok(g.players[0].hand.includes(a))
  pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  assert.ok(!view(g,1).reveals.some(r=>r.title==='连营'))
  choose(g,'card:'+top,'target:4')
  assert.ok(g.players[4].hand.includes(top))
  Object.assign(g,{decision:null,stack:[],turn:{slashes:0},active:0})
  run(g,{k:'playPhase',seat:0})
  choose(g,'memory:决斗','invoke','seat:1')
  assert.equal(g.players[1].hp,3)
  assert.deepEqual(g.players[0].flags.northNames,[])
  conserved(g)
})
test('身份#590 谦逊 · 记录同名锦囊一次，选择放弃扣牌不抹除记录',()=>{
  const g=arena(590)
  give(g,0,'闪')
  for(let i=0;i<2;i++){
    play(g,give(g,1,'决斗'),1);pick(g,'seat:0')
    if(i===0)pick(g,'cancel')
  }
  assert.deepEqual(g.players[0].flags.northNames,['决斗'])
  assert.equal(g.players[0].hp,1)
  conserved(g)
})
test('身份#595 博鉴 · 比较相邻出牌阶段数量和花色数，相同则交给他人该阶段用过的实体牌',()=>{
  const g=arena(595)
  const a=give(g,0,'杀')
  run(g,{k:'playPhase',seat:0});choose(g,'card:'+a,'seat:1','end')
  assert.equal(g.players[0].hand.length,1)
  const b=give(g,0,'杀')
  g.turn={slashes:0}
  run(g,{k:'playPhase',seat:0});choose(g,'card:'+b,'seat:1','end')
  assert.deepEqual(ids(g),['card:'+b])
  choose(g,'card:'+b,'target:3')
  assert.ok(g.players[3].hand.includes(b))
  conserved(g)
})
test('身份#595 济危 · 他人回合有人失牌则摸一张，准备阶段分完手中较多颜色且不能留给自己',()=>{
  const g=arena(595)
  g.active=1
  discard(g,give(g,1,'闪'))
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[0].hand.length,1)
  const reds=[give(g,0,'闪','hand','方块'),give(g,0,'闪','hand','方块'),give(g,0,'桃'),give(g,0,'桃')]
  Object.assign(g,{decision:null,stack:[],turn:{slashes:0,skipDraw:true},active:0})
  run(g,{k:'turnPreparation',seat:0})
  const all=ids(g).filter(id=>id.startsWith('card:')).map(id=>Number(id.split(':')[1]))
  assert.ok(reds.every(id=>all.includes(id)))
  batch(g,...all)
  assert.ok(!ids(g).includes('target:0'))
  pick(g,'target:2')
  assert.ok(all.every(id=>g.players[2].hand.includes(id)))
  conserved(g)
})
test('身份#598 缓释 · 先私看顶牌，用顶牌改判时原判定和替换实体各结算一次',()=>{
  const g=arena(598)
  const a=give(g,2,'乐不思蜀','judge')
  const [red]=g.pile.splice(g.pile.findIndex(id=>g.cards[id].suit==='红桃'),1)
  const [black]=g.pile.splice(g.pile.findIndex(id=>g.cards[id].suit==='黑桃'),1)
  g.pile.push(red,black)
  run(g,{k:'delayed',seat:2,card:a})
  pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'card:'+red)
  assert.ok(!g.turn.skipPlay)
  assert.ok(g.discard.includes(red)&&g.discard.includes(black))
  assert.ok(g.reveals?.some(r=>r.step==='replace'&&r.cards.length===2))
  conserved(g)
})
test('身份#598 弘援/明哲 · 摸两张可令两人各摸一张，回合外失牌两次分别充能，非基本牌额外摸牌',()=>{
  const g=arena(598)
  run(g,{k:'draw',seat:0,n:2})
  choose(g,'target:1','target:2')
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].hand.length,1)
  assert.equal(g.players[0].flags.shiCharge,0)
  g.active=1
  for(const name of ['杀','藤甲','闪']){
    discard(g,give(g,0,name))
    run(g)
    if(name!=='闪')pick(g,'target:0')
  }
  assert.equal(g.players[0].flags.shiCharge,2)
  assert.equal(g.players[0].hand.length,3)
  assert.equal(g.decision,null)
  conserved(g)
})
test('身份#598 弘援 · 他人一次失去两张只触发一次，排位目标摸两张',()=>{
  for(const mode of ['identity','team2v2'] as const){
    const g=arena(598)
    g.mode=mode
    const a=give(g,1,'杀'),b=give(g,1,'闪')
    discard(g,a);discard(g,b)
    run(g)
    pick(g,'invoke')
    assert.equal(g.players[1].hand.length,mode==='team2v2'?2:1)
    assert.equal(g.players[0].flags.shiCharge,0)
    assert.equal(g.decision,null)
    conserved(g)
  }
})
