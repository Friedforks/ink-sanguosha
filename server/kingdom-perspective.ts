import { knownSide } from '../game/kingdoms-cards'
import { kingdomHero, type KingdomFaction } from '../game/kingdoms-catalog'
import { kingdomSideOnShow } from '../game/kingdoms'
import type { MemoryRow } from '../game/match-memory'
import type { Game } from '../game/types'

type Relation = '自己' | '同势力' | '若现在明置则同势力' | '异势力' | '未确定'

function relation(mine: string | null, projected: string | null, other: string | null): Relation {
  // Wildcards win individually, even against another wildcard or someone still concealed.
  if (projected?.startsWith('野心家') || other?.startsWith('野心家')) return '异势力'
  if (!projected || !other) return '未确定'
  if (projected !== other) return '异势力'
  return mine ? '同势力' : '若现在明置则同势力'
}

function surveyedFactions(g: Game, actor: number, timeline: readonly MemoryRow[]) {
  const factions = new Map<number, KingdomFaction>()
  for (const row of timeline) {
    if (row[0] !== actor || row[1] !== 'look' || !row[3]?.startsWith('知己知彼 · ')) continue
    // A glance at a hand records card names with suits and ranks, never a general.
    const general = row[2].length === 1 ? kingdomHero(row[2][0]) : undefined
    if (!general) continue
    let target = row[4]?.seat
    if (target === undefined) {
      // Old saves identify the observed seat only by its display name.
      const name = row[3].slice('知己知彼 · '.length)
      const matches = g.players.flatMap((p, i) => p.name === name ? [i] : [])
      if (matches.length !== 1) continue
      target = matches[0]
    }
    if (target !== actor && g.players[target]) factions.set(target, general.faction)
  }
  return factions
}

/** Private decision context. Opponents' concealed generals never enter the calculation. */
export function kingdomPerspective(g: Game, seat: number, timeline: readonly MemoryRow[] = []) {
  if (g.mode !== 'kingdoms' || !g.players[seat]) return undefined
  const pair = g.players[seat].kingdom
  const generalFaction = pair ? kingdomHero(pair.head)?.faction ?? null : null
  const publicSide = knownSide(g, seat) || null
  const sideIfRevealedNow = publicSide ?? (generalFaction ? kingdomSideOnShow(g, seat, 'head') : null)
  const surveyed = surveyedFactions(g, seat, timeline)
  return {
    generalFaction, publicSide, sideIfRevealedNow,
    players: g.players.map((_p, i) => {
      const side = knownSide(g, i) || null
      const scouted = !side ? surveyed.get(i) : undefined
      return {
        seat: i, publicSide: side,
        relation: i === seat ? '自己' as const : relation(publicSide, sideIfRevealedNow, side),
        ...(scouted ? {scoutedFaction: scouted} : {}),
      }
    }),
  }
}
