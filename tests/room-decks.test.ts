import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../game/engine'
import { roleCounts } from '../game/room-rules'
import { change, makeRoom, project, type Room } from '../server/room'
import { modelTable } from '../server/model-context'

function seatTable(room:Room) {
  room.seats=room.seats.map((_,i)=>({kind:'human',name:'玩家'+i,owner:i===0?'host':'guest'+i}))
}

test('创建、开始与重连使用同一种身份玩法，选将包独立于108/160张牌堆',async()=>{
  for(const size of [5,6,7,8])for(const mode of [undefined,'identity','standard'] as const){
    const room=makeRoom('ABCDEF','host',{size,mode,ruleset:'fame2011'},0)
    const expected=mode??'identity',count=expected==='standard'?108:160
    assert.equal(project(room,'host',null).mode,expected)
    seatTable(room)
    await change(room,'host',{op:'start'},'',1)
    const reconnect:Room=JSON.parse(JSON.stringify(room)),state=project(reconnect,'host',null)
    assert.equal(state.mode,expected)
    assert.equal(state.game?.mode,expected)
    assert.equal(state.game?.ruleset,'fame2011')
    assert.deepEqual(state.roleCounts,roleCounts(size))
    assert.equal(reconnect.game?.cards.length,count)
    assert.equal(reconnect.game?.cards.some(c=>c.name==='白银狮子'),count===160)
  }
  for(const size of [4,9])for(const mode of ['identity','standard'])
    assert.throws(()=>makeRoom('ABCDEF','host',{size,mode},0))
})

test('已存的旧大厅即使显式写过 identity，升级后仍按108张牌开局',async()=>{
  for(const oldMode of [undefined,'identity'] as const){
    const room=makeRoom('OLDABC','host',{size:5},0)
    delete room.identityDeck
    room.mode=oldMode
    seatTable(room)
    const restored:Room=JSON.parse(JSON.stringify(room))
    assert.equal(project(restored,'host',null).mode,'standard')
    await change(restored,'host',{op:'start'},'',1)
    assert.equal(restored.game?.mode,'standard')
    assert.equal(restored.game?.cards.length,108)
    assert.equal(project(restored,'host',null).game?.mode,'standard')
  }
})

test('重载旧进行中及已结算房间时按实体牌堆识别玩法，保留原始牌序、决策栈和存档字段',()=>{
  for(const phase of ['playing','ended'] as const)for(const oldMode of [undefined,'identity'] as const){
    const room=makeRoom('OLDABC','host',{size:5},0)
    delete room.identityDeck
    room.phase=phase;room.mode=oldMode
    const g=createGame(['甲','乙','丙','丁','戊'],182,'sp','random','standard')
    g.mode=oldMode
    room.game=g
    const restored:Room=JSON.parse(JSON.stringify(room)),before=JSON.stringify(restored.game)
    assert.equal(project(restored,'host',null).game?.mode,'standard')
    assert.equal(project(restored,'host',null).mode,'standard')
    assert.equal(modelTable(restored.game!,0,false).mode,'standard')
    assert.equal(JSON.stringify(restored.game),before)
  }
})
