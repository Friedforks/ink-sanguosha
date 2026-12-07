import type { PublicEvent } from '../../game/types'

/** Replays one publicly confirmed hit. Prevented damage is never inferred. */
export function elementalImpact(event: PublicEvent | null) {
  if (!event || event.type !== 'damage' || !event.nature || event.to === undefined) return null
  const nature = event.nature
  const element = nature === 'fire' ? '火焰' : '雷电'
  const propagated = event.chainOrigin !== undefined
  const from = event.chainOrigin ?? event.from ?? null
  const to = event.to
  const amount = event.amount ?? 1
  const title = element + (propagated ? '传导' : '伤害')
  const route = from === null ? (to + 1) + '号席' : (from + 1) + '号席 → ' + (to + 1) + '号席'
  return { nature, element, propagated, from, to, amount, title, route }
}

export type ElementalImpact = NonNullable<ReturnType<typeof elementalImpact>>
