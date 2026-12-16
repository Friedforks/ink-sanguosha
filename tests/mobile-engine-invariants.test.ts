import assert from 'node:assert/strict'
import test from 'node:test'
import { cardOptions } from '../game/cards'
import { act, getDecision } from '../game/engine'
import { conserved, give, pick, play, run, table } from '../game/card-test-support'
import type { Game } from '../game/types'

// These regressions exercise mechanisms the two mobile generals will reuse:
// persisted decisions (reconnect), one-shot response decisions, and recasting.
// They intentionally use already-implemented generals only.

function roundtrip(g: Game): Game {
  return JSON.parse(JSON.stringify(g)) as Game
}

test('重连恢复遗计中途决定用原编号继续，结算后重复提交旧编号被拒绝且只摸两张', () => {
  const g = table()
  g.players[1].hero = '郭嘉'
  run(g, { k: 'damage', from: 0, to: 1, n: 1, name: '测试' })

  const decision = getDecision(g)!
  assert.equal(decision.seat, 1)
  assert.deepEqual(decision.options.map(option => option.id), ['invoke', 'pass'])

  const restored = roundtrip(g)
  assert.deepEqual(getDecision(restored), decision)

  // The persisted decision id stays valid across reconnects.
  pick(restored, 'invoke')
  assert.equal(restored.players[1].hand.length, 2)
  assert.equal(restored.decision?.seat, 1)
  assert.match(restored.decision!.prompt, /遗计/)

  // Once that decision is consumed, the old id is stale and must not repeat the draw.
  assert.throws(() => act(restored, 1, decision.id, 'invoke'), /选择已过期或未轮到该座位/)
  assert.equal(restored.players[1].hand.length, 2)

  pick(restored, 'keep')
  assert.equal(restored.players[1].hand.length, 2)
  conserved(restored)
})

test('重连恢复出杀响应后只消耗一张闪，旧响应编号不能再提交一次', () => {
  const g = table()
  g.players[0].hero = '关羽'
  const slash = give(g, 0, '杀')
  const dodge = give(g, 1, '闪')
  play(g, slash, 0)
  pick(g, 'seat:1')

  const decision = getDecision(g)!
  assert.equal(decision.seat, 1)
  assert.match(decision.prompt, /闪/)

  const restored = roundtrip(g)
  assert.deepEqual(getDecision(restored), decision)

  pick(restored, 'card:' + dodge)
  assert.equal(restored.players[1].hp, 4)
  assert.ok(restored.discard.includes(slash))
  assert.ok(restored.discard.includes(dodge))

  assert.throws(() => act(restored, 1, decision.id, 'pass'), /选择已过期或未轮到该座位/)
  assert.equal(restored.players[1].hp, 4)
  conserved(restored)
})

test('重铸一张梅花杀不计入出杀次数，随后正常出杀才计一次', () => {
  const g = table()
  g.ruleset = 'all'
  g.players[0].hero = '庞统'
  const clubSlash = give(g, 0, '杀', 'hand', '梅花')

  const recast = cardOptions(g, 0).find(option => option.id === 'recast:' + clubSlash)
  assert.ok(recast, 'expected 连环 recast option')
  run(g, ...recast.next)

  // Recasting is a discard-and-draw action, not using or responding with 杀.
  assert.equal(g.turn.slashes, 0)
  assert.ok(!g.turn.usedSlashDuringPlay)
  assert.ok(g.discard.includes(clubSlash))
  assert.equal(g.players[0].hand.length, 1)
  assert.ok(g.events?.some(event => event.type === 'skill' && event.label === '连环'))
  assert.ok(g.events?.some(event => event.type === 'draw' && event.to === 0))
  assert.ok(!g.events?.some(event => event.type === 'card' && event.label === '杀'))

  const secondSlash = give(g, 0, '杀')
  play(g, secondSlash, 0)
  pick(g, 'seat:1')
  assert.equal(g.turn.slashes, 1)
  assert.ok(g.turn.usedSlashDuringPlay)
  conserved(g)
})
