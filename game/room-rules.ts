import {militaryDeck} from './military-deck'
import type {Card} from './catalog'

export const roles = ['主公', '忠臣', '反贼', '内奸'] as const
export type Role = (typeof roles)[number]
export type RoleCounts = Record<Role, number>
export type DraftMode = 'random' | 'free'
export const tableModes = { identity:'经典身份', military8:'八人军争', kingdoms:'经典国战', standard:'纯标准身份' } as const
export type TableMode = keyof typeof tableModes

/** Saved identity games predate the deck selector. Their physical card catalog is immutable. */
export function savedGameMode(game:{mode?:TableMode;cards:readonly Card[]}):TableMode {
  if(game.mode && game.mode!=='identity') return game.mode
  const standardCount=108
  const military=game.cards.length>=standardCount+militaryDeck.length && militaryDeck.every((expected,i)=>{
    const card=game.cards[standardCount+i]
    return card?.name===expected.name && card.suit===expected.suit && card.rank===expected.rank
  })
  return military?'identity':'standard'
}

export function validModeSize(mode: TableMode, size: number) {
  return Object.hasOwn(tableModes, mode) && Number.isInteger(size) &&
    (mode === 'military8' ? size === 8 : size >= (mode === 'kingdoms' ? 4 : 5) && size <= 8)
}

const composition: Record<number, RoleCounts> = {
  5: { 主公: 1, 忠臣: 1, 反贼: 2, 内奸: 1 },
  6: { 主公: 1, 忠臣: 1, 反贼: 3, 内奸: 1 },
  7: { 主公: 1, 忠臣: 2, 反贼: 3, 内奸: 1 },
  8: { 主公: 1, 忠臣: 2, 反贼: 4, 内奸: 1 },
}

export function roleCounts(size: number): RoleCounts {
  if (!Object.hasOwn(composition, size))
    throw new Error('身份场需要 5 至 8 名玩家')
  return { ...composition[size] }
}

export function roleDeck(size: number): Role[] {
  const counts = roleCounts(size)
  return roles.flatMap((role) => Array<Role>(counts[role]).fill(role))
}
