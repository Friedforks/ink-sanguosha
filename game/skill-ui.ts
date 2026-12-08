import type { Card, Game } from './types'
import {cardBatch,cardZone,type MultiCards} from './multi-cards'

export type SkillClass = '主动' | '转化' | '触发' | '锁定' | '限定' | '觉醒' | '转换'
const groups: Record<SkillClass, readonly string[]> = {
  主动: ['仁德','激将','制衡','苦肉','反间','结姻','青囊','离间','强袭','驱虎','天义','缔盟','神愤','无前','黄天','挑衅','制霸','直谏','飞军','罪论','决堰','魄袭','攻心','清侧','怀柔','极略'],
  转化: ['武圣','龙胆','奇袭','国色','倾国','急救','乱击','火计','看破','连环','断粮','酒池','蛊惑','急袭','龙魂'],
  触发: ['奸雄','护驾','反馈','鬼才','刚烈','突袭','裸衣','天妒','遗计','洛神','观星','铁骑','集智','克己','英姿','流离','连营','枭姬','闭月',
    '节命','双雄','猛进','放逐','行殇','颂威','再起','烈刃','英魂','好施','暴虐','琴音','七星','狂风','大雾','归心',
    '神速','据守','烈弓','天香','不屈','雷击','鬼道','巧变','屯田','放权','激昂','固政','悲歌','化身','新生','奇制','进趋','荐降','遗礼','整论','溃诛','立军','恃才','明任','镇骨','征荣','往烈','良姻','箜声','从谏','伪帝','涉猎','连破','摧克','夺锐','劫营'],
  锁定: ['空城','咆哮','马术','奇才','救援','谦逊','无双','血裔','八阵','祸首','巨象','肉林','崩坏','完杀','帷幕','狂暴','无谋','飞影',
    '狂骨','红颜','享乐','断肠','兵略','怀橘','掣政','寸目','父荫','谦节','庸肆','武神','武魂','忍戒','绝境','结营','军略','止啼'],
  限定: ['涅槃','乱武','业炎','雄乱','绽火'],
  觉醒: ['凿险','志继','若愚','魂姿','鸿举','破势','拜印'],
  转换: ['审时','拒战','成略','贞良','龙怒'],
}
export const skillClasses: Record<string, SkillClass> = Object.fromEntries(
  (Object.keys(groups) as SkillClass[]).flatMap(kind => groups[kind].map(name => [name,kind])),
)
export const acquiredDescriptions: Record<string,string> = {
  急袭:'出牌阶段，你可以将一张田当顺手牵羊使用。',
  极略:'弃一枚忍，可发动鬼才、放逐、集智、制衡，或在出牌阶段获得完杀直到本回合结束。',
  怀柔:'出牌阶段，你可以重铸装备牌，每重铸一张，弃置该牌并摸一张。',
  清侧:'出牌阶段，你可以移去一张荣，弃置场上的一张牌。',
}
export type Layout = { top: number[]; bottom: number[] }
export type SkillCard = Card & { zone: '手牌' | '装备' | '明牌' | '观星' | '星' | '田' | '荣' | '箜' | '任' | '创' | '所见手牌' | '判定区' }
export type SkillDecisionUI = {
  mode: 'menu' | 'choose' | 'stargaze'
  name?: string
  cards: SkillCard[]
  selected: number[]
  selectedSeats: number[]
  revealed: number[]
  layout?: Layout
}
export type DecisionOption = {
  id: string
  label: string
  targetSeat?: number
  cardId?: number
  skillName?: string
}
export type DecisionView = {
  id: string
  seat: number
  prompt: string
  options: DecisionOption[]
  skillUI?: SkillDecisionUI
  multiCards?: MultiCards
}

/** The existing "keep" continuation contains the complete proposed layout, including older saved decisions. */
export function currentStargaze(g: Game): Layout | null {
  const layout = g.decision?.options.find((o) => o.id === 'keep')?.next[0]
  if (
    layout?.k !== 'arrange' ||
    !Array.isArray(layout.top) ||
    !Array.isArray(layout.bottom)
  )
    return null
  return { top: [...layout.top], bottom: [...layout.bottom] }
}

