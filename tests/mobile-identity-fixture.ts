import assert from 'node:assert/strict'
import { pick } from '../game/card-test-support'
import { createGame, getDecision } from '../game/engine'
import { remove } from '../game/shared'
import type { Game } from '../game/types'

export const options = (g: Game) => getDecision(g)?.options ?? []
export const reload = (g: Game): Game => JSON.parse(JSON.stringify(g))
export const card = (id: number) => 'card:' + id

// Seed 10000 seats the lord at index 0. Choose every print through the same
// offer and continuation used by free-draft clients, including divine faction.
export function draft(prints: Record<number, number>) {
  const g = createGame(['甲','乙','丙','丁','戊'], 10000, 'all', 'free', 'identity', 0, undefined, 'mobile')
  assert.equal(g.active, 0)
  for (const [seat, defaultId] of [11, 8, 3, 9, 1].entries()) {
    const id = 'mobile:identity:' + (prints[seat] ?? defaultId)
    const option = options(g).find(o => o.heroId === id)
    assert.ok(option, id)
    pick(g, option.id)
    assert.equal(g.players[seat].heroId, id)
    if (options(g)[0]?.id.startsWith('faction:')) pick(g, 'faction:蜀')
  }
  return g
}

export function board(id: number, seat = 1, allies: Record<number, number> = {}) {
  const g = draft({ ...allies, [seat]: id })
  // Keep the real roles, skills and physical deck. Replace only the opening
  // hands and turn queue so no unplanned response masks the interaction.
  g.stack = []
  g.decision = null
  g.active = seat
  g.phase = '出牌阶段'
  g.turn = { slashes: 0 }
  for (const player of g.players) g.pile.push(...player.hand.splice(0))
  return g
}

export function top(g: Game, ...ids: number[]) {
  for (const id of ids) remove(g, id)
  g.pile.push(...ids.reverse())
}

export function contestCard(g:Game,seat:number,rank:number){
  const id=g.pile.find(i=>g.cards[i].rank===rank)
  assert.notEqual(id,undefined)
  remove(g,id!)
  g.players[seat].hand.push(id!)
  return id!
}
