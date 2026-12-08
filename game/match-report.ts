import type { Game, PublicEvent } from './types'

export type SeatTotals = {
  dealt: number
  taken: number
  healed: number
  kills: number
  drawn: number
  placed: number
  skipped: number
  sufferedSkips: number
  lightning: number
  shortages?: number
  drawSkips?: number
  sufferedDrawSkips?: number
  chains?: number
  lastKillTurn?: number
  killsThisTurn?: number
  maxTurnKills?: number
  wonLordDuel?: boolean
}
export type DirectedEffects = {
  from: number
  to: number
  hits: number
  damage: number
  alliedHits?: number
  alliedDamage?: number
  placed: number
  skipped: number
  shortages?: number
  drawSkips?: number
  chains?: number
}
export type MatchStats = {
  sinceRound: number | null
  seats: SeatTotals[]
  pairs: DirectedEffects[]
}
export const sideOf = (role?: string) =>
  role === '主公' || role === '忠臣' ? '主公与忠臣' : role || '未知'

export function newMatchStats(size: number, sinceRound: number | null): MatchStats {
  return {
    sinceRound,
    seats: Array.from({ length: size }, () => ({
      dealt: 0, taken: 0, healed: 0, kills: 0, drawn: 0,
      placed: 0, skipped: 0, sufferedSkips: 0, lightning: 0,
    })),
    pairs: [],
  }
}

function ledger(g: Game) {
  return g.stats ??= newMatchStats(g.players.length, g.round)
}
function pair(stats: MatchStats, from: number, to: number) {
  const known = stats.pairs.find(p => p.from === from && p.to === to)
  if (known) return known
  const fresh:DirectedEffects = { from, to, hits: 0, damage: 0, placed: 0, skipped: 0 }
  stats.pairs.push(fresh)
  return fresh
}

// The engine emits these outcomes only after committing the HP, death or draw.
// Counting here keeps the ledger independent of the 48-event animation buffer.
export function countOutcome(g: Game, e: Omit<PublicEvent, 'seq'>) {
  if (!['damage', 'death', 'heal', 'draw'].includes(e.type) || e.to === undefined) return
  const stats = ledger(g)
  const target = stats.seats[e.to]
  if (!target) return
  const actor = e.from === undefined ? undefined : stats.seats[e.from]
  const amount = e.amount ?? 0
  if (e.type === 'death' && g.players[e.to].role === '主公') {
    const survivor = g.players.findIndex(p => p.alive && p.role === '内奸')
    if (survivor >= 0 && g.players.filter(p => p.alive).length === 1) stats.seats[survivor].wonLordDuel = true
  }
  if (e.type === 'damage' && amount > 0) {
    target.taken += amount
    if (e.label === '闪电' && e.from === undefined) target.lightning++
    if (actor && e.from !== undefined) {
      actor.dealt += amount
      const direction = pair(stats, e.from, e.to)
      direction.hits++
      direction.damage += amount
      if(g.mode==='kingdoms' && e.from!==e.to && g.players[e.from].role && g.players[e.from].role===g.players[e.to].role){
        direction.alliedHits=(direction.alliedHits??0)+1
        direction.alliedDamage=(direction.alliedDamage??0)+amount
      }
    }
  } else if (e.type === 'death' && actor && e.from !== undefined && e.from !== e.to) {
    actor.kills++
    actor.killsThisTurn = actor.lastKillTurn === g.turns ? (actor.killsThisTurn ?? 0) + 1 : 1
    actor.lastKillTurn = g.turns
    actor.maxTurnKills = Math.max(actor.maxTurnKills ?? 0, actor.killsThisTurn)
  }
  else if (e.type === 'heal' && actor) actor.healed += amount
  else if (e.type === 'draw') target.drawn += amount
}

export function countIndulgence(g: Game, from: number | undefined, to: number, stage: 'placed' | 'skipped') {
  const stats = ledger(g)
  if (stage === 'skipped') stats.seats[to].sufferedSkips++
  if (from === undefined || !stats.seats[from]) return
  stats.seats[from][stage]++
  pair(stats, from, to)[stage]++
}

export function countControl(g: Game, from: number | undefined, to: number, effect:'shortages'|'drawSkips'|'chains') {
  const stats=ledger(g), recipient=stats.seats[to]
  if(effect==='drawSkips')recipient.sufferedDrawSkips=(recipient.sufferedDrawSkips??0)+1
  if(from===undefined||!stats.seats[from])return
  const actor=stats.seats[from], entry=pair(stats,from,to)
  actor[effect]=(actor[effect]??0)+1
  entry[effect]=(entry[effect]??0)+1
}

export type FinalReport = { turns: number; stats: MatchStats | null }
export function finalReport(g: Game): FinalReport | undefined {
  return g.winner ? { turns: g.turns, stats: g.stats ?? null } : undefined
}
