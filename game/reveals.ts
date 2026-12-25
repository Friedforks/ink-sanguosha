import { frontier } from './expansions/frontier'
import { effectiveSuit } from './shared'
import { describeCard, journal } from './match-memory'
import { revealStepName } from './reveal-steps'
import type { Card, Game, Task } from './types'

export type RevealStep =
  | 'judge'
  | 'replace'
  | 'result'
  | 'show'
  | 'pick'
  | 'discard'
  | 'use'
  | 'respond'
  | 'resolve'
export const revealWindow = 192
export interface PublicReveal {
  seq: number
  publicOrder?: number
  group: number
  step: RevealStep
  title: string
  cards: Card[]
  seat?: number
  captions?: string[]
  note?: string
  hero?: string
}

/** Only call once the rules have made these exact cards public. No decision options are copied. */
export function reveal(
  g: Game,
  step: RevealStep,
  title: string,
  ids: number[],
  details: Partial<
    Pick<PublicReveal, 'group' | 'seat' | 'captions' | 'note' | 'hero'>
  > = {},
) {
  if(step==='show')for(const rule of frontier(g,'shown'))rule.shown?.(g,details.seat,ids)
  const rows = (g.reveals ??= [])
  const seq = (rows.at(-1)?.seq ?? 0) + 1
  rows.push({
    seq,
    publicOrder: seq + (g.events?.at(-1)?.seq ?? 0),
    group: details.group ?? seq,
    step,
    title,
    cards: ids.map((id) => ({ ...g.cards[id] })),
    ...(details.seat !== undefined ? { seat: details.seat } : {}),
    ...(details.captions ? { captions: [...details.captions] } : {}),
    ...(details.note ? { note: details.note } : {}),
    ...(details.hero ? { hero: details.hero } : {}),
  })
  if (rows.length > revealWindow) rows.splice(0, rows.length - revealWindow)
  const context = [
    details.seat == null ? '' : g.players[details.seat].name,
    details.hero,
    details.note,
  ]
    .filter(Boolean)
    .join(' · ')
  journal(g).rows.push([
    -1,
    'reveal',
    title + ' · ' + revealStepName[step],
    context,
    ids.map(
      (id, i) =>
        (details.captions?.[i] ? details.captions[i] + ' ' : '') +
        describeCard(g, id),
    ),
  ])
  return seq
}

export function revealUse(
  g: Game,
  step: 'use' | 'respond',
  seat: number,
  name: string,
  ids: number[],
  skill?: string,
  nature?: string,
) {
  const title = name==='杀'&&nature==='fire'?'火杀':name==='杀'&&nature==='thunder'?'雷杀':name
  const converted = ids.length !== 1 || g.cards[ids[0]].name !== title
  const note = converted
    ? (skill ? skill + ' · ' : '') +
      (ids.length ? '作为' : '视为') +
      '「' +
      title +
      '」'
    : skill
  reveal(g, step, title, ids, { seat, note })
}

