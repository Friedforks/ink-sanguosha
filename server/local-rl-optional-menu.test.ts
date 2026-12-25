import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, getDecision } from '../game/engine'
import { find, pick, run } from '../game/card-test-support'
import { storeCards } from '../game/expansions/frontier/west/core'
import { guardOptionalMenu, type OptionalMenuState } from '../game/practice/optional-menu'
import { callLocalRL, resetLocalRLGuards } from './local-rl'
import type { Game } from '../game/types'

function reputation() {
  const g = createGame(Array.from('甲乙丙丁戊己'), 826000506, 'all', 'free', 'identity', 0, undefined, 'mobile')
  g.active = 0
  g.phase = '出牌阶段'
  g.turns = 10
  g.decision = null
  g.stack = []
  for (const p of g.players) Object.assign(p, { hp: 4, maxHp: 4 })
  Object.assign(g.players[0], { hero: '友庞统', heroId: 'mobile:identity:605', hp: 3, maxHp: 3 })
  const slash = find(g, '杀')
  const duel = find(g, '决斗')
  storeCards(g, 0, '名', [slash, duel])
  run(g, { k: 'farRepute', seat: 0 })
  const menu = getDecision(g)
  assert.ok(menu?.prompt.startsWith('养名'))
  return { g, slash: 'card:' + slash, duel: 'card:' + duel }
}

function choose(g: Game, state: OptionalMenuState, id: string) {
  const original = JSON.stringify(g)
  const logits = Float32Array.from(g.decision!.options.map(o => o.id === id ? 20 : o.id === 'pass' ? 1 : 3))
  const result = guardOptionalMenu(g, state, id, logits)
  assert.equal(JSON.stringify(g), original)
  return result
}

const seat = { provider: 'localrl', model: 'ink', endpoint: '', calls: 0, limit: 0, cipher: '' }
async function server(g: Game, code: string, id: string) {
  const original = JSON.stringify(g)
  const result = await callLocalRL(seat, code, g, async () => new Response(JSON.stringify({ choice: id })))
  assert.equal(JSON.stringify(g), original)
  assert.equal(result.type, 'choice')
  return result.choice
}

test('养名 · 子菜单取消只限制本次分支，另张牌仍可用，全部放弃时退出', () => {
  const { g, slash, duel } = reputation()
  const state = {}
  pick(g, choose(g, state, slash))
  assert.ok(g.decision?.prompt.includes('目标'))
  pick(g, choose(g, state, 'cancel'))
  assert.ok(g.decision?.options.some(o => o.id === slash))
  const next = choose(g, state, slash)
  assert.equal(next, duel)
  assert.equal(choose(g, state, slash), duel)
  pick(g, next)
  pick(g, choose(g, state, 'cancel'))
  assert.equal(choose(g, state, slash), 'pass')
  assert.equal(choose(g, {}, slash), slash)
})

test('养名 · 其他技能、其他席位、已变化的行动和新回合不继承取消', () => {
  const { g, slash, duel } = reputation()
  const state = {}
  pick(g, choose(g, state, slash))
  pick(g, choose(g, state, 'cancel'))
  for (const alter of [
    (x: Game) => { x.decision!.prompt += ' · 另一个技能' },
    (x: Game) => { x.decision!.seat = 1 },
    (x: Game) => { x.decision!.skillContext = { skill: '另一技能' } },
    (x: Game) => { x.counter++ },
    (x: Game) => { x.turns++ },
    (x: Game) => { x.players[0].hp-- },
  ]) {
    const copy = structuredClone(g)
    alter(copy)
    assert.equal(choose(copy, structuredClone(state), slash), slash)
  }
  assert.equal(choose(g, state, duel), duel)
})

test('服务端 · 养名重连后退出反复取消的目标，其他房间、再来一局及明确复位不受影响', async () => {
  resetLocalRLGuards()
  const { g, slash } = reputation()
  const code = 'scope-optional'
  const fresh = structuredClone(g)
  pick(g, await server(g, code, slash))
  assert.equal(await server(g, code, 'cancel'), 'cancel')
  pick(g, await server(g, code, 'cancel'))
  assert.equal(await server(structuredClone(g), code + '-different', slash), slash)
  assert.equal(await server(structuredClone(g), code, slash), 'pass')
  assert.equal(await server(structuredClone(g), code, slash), 'pass')
  assert.equal(await server(fresh, code, slash), slash)
  resetLocalRLGuards()
  assert.equal(await server(g, code, slash), slash)
})
