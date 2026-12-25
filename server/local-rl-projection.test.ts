import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, view } from '../game/engine'
import { callLocalRL, localRLTable } from './local-rl'

test('本地策略在陷坚改写雷杀期间保持移动身份模式，旧存档仍按牌堆判定', () => {
  const names = ['甲','乙','丙','丁','戊']
  const g = createGame(names, 2501, 'all', 'random', 'identity', 0, undefined, 'mobile')
  const i = g.cards.findIndex((c, index) => index >= 108 && c.name === '雷杀')
  assert.ok(i >= 0)
  g.cards[i] = { ...g.cards[i], name:'杀' }
  const seat = g.decision!.seat
  const snapshot = JSON.stringify(g)
  assert.equal(localRLTable(g, seat).mode, 'identity')
  assert.equal(JSON.stringify(g), snapshot)
  const legacy = { ...g, poolRevision:1 as const }
  assert.equal(localRLTable(legacy, seat).mode, view(legacy, seat, false).mode)
  const standard = createGame(names, 2501, 'all', 'random', 'standard', 0, undefined, 'mobile')
  assert.equal(localRLTable(standard, standard.decision!.seat).mode, 'standard')
})

test('本地策略遇 503 暂停并保留原决策，恢复后仍能选择末项', async () => {
  const g = createGame(Array.from('甲乙丙丁戊'), 2501, 'all', 'random', 'standard', 0, undefined, 'mobile')
  const request = g.decision!
  assert.ok(request.options.length > 32)
  const seat = { provider: 'localrl', model: 'ink', endpoint: '', calls: 0, limit: 0, cipher: '' }
  const failure = await callLocalRL(seat, 'fault-menu', g, async () => new Response(
    JSON.stringify({ choice: request.options[0].id }), { status: 503 }))
  assert.equal(failure.type, 'pause')
  assert.equal(g.decision, request)
  const choice = request.options.at(-1)!.id
  const recovered = await callLocalRL(seat, 'fault-menu', g, async () => new Response(JSON.stringify({ choice })))
  assert.deepEqual(recovered, { type: 'choice', choice })
})
