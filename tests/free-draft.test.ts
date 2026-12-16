import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame, getDecision, view } from '../game/engine'
import { mythologyHeroes as heroes, heroesForRuleset } from '../game/catalog'
import { roleCounts, roles } from '../game/room-rules'
import { skill } from '../game/shared'
import { modelTable } from '../server/model-context'
import { publicChatInput } from '../server/public-chat'
import { change, makeRoom, project, syncTimer } from '../server/room'

const names = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛']
const countsBySize = [
  [1, 1, 2, 1],
  [1, 1, 3, 1],
  [1, 2, 3, 1],
  [1, 2, 4, 1],
]
for (const [offset, expected] of countsBySize.entries()) {
  const size = offset + 5
  test(
    size +
      ' 人真实发牌与建房、大厅、玩家及观战身份统计保持一致且不显示其他人的身份',
    () => {
      const room = makeRoom('TESTAB', 'host', { size }, 0)
      const counts = roleCounts(size)
      assert.deepEqual(
        roles.map((r) => counts[r]),
        expected,
      )
      assert.deepEqual(project(room, 'host', 'all').roleCounts, counts)
      const game = (room.game = createGame(names.slice(0, size), size))
      assert.deepEqual(
        roles.map((role) => game.players.filter((p) => p.role === role).length),
        expected,
      )
      const lord = game.players.findIndex((p) => p.role === '主公')
      room.phase = 'playing'
      for (let seat = -1; seat < size; seat++) {
        const board = view(game, seat < 0 ? null : seat)
        assert.deepEqual(board.roleCounts, counts)
        assert.deepEqual(
          board.players
            .flatMap((p) => (p.role === undefined ? [] : [p.seat]))
            .sort(),
          [...new Set([lord, ...(seat < 0 ? [] : [seat])])].sort(),
        )
      }
      assert.deepEqual(roleCounts(size), counts)
    },
  )
}

test('自由选将从完整武将池顺次锁定、公布已确认武将但保护身份和私下势力；模型只收到余下合法候选', async () => {
  const room = makeRoom(
    'TESTAB',
    'host',
    { size: 8, draftMode: 'free', ruleset: 'fire', edition:'classic' },
    0,
  )
  assert.equal(room.ruleset, 'expansion')
  room.seats = names.map((name, i) => ({ kind: 'human', owner: 'u' + i, name }))
  room.members = {
    host: '房主',
    ...Object.fromEntries(names.map((name, i) => ['u' + i, name])),
  }
  await change(room, 'host', { op: 'start' }, '', 0)
  const game = room.game!,
    lord = game.active
  const picks = [
    '神赵云',
    '左慈',
    '郝昭',
    '王平',
    '甘宁',
    '小乔',
    '卧龙诸葛亮',
    '董卓',
  ]
  const taken = new Set<string>()
  for (const [i, hero] of picks.entries()) {
    const d = getDecision(game)!
    const seat = (lord + i) % 8
    assert.equal(d.seat, seat)
    assert.equal(d.options.length, heroes.length - i)
    assert.equal(
      d.options.some((o) => taken.has(o.id.slice(5))),
      false,
    )
    assert.ok(d.options.some((o) => o.id === 'hero:' + hero))
    const before = project(room, 'host', 'all', 0)
    assert.ok(!before.decision)
    assert.equal(before.game!.players[seat].hero, '')
    assert.equal(
      project(room, 'u' + seat, null, 0).decision!.options.length,
      heroes.length - i,
    )
    assert.equal(modelTable(game, seat, false).draft!.length, heroes.length - i)
    assert.equal(modelTable(game, (seat + 1) % 8, false).draft, undefined)
    const serialized = JSON.parse(JSON.stringify(room)) as typeof room
    assert.deepEqual(project(serialized, 'u' + seat, null, 0).decision, d)
    if (i === 0) {
      syncTimer(room, 500)
      assert.equal(room.timer!.expires, 120500)
    }
    const snapshot = JSON.stringify(view(game, null))
    assert.throws(
      () => act(game, (seat + 1) % 8, d.id, 'hero:' + hero),
      /过期|轮到/,
    )
    if (i > 0)
      assert.throws(() => act(game, seat, d.id, 'hero:' + picks[0]), /无效/)
    assert.equal(JSON.stringify(view(game, null)), snapshot)
    act(game, seat, d.id, 'hero:' + hero)
    taken.add(hero)
    assert.throws(() => act(game, seat, d.id, 'hero:' + hero), /过期|轮到/)
    if (i === 0) {
      const faction = getDecision(game)!
      assert.equal(faction.seat, lord)
      assert.deepEqual(
        faction.options.map((o) => o.id),
        ['faction:魏', 'faction:蜀', 'faction:吴', 'faction:群'],
      )
      act(game, lord, faction.id, 'faction:蜀')
      assert.equal(view(game, null).players[lord].faction, '神')
      assert.equal(view(game, lord).players[lord].faction, '蜀')
    }
    const pub = publicChatInput(room, seat, null).table!
    assert.deepEqual(pub.roleCounts, roleCounts(8))
    assert.equal(pub.players[seat].hero, hero)
    assert.deepEqual(
      pub.players.flatMap((p) => (p.revealedRole ? [p.seat] : [])),
      [lord],
    )
  }
  assert.equal(new Set(game.players.map((p) => p.hero)).size, 8)
  assert.equal(view(game, null).players[lord].faction, '蜀')
  for (let i = 0; i < 8 && !game.round; i++) {
    const d = getDecision(game)!
    assert.ok(d.options.length)
    act(game, d.seat, d.id, d.options[0].id)
  }
  assert.equal(game.round, 1)
  assert.ok(
    skill(game, (lord + 2) % 8, '镇骨'),
    'expanded skills are available under the actual room ruleset',
  )
})

test('以前的房间与标准抽选保留分包限制、主公先选、三名独立私选、45秒倒计时', () => {
  assert.throws(
    () => makeRoom('TESTAB', 'owner', { size: 5, draftMode: 'unknown' }, 0),
    /选将方式/,
  )
  const room = makeRoom('TESTAB', 'owner', { size: 5, ruleset: 'wind' }, 0)
  delete room.draftMode
  const game = (room.game = createGame(names.slice(0, 5), 12, 'wind'))
  delete game.draftMode
  room.phase = 'playing'
  assert.equal(project(room, 'owner', null).draftMode, 'random')
  syncTimer(room, 42)
  assert.equal(room.timer!.expires, 45042)
  const lord = getDecision(game)!
  assert.ok(
    lord.options.length < heroesForRuleset('wind').length &&
      lord.options.length > 3,
  )
  assert.ok(
    lord.options.every((o) =>
      heroesForRuleset('wind').some((h) => h.name === o.label),
    ),
  )
  act(game, lord.seat, lord.id, 'hero:曹操')
  const nonlord = getDecision(game)!
  const pools = game.players
    .filter((p) => p.role !== '主公')
    .flatMap((p) => p.flags.draft as string[])
  assert.equal(new Set(pools).size, 12)
  assert.equal(nonlord.options.length, 3)
  const hero =
    nonlord.options.find((o) => !o.id.startsWith('hero:神')) ??
    nonlord.options[0]
  act(game, nonlord.seat, nonlord.id, hero.id)
  assert.equal(view(game, null).players[nonlord.seat].hero, '')
})
