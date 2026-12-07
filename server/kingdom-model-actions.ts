import type { DecisionView } from '../game/skill-ui'
import type { Game } from '../game/types'
import { kingdomPerspective } from './kingdom-perspective'
import { defaultOption } from './room'

type Perspective = ReturnType<typeof kingdomPerspective>

/** Seat numbers link legal targets to their skill text, even for identically named players. */
export function modelOptions(d: DecisionView, perspective?: Perspective) {
  return d.options.map(({ id, label, targetSeat }) => {
    // A concealed range skill can offer the target together with revealing its general.
    const wrapped = perspective && /^kgRange:(?:head|deputy):(\d+)$/.exec(id)
    const seat = targetSeat ?? (wrapped ? Number(wrapped[1]) : undefined)
    if (seat === undefined) return { id, label }
    return { id, label, target: { ...perspective?.players.find(p => p.seat === seat), seat } }
  })
}

/** Keep ordinary timeout choices (including cancel/pass). For forced attacks choose a visible enemy. */
export function modelDefaultOption(g: Game, d: DecisionView) {
  const usual = defaultOption(d)
  if (g.mode !== 'kingdoms' || g.decision?.id !== d.id) return usual
  const continuation = g.decision.options.find(o => o.id === usual)?.next
  const forcedAttack = continuation?.some(t =>
    t.k === 'damage' || t.k === 'kgShuangrenSlash' || t.k === 'cardRedirectCommit' ||
    ((t.k === 'cardSelect' || t.k === 'cardCommit') && ['杀','火杀','雷杀','决斗','火攻'].includes(t.name))
  )
  if (!forcedAttack) return usual
  const options = modelOptions(d, kingdomPerspective(g, d.seat))
  const first = options.find(o => o.id === usual)
  if (!first?.target) return usual
  return options.find(o => o.target?.relation === '异势力')?.id
    ?? options.find(o => o.target?.relation === '未确定')?.id
    ?? usual
}
