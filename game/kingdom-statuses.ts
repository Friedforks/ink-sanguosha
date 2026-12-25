import { kingdomCanShow, kingdomSkills } from './kingdoms'
import { kingdomSwordBonus } from './kingdoms-cards'
import { describeCard } from './match-memory'
import type { SeatStatus } from './status-types'
import type { Game } from './types'

export function kingdomAndRuleStatuses(g: Game, seat: number, canSeePrivate: boolean): SeatStatus[] {
  const player = g.players[seat]
  const statuses: SeatStatus[] = []
  if (!player.alive || g.phase === '选将') return statuses

  const active = seat === g.active
  const turn = g.turn
  if (active && turn.wine > 0) statuses.push({
    id: 'wine', label: '酒', tone: 'positive', value: '+' + turn.wine,
    detail: '本回合使用的下一张【杀】伤害增加' + turn.wine + '点。使用该【杀】时消耗。',
  })
  if (active && turn.skipDraw && g.stack.some(t => t.k === 'drawPhase' && t.seat === seat)) {
    const shortage = turn.shortageSkip?.seat === seat ? turn.shortageSkip : undefined
    statuses.push({
      id: 'skip-draw', label: '跳过摸牌', tone: 'negative', sourceSeat: shortage ? shortage.from : turn.windSkipDraw ? seat : undefined,
      detail: (shortage ? '【兵粮寸断】判定生效，' : turn.windSkipDraw ? '已发动「神速」，' : '') + '本回合将跳过摸牌阶段。',
    })
  }
  if (active && turn.skipPlay && g.stack.some(t => t.k === 'playPhase' && t.seat === seat)) {
    const indulgence = turn.indulgenceSkip?.seat === seat ? turn.indulgenceSkip : undefined
    statuses.push({
      id: 'skip-play', label: '跳过出牌', tone: 'negative', sourceSeat: indulgence?.from,
      detail: (indulgence ? '【乐不思蜀】判定生效，' : '') + '本回合将跳过出牌阶段。',
    })
  }

  const pair = player.kingdom
  if (g.mode !== 'kingdoms' || !pair) return statuses

  // 断肠 publicly names the affected slot even when the general in it is still hidden.
  for (const slot of ['head','deputy'] as const) {
    if (!player.flags.kgDisabledSlots?.includes(slot)) continue
    const position = slot === 'head' ? '主将' : '副将'
    if(player.flags.kgRemovedSlots?.includes(slot)){
      statuses.push({id:'kg-removed-'+slot,label:'移除'+position,tone:'negative',detail:position+'已移除，不能再明置或发动其技能。'})
      continue
    }
    statuses.push({id: 'sever-' + slot, label: '断肠·' + position, tone: 'negative',
      detail: '本局余下时间，' + position + '失去其武将技能。'})
  }
  if (active && kingdomSkills(player).some(s => s.name === '祸水') && !player.flags.silenced) {
    statuses.push({id: 'huoshui', label: '祸水', sourceSeat: seat, tone: 'positive',
      detail: '本回合其他角色不能明置武将牌。'})
  } else if ((!pair.headShown || !pair.deputyShown) && !kingdomCanShow(g,seat)) {
    statuses.push({id: 'huoshui-block', label: '禁止明置', sourceSeat: g.active, tone: 'negative',
      detail: '受「祸水」影响，本回合不能明置暗将。'})
  }
  const to: number | undefined = turn.fenxunTo
  if (to !== undefined && g.players[to]?.alive && (active || seat === to)) {
    statuses.push({id: 'fenxun', label: active ? '奋迅' : '奋迅目标', sourceSeat: g.active,
      tone: active ? 'positive' : 'neutral',
      detail: '本回合，' + (g.active+1) + '号席计算至' + (to+1) + '号席的距离为1。'})
  }
  for (const [flag, name] of [['kingdomXiongyi','雄异'],['nirvanaUsed','涅槃'],['chaosUsed','乱武']] as const) {
    if (player.flags[flag] && (canSeePrivate || kingdomSkills(player).some(s => s.name === name))) {
      statuses.push({id: 'spent-' + name, label: name, value: '已使用', detail: '本局已发动限定技「' + name + '」。'})
    }
  }
  const reserve: number[] | undefined = player.flags.kgLuoshenReserve
  if (reserve?.length) statuses.push({
    id: 'luoshen', label: '洛神', value: reserve.length,
    detail: reserve.map(id => describeCard(g,id)).join('、') + '。「洛神」结束时将这些判定牌一起收入手牌。',
  })
  const bonus = kingdomSwordBonus(g,seat)
  if (bonus) statuses.push({id: 'wu-sword', label: '吴六剑', value: '+' + bonus, tone: 'positive',
    detail: '同势力其他角色装备【吴六剑】，此席的攻击范围增加' + bonus + '。'})
  return statuses
}
