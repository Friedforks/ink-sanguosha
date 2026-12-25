import type { Game } from '../types'

type Pending = {
  context: string
  root: string
  branch: string
  abandoned: boolean
  blocked: Set<string>
  counter: number
}

export type OptionalMenuState = { optional?: Pending }

/** An optional skill can reopen its own menu after cancelling a target.
 * Remember only the acting seat's abandoned branch across consecutive
 * decisions. No choice is removed from the engine or sent to another seat. */
export function guardOptionalMenu(
  g: Game, state: OptionalMenuState, choice: string, logits?: Float32Array,
): string {
  const d = g.decision
  if (!d || !d.options.some(o => o.id === choice)) return choice
  const optional = d.options.some(o => o.id === 'pass') && !d.options.some(o => o.id === 'end')
  if (!optional && !state.optional) return choice

  const actor = g.players[d.seat]
  const context = JSON.stringify([
    g.mode, g.round, g.turns, g.active, g.phase, g.events?.at(-1)?.seq,
    d.seat, actor.heroId, actor.hero, actor.hp, actor.hand, actor.equip,
  ])
  const history = state.optional
  const current = history?.context === context && history.counter + 1 === g.counter &&
    history.branch !== 'pass' && history.branch !== 'cancel' ? history : undefined
  if (!optional) {
    if (history?.context === context && history.counter === g.counter) return choice
    if (current && choice === 'cancel' && !current.abandoned) {
      current.abandoned = true
      current.counter = g.counter
    } else if (!current || current.abandoned || d.options.some(o => o.id === 'end')) {
      delete state.optional
    } else {
      current.counter = g.counter
    }
    return choice
  }

  const ids = d.options.map(o => o.id)
  const root = JSON.stringify([d.prompt, d.skillContext, ids])
  // A retry without an applied move never creates a new cancellation.
  if (history?.counter === g.counter && history.context === context && history.root === root) {
    return history.blocked.has(choice) ? history.branch : choice
  }
  const blocked = current?.abandoned && current.root === root ? current.blocked : new Set<string>()
  if (current?.abandoned && current.root === root) blocked.add(current.branch)
  if (blocked.has(choice)) {
    choice = 'pass'
    let best = -Infinity
    if (logits) {
      for (let i = 0; i < ids.length; i++) {
        if (!blocked.has(ids[i]) && Number.isFinite(logits[i]) && logits[i] > best) {
          best = logits[i]
          choice = ids[i]
        }
      }
    }
  }
  // A successful escape after a cancellation must also be idempotent if an
  // HTTP reply is retried before the engine consumes this decision.
  if ((choice === 'pass' || choice === 'cancel') && !blocked.size) delete state.optional
  else state.optional = { context, root, branch: choice, abandoned: false, blocked, counter: g.counter }
  return choice
}
