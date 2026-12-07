import type { Game } from './types'
import { describeCard } from './match-memory'

/** Status shown on the player's portrait and in the model's current table view. */
export function seatStatus(g: Game, seat: number, canSeePrivate: boolean): string[] {
  const f = g.players[seat].flags
  const status: string[] = []
  function cardZone(title: string, cards: number[] | undefined, displayFaces: boolean) {
    if (cards?.length) status.push(title + ' · ' + (displayFaces ? cards.map(id => describeCard(g, id)).join('、') : cards.length + ' 张'))
  }
  if (f.flipped) status.push('武将牌背面朝上')
  if (f.chained) status.push('连环')
  if (f.fogFrom?.length) status.push('大雾')
  if (f.galeFrom?.length) status.push('狂风')
  if (f.noJudge) status.push('判定区已废除')
  if (f.closedSlots?.length) status.push('已废除装备栏 · ' + f.closedSlots.join('、'))
  if (f.campOwner != null) status.push('持有营标记')
  for (const [name, amount] of [['暴怒', f.rage], ['军略', f.army], ['梦魇', f.nightmare], ['橘', f.oranges], ['忍', f.endurance]] as const) {
    if (typeof amount === 'number') status.push(name + ' · ' + amount)
  }
  cardZone('田', f.fields, true)
  cardZone('任', f.ren == null ? [] : [f.ren], true)
  cardZone('星', f.stars, canSeePrivate)
  cardZone('荣', f.rong, canSeePrivate)
  cardZone('箜声', f.kong, canSeePrivate)
  cardZone('清俭', f.btReserve, canSeePrivate)
  cardZone('谦逊', f.btHidden, canSeePrivate)
  cardZone('破军扣牌', f.mobileArmy, false)
  if (g.phase !== '选将' && g.players[seat].hero === '界曹植') {
    const stats = g.stats?.seats[seat]
    const damage = (stats?.dealt ?? 0) + (stats?.taken ?? 0)
    status.push(f.jieChengzhang ? '成章已觉醒 · 酒诗已升级' : '成章 · 累计伤害 ' + damage + ' / 7')
  }
  if (f.btSubstitute) status.push('替身 · 未造成伤害的杀可收回')
  if (f.btNaked) status.push('裸衣 · 杀与决斗伤害增加')
  if (g.turn.btOath?.[seat] !== undefined) status.push('义绝 · 本回合禁用手牌')
  if (g.turn.btSilenced?.[seat]) status.push('本回合非锁定技失效')
  if (f.avatars?.length) {
    status.push('化身 · ' + (canSeePrivate ? f.avatars.join('、') : f.avatars.length + ' 张'))
    if (f.avatarHero) status.push('当前化身 · ' + f.avatarHero + '／' + f.avatarSkill)
  }
  for (const name of ['拒战', '成略', '贞良', '审时']) {
    if (f[name] !== undefined) status.push(name + ' · ' + (f[name] ? '阴' : '阳'))
  }
  return status
}
