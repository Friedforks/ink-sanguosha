import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createGame, getDecision, view, type Game } from '../game/engine'
import { startPractice } from '../game/practice/setup'
import { encodePracticeV3 } from '../game/practice/observation-v3'
import { tableModes, type TableMode } from '../game/room-rules'
import { localRLTable } from './local-rl'
import { modelDecision } from './model-decision'

const seats = Array.from('甲乙丙丁戊己庚辛')
const five = seats.slice(0, 5)
function take(g: Game, id?: string) {
  const d = getDecision(g)!
  act(g, d.seat, d.id, id ?? d.options[0].id)
}
function snapshot(g: Game) {
  const d = getDecision(g)!
  const seat = d.seat
  const table = localRLTable(g, seat)
  return structuredClone({
    view: view(g, seat), rawDecision: d,
    table, payload: modelDecision(d, table), practice: encodePracticeV3(g),
  })
}

test('选将可见性 · 暗置国战体力与随机身份隐将的飞影不得进入任一策略投影', () => {
  const kg = createGame(five, 2501, 'all', 'random', 'kingdoms', 0, undefined, 'mobile')
  const first = kg.decision!.seat
  take(kg)
  take(kg)
  assert.notEqual(kg.decision!.seat, first)
  const before = snapshot(kg)
  assert.equal(before.view.players[first].hp, 0)
  Object.assign(kg.players[first], { hp: 1, maxHp: 9 })
  assert.deepEqual(snapshot(kg), before)

  const id = createGame(five, 2512, 'all', 'random', 'identity', 0, undefined, 'mobile')
  take(id)
  const hidden = id.decision!.seat
  take(id)
  assert.notEqual(hidden, id.decision!.seat)
  const recorded = snapshot(id)
  assert.equal(recorded.view.players[hidden].hero, '')
  Object.assign(id.players[hidden], { hero: '神曹操', hp: 1, maxHp: 7 })
  assert.deepEqual(snapshot(id), recorded)
})

test('七路策略可见性 · 隐藏主副将、身份、牌堆花色和其他玩家手牌不能影响席位输入', () => {
  for (const mode of Object.keys(tableModes) as TableMode[]) {
    const g = startPractice(seats, mode, 'mobile', 2416)
    for (let i = 0; g.phase === '选将' && i < 48; i++) take(g)
    if (mode === 'team3v3' && g.players.every(p => !p.hand.length)) take(g)
    assert.ok(g.decision)
    const before = snapshot(g)
    const seat = g.decision.seat
    const enemy = g.players.findIndex((p, i) => i !== seat && !before.view.players[i].hand && p.hand.length > 0)
    assert.ok(enemy >= 0, mode)
    const hidden = g.players[enemy]
    const top = g.pile[0]
    g.pile[0] = hidden.hand[0]
    hidden.hand[0] = top
    if (!before.view.players[enemy].role && !hidden.kingdom) {
      hidden.role = hidden.role === '反贼' ? '忠臣' : '反贼'
    }
    if (hidden.kingdom && !hidden.kingdom.headShown && !hidden.kingdom.deputyShown) {
      hidden.kingdom.head = '曹操'
      hidden.kingdom.deputy = '夏侯渊'
    }
    assert.deepEqual(snapshot(g), before, mode)
    const publicDiscard = structuredClone(g)
    publicDiscard.discard.push(publicDiscard.pile.shift()!)
    const ref = snapshot(publicDiscard)
    publicDiscard.discard[publicDiscard.discard.length - 1] = publicDiscard.pile[1]
    assert.deepEqual(snapshot(publicDiscard), ref, mode + ' hidden discard identity')
  }
})

test('国战副将尚未落位时，用当前席可见的选将提示判定珠联璧合', () => {
  const kg = createGame(five, 2416, 'all', 'random', 'kingdoms', 0, undefined, 'mobile')
  for (let i = 0; i < 10 && kg.decision!.seat !== 0; i++) take(kg)
  take(kg, 'kgHero:小乔')
  const d = getDecision(kg)!
  const enc = encodePracticeV3(kg)
  assert.equal(kg.players[d.seat].kingdom, undefined)
  assert.ok(d.prompt.includes('小乔'))
  for (const [name, expected] of [['界周瑜', 1], ['孙坚', 0]] as const) {
    const i = d.options.findIndex(o => o.id === 'kgHero:' + name)
    assert.ok(i >= 0)
    assert.equal(enc.optFloats[i * 8 + 7], expected)
  }
})
