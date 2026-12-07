import { give, run, table } from '../game/card-test-support'
import { makeRoom, syncTimer, type Room } from '../server/room'
import type { Store } from '../server/table'

export function boardFixture(now = Date.now()) {
  const initial = makeRoom('BOARDX', 'seat0', { name: '甲', size: 8 }, now),
    game = table(8)
  const heroes = [
    '曹操',
    '刘备',
    '孙权',
    '吕布',
    '郭嘉',
    '马超',
    '甄姬',
    '黄盖',
  ]
  for (const [seat, player] of game.players.entries()) {
    const owner = 'seat' + seat
    player.hero = heroes[seat]
    initial.members[owner] = player.name
    initial.seats[seat] = { kind: 'human', owner, name: player.name }
  }
  initial.members.observer = '棋客'
  give(game, 1, '诸葛连弩', 'equip')
  give(game, 1, '八卦阵', 'equip')
  give(game, 1, '乐不思蜀', 'judge')
  give(game, 1, '闪电', 'judge')
  give(game, 0, '杀')
  give(game, 2, '方天画戟', 'equip')
  game.players[1].flags.flipped = true
  run(game, { k: 'play', seat: 0 })
  initial.phase = 'playing'
  initial.game = game
  syncTimer(initial, now)
  let room: Room = initial,
    rev = 0
  const store: Store = {
    async insert() {
      return false
    },
    async load(code) {
      return code === room.code ? { room: structuredClone(room), rev } : null
    },
    async save(next, v) {
      if (v !== rev) return false
      room = structuredClone(next)
      rev++
      return true
    },
  }
  return { store, read: () => room, revision: () => rev }
}
