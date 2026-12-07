import assert from 'node:assert/strict'
import test from 'node:test'
import { boardFixture } from './board-fixture'
import { handleTable } from '../server/table'
import { TableError } from '../server/models'
import type { Data } from '../server/room'

function session() {
  let now = 100000
  const fx = boardFixture(now)
  const op = (uid: string, data: Data) =>
    handleTable(
      fx.store,
      uid,
      { code: 'BOARDX', ...data },
      { clock: () => now, master: '' },
    )
  const gift = (id: string, uid = 'seat0', fields: Data = {}) =>
    op(uid, {
      op: 'emote',
      to: 1,
      from: 7,
      kind: 'egg',
      sentAt: now,
      clientId: id,
      ...fields,
    })
  return {
    fx,
    op,
    gift,
    step: (ms: number) => {
      now += ms
    },
  }
}
const code = (status: number) => (e: unknown) =>
  e instanceof TableError && e.status === status

test('联机投表情根据真人座位归因，竞争重发只投一次，公开记忆不改游戏时钟／牌局／聊天', async () => {
  const { fx, gift, op } = session()
  const before = structuredClone(fx.read()),
    d = before.game!.decision
  const replies = await Promise.all([gift('token-0001'), gift('token-0001')])
  for (const response of replies)
    assert.deepEqual(response.emotes, [
      { seq: 1, at: 100000, from: 0, to: 1, kind: 'egg' },
    ])
  const saved = fx.read()
  assert.equal(fx.revision(), 1)
  assert.deepEqual(saved.timer, before.timer)
  assert.deepEqual(saved.lease, before.lease)
  assert.deepEqual(saved.game!.decision, d)
  assert.deepEqual(saved.game!.log, before.game!.log)
  assert.deepEqual(saved.chat, before.chat)
  assert.deepEqual(saved.chatJobs, before.chatJobs)
  assert.deepEqual(saved.seats, before.seats)
  assert.deepEqual(saved.game!.memory!.rows.at(-1), [
    -1,
    'log',
    '1号向2号丢了一个臭鸡蛋。',
  ])
  const watcher = await op('observer', { op: 'state' })
  assert.deepEqual(watcher.emotes, replies[0].emotes)
  assert.equal(watcher.game!.players[1].flipped, true)
  assert.deepEqual(
    watcher.game!.players[1].equip.map((c) => c.name),
    ['诸葛连弩', '八卦阵'],
  )
  assert.deepEqual(
    watcher.game!.players[1].judge.map((c) => c.name),
    ['乐不思蜀', '闪电'],
  )
  assert.ok(
    !JSON.stringify(watcher.emotes).includes('seat0') &&
      !('emoteFeed' in watcher),
  )
})

test('表情禁止伪造来源、旁观、空席、自投、未知种类与过期请求；同人和全桌限流', async () => {
  const { gift, step, fx, op } = session()
  await assert.rejects(gift('token-0001', 'observer'), code(403))
  await assert.rejects(gift('token-0001', 'intruder'), code(403))
  for (const fields of [
    { to: 0 },
    { to: -1 },
    { to: 8 },
    { to: 1.5 },
    { kind: 'constructor' },
    { kind: 'x' },
    { clientId: 'x' },
  ]) {
    await assert.rejects(gift('token-0001', 'seat0', fields), code(400))
  }
  const restore = fx.read().seats[5]
  fx.read().seats[5] = { kind: 'empty', name: '', owner: '' }
  await assert.rejects(gift('token-0001', 'seat0', { to: 5 }), code(400))
  fx.read().seats[5] = restore
  await assert.rejects(gift('token-0001', 'seat0', { sentAt: 0 }), code(409))
  await gift('token-0001')
  await assert.rejects(gift('token-0002'), code(429))
  for (let i = 1; i <= 5; i++)
    await gift('token-' + i + '000', 'seat' + i, { to: 0, kind: 'flower' })
  await assert.rejects(gift('token-6000', 'seat6', { to: 0 }), code(429))
  step(3000)
  const res = await gift('token-0002', 'seat0', { kind: 'bomb' })
  assert.equal(res.emotes.at(-1)?.seq, 7)
  step(7000)
  assert.deepEqual((await op('observer', { op: 'state' })).emotes, [])
  assert.equal((await gift('token-0001')).emotes.length, 0)
})
