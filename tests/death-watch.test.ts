import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { give, table } from '../game/card-test-support'
import { createGame } from '../game/engine'
import { ask, opt } from '../game/shared'
import { readReplayPage } from '../server/replay'
import { endIfWon, makeRoom, type Data, type Room } from '../server/room'
import { d1Store, handleTable } from '../server/table'
import { sqliteFixture } from './sqlite-fixture'

const names = ['南山', '东川', '北海', '群星', '西岭']
const clock = () => 2000

async function match(t: TestContext, kingdoms = false) {
  const { sqlite, database } = sqliteFixture()
  t.after(() => sqlite.close())
  const store = d1Store(database)
  const room = makeRoom('DEATHX', 'host', { size: 5, mode: kingdoms ? 'kingdoms' : 'standard' }, clock())
  room.members = { host: '房主', spectator: '观众', provider: '模型提供者' }
  room.seats = names.map((name, i) => {
    if (i === 3) return { name, kind: 'model', owner: 'provider', ai: {
      provider: 'deepseek', model: 'test', endpoint: 'https://unused.invalid', cipher: 'test', calls: 0, limit: 4,
      keepForRematch: true,
    } }
    const owner = 'member-' + i
    room.members[owner] = name
    return { name, owner, kind: 'human' }
  })
  await store.insert(room, clock())
  async function edit(update: (value: Room) => void) {
    const item = await store.load(room.code, clock())
    assert.ok(item)
    update(item.room)
    assert.ok(await store.save(item.room, item.rev, clock()))
  }
  await edit(value => {
    const g = kingdoms ? createGame(names, 42, 'standard', 'random', 'kingdoms') : table()
    if (kingdoms) {
      const pairs = [['曹操', '郭嘉'], ['周瑜', '大乔'], ['司马懿', '许褚'], ['夏侯惇', '典韦'], ['刘备', '关羽']]
      pairs.forEach(([head, deputy], i) => {
        g.players[i].kingdom = { head, deputy, headShown: false, deputyShown: false }
        delete g.players[i].flags.kingdomDraft
        g.players[i].hero = ''; g.players[i].role = ''
      })
    }
    g.active = 1; g.stack = []; g.decision = null; g.phase = '出牌阶段'
    g.players[2].alive = false; g.players[2].hp = 0
    give(g, 1, '闪'); give(g, 3, '杀')
    ask(g, 1, '仅目标能读的测试决定', [opt('draw', '摸一张', { k: 'draw', seat: 1, n: 1 }), opt('pass', '跳过')])
    g.decision!.privateResponse = true; g.decision!.privateToActor = true
    value.game = g; value.phase = 'playing'; value.replayFromStart = true
  })
  async function op(uid: string, action: string, args: Data = {}) {
    return handleTable(store, uid, { code: room.code, op: action, matchNumber: 1, ...args }, { master: '', clock })
  }
  const state = (uid: string, viewAs?: number | 'all') => op(uid, 'state', { viewAs })
  const request = (id: string, target = 1, uid = 'member-2') => op(uid, 'requestWatch', { requestId: id, target })
  const answer = (uid: string, id: string, choice: 'approve' | 'decline' | 'revoke') =>
    op(uid, 'answerWatch', { requestId: id, answer: choice })
  const leave = (uid: string, id: string) => op(uid, 'leaveWatch', { requestId: id })
  const replay = (scope: 'public' | 'full') =>
    readReplayPage(database, store, 'member-2', { code: room.code, matchNumber: 1, scope }, clock())
  return { op, state, request, answer, leave, edit, replay }
}

test('阵亡观战需要目标授权；只向申请人提供该席的实时手牌，暗问、身份、代出牌与公开回放仍隔离', async t => {
  const { state, op, request, answer, replay } = await match(t)
  const viewer = 'member-2', target = 'member-1'
  const before = await state(viewer)
  const pending = await request(randomUUID())
  const id = pending.deathWatch!.outgoing!.id
  assert.equal(pending.deathWatch?.outgoing?.status, 'pending')
  assert.equal(pending.game!.players[1].hand, undefined)
  assert.equal((await state(target)).deathWatch?.incoming.filter(r => r.id === id).length, 1)
  for (const uid of ['host', 'spectator', 'member-0', 'provider']) {
    assert.ok(!(await state(uid)).deathWatch?.incoming.some(r => r.id === id))
    await assert.rejects(answer(uid, id, 'approve'))
  }
  await answer(target, id, 'approve')
  const owner = await state(target)
  const allowed = await state(viewer, 'all')
  assert.equal(allowed.deathWatch?.outgoing?.status, 'approved')
  assert.deepEqual(allowed.game!.players[1].hand, owner.game!.players[1].hand)
  assert.equal(allowed.game!.players[1].hand!.length, 1)
  assert.deepEqual(allowed.game!.players.map(p => p.role), before.game!.players.map(p => p.role))
  assert.equal(allowed.game!.players[1].role, undefined)
  assert.equal(allowed.game!.players[3].hand, undefined)
  assert.equal(allowed.decision, null); assert.equal(allowed.pendingSeat, null)
  assert.equal(allowed.decisionDeadline, null)
  assert.doesNotMatch(JSON.stringify(allowed), /仅目标能读的测试决定/)
  assert.equal((await state('spectator', 1)).game!.players[1].hand, undefined)
  const draw = { decisionId: owner.decision!.id, optionId: 'draw' }
  await assert.rejects(op(viewer, 'act', draw))
  await op(target, 'act', draw)
  assert.deepEqual((await state(viewer)).game!.players[1].hand, (await state(target)).game!.players[1].hand)
  assert.equal((await state(viewer)).game!.players[1].hand!.length, 2)
  await assert.rejects(replay('full'))
  const publicFrames = (await replay('public')).frames
  assert.ok(publicFrames.length > 0)
  assert.ok(publicFrames.every(frame => frame.players.every(p => !p.hand) && !frame.choice))
})

