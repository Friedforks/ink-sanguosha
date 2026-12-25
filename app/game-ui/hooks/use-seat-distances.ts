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

function printedSource(player: Player, name: string) {
  if (!visibleSkill(player, name)) return null
  if (player.extraSkills?.includes(name)) return player.extraSkillSources?.[name] ?? ''
  if (player.kingdom) return 'kingdom'
  return player.heroId ?? identityHero(player.hero,player.edition)?.heroId ?? ''
}

// The HP threshold belongs to the original identity skill only. A current-round
// charge or a formation bonus is projected explicitly, without exposing hidden generals.
function cavalry(player: Player) {
  const visible = player.statuses?.reduce((acc, status) => {
    acc.out += status.distance?.out ?? 0
    acc.in += status.distance?.in ?? 0
    return acc
  }, {out:0, in:0}) ?? {out:0, in:0}
  const source = printedSource(player, '义从')
  if (source === null || source === 'kingdom' || source === 'mobile:identity:587') return visible
  if (source === 'mobile:identity:381') {
    visible.out += player.hp - 1
    visible.in += player.maxHp - player.hp - 1
  } else {
    visible.out += Number(player.hp > 2)
    visible.in += Number(player.hp <= 2)
  }
  return visible
}

const equipment = (p: Player, type: string) => p.equip.find(c => cardMeta[c.name]?.type === type)
const status = (p: Player, id: string) => p.statuses?.find(s => s.id === id)
const value = (p: Player, id: string) => Number(status(p, id)?.value) || 0
// A trapped card occupies a mount slot but has no distance modifier of its own.
function mountEffect(player: Player, type: '+1马' | '-1马') {
  const mount = equipment(player, type)
  return Number(!!mount && mount.name !== '陷坚·' + type)
}
function elephant(player: Player) {
  return Number(value(player,'armor') > 0 && printedSource(player,'御象') === 'mobile:identity:579')
}
function fromSeat(player: Player, id: string, source: number) {
  return !!player.statuses?.some(s => s.id === id && s.sourceSeat === source)
}

export function rangeCard(name?: string): RangeCard | null {
  if (name === '杀' || name === '火杀' || name === '雷杀') return '杀'
  return name === '顺手牵羊' || name === '兵粮寸断' ? name : null
}

/** Advisory geometry from this viewer's projection. Target decisions always come from the server. */
export function seatDistances(players: Player[], from: number | undefined, card: RangeCard = '杀', tableOrder?:number[], handCardId?:number) {
  const results: Record<number, SeatDistance> = {}
  const living = players.filter(p => p.alive).sort((a, b) => tableOrder?tableOrder.indexOf(a.seat)-tableOrder.indexOf(b.seat):a.seat - b.seat)
  const start = living.findIndex(p => p.seat === from)
  if (start < 0) return results
  const source = living[start]
  // Only the actual private hand projection can authorize a suit-based hover hint.
  // No card data is reconstructed for observers or for an old hover after a move.
  const hovering = handCardId == null ? undefined : source.hand?.find(c => c.id === handCardId && rangeCard(c.name) === card)
  const clubVerse = hovering?.suit === '梅花' && !!status(source, 'farVerse')
  const weapon = equipment(source, '武器')
  const swordBonus = value(source, 'wu-sword') + value(source, 'farTraining')
  const bow = printedSource(source, '弓骑')
  const attack = (weapon ? cardMeta[weapon.name]?.range ?? 1 : 1) + swordBonus + (bow === 'mobile:identity:589' ? 4 : 0)
  const infiniteAttack = status(source, 'tianyi')?.value === '赢' || !!status(source, 'gongqi') ||
    bow === 'mobile:identity:366' && !!(equipment(source,'+1马') || equipment(source,'-1马'))
  const attackRange = infiniteAttack ? Infinity : attack
  const supply = card === '兵粮寸断' ? printedSource(source, '断粮') : null
  // 谋徐晃's no-distance supply is a separate virtual use, never a physical card bonus.
  const supplyRange = supply !== null && supply !== 'mobile:identity:275' && supply !== 'mobile:identity:441' ? 2 : 1
  const baseRange = card === '杀' ? attackRange
    : visibleSkill(source, '奇才') ? Infinity : Math.max(status(source, 'limu') ? attackRange : 1, supplyRange)
  const fieldCount = visibleSkill(source, '屯田') ? value(source, 'fields') : 0
  const pursuit = printedSource(source, '追击') === 'mobile:identity:69'
  const factions = new Set(living.map(p => p.faction).filter(Boolean)).size
  const freeSlash = card === '杀' && (status(source, 'jiangchi')?.tone === 'positive' ||
    !!status(source, 'eastMight') || value(source, 'farWuyi') >= 3)
  const approach = mountEffect(source, '-1马') + Number(visibleSkill(source, '马术')) +
    cavalry(source).out + fieldCount + value(source, 'benxi') + value(source, 'eastPlot') +
    elephant(source) + Number(status(source,'eastYang')?.value === '阳') +
    (visibleSkill(source, '千驹') ? Math.max(0,source.maxHp-source.hp) : 0) +
    (visibleSkill(source, '撷芳') ? living.filter(p=>p.gender==='女').length : 0)
  living.forEach((target, index) => {
    const gaps = Math.abs(index - start)
    const ring = Math.min(gaps, living.length - gaps)
    const range = supply === 'mobile:identity:275' && target.handCount >= source.handCount ? Infinity : baseRange
    const guard = mountEffect(target, '+1马') + Number(visibleSkill(target, '飞影') || !!status(target,'kg-heyi')) +
      cavalry(target).in + value(target, 'westDistance') + value(target,'eastYanpuShelterBonus') +
      elephant(target) + Number(status(target,'eastYang')?.value === '阴') +
      (printedSource(target, '据辽') === 'mobile:identity:391' ? Math.max(0,factions - 1) : 0)
    const fixed = (pursuit && source.hp >= target.hp) || fromSeat(target, 'fenxun', source.seat) ||
      fromSeat(target, 'westFear', source.seat) || fromSeat(target, 'westDance', source.seat)
    const distance = index === start ? 0 : fixed ? 1 : Math.max(1, ring + guard - approach)
    const override = clubVerse || !!status(source, 'jueyan-range') || status(target, 'xianzhen-target')?.sourceSeat === from ||
      status(target, 'xiongluan-target')?.sourceSeat === from || freeSlash ||
      (card === '杀' && (fromSeat(target, 'north-wusheng', source.seat) ||
        fromSeat(target, 'eastGrudge', source.seat) || fromSeat(source, 'eastGrudge', target.seat) ||
        fromSeat(source, 'eastBesieged', target.seat)))
    results[target.seat] = { distance, range, inRange: index !== start && (override || distance <= range) }
  })
  return results
}

export function useSeatDistances(players: Player[], from: number | undefined, card: RangeCard | Card | null, tableOrder?:number[]) {
  const name = typeof card === 'string' ? card : rangeCard(card?.name)
  const id = typeof card === 'string' ? undefined : card?.id
  return useMemo(() => seatDistances(players, from, name ?? '杀',tableOrder,id), [players, from, name,tableOrder,id])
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
  const hovered = hover?.key === matchKey ? hand?.find(c => c.id === hover.id) : undefined
  return hovered && rangeCard(hovered.name) ? hovered : null
}

