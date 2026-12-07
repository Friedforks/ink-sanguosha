import type { DecisionView } from '../game/skill-ui'
import type { Game } from '../game/types'
import { kingdomPerspective } from './kingdom-perspective'
import { defaultOption } from './room'

type Perspective = ReturnType<typeof kingdomPerspective>

/** Only attach the relation the acting seat can see to a legal target option. */
export function modelOptions(d: DecisionView, perspective?: Perspective) {
  return d.options.map(({ id, label, targetSeat }) => {
    if (perspective) {
      // A concealed range skill can offer the target together with revealing its general.
      const wrapped = /^kgRange:(?:head|deputy):(\d+)$/.exec(id)
      const seat = targetSeat ?? (wrapped ? Number(wrapped[1]) : undefined)
      const target = seat === undefined ? undefined : perspective.players.find(p => p.seat === seat)
      if (target) return { id, label, target }
    }
    return { id, label }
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
