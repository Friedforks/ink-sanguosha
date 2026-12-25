import {militaryDeck} from './military-deck'
import type {Card} from './types'

export const roles = ['主公', '忠臣', '反贼', '内奸'] as const
export type Role = (typeof roles)[number]
export type RoleCounts = Record<Role, number>
export type DraftMode = 'random' | 'free'
export const tableModes = { identity:'经典身份', military8:'八人军争', kingdoms:'经典国战', standard:'纯标准身份', duel1v1:'单挑擂台', team2v2:'欢乐成双', team3v3:'统率三军' } as const
export type TableMode = keyof typeof tableModes
export const competitiveSizes = {duel1v1:2,team2v2:4,team3v3:6} as const
export type CompetitiveMode = keyof typeof competitiveSizes
export function isCompetitive(mode?:string):mode is CompetitiveMode {
  return !!mode && Object.hasOwn(competitiveSizes,mode)
}
export const competitiveSummary = {
  duel1v1:'两人轮选十将，每人暗排三将，击败对方三将获胜。',
  team2v2:'一、四席同队，二、三席同队；消灭对方两将获胜。',
  team3v3:'二、五席为两队主帅，各率两名前锋。击败敌方主帅获胜。',
}

/** Saved identity games predate the deck selector. 精械 changes a name, never the card's position, suit or rank. */
export function savedGameMode(game:{mode?:TableMode;cards:readonly Omit<Card,'id'>[]}):TableMode {
  if(game.mode && game.mode!=='identity') return game.mode
  const standardCount=108
  const military=game.cards.length>=standardCount+militaryDeck.length && militaryDeck.every((expected,i)=>{
    const card=game.cards[standardCount+i]
    if(!card||card.suit!==expected.suit||card.rank!==expected.rank)return false
    return card.name===expected.name||
      (expected.name==='藤甲'&&card.name==='桐油百韧甲')||
      (expected.name==='白银狮子'&&card.name==='照月狮子盔')
  })
  return military?'identity':'standard'
}

export function validModeSize(mode: TableMode, size: number) {
  return Object.hasOwn(tableModes, mode) && Number.isInteger(size) &&
    (isCompetitive(mode) ? size===competitiveSizes[mode] : mode === 'military8' ? size === 8 : size >= (mode === 'kingdoms' ? 4 : 5) && size <= 8)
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
