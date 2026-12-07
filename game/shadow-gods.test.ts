import test from 'node:test'
import assert from 'node:assert/strict'
import {table,give,run,pick} from './card-test-support'
import {cardOptions} from './cards'
import {fireHandLimit} from './fire'
import {toggleChain} from './military'

test('神刘备 龙怒交替失血/减上限，火杀跨座传导，雷杀无次数限制且普通杀仍限次',()=>{
  const g=table();g.ruleset='shadow';const p=g.players[0];p.hero='神刘备';p.hp=p.maxHp=6
  g.players[2].flags.chained=true;g.players[3].flags.chained=true
  const red=give(g,0,'桃','hand','红桃'), ordinary=give(g,0,'杀','hand','黑桃')
  run(g,{k:'playPhase',seat:0});assert.equal(p.hp,5);assert.equal(g.turn.dragonMode,'fire')
  const opt=cardOptions(g,0).find(o=>o.id==='card:'+red)!;assert.equal(opt.next[0].name,'杀')
  pick(g,'card:'+red);pick(g,'seat:2')
  assert.equal(g.lastPlay?.name,'火杀');assert.equal(g.lastResolution?.name,'火杀')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,3);assert.ok(!g.players[2].flags.chained)
  pick(g,'end')
  g.turn={slashes:1};const trick=give(g,0,'决斗')
  run(g,{k:'playPhase',seat:0});assert.equal(p.maxHp,5);assert.equal(g.turn.dragonMode,'thunder')
  assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+ordinary))
  pick(g,'card:'+trick);pick(g,'seat:1');assert.equal(g.players[1].hp,3)
  assert.equal(g.lastPlay?.name,'雷杀');assert.equal(g.lastResolution?.name,'雷杀')
})
test('神刘备 结营始终横置、结束时指定一人、所有横置角色手牌上限加二',()=>{
  const g=table();g.ruleset='shadow';g.players[0].hero='神刘备';g.players[0].flags.chained=true
  toggleChain(g,0);assert.equal(g.players[0].flags.chained,true);assert.equal(fireHandLimit(g,0),6)
  run(g,{k:'endPhase',seat:0});pick(g,'target:1')
  assert.equal(fireHandLimit(g,1),6);assert.equal(fireHandLimit(g,2),4)
  run(g,{k:'damage',from:4,to:0,n:1,nature:'fire'});assert.equal(g.players[0].flags.chained,true);assert.equal(g.players[1].hp,3)
})
test('神陆逊 军略攻守按实际点数，摧克奇数后达八标可紧接移标群伤',()=>{
  const g=table();g.ruleset='shadow';g.players[0].hero='神陆逊';const p=g.players[0]
  run(g,{k:'damage',from:0,to:1,n:1},{k:'damage',from:2,to:0,n:2});assert.equal(p.flags.army,3)
  p.flags.army=7;run(g,{k:'playPhase',seat:0});pick(g,'crush');pick(g,'target:1');assert.equal(p.flags.army,8)
  pick(g,'mass');assert.equal(g.players[1].hp,1);assert.equal(g.players[2].hp,3);assert.equal(p.flags.army,4)
})
test('神陆逊 摧克偶数横置并弃牌；绽火依次卸装且只选一名承受火伤并传导',()=>{
  const g=table();g.ruleset='shadow';const p=g.players[0];p.hero='神陆逊';p.flags.army=2
  const card=give(g,1,'桃');const armor=give(g,1,'八卦阵','equip'), horse=give(g,2,'的卢','equip')
  g.players[2].flags.chained=true
  run(g,{k:'playPhase',seat:0});pick(g,'crush');pick(g,'target:1');pick(g,'hand')
  assert.ok(g.discard.includes(card));assert.equal(g.players[1].flags.chained,true)
  pick(g,'blaze');pick(g,'target:1');pick(g,'target:2');pick(g,'target:2')
  assert.ok(g.discard.includes(armor)&&g.discard.includes(horse));assert.ok(p.flags.blazeUsed)
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3);assert.equal(p.flags.army,2)
})
