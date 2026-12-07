import assert from 'node:assert/strict'
import test from 'node:test'
import { give,pick,run,table } from '../card-test-support'
import { fireHandLimit } from '../fire'
import { skill } from '../shared'
import { mountGodOptions,mountGodPrepare } from './mountain-gods'

test('2011山神赵云：龙魂按现有体力付同花色牌，火杀实际传导，绝境在摸牌阶段加摸并提高上限',()=>{
  const g=table();delete g.godZhaoyunVersion;g.ruleset='expansion'
  Object.assign(g.players[0],{hero:'神赵云',hp:2,maxHp:2})
  g.players[1].flags.chained=true;g.players[2].flags.chained=true
  const a=give(g,0,'闪','hand','方块'),b=give(g,0,'闪','hand','方块')
  const call=mountGodOptions(g,0).find(o=>o.id==='longhun:杀')
  assert.ok(call);run(g,...call.next);pick(g,'card:'+a)
  assert.ok(!g.decision?.options.some(o=>o.id==='seat:1'))
  pick(g,'card:'+b);pick(g,'seat:1')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3)
  g.players[0].hp=1
  run(g,{k:'drawPhase',seat:0});assert.equal(g.players[0].hand.length,3)
  assert.equal(fireHandLimit(g,0),3)
})
test('2011龙魂响应：濒死时一张红桃可当桃；对应花色不足时无决策',()=>{
  const g=table();delete g.godZhaoyunVersion;g.ruleset='expansion';Object.assign(g.players[0],{hero:'神赵云',hp:1,maxHp:2})
  const heart=give(g,0,'杀','hand','红桃')
  run(g,{k:'damage',from:null,to:0,n:1})
  pick(g,'longhun:桃');pick(g,'card:'+heart);assert.equal(g.players[0].hp,1)
  run(g,{k:'response',seat:0,name:'无懈可击',success:[],failure:[]});assert.equal(g.decision,null)
})
test('神司马懿忍戒区分伤害与失去体力、拜印四忍觉醒、极略扣忍、连破只给一个额外回合',()=>{
  const g=table();g.ruleset='expansion';Object.assign(g.players[0],{hero:'神司马懿',hp:7,maxHp:8})
  run(g,{k:'damage',from:2,to:0,n:3},{k:'loseHp',to:0,n:1});assert.equal(g.players[0].flags.endurance,3)
  for(let i=0;i<4;i++)give(g,0,'闪')
  run(g,{k:'discardPhase',seat:0});pick(g,g.decision!.options[0].id);assert.equal(g.players[0].flags.endurance,4)
  mountGodPrepare(g,0);assert.equal(g.players[0].maxHp,7);assert.ok(skill(g,0,'极略'))
  const opt=mountGodOptions(g,0).find(o=>o.id==='skill:极略');assert.ok(opt);run(g,...opt.next)
  assert.ok(skill(g,0,'完杀'));assert.equal(g.players[0].flags.endurance,3)
  run(g,{k:'damage',from:0,to:1,n:5},{k:'damage',from:0,to:3,n:5})
  assert.deepEqual(g.turn.consecutive,[0])
  run(g,{k:'nextTurn',seat:0});pick(g,'invoke');assert.equal(g.active,0);assert.equal(g.turn.returnTo,2)
})
