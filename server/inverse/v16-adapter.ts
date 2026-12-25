import type { DecisionView } from '../../game/skill-ui'
import type { DecisionSkillContext } from '../../game/types'
import type { Board } from './v8-belief-features'
import type { V8Context } from './v8-core'

/** The policy sees only the acting seat's projection and getDecision's public
 * menu. In particular no Game, queue, continuation, or other seat's memory. */
export type V16Adapter = {
  draft?: (b: Board, d: DecisionView, oldId: string) => string
  act?: (c: V8Context, oldId: string) => string
}

export function adaptDraft(adapter: V16Adapter | undefined, b: Board, d: DecisionView, oldId: string, effectiveMode?: Board['mode']) {
  if (!adapter?.draft || !/^(?:hero|kgHero|pick-general):/.test(d.options[0].id)) return oldId
  const id = adapter.draft(effectiveMode && effectiveMode !== b.mode ? { ...b, mode: effectiveMode } : b, d, oldId)
  return d.options.some(o => o.id === id) ? id : oldId
}

// All game/reactions.ts payment windows share this explicit opt-out. Skill
// invocations also commonly have a pass ID, but do not use this label.
export const responseMenu = (d: DecisionView) => d.options.some(o => o.id === 'pass' && o.label === '放弃响应')

/** Called inside chooseAdapted, before it records the selected card and answer.
 * getDecision(g) projects the current decision without its skillContext. Use
 * the actor's selection lengths here, never pass private IDs to the policy. */
export function adaptAction(adapter: V16Adapter | undefined, c: V8Context, oldId: string, selection?: DecisionSkillContext, effectiveMode?: Board['mode']) {
  if (!adapter?.act || selection?.selectedCards?.length || selection?.selectedSeats?.length || responseMenu(c.d)) return oldId
  const id = adapter.act(effectiveMode && effectiveMode !== c.b.mode ? { ...c, b: { ...c.b, mode: effectiveMode } } : c, oldId)
  return c.d.options.some(o => o.id === id) ? id : oldId
}
