import test from 'node:test'
import assert from 'node:assert/strict'
import {act,createGame,getDecision} from '../engine'
import {weekly,weekOf,lessons,challengeAct,challengeResult,startChallenge,verifyWeekly} from './challenges'
import {chooseHeuristicOption} from './bot'
import {allocBatchBuffers,encodeDecisionInto} from './observation'
import {encodePracticeV3} from './observation-v3'
import {guardPracticeResponse} from './response-guard'
import {give,pick,run} from '../card-test-support'

test('统率三军练习 · 龙魂救人取消后不再循环，有原生桃仍能救人，不跨局屏蔽',()=>{
  for(const withPeach of [false,true]){
    const g=createGame(['甲','乙','丙','丁','戊','己'],20,'all','random','team3v3',0,undefined,'mobile')
    g.phase='出牌阶段';g.active=0;g.stack=[];g.decision=null;g.turns=2
    g.players.forEach(p=>Object.assign(p,{hp:4,maxHp:4}))
    Object.assign(g.players[1],{hero:'神赵云',heroId:'mobile:identity:145',hp:2,maxHp:2})
    g.players[2].hp=1
    const red=give(g,1,'杀','hand','红桃')
    const peach=withPeach?give(g,1,'桃','hand','红桃'):null
    run(g,{k:'damage',from:0,to:2,n:1})
    const root=g.decision as ReturnType<typeof getDecision>
    assert.equal(root?.seat,1)
    const logits=Float32Array.from(root!.options.map(o=>o.id==='longhun:桃'?10:o.id==='pass'?0:1))
    pick(g,guardPracticeResponse(g,'longhun:桃',logits))
    if(withPeach)pick(g,guardPracticeResponse(g,'card:'+red))
    pick(g,guardPracticeResponse(g,'cancel'))
    assert.equal(guardPracticeResponse(structuredClone(g),'longhun:桃',logits),'longhun:桃')
    const alternative=guardPracticeResponse(g,'longhun:桃',logits)
    assert.equal(alternative,peach==null?'pass':'card:'+peach)
    pick(g,alternative)
    assert.equal(g.players[2].alive,withPeach)
    assert.ok(g.players[1].hand.includes(red))
    assert.ok(!getDecision(g)?.options.some(o=>o.id==='longhun:桃'))
  }
})

const solutions:Record<string,string[]>={
  basic:['桃'],trick:['决斗','seat:1'],skill:['龙胆','seat:1'],identity:['杀','seat:1'],
  wine:['酒','杀','seat:1'],vine:['火杀','seat:1'],pierce:['青釭剑','杀','seat:1'],
  range:['青龙偃月刀','杀','seat:2'],reach:['青龙偃月刀','杀','seat:2']
}

test('all five lessons and four rotating weekly challenges use genuine legal decisions',()=>{
  const weeks=['2026-12-07','2026-12-14','2026-12-21','2026-12-28']
  for(const item of [...lessons.map(l=>({id:l.id,week:''})),...weeks.map(week=>({id:weekly(week).id,week}))]){
    const g=startChallenge(item.id),choices:string[]=[]
    for(const step of solutions[item.id]){
      const d=getDecision(g)!
      const opt=d.options.find(o=>step.startsWith('seat:')?o.id===step:o.label.includes(step))
      assert.ok(opt,item.id+' '+step+' '+JSON.stringify(d))
      choices.push(opt.id);challengeAct(g,item.id,opt.id)
    }
    assert.equal(challengeResult(g,item.id),'win',item.id)
    if(item.week){
      assert.equal(verifyWeekly(item.week,choices).actions,choices.length)
      assert.throws(()=>verifyWeekly(item.week,[...choices,'end']))
      assert.throws(()=>verifyWeekly(item.week,['forged']))
      assert.throws(()=>verifyWeekly(item.week,['end']))
    }
  }
  assert.equal(weekOf(new Date('2027-01-03T23:59:59Z')),'2026-12-28')
  assert.equal(weekOf(new Date('2027-01-04T00:00:00Z')),'2027-01-04')
})

test('practice bots finish a real identity game and neural inputs omit opposing hidden identities',()=>{
  const g=createGame(['甲','乙','丙','丁','戊'],48,'standard','random','identity')
  const buf=allocBatchBuffers(1)
  for(let i=0;i<12000&&!g.winner;i++){
    const d=getDecision(g)!
    if(i===12){
      encodeDecisionInto(g,buf,0)
      const before=[...buf.seatInts,...buf.seatFloats,...buf.globalFeats]
      const hidden=g.players.filter((p,seat)=>p.alive&&seat!==d.seat&&p.role!=='主公')
      assert.ok(hidden.length>=2)
      ;[hidden[0].role,hidden[1].role]=[hidden[1].role,hidden[0].role]
      encodeDecisionInto(g,buf,0)
      assert.deepEqual([...buf.seatInts,...buf.seatFloats,...buf.globalFeats],before)
      ;[hidden[0].role,hidden[1].role]=[hidden[1].role,hidden[0].role]
    }
    act(g,d.seat,d.id,chooseHeuristicOption(g))
  }
  assert.ok(g.winner)
})

test('observation-v3 encodes all 6 practice modes cleanly with exact tensor dimensions',()=>{
  const specs = [
    ['identity', 5, 'standard', 9, 16],
    ['military8', 8, 'all', 9, 16],
    ['kingdoms', 6, 'standard', 10, 20],
    ['duel1v1', 2, 'standard', 9, 24],
    ['team2v2', 4, 'standard', 9, 24],
    ['team3v3', 6, 'standard', 9, 24],
  ] as const
  for(const [mode, size, ruleset, siDim, sfDim] of specs){
    const names = Array.from({length:size}, (_,i)=>'席'+(i+1))
    const g = createGame(names, 77, ruleset, 'random', mode)
    let sawPlay = false
    for(let step=0; step<200 && !g.winner && g.decision; step++){
      const enc = encodePracticeV3(g)
      assert.equal(enc.seatIntDim, siDim)
      assert.equal(enc.seatFloatDim, sfDim)
      assert.equal(enc.globalFeats.length, 40)
      assert.equal(enc.seatInts.length, 8 * siDim)
      assert.equal(enc.seatFloats.length, 8 * sfDim)
      assert.equal(enc.optFloats.length, 32 * 8)
      assert.ok(enc.optionIds.length >= 1)
      if(g.phase === '出牌阶段') sawPlay = true
      act(g, g.decision.seat, g.decision.id, chooseHeuristicOption(g))
      if(sawPlay && step > 40) break
    }
    assert.ok(sawPlay || !!g.winner, mode + ' should progress cleanly')
  }
})
