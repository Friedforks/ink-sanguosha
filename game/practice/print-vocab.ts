import type { Game } from '../types'
import frontier from './frontier-vocab.json'
import trained from './trained-vocab.json'
import kingdoms from './vocab-v3-kingdoms.json'
import {
  commandHeroToId, kgHeroToId, practiceHeroToId,
  lookupCommandSymbolId, lookupKgSymbolId, lookupSymbolId,
} from './vocab-v3'

// This overlay belongs only to the action policies. Keep the review model and
// the six historical vocabulary snapshots independent of the new embedding rows.
type Scope = Pick<Game, 'edition' | 'mode' | 'poolRevision'>
function index(table: typeof frontier.regular | typeof frontier.kingdoms) {
  return {
    names: new Map<string, number>(Object.entries(table.byName)),
    prints: new Map<string, number>(Object.entries(table.byPrint)),
    skills: new Map<string, number>(Object.entries(table.skillSymbol)),
  }
}
const regular = index(frontier.regular)
const kingdom = index(frontier.kingdoms)
const mobile = (g: Scope) => g.edition === 'mobile' && g.poolRevision === 2
const extension = (g: Scope) => g.mode === 'kingdoms' ? kingdom : regular

export function practicePrintId(g: Scope, visibleName: string, printId?: string): number {
  // Never infer a concealed print from a raw engine identifier.
  if (!visibleName) return 0
  const old = g.mode === 'kingdoms' ? kgHeroToId : g.mode === 'team3v3' ? commandHeroToId : practiceHeroToId
  if (mobile(g)) {
    const extra = extension(g)
    const id = printId ? extra.prints.get(printId) : extra.names.get(visibleName)
    if (id !== undefined) return id
  }
  return old.get(visibleName) ?? 0
}

export function practiceSymbol(g: Scope, visible: string | undefined): number {
  if (!visible) return 0
  if (mobile(g)) {
    const extra = extension(g)
    const id = extra.names.get(visible)
    if (id !== undefined) return id - 1 + (g.mode === 'kingdoms' ? kingdoms.heroOffset : trained.heroOffset)
    const skill = extra.skills.get(visible)
    if (skill !== undefined) return skill
  }
  return g.mode === 'kingdoms' ? lookupKgSymbolId(visible)
    : g.mode === 'team3v3' ? lookupCommandSymbolId(visible) : lookupSymbolId(visible)
}
