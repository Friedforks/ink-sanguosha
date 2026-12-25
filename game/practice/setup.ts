import { createGame } from '../engine'
import { competitiveSizes, isCompetitive, type TableMode } from '../room-rules'
import type { Edition } from '../editions'

/** The edition selects a roster. The table mode independently selects the deck. */
export function startPractice(names: readonly string[], mode: TableMode, selected: Edition, seed?: number) {
  const size = isCompetitive(mode) ? competitiveSizes[mode]
    : mode === 'military8' ? 8 : mode === 'kingdoms' ? 6 : 5
  const edition = mode === 'team2v2' ? 'classic' : selected
  const expanded = mode === 'military8' ||
    (edition === 'mobile' && (mode === 'identity' || mode === 'standard' || mode === 'team3v3'))
  return createGame(names.slice(0, size), seed, expanded ? 'all' : 'standard', 'random', mode, 0, undefined, edition)
}
