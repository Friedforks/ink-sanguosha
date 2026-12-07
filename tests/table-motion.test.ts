import assert from 'node:assert/strict'
import test from 'node:test'
import type { PublicEvent } from '../game/types'
import { beatDuration, tableFrames } from '../app/game-ui/table-motion'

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
