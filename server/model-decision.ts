import type { DecisionView } from '../game/skill-ui'
import type { pendingJudgment } from '../game/reveals'
import type { modelTable } from './model-context'
import { modelOptions } from './kingdom-model-actions'

/** Build from the same seat-visible snapshot that travels with this decision. */
export function modelDecision(d: DecisionView, board: ReturnType<typeof modelTable>, multiCards?: DecisionView['multiCards'], judgment?: ReturnType<typeof pendingJudgment>) {
  const options = modelOptions(d, board.kingdomPerspective)
  const candidates = new Set(options.flatMap(o => o.target ? [o.target.seat] : []))
  // The snapshot retains the last completed play between cards. Only a live play has participants here.
  const play = board.resolving.findLast(r => r.phase === 'resolving')
  const skillFocus = board.players.map(p => {
    const roles: string[] = []
    if (p.seat === d.seat) roles.push('本席')
    if (p.seat === judgment?.seat) roles.push('判定角色')
    if (judgment && p.seat === d.seat) roles.push('改判者')
    if (p.seat === play?.source) roles.push(judgment ? '外层出牌者' : '出牌者')
    if (p.seat === play?.currentTarget) roles.push(judgment ? '外层牌目标' : '当前目标')
    else if (play?.targets.some(t => t.seat === p.seat && t.state === 'pending')) roles.push(judgment ? '外层待结算目标' : '待结算目标')
    if (!judgment && p.seat === play?.responder) roles.push('应答者')
    if (board.currentSkill?.selectedSeats.includes(p.seat)) roles.push('已选目标')
    if (candidates.has(p.seat)) roles.push('备选目标')
    const skillStates = p.skills.flatMap(({name,source,status}) =>
      status ? [{name, ...(source ? {source} : {}), status}] : [])
    return { seat:p.seat, seatLabel:(p.seat+1)+'号席', skills:p.skills.map(s => s.name),
      ...(skillStates.length ? {skillStates} : {}), ...(roles.length ? {roles} : {}) }
  })
  return {...d, options, skillFocus, ...(judgment ? {judgment} : {}), ...(multiCards ? {multiCards} : {})}
}
