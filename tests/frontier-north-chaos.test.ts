import test from 'node:test'
import assert from 'node:assert/strict'
import { arena,choose,ids } from './frontier-north-fixture'
import { conserved,give,play,pick,run } from '../game/card-test-support'
import { discard } from '../game/shared'
import { view } from '../game/engine'

test('身份#597 乱武/帷幕 · 限定技依座次执行，失去体力后升级，拒绝黑锦囊，轮首取回防具',()=>{
  const g=arena(597)
  run(g,{k:'play',seat:0})
  choose(g,'skill:乱武','pass','kill','pass')
  assert.deepEqual(ids(g),['veil','pass'])
  choose(g,'veil','pass','pass')
  assert.ok(g.players.slice(1).every(p=>p.hp===3))
  assert.ok(g.players[0].flags.northKill&&g.players[0].flags.northVeil)
  assert.ok(!ids(g).includes('skill:乱武'))
  g.stack=[];g.decision=null;g.active=1
  const black=give(g,1,'南蛮入侵','hand','黑桃')
  play(g,black,1)
  assert.equal(g.players[0].hp,3)
  assert.equal(g.players[2].hp,2)
  const armor=give(g,3,'八卦阵','equip')
  discard(g,armor)
  run(g,{k:'startTurn',seat:0})
  assert.ok([armor,black].some(id=>g.players[0].hand.includes(id)))
  assert.ok(g.players[0].hand.length===3)
  conserved(g)
})

test('身份#597 完杀 · 一级仅选手牌，私下分给濒死者以外的玩家，自救后本轮不能再次查看',()=>{
  const g=arena(597)
  g.players[1].hp=1
  const secret=give(g,1,'闪'),save=give(g,1,'桃'),armor=give(g,1,'八卦阵','equip')
  const bystander=give(g,2,'桃')
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  assert.ok(!ids(g).includes('card:'+armor))
  assert.equal(view(g,3).players[1].hand,undefined)
  choose(g,'card:'+secret,'done','assign')
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:3')
  assert.ok(g.players[3].hand.includes(secret))
  pick(g,'card:'+save)
  assert.equal(g.players[1].hp,1)
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(g.players[1].alive,false)
  assert.ok(g.players[2].hand.includes(bystander))
  conserved(g)
})

test('身份#597 完杀 · 二级选装备与判定牌，余牌可弃；选零张时允许交出空集合',()=>{
  for(const all of [false,true]){
    const g=arena(597)
    g.active=3
    g.players[0].flags.northKill=true
    g.players[1].hp=1
    const armor=give(g,1,'八卦阵','equip'),delay=give(g,1,'乐不思蜀','judge'),hand=give(g,1,'闪')
    const save=give(g,2,'桃')
    run(g,{k:'damage',from:3,to:1,n:1,name:'决斗'})
    pick(g,'invoke')
    const restored=JSON.parse(JSON.stringify(g))
    if(all)choose(restored,'card:'+armor,'card:'+delay,'discard')
    else choose(restored,'done','assign')
    pick(restored,'card:'+save)
    assert.ok(restored.players[1].equip.includes(armor)&&restored.players[1].judge.includes(delay))
    assert.equal(restored.discard.includes(hand),all)
    assert.equal(restored.players[1].hp,1)
    conserved(restored)
  }
})

test('身份#597 帷幕 · 记录实际指定，由他人指定两次则下轮得不到牌',()=>{
  const g=arena(597)
  g.players[0].flags.northVeil=true
  for(const actor of [1,4]){
    g.active=actor
    g.turn={slashes:0}
    play(g,give(g,actor,'杀'),actor)
    pick(g,'seat:0')
  }
  const armor=give(g,3,'八卦阵')
  discard(g,armor)
  run(g,{k:'startTurn',seat:0})
  assert.ok(g.discard.includes(armor))
  assert.equal(g.players[0].hand.length,2)
  conserved(g)
})
