import type { DecisionView } from '../game/skill-ui'
import type { Card } from '../game/types'
import type { pendingJudgment } from '../game/reveals'
import type { modelTable } from './model-context'
import { compactHistory, historyFormat } from './model-history'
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

type Board = ReturnType<typeof modelTable>
type Hero = NonNullable<Board['draft']>[number]
type Decision = Omit<DecisionView, 'options'> & {
  options: (DecisionView['options'][number] & {target?: {seat: number}})[]
  skillFocus?: ReturnType<typeof modelDecision>['skillFocus']
}
type Book = {
  hasHero(hero: Hero): boolean
  skillRef(name: string, description: string): string | undefined
}

function isBoard(data: unknown): data is Board {
  return !!data && typeof data === 'object' && 'players' in data && Array.isArray(data.players) &&
    'history' in data && !!data.history && typeof data.history === 'object' &&
    'timeline' in data.history && Array.isArray(data.history.timeline)
}

/** Serialize the seat-safe projection for chat completions. Engine, replay and local
 * policies continue to use the full structured view. Only reference facts actually
 * present in this request's supplied rulebook or its card zones. */
export function compactModelTurn(visible: Board, decision: Decision, book: Book): ModelTurnPayload
export function compactModelTurn(visible: unknown, decision: Decision, book: Book): {table: unknown; decision: object}
export function compactModelTurn(visible: unknown, decision: Decision, book: Book) {
  return isBoard(visible) ? compactProjectedTurn(visible, decision, book) : {table: visible, decision}
}

export type ModelTurnPayload = ReturnType<typeof compactProjectedTurn>

function compactProjectedTurn(visible: Board, decision: Decision, book: Book) {
  const {history, draft, currentSkill, players, ...board} = visible
  const known = new Map<number, Card>()
  function face(card: Card & {printedName?: string}) {
    known.set(card.id, card)
    return card.printedName ? [card.id, card.name, card.suit, card.rank, card.printedName]
      : [card.id, card.name, card.suit, card.rank]
  }
  function referenceCard<T extends {id: number; name: string; suit: string; rank: number}>(card: T) {
    const earlier = known.get(card.id)
    if (!earlier || earlier.name !== card.name || earlier.suit !== card.suit || earlier.rank !== card.rank) return card
    const {name: _name, suit: _suit, rank: _rank, ...reference} = card
    return reference
  }
  const seats = players.map(({hand, equip, judge, wounds, skills, ...p}) => ({
    ...p, ...(hand ? {hand: hand.map(face)} : {}),
    ...(equip.length ? {equip: equip.map(face)} : {}), ...(judge.length ? {judge: judge.map(face)} : {}),
    ...(wounds ? {wounds: wounds.map(face)} : {}),
    skills: skills.map(({name, description, ...state}) => {
      const ref = book.skillRef(name, description)
      return {name, ...state, ...(ref ? (ref !== name ? {ref} : {}) : {description})}
    }),
  }))
  const table = {
    history: {start: history.start, format: historyFormat, timeline: compactHistory(history.timeline)},
    format: 'hand手牌、equip装备、judge判定、wounds创按[id,牌名,花色,点数,原牌名(若有)]。未列hand即未知，未列equip/judge即为空。currentSkill和multiCards里只有id的牌从这些区域按id查看。技能用ref或name查手册，不在手册的附description。候选武将按名字查手册。',
    ...board, players: seats,
    ...(draft ? {draft: draft.map(hero => book.hasHero(hero) ? hero.name : hero)} : {}),
    ...(currentSkill ? {currentSkill: {...currentSkill, cards: currentSkill.cards.map(referenceCard)}} : {}),
  }
  const {multiCards, skillFocus, options, ...header} = decision
  return {table, decision: {
    ...header,
    options: options.map(({target, ...option}) => ({
      ...option,
      ...(target ? {target: {seat: target.seat}} : {}),
    })),
    ...(skillFocus ? {skillFocus: skillFocus.filter(p => p.roles?.length).map(({seat, roles}) => ({seat, roles}))} : {}),
    ...(multiCards ? {multiCards: {...multiCards, cards: multiCards.cards.map(referenceCard)}} : {}),
  }}
}
