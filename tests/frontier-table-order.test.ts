import assert from 'node:assert/strict'
import test from 'node:test'
import { nextSeat, order, seatAt, swapSeats } from '../game/shared'
import { view } from '../game/engine'
import { canSlash, distance } from '../game/cards'
import { give, play, run } from '../game/card-test-support'
import { encodePracticeV3 } from '../game/practice/observation-v3'
import { seatDistances } from '../app/game-ui/hooks/use-seat-distances'
import { board, reload } from './mobile-identity-fixture'
import { parseReplay } from '../lib/replay'
import { makeRoom } from '../server/room'
import { d1Store } from '../server/table'
import { readReplayPage } from '../server/replay'
import { sqliteFixture } from './sqlite-fixture'

test('换座同步牌桌距离、实体手牌、目标列表和模型相对座次',()=>{
  const g=board(174),id=give(g,1,'杀')
  const old=g.players.map(p=>[p.role,p.name,p.heroId,p.hand.slice()])
  assert.equal(canSlash(g,1,3),false)
  play(g,id,1)
  const before=encodePracticeV3(g)
  assert.ok(swapSeats(g,2,3))
  assert.deepEqual(g.players.map(p=>[p.role,p.name,p.heroId,p.hand]),old)
  assert.deepEqual(order(g,1),[1,3,2,4,0])
  assert.equal(nextSeat(g,1),3)
  assert.equal(seatAt(g,2,-1),3)
  const h=reload(g);h.stack=[];h.decision=null
  assert.equal(distance(h,1,3),1);assert.ok(canSlash(h,1,3))
  assert.equal(distance(h,1,2),2);assert.ok(!canSlash(h,1,2))
  play(h,id,1)
  const after=encodePracticeV3(h)
  assert.equal(after.seatInts[after.seatIntDim],before.seatInts[2*before.seatIntDim])
  assert.ok(after.optionIds.includes('seat:3'));assert.ok(!after.optionIds.includes('seat:2'))
  const face=view(h,1)
  assert.deepEqual(face.tableOrder,[0,1,3,2,4])
  assert.ok(!face.players[3].hand)
  const dist=seatDistances(face.players,1,'杀',face.tableOrder)
  assert.equal(dist[3].distance,1);assert.equal(dist[2].distance,2)
  face.tableOrder?.reverse()
  assert.equal(nextSeat(h,1),3)
  assert.ok(swapSeats(h,2,3));assert.equal(h.tableOrder,undefined)
})
test('换座影响后续回合，排除阵亡者，轮空时按新顺序找下一人',()=>{
  const g=board(174)
  assert.equal(swapSeats(g,2,2),false);assert.equal(swapSeats(g,-1,2),false)
  swapSeats(g,2,3)
  g.players[3].alive=false
  assert.equal(swapSeats(g,3,1),false)
  assert.deepEqual(order(g,3),[2,4,0,1])
  assert.equal(distance(g,1,2),1)
  swapSeats(g,2,4)
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.active,4)
})
test('换座回放可保存和导入，拒绝重复或越界席位',async()=>{
  const g=board(174),{sqlite,database}=sqliteFixture(),store=d1Store(database)
  try{
    const r=makeRoom('REPLAY','member-0',{size:5,mode:'identity'},10)
    r.seats=g.players.map(({name},i)=>({kind:'human',owner:'member-'+i,name}))
    r.members=Object.fromEntries(r.seats.map((s,i)=>['member-'+i,s?.name??'']))
    await store.insert(r,10)
    const base=(await store.load(r.code,10))!
    swapSeats(g,2,3)
    base.room.game=g;base.room.phase='playing';base.room.replayFromStart=true
    assert.ok(await store.save(base.room,base.rev,20))
    const page=await readReplayPage(database,store,'member-0',{code:r.code,scope:'public'},30)
    const replay=parseReplay({format:'ink-sanguosha-replay',version:1,meta:page.meta,frames:page.frames})
    const frame=replay.frames[0]
    assert.deepEqual(frame.tableOrder,[0,1,3,2,4])
    assert.ok(frame.players.every(p=>!p.hand))
    for(const bad of [[1,0,2,3,3],[0,1,2,4],[0,1,2,3,5]]){
      frame.tableOrder=bad
      assert.throws(()=>parseReplay(replay),/座次/)
    }
  }finally{sqlite.close()}
})
