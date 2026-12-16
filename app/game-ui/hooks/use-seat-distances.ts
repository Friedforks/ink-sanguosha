import { useEffect, useMemo, useState, type RefObject } from 'react'
import { cardMeta, identityHero } from '../../../game/catalog'
import { kingdomHero } from '../../../game/kingdoms-catalog'
import type { Card, Player } from '../types'

export type RangeCard = '杀' | '顺手牵羊' | '兵粮寸断'
export type SeatDistance = { distance: number; range: number; inRange: boolean }

function visibleSkill(player: Player, name: string) {
  if (player.silenced || player.disabledSkills?.includes(name)) return false
  if (player.extraSkills?.includes(name)) return true
  if (player.kingdom) {
    const pair = player.kingdom
    return (['head', 'deputy'] as const).some(slot => {
      const hero = pair[slot]
      return hero && pair[slot === 'head' ? 'headShown' : 'deputyShown'] &&
        !player.statuses?.some(s => s.id === 'sever-' + slot) &&
        kingdomHero(hero,player.kingdom?.edition)?.skills.some(s => s.name === name)
    })
  }
  return !!identityHero(player.hero,player.edition,player.heroId)?.skills.some(s => s.name === name)
}

const equipment = (p: Player, type: string) => p.equip.find(c => cardMeta[c.name]?.type === type)
const status = (p: Player, id: string) => p.statuses?.find(s => s.id === id)

export function rangeCard(name?: string): RangeCard | null {
  if (name === '杀' || name === '火杀' || name === '雷杀') return '杀'
  return name === '顺手牵羊' || name === '兵粮寸断' ? name : null
}

/** Advisory geometry from this viewer's projection. Target decisions always come from the server. */
export function seatDistances(players: Player[], from: number | undefined, card: RangeCard = '杀') {
  const results: Record<number, SeatDistance> = {}
  const living = players.filter(p => p.alive).sort((a, b) => a.seat - b.seat)
  const start = living.findIndex(p => p.seat === from)
  if (start < 0) return results
  const source = living[start]
  const weapon = equipment(source, '武器')
  const swordBonus = Number(status(source, 'wu-sword')?.value) || 0
  const attack = (weapon ? cardMeta[weapon.name]?.range ?? 1 : 1) + swordBonus
  const infiniteAttack = status(source, 'tianyi')?.value === '赢' || !!status(source, 'gongqi')
  const attackRange = infiniteAttack ? Infinity : attack
  const range = card === '杀' ? attackRange
    : visibleSkill(source, '奇才') ? Infinity : Math.max(status(source, 'limu') ? attackRange : 1,
      card === '兵粮寸断' && visibleSkill(source, '断粮') ? 2 : 1)
  const fieldCount = visibleSkill(source, '屯田') ? Number(status(source, 'fields')?.value) || 0 : 0
  const approach = Number(!!equipment(source, '-1马')) + Number(visibleSkill(source, '马术')) +
    Number(visibleSkill(source, '义从') && source.hp > 2) + fieldCount + (Number(status(source, 'benxi')?.value) || 0)
  living.forEach((target, index) => {
    const gaps = Math.abs(index - start)
    const ring = Math.min(gaps, living.length - gaps)
    const guard = Number(!!equipment(target, '+1马')) + Number(visibleSkill(target, '飞影')) +
      Number(visibleSkill(target, '义从') && target.hp <= 2)
    const fixed = status(target, 'fenxun')?.sourceSeat === source.seat
    const distance = index === start ? 0 : fixed ? 1 : Math.max(1, ring + guard - approach)
    const override = !!status(source, 'jueyan-range') || status(target, 'xianzhen-target')?.sourceSeat === from ||
      status(target, 'xiongluan-target')?.sourceSeat === from || (card === '杀' && status(source, 'jiangchi')?.tone === 'positive')
    results[target.seat] = { distance, range, inRange: index !== start && (override || distance <= range) }
  })
  return results
}

export function useSeatDistances(players: Player[], from: number | undefined, card: RangeCard | null) {
  return useMemo(() => seatDistances(players, from, card ?? '杀'), [players, from, card])
}

/** Event delegation also covers keyboard focus and the collapsible mobile hand. */
export function useHandRangePreview(stage: RefObject<HTMLDivElement | null>, hand: Card[] | undefined, matchKey: string) {
  const [hover, setHover] = useState<{ key: string; id: number } | null>(null)
  useEffect(() => {
    const root = stage.current?.closest('.battle-workspace')
    if (!root) return
    function select(node: EventTarget | null) {
      const item = node instanceof Element ? node.closest<HTMLElement>('[data-hand-card]') : null
      setHover(item ? {key: matchKey, id: Number(item.dataset.handCard)} : null)
    }
    function enter(event: Event) { select(event.target) }
    function leave(event: Event) { select((event as FocusEvent | PointerEvent).relatedTarget) }
    root.addEventListener('pointerover', enter)
    root.addEventListener('focusin', enter)
    root.addEventListener('pointerout', leave)
    root.addEventListener('focusout', leave)
    return () => {
      root.removeEventListener('pointerover', enter)
      root.removeEventListener('focusin', enter)
      root.removeEventListener('pointerout', leave)
      root.removeEventListener('focusout', leave)
    }
  }, [stage, matchKey])
  return hover?.key === matchKey ? rangeCard(hand?.find(c => c.id === hover.id)?.name) : null
}

