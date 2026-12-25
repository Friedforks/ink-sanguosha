import test from 'node:test'
import assert from 'node:assert/strict'
import { handleTable, type Store } from '../server/table'
import type { Data, Room } from '../server/room'
import { inverseProvider, inverseModel, supportsInverse } from '../lib/inverse-model'
import { matchedLobby } from '../backend/match-lobby'
import { chooseInverse, chooseInverseWith, inverseModelRun } from '../server/inverse'
import { createGame, getDecision } from '../game/engine'
import { inverseChoice } from '../backend/browser/practice-inverse'

const spec = {mode:'military8', size:8, ruleset:'all', draftMode:'random'}
const bot = {kind:'model', provider:inverseProvider, index:1}

async function setup(fields:Data={},initial?:Room) {
  let saved = '', rev = 0, conflict = false, requests = 0, now = 123456
  const read = ():Room => JSON.parse(saved)
  const db: Store = {
    async insert(room){saved = JSON.stringify(room); return true},
    async load(){return {room:read(),rev}},
    async save(room,expected) {
      if(conflict){conflict = false; return false}
      assert.equal(expected, rev++)
      saved = JSON.stringify(room)
      return true
    }
  }
  const run = (op:string, fields:Data={}, uid=initial?.host??'host') => handleTable(db,uid,
    {op,code:saved?read().code:undefined,...fields}, {
      master:'',clock:()=>now++,
      request:async()=>{requests++;throw Error('Unexpected network request')}
    })
  if(initial)saved=JSON.stringify(initial)
  else await run('create',{...spec,...fields})
  return {read, run, conflict:()=>{conflict=true}, requests:()=>requests}
}

test('V16 accepts valid tables including free draft, while dual command stays human only',async()=>{
  for (const fields of [
    {mode:'standard',size:5},{mode:'identity',size:6,draftMode:'free'},
    {mode:'military8',draftMode:'free'},{mode:'military8',ruleset:'standard'},
    {mode:'kingdoms',size:4},{mode:'duel1v1',size:2},{mode:'team2v2',size:4},
    {mode:'team3v3',size:6},
  ]) {
    const {run,read,requests}=await setup(fields)
    assert.ok(supportsInverse(read()))
    await run('seat',bot)
    await run('fillModels',{index:1})
    const lobby=read()
    assert.ok(lobby.seats.every(s=>s.ai?.provider===inverseProvider&&!s.ai.cipher&&!s.ai.endpoint))
    await run('start')
    const game=read().game!, d=getDecision(game)!
    const expected=chooseInverse(game)
    const after=await run('tick',{visible:true})
    assert.equal(after.paused,null)
    assert.notEqual(read().game?.decision?.id,d.id)
    if(d.options.length>1)assert.deepEqual(read().inverseState?.[d.seat],JSON.parse(JSON.stringify(expected.state)))
    const restored=await run('state',{viewAs:'all'})
    assert.doesNotMatch(JSON.stringify(restored),/"inverseState"|"cipher"|"observer"|"adjust"/)
    if(fields.mode==='kingdoms')assert.ok(restored.seats.every(s=>s.calls===undefined))
    assert.equal(requests(),0)
    await run('close')
    assert.equal(read().inverseState,undefined)
  }
  const {run,read}=await setup({mode:'team3v3',size:6,dualCommand:true})
  assert.equal(supportsInverse(read()),false)
  await assert.rejects(run('seat',bot),/真人/)
  assert.ok(read().seats.every(s=>s.kind==='empty'))
})

test('V16 preserves human seats and requires no credentials',async()=>{
  const {run,read,requests}=await setup()
  await run('seat',{index:0,kind:'human'})
  await run('seat',{...bot,key:'unused',endpoint:'https://example.invalid',model:'fake'})
  assert.equal(read().seats[1].ai?.cipher,'')
  assert.equal(read().seats[1].ai?.endpoint,'')
  await run('join',{name:'guest'},'other')
  await assert.rejects(run('fillModels',{index:1},'other'),/自己/)
  await assert.rejects(run('seat',{...bot,index:0}),/空席/)
  await run('fillModels',{index:1})
  await run('seat',{kind:'empty',index:4})
  const filled=await run('seat',{...bot,index:4})
  assert.equal(filled.seats[0].kind,'human')
  assert.ok(!('modelRun' in filled.seats[0]))
  assert.ok(filled.seats.slice(1).every(s=>s.modelRun===inverseModelRun))
  assert.equal(new Set(filled.seats.map(s=>s.name)).size,8)
  assert.ok(filled.seats.slice(1).every(s=>s.model===inverseModel&&!s.needsKey))
  await run('start')
  await assert.rejects(run('revoke',{index:1}),/准备阶段/)
  const state=await run('tick',{visible:true, viewAs:'all'})
  assert.ok(state.seats.slice(1).every(s=>s.calls===undefined))
  assert.doesNotMatch(JSON.stringify(state),/"inverseState"|"cipher"/)
  await run('close')
  assert.equal(read().inverseState,undefined)
  assert.equal(requests(),0)
})