const judges: Record<string, string> = {
  armorResult: '八卦阵',
  cardIronResult: '铁骑',
  fireDoubleResult: '双雄',
  luoshenResult: '洛神',
  ganglie: '刚烈',
  windLightningResult: '雷击',
  windNightmareResult: '武魂',
  forestTyrantResult: '暴虐',
  mountField: '屯田',
  northModestResult: '逊节',
  mountElegyResult: '悲歌',
  fameAmbushResult: '潜袭',
  fameSecretDraw: '秘计',
  fameHuituoResult: '恢拓',
}
export function judgmentName(then: Task) {
  if (then.k === 'btIronSuit') return '界铁骑'
  if (then.k === 'btGangLie') return '界刚烈'
  return then.k === 'cardDelayedResult'
    ? String(then.name)
    : (then.judgeName ?? judges[then.k] ?? '判定')
}
export function judgmentOutcome(g: Game, seat: number, id: number, then: Task, judgeRank?:number) {
  const card = g.cards[id],
    suit = effectiveSuit(g, seat, id)
  const red = suit === '红桃' || suit === '方块'
  const rank=judgeRank??card.rank
  const changed = judgeRank?'真仪视为'+suit+rank+' · ':suit !== card.suit ? '红颜视为' + suit + ' · ' : ''
  const outcomes: Record<string, string> = {
    乐不思蜀:
      suit === '红桃' ? '判定未生效，正常出牌' : '判定生效，跳过出牌阶段',
    兵粮寸断:
      suit === '梅花' ? '判定未生效，正常摸牌' : '判定生效，跳过摸牌阶段',
    闪电:
      suit === '黑桃' && rank >= 2 && rank <= 9
        ? '命中，结算三点雷电伤害'
        : '未命中，传递闪电',
    定品: red ? '陈群翻面' : '受伤角色按已损体力摸牌',
    八卦阵: red ? '红色，视为打出闪' : '黑色，未打出闪',
    先天八卦阵: suit!=='黑桃'?'非黑桃，视为闪':'黑桃，判定失败',
    筹策: red?'令一人摸牌':'弃置一张牌',
    八阵: red ? '红色，视为打出闪' : '黑色，未打出闪',
    铁骑: red ? '红色，此杀不能用闪响应' : '黑色，可正常出闪',
    界铁骑: '目标须弃置一张' + suit + '牌才可使用闪',
    界刚烈: red ? '红色，对伤害来源造成一点伤害' : '黑色，弃置伤害来源一张牌',
    双雄: '本回合可用' + (red ? '黑' : '红') + '色手牌当决斗',
    洛神: red ? '红色，洛神结束' : '黑色，可获得判定牌并继续判定',
    刚烈: suit === '红桃' ? '红桃，刚烈未生效' : '刚烈生效',
    恢拓: red ? '红色，判定角色回复一点体力' : '黑色，判定角色摸' + then.n + '张牌',
    雷击: suit === '黑桃' ? '黑桃，结算两点雷电伤害' : '雷击未命中',
    武魂: ['桃', '桃园结义'].includes(card.name)
      ? '逃过武魂'
      : '武魂生效，判定角色死亡',
    暴虐: suit === '黑桃' ? '黑桃，主公回复一点体力' : '未触发回复',
    屯田: suit === '红桃' ? '红桃，此牌不成为田' : '可将判定牌置为田',
    逊节: red ? '红色，减少一点伤害' : '未减少伤害',
    悲歌: {
      无花色: '无花色，不生效',
      红桃: then.upgraded?'受伤者回复'+then.n+'点体力':'受伤者回复一点体力',
      方块: then.upgraded?'受伤者摸三张牌':'受伤者摸两张牌',
      梅花: '伤害来源弃两张牌',
      黑桃: '伤害来源翻面',
    }[suit],
  }
  return changed + (outcomes[judgmentName(then)] ?? '判定花色为' + suit)
}

/** Only the acting seat receives its legal substitutions. Never expose the queued tasks or future judges. */
export function pendingJudgment(g: Game, viewer: number) {
  const d = g.decision
  if (!d || d.seat !== viewer) return
  const judge = d.options.find(o => o.id === 'pass')?.next.find(t => t.k === 'rejudge')
  if (!judge?.then || !g.players[judge.seat] || !g.cards[judge.card]) return
  const seat: number = judge.seat
  const alternatives = d.options.flatMap(o => {
    const replacement = o.next.find(t => t.k === 'replaceJudge' || t.k === 'windReplaceJudge')
    if (!replacement || !g.cards[replacement.card]) return []
    return [{optionId: o.id, effectiveSuit: effectiveSuit(g, seat, replacement.card),
      outcome: judgmentOutcome(g, seat, replacement.card, judge.then)}]
  })
  return {seat, seatLabel: (seat + 1) + '号席', reason: judgmentName(judge.then),
    card: {...g.cards[judge.card]}, effectiveSuit: effectiveSuit(g, seat, judge.card),
    ifUnchanged: judgmentOutcome(g, seat, judge.card, judge.then), alternatives}
}
