import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { addArmor } from '../game/expansions/frontier/armor'
import { remove } from '../game/shared'
import { view } from '../game/engine'

test('身份#505 安国 · 开局授予，移动不重复，非持有者致命伤害被防止',()=>{
  const g=arena(505)
  run(g,{k:'deal'})
  assert.ok(!ids(g).includes('target:0'))
  pick(g,'target:1')
  g.players[1].hp=2
  assert.equal(fireHandLimit(g,1),4)
  run(g,{k:'damage',from:2,to:0,n:4},{k:'damage',from:1,to:0,n:1})
  assert.equal(g.players[0].hp,3)
  run(g,{k:'playPhase',seat:0})
  choose(g,'target:2','end')
  assert.equal(fireHandLimit(g,1),2)
  run(g,{k:'playPhase',seat:0})
  assert.ok(!ids(g).includes('target:1')&&!ids(g).includes('target:2'))
  conserved(g)
})
test('身份#505 安国 · 被守护角色濒死时回复至一，支付体力或上限，护甲挡体力但仍可传导',()=>{
  for(const pay of ['lose','max']){
    const g=arena(505)
    run(g,{k:'deal'})
    pick(g,'target:1')
    run(g,{k:'damage',from:3,to:1,n:5})
    assert.equal(g.players[1].hp,1)
    pick(g,pay)
    assert.equal(g.players[0].hp,1)
    assert.equal(g.players[0].maxHp,pay==='lose'?4:1)
    assert.equal(g.players[1].flags.northAnguo,undefined)
    assert.equal(g.players[1].flags.frontierArmor,1)
    assert.ok(view(g,4).players[1].statuses?.some(s=>s.label==='护甲'&&s.value===1))
    g.players[1].flags.chained=g.players[2].flags.chained=true
    run(g,{k:'damage',from:4,to:1,n:1,nature:'thunder'})
    assert.equal(g.players[1].hp,1)
    assert.equal(g.players[1].flags.frontierArmor,0)
    assert.equal(g.players[2].hp,3)
    conserved(g)
  }
})
test('身份#558 势吓 · 拼点胜则防伤害不防流失，目标回合结束后解除',()=>{
  const g=arena(558)
  const a=give(g,0,'杀'),b=give(g,1,'闪')
  g.cards[a].rank=13;g.cards[b].rank=4
  run(g,{k:'play',seat:0})
  choose(g,'skill:势吓','target:1','card:'+a,'card:'+b)
  assert.ok(!ids(g).includes('skill:势吓'))
  pick(g,'end')
  run(g,{k:'damage',from:1,to:0,n:2},{k:'loseHp',from:null,to:0,n:1})
  assert.equal(g.players[0].hp,3)
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[1].flags.northThreat,undefined)
  conserved(g)
})
test('身份#558 势吓/镇抚 · 同点未赢时随机弃一张，结束阶段可赠护甲',()=>{
  const g=arena(558)
  const a=give(g,0,'杀'),b=give(g,1,'闪'),c=give(g,0,'青釭剑','equip')
  g.cards[a].rank=g.cards[b].rank=3
  run(g,{k:'play',seat:0})
  choose(g,'skill:势吓','target:1','card:'+a,'card:'+b,'end')
  assert.ok(g.discard.includes(c))
  run(g,{k:'endPhase',seat:0})
  assert.ok(!ids(g).includes('target:0'))
  pick(g,'target:3')
  assert.equal(g.players[3].flags.frontierArmor,1)
  run(g,{k:'loseHp',from:null,to:3,n:1})
  assert.equal(g.players[3].hp,3)
  assert.equal(g.players[3].flags.frontierArmor,1)
  conserved(g)
})
test('身份#573 义烈 · 仅无烈时防止一次，保护对象伤害他人回血，结束流失清标记',()=>{
  const g=arena(573)
  run(g,{k:'deal'})
  pick(g,'target:1')
  g.players[0].hp=3
  const held=g.players[0].hand.length
  run(g,{k:'damage',from:3,to:1,n:2},{k:'damage',from:2,to:1,n:1})
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[0].flags.northLie,2)
  run(g,{k:'damage',from:1,to:4,n:1})
  assert.equal(g.players[0].hp,4)
  run(g,{k:'endPhase',seat:0})
  assert.equal(g.players[0].hand.length,held+1)
  assert.equal(g.players[0].hp,2)
  assert.equal(g.players[0].flags.northLie,undefined)
  conserved(g)
})
test('身份#588 蹒襄/臣节 · 同一对象两种选项交替，受益方不同，目标死亡时清空三区再摸四',()=>{
  const g=arena(588)
  const a=give(g,0,'杀'),b=give(g,0,'青釭剑','equip'),c=give(g,0,'闪电','judge')
  run(g,{k:'damage',from:1,to:2,n:1})
  pick(g,'less')
  assert.equal(g.players[1].hand.length,2)
  assert.equal(g.players[2].hp,4)
  run(g,{k:'damage',from:1,to:2,n:1})
  assert.ok(!ids(g).includes('less'))
  pick(g,'more')
  assert.equal(g.players[2].hand.length,3)
  assert.equal(g.players[2].hp,2)
  for(const p of g.players)for(const card of p.hand)g.cards[card].name='杀'
  run(g,{k:'loseHp',from:null,to:2,n:2})
  assert.equal(g.players[2].alive,false)
  assert.ok([a,b,c].every(i=>g.discard.includes(i)))
  assert.equal(g.players[0].hand.length,4)
  conserved(g)
})