test('rooms, matchmaking, legacy bots, trustees and browser practice execute the promoted V16 decision',async()=>{
  assert.equal(inverseModelRun,'ink-v16-frontier-20261224.1')
  for(const kind of ['room','matched','legacy','trustee'] as const){
    const members=Array.from({length:5},(_,i)=>({
      uid:String(i+1).repeat(64),handle:'p'+i,bot:i===3||i===1&&kind!=='trustee',
    }))
    const {room}=await matchedLobby({members,mode:'identity',code:'VTEST2'})
    // Another provider can use the same display name. It has no V16 run.
    room.seats[3].ai!.provider='localrl'
    if(kind!=='room')room.platformMatchId='match-test'
    if(kind==='trustee')room.seats[1].trustee=true
    if(kind==='legacy')room.seats[1].ai!.provider='matchbot'
    room.ruleset='all'
    room.game=createGame(members.map(m=>m.handle),9372,'all','random','identity',0,undefined,'mobile')
    room.phase='playing'
    room.watch=123456
    const d=getDecision(room.game)!
    assert.equal(d.seat,1)
    assert.equal(chooseInverseWith(room.game,undefined,undefined).id,'hero:界董卓')
    const live=chooseInverse(room.game)
    assert.equal(live.id,'hero:界孙策')
    assert.equal(inverseChoice(room.game),live.id)
    const {run,read,requests}=await setup({},room)
    await run('join',{name:'spectator'},'viewer')
    for(const uid of [room.host,'viewer']){
      const result=await run('state',{viewAs:'all'},uid)
      for(const seat of result.seats){
        const published=seat.index===1&&(kind==='room'||kind==='matched')
        assert.equal('modelRun' in seat,published)
        if(published)assert.equal(seat.modelRun,inverseModelRun)
      }
      assert.doesNotMatch(JSON.stringify(result),/"inverseState"|"weights"|"observer"|"adjust"/)
    }
    await run('tick',{visible:true})
    const saved=read()
    assert.equal(saved.game?.players[1].hero,'界孙策',kind)
    assert.deepEqual(saved.inverseState?.[1],live.state)
    assert.ok(saved.seats.every(s=>!('modelRun' in s)&&(!s.ai||!('modelRun' in s.ai))))
    assert.equal(requests(),0)
  }
})

test('V16 handles new and legacy match seats and trustees without granting control to observers',async()=>{
  for(const kind of ['bot','legacy','trustee']){
    const members=Array.from({length:6},(_,i)=>({
      uid:String(i+1).repeat(64),handle:'p'+i,bot:i===4&&kind!=='trustee',
    }))
    const {room}=await matchedLobby({members,mode:'team3v3',code:'RTEST2'})
    room.platformMatchId='match-test'
    const seat=room.seats[4]
    if(kind==='trustee')seat.trustee=true
    else {
      assert.equal(seat.ai?.provider,inverseProvider)
      assert.equal(seat.ai?.model,inverseModel)
      assert.equal(seat.ai?.cipher,'')
      if(kind==='legacy')Object.assign(seat.ai!,{provider:'matchbot',model:'内置策略',cipher:'builtin'})
    }
    const {run,read,requests,conflict}=await setup({},room)
    await run('start')
    const g=read().game!,d=getDecision(g)!
    assert.equal(d.seat,4)
    assert.ok(d.options.length>1)
    await assert.rejects(run('act',{decisionId:d.id,optionId:d.options[0].id}))
    if(kind==='trustee')await assert.rejects(run('act',{decisionId:d.id,optionId:d.options[0].id},members[4].uid),/托管/)
    await run('tick',{visible:false})
    assert.equal(read().game?.decision?.id,d.id)
    assert.equal(read().inverseState,undefined)
    const expected=chooseInverse(g)
    conflict()
    await run('tick',{visible:true})
    const saved=read()
    assert.deepEqual(saved.inverseState?.[4],JSON.parse(JSON.stringify(expected.state)))
    assert.notEqual(saved.game?.decision?.id,d.id)
    const after=await run('state',{viewAs:'all'},members[1].uid)
    assert.doesNotMatch(JSON.stringify(after),/"inverseState"|"cipher"|"observer"|"adjust"/)
    assert.equal(after.seats[4].calls,undefined)
    assert.equal(after.game?.players[4].hand,undefined)
    assert.deepEqual(read().inverseState,saved.inverseState)
    assert.equal(requests(),0)
  }
})

test('V16 survives reloads and a lost write, finishes a full table and resets for rematch',async()=>{
  const {run,read,requests,conflict}=await setup({agentVision:'omniscient'})
  await run('seat',bot)
  await run('fillModels',{index:1})
  let current=await run('start')
  assert.equal(current.phase,'playing')
  conflict()
  current=await run('tick',{visible:true})
  assert.equal(read().seats.reduce((n,s)=>n+s.ai!.calls,0),1)
  let peak=0
  for(let i=0;i<4000 && current.phase==='playing';i++){
    const states=read().inverseState??{}
    peak=Math.max(peak,Object.keys(states).length)
    for(const [seat,state] of Object.entries(states))assert.equal(state.seat,Number(seat))
    assert.ok(current.modelPending)
    assert.equal(current.paused,null)
    assert.doesNotMatch(JSON.stringify(current),/"inverseState"|"cipher"/)
    current=await run('tick',{visible:true})
  }
  assert.equal(peak,8)
  assert.equal(current.phase,'ended')
  assert.ok(current.game?.winner)
  assert.equal(read().inverseState,undefined)
  const lobby=await run('rematch',{matchNumber:1})
  assert.ok(lobby.seats.every(s=>s.provider===inverseProvider&&!s.needsKey))
  await run('start',{matchNumber:2})
  assert.ok(read().seats.every(s=>s.ai?.calls===0))
  assert.equal(read().inverseState,undefined)
  await run('tick',{matchNumber:2})
  await run('close',{matchNumber:2})
  assert.equal(read().inverseState,undefined)
  assert.equal(requests(),0)
})
