import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, run } from '../game/card-test-support'
import { board, card } from './mobile-identity-fixture'
import { makeRoom, project, syncTimer, type Room } from '../server/room'
import { handleTable, type Store } from '../server/table'

function fixture(used:number,model=false){
  const g=board(58)
  const attack=give(g,1,'杀')
  g.turn.eastKuangcai=used
  run(g,{k:'play',seat:1})
  const r=makeRoom('RAPIDA','u0',{size:5},1000)
  r.game=g;r.phase='playing'
  r.seats=g.players.map((p,i)=>{
    const owner='u'+i
    r.members[owner]=p.name
    return model&&i===1?{kind:'model',owner,name:p.name,ai:{provider:'localrl',endpoint:'',model:'test',cipher:'fixture',calls:0,limit:10}}:{kind:'human',owner,name:p.name}
  })
  syncTimer(r,1000)
  return {g,r,attack}
}
function backing(initial:Room){
  let room=structuredClone(initial),rev=0
  const db: Store={
    async load(){return {room:structuredClone(room),rev}},
    async insert(){return false},
    async save(next,version){
      if(rev!==version)return false
      room=structuredClone(next);rev++;return true
    }
  }
  return {db,read:()=>room}
}
test('狂才计时 · 同一张牌的选牌与选目标共享绝对期限，重连不续时',()=>{
  for(let n=0;n<5;n++){
    const {r,g,attack}=fixture(n)
    assert.equal(r.timer?.expires,6000-n*1000)
    pick(g,card(attack));syncTimer(r,1400)
    assert.equal(r.timer?.expires,6000-n*1000)
    const next=structuredClone(r)
    assert.equal(syncTimer(next,1500),false)
    assert.equal(project(next,'u1',undefined,1500).decisionDeadline,6000-n*1000)
    assert.equal(next.timer?.expires,6000-n*1000)
  }
})
test('狂才计时 · 需要闪时独立五秒，其他人的响应仍有普通时限',()=>{
  const {r,g}=fixture(4)
  g.decision=null;g.stack=[]
  give(g,1,'闪');run(g,{k:'slash',from:2,to:1,name:'杀'});syncTimer(r,2000)
  assert.equal(r.timer?.expires,7000)
  g.decision=null;g.stack=[]
  give(g,2,'闪');run(g,{k:'slash',from:1,to:2,name:'杀'});syncTimer(r,3000)
  assert.equal(r.timer?.expires,48000)
})
test('狂才计时 · 真人迟到失效，伪造旧选择不能结算',async()=>{
  const {r,g,attack}=fixture(4)
  const {db,read}=backing(r)
  await assert.rejects(handleTable(db,'u1',{op:'act',code:r.code,decisionId:g.decision!.id,choice:card(attack)},{master:'fixture',clock:()=>2000}),/已超时/)
  assert.ok(read().game?.players[1].hand.includes(attack))
  assert.notEqual(read().game?.decision?.id,g.decision?.id)
})
test('狂才计时 · 模型租约不延长期限，迟到的模型选择不能抢回回合',async()=>{
  const {r,g,attack}=fixture(4,true)
  const {db,read}=backing(r)
  let at=1600
  await handleTable(db,'u0',{op:'tick',code:r.code},{master:'fixture',clock:()=>at,localRLRequest:async(_url,init)=>{
    assert.equal(read().lease?.deadline,2000)
    assert.equal(read().lease?.until,2000)
    assert.ok(init?.signal)
    at=2050
    return Response.json({choice:card(attack)})
  }})
  assert.equal(at,2050)
  assert.equal(read().lease,null)
  assert.notEqual(read().game?.decision?.id,g.decision?.id)
  assert.ok(read().game?.players[1].hand.includes(attack))
  assert.match(read().notice,/狂才/)
})
