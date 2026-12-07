import assert from 'node:assert/strict'
import test from 'node:test'
import type { PublicEvent } from '../game/types'
import { beatDuration, boundPlayback, playbackItems, seatStatusChanges, tableFrames } from '../app/game-ui/table-motion'
import { table } from '../game/card-test-support'
import { view } from '../game/engine'
import type { PublicReveal } from '../game/reveals'

test('a batched attack, dodge and finish retain the exact participants of both actions', () => {
  const events: PublicEvent[] = [
    { seq: 1, type: 'card', stage: 'start', playId: 8, from: 2, to: 0, targets: [0], label: '杀' },
    { seq: 2, type: 'card', stage: 'response', playId: 8, from: 0, to: 0, targetKey: 0, label: '闪' },
    { seq: 3, type: 'status', stage: 'result', playId: 8, result: 'dodged', targetKey: 0, label: '闪避' },
    { seq: 4, type: 'status', stage: 'finish', playId: 8, label: '杀' },
  ]
  const history = new Map()
  const frames = tableFrames({}, events, history)
  assert.deepEqual(frames.map(f => [f.label, f.from, f.to]), [['杀', 2, 0], ['闪', 0, 0]])
  assert.equal(frames[0].resolutionAtEvent?.responder, null)
  assert.equal(frames[1].resolutionAtEvent?.responder, 0)
  assert.equal(history.size, 0)
})

test('only successive draws by the same player combine, with distinct skill, damage and prevention beats', () => {
  const events: PublicEvent[] = [
    { seq: 1, type: 'draw', to: 0, label: '摸牌', amount: 2 },
    { seq: 2, type: 'draw', to: 0, label: '摸牌' },
    { seq: 3, type: 'draw', to: 1, label: '摸牌' },
    { seq: 4, type: 'skill', from: 0, label: '苦肉' },
    { seq: 5, type: 'draw', to: 0, label: '摸牌' },
    { seq: 6, type: 'damage', to: 1, nature: 'fire', label: '火杀' },
    { seq: 7, type: 'damage', to: 2, nature: 'fire', chainOrigin: 1, label: '铁索连环' },
    { seq: 8, type: 'status', stage: 'result', result: 'prevented', to: 3, label: '防止伤害' },
  ]
  const frames = tableFrames({}, events, new Map())
  assert.deepEqual(frames.map(f => f.seq), [1, 3, 4, 5, 6, 7, 8])
  assert.equal(frames[0].amount, 3)
  assert.equal(events[0].amount, 2)
  assert.equal(frames[5].chainOrigin, 1)
  assert.ok(beatDuration(frames[4], 12) >= 700)
})

test('动作与公开亮牌交错时按公共顺序排队，旧记录保留各自顺序',()=>{
  const draw=(seq:number,publicOrder:number):PublicEvent=>({seq,publicOrder,type:'draw',to:0,label:'摸牌'})
  const show=(seq:number,publicOrder?:number):PublicReveal=>({seq,publicOrder,step:'show',group:1,title:'五谷丰登',cards:[]})
  const frames=tableFrames({},[draw(1,1),draw(2,3),draw(3,4),draw(4,6)],new Map())
  assert.deepEqual(frames.map(f=>[f.seq, f.amount]),[[1,undefined],[2,2],[4,undefined]])
  const ordered=playbackItems(frames,[show(1,2),show(2,5)])
  assert.deepEqual(ordered.map(x=>'frame' in x ? 'e'+x.frame.seq : 'r'+x.reveal.seq),['e1','r1','e2','r2','e4'])
  assert.deepEqual(playbackItems(frames,[show(1)]).map(x=>'frame' in x ? x.frame.seq : 'old'),['old',1,2,4])
  const burst=Array.from({length:100},(_,i)=>({reveal:show(i+1)}))
  assert.equal(boundPlayback(burst,'full'),36)
  assert.equal(burst.length,64)
  assert.equal(boundPlayback(burst,'quick'),76)
  assert.equal(burst.length,24)
  const repeated: {frame:PublicEvent}[]=Array.from({length:28},(_,i)=>({frame:draw(i+1,i+1)}))
  repeated[0]={frame:{seq:1,publicOrder:1,type:'dying',to:3,label:'濒死'}}
  boundPlayback(repeated,'quick')
  assert.equal(repeated[0].frame.type,'dying')
  assert.equal(repeated.filter(item=>item.frame.type==='draw').reduce((n,item)=>n+(item.frame.amount??1),0),27)
  assert.ok(beatDuration(draw(1,1),1,'quick')<beatDuration(draw(1,1),1,'full'))
  assert.ok(beatDuration(draw(1,1),0,'quick')>=600)
  assert.ok(beatDuration(draw(1,1),0,'full')>=beatDuration(draw(1,1),0,'quick'))
})

test('两次席位可见快照仅提示标记、数量和解除',()=>{
  const g=table()
  const p=g.players[1]
  p.flags.fogFrom=[0];p.flags.oranges=3;p.flags.stars=[g.pile[0]]
  const before=view(g,null).players
  p.flags.fogFrom=[];p.flags.oranges=2;p.flags.stars.push(g.pile[1]);p.flags.galeFrom=[0]
  const after=view(g,null).players
  const delta=seatStatusChanges(before,after)
  assert.deepEqual(Object.keys(delta),['1'])
  for(const expected of ['大雾解除','获得狂风','橘 3→2','星 1→2'])assert.ok(delta[1].includes(expected))
  assert.deepEqual(seatStatusChanges(after,after),{})
})

test('快速播放保留攻防与受击的停留，即使一次轮询收到了多人结算',()=>{
  const events:PublicEvent[]=[
    {seq:1,type:'card',stage:'start',from:0,targets:[1,2,3],label:'南蛮入侵'},
    {seq:2,type:'card',stage:'response',from:1,to:1,label:'杀'},
    {seq:3,type:'damage',from:0,to:2,label:'南蛮入侵',amount:1},
    {seq:4,type:'skill',from:2,label:'遗计'},
  ]
  for(const event of events){
    assert.ok(beatDuration(event,12,'quick')>=550)
    assert.ok(beatDuration(event,0,'quick')>=700)
    assert.ok(beatDuration(event,12,'full')>beatDuration(event,12,'quick'))
  }
})