test('观战申请验证生死与所有者；模型提供者可审核和撤回，多次发送同一申请只出现一次', async t => {
  const { state, request, answer, leave } = await match(t)
  const viewer = 'member-2'
  for (const uid of ['stranger', 'spectator', 'member-1', 'host'])
    await assert.rejects(request(randomUUID(), 3, uid))
  for (const target of [2, -1, 5, 1.5]) await assert.rejects(request(randomUUID(), target))
  const token = randomUUID()
  const [a, b] = await Promise.all([request(token, 3), request(token, 3)])
  const first = a.deathWatch!.outgoing!.id
  assert.equal(b.deathWatch!.outgoing!.id, first)
  assert.equal((await state('provider')).deathWatch?.incoming.filter(r => r.id === first).length, 1)
  await assert.rejects(answer(viewer, first, 'approve'))
  await assert.rejects(answer('host', first, 'approve'))
  await answer('provider', first, 'decline')
  assert.equal((await state(viewer)).deathWatch?.outgoing?.status, 'declined')
  const second = (await request(randomUUID(), 3)).deathWatch!.outgoing!.id
  await assert.rejects(answer('provider', first, 'approve'))
  assert.equal((await state(viewer)).game!.players[3].hand, undefined)
  await answer('provider', second, 'approve')
  assert.ok((await state(viewer)).game!.players[3].hand?.length)
  await answer('provider', second, 'revoke')
  const revoked = await state(viewer)
  assert.equal(revoked.deathWatch?.outgoing?.status, 'revoked')
  assert.equal(revoked.game!.players[3].hand, undefined)
  const last = (await request(randomUUID(), 3)).deathWatch!.outgoing!.id
  await assert.rejects(leave('member-0', last))
  await leave(viewer, last)
  await assert.rejects(answer('provider', last, 'approve'))
  assert.equal((await state(viewer)).game!.players[3].hand, undefined)
})

test('国战阵亡后可以单独看手牌；暗将和另一个席位仍按原视角投影，退出立即收回手牌', async t => {
  const { state, request, answer, leave } = await match(t, true)
  const viewer = 'member-2', target = 'member-1'
  const before = await state(viewer)
  const id = (await request(randomUUID())).deathWatch!.outgoing!.id
  await answer(target, id, 'approve')
  const after = await state(viewer, 4)
  const owned = await state(target)
  assert.ok(owned.game!.players[1].kingdom?.head)
  assert.equal(after.game!.players[1].kingdom?.head, null)
  assert.deepEqual(after.game!.players.map(p => p.kingdom), before.game!.players.map(p => p.kingdom))
  assert.deepEqual(after.game!.players[1].hand, owned.game!.players[1].hand)
  assert.equal(after.game!.players[4].hand, undefined)
  await leave(viewer, id)
  assert.deepEqual((await state(viewer)).game, before.game)
})

test('同一席收到多位阵亡者的申请时独立授权，取消与批准并发不能恢复已退出的视角', async t => {
  const { edit, request, answer, leave, state } = await match(t)
  await edit(room => { room.game!.players[4].alive = false })
  const nonce = randomUUID()
  const [a, b] = await Promise.all([request(nonce), request(randomUUID(), 1, 'member-4')])
  const first = a.deathWatch!.outgoing!.id, second = b.deathWatch!.outgoing!.id
  assert.notEqual(first, second)
  assert.equal((await state('member-1')).deathWatch?.incoming.length, 2)
  await assert.rejects(request(randomUUID(), 3))
  await answer('member-1', second, 'approve')
  const [, cancelled] = await Promise.allSettled([answer('member-1', first, 'approve'), leave('member-2', first)])
  assert.equal(cancelled.status, 'fulfilled')
  const retry = await request(nonce)
  assert.equal(retry.deathWatch?.outgoing, undefined)
  assert.equal(retry.game!.players[1].hand, undefined)
  assert.equal((await state('member-4')).game!.players[1].hand!.length, 1)
  assert.deepEqual((await state('member-1')).deathWatch!.incoming.map(r => r.id), [second])
})

test('目标阵亡、申请人复活与重新开局均终止观战权限，旧局请求不能复用', async t => {
  const { edit, state, op, request, answer } = await match(t)
  const id = (await request(randomUUID())).deathWatch!.outgoing!.id
  await answer('member-1', id, 'approve')
  await edit(value => { value.game!.players[1].alive = false })
  assert.equal((await state('member-2')).game!.players[1].hand, undefined)
  const second = (await request(randomUUID(), 3)).deathWatch!.outgoing!.id
  await answer('provider', second, 'approve')
  await edit(value => { value.game!.players[2].alive = true })
  assert.equal((await state('member-2')).game!.players[3].hand, undefined)
  await edit(value => {
    value.game!.decision = null; value.game!.winner = '反贼胜利'
    endIfWon(value)
  })
  await op('host', 'rematch')
  const next = await op('host', 'start', { matchNumber: 2 })
  assert.equal(next.matchNumber, 2)
  assert.equal((await state('member-2')).deathWatch?.outgoing, undefined)
  await assert.rejects(answer('provider', second, 'approve'))
  await assert.rejects(op('provider', 'answerWatch', { matchNumber: 2, requestId: second, answer: 'approve' }))
  await assert.rejects(request(randomUUID()))
  assert.equal((await state('member-2')).game!.players[3].hand, undefined)
})