export function validStargaze(
  current: Layout,
  value: unknown,
): value is Layout {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Layout>
  if (!Array.isArray(candidate.top) || !Array.isArray(candidate.bottom))
    return false
  const offered = [...current.top, ...current.bottom]
  if (candidate.top.length + candidate.bottom.length !== offered.length)
    return false
  const ids = [...candidate.top, ...candidate.bottom]
  return (
    new Set(ids).size === ids.length &&
    ids.every((id) => Number.isInteger(id) && offered.includes(id))
  )
}

/** Only call for the authenticated person playing this seat. Never attach private card faces to public views. */
export function humanDecision(g: Game, d: DecisionView): DecisionView {
  const stored = g.competition?.pending[d.seat]??g.decision
  if (!stored || stored.id !== d.id || stored.seat !== d.seat) return d
  const batch=cardBatch(g)
  if(batch)d={...d,multiCards:batch.ui}
  const ctx = stored.skillContext,
    layout = currentStargaze(g)
  const options = d.options.map((option, index) => {
    const next = stored.options[index]?.next
    const revealingChain = next?.[0]?.k === 'kgShow' &&
      (next[1]?.k === 'militaryRecast' || next[1]?.k === 'cardSelect' && next[1].conversion === '连环')
    const task = next?.[revealingChain ? 1 : 0]
    const actionId = revealingChain ? option.id.replace(/^kg:(?:head|deputy):/, '') : option.id
    const card = /^(?:card|add|equip|visible|liuli|discard|axe|wusheng|longdan|qixi|guose|shuangxiong|huoji|lianhuan|jiuchi|duanliang|spear|jixi|qiaobian|move|pick|horse|guidao):(\d+)$/.exec(actionId)
    const cardId = task?.k === 'militaryRecast' || task?.k === 'kingdomRecast' || task?.k === 'tRecast'
      ? task.card : card ? Number(card[1]) : undefined
    const name = option.id.startsWith('skill:') ? option.id.slice(6) :
      task?.k === 'cardSelect' ? task.conversion :
      task?.k === 'payResponse' ? task.skill :
      task?.k === 'mountSoul' ? '龙魂' :
      task?.k === 'militaryRecast' ? task.skill :
      task?.k === 'tRecast' ? '怀柔' :
      task?.k === 'windBluffCard' ? '蛊惑' :
      task?.k === 'mountShift' ? '巧变' :
      option.id === 'lord' && task?.k === 'skillEvent' ? task.name : undefined
    return {
      ...option,
      ...(cardId !== undefined ? { cardId } : {}),
      ...(name && Object.hasOwn(skillClasses, name)
        ? { skillName: String(name) }
        : {}),
    }
  })
  if (!ctx && !layout && !options.some((o) => o.skillName))
    return { ...d, options }
  const selected = ctx?.selectedCards ?? [],
    revealed = ctx?.revealed ?? [],
    p = g.players[d.seat]
  const visibleIds = layout
    ? [...layout.top, ...layout.bottom]
    : [
        ...options.flatMap((o) => (o.cardId === undefined ? [] : [o.cardId])),
        ...selected,
        ...revealed,
      ]
  const cards: SkillCard[] = [...new Set(visibleIds)]
    .filter((id) => g.cards[id])
    .map((id) => ({
      ...g.cards[id],
      zone: layout ? '观星' : cardZone(g,d.seat,id),
    }))
  return {
    ...d,
    options,
    skillUI: {
      mode: layout ? 'stargaze' : ctx ? 'choose' : 'menu',
      name: layout ? '观星' : ctx?.skill,
      selected: [...selected],
      selectedSeats: [...(ctx?.selectedSeats ?? [])],
      revealed: [...revealed],
      cards,
      ...(layout ? { layout } : {}),
    },
  }
}
