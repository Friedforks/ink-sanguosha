import type { Card, Suit } from './catalog'

// Each row is a complete suit from ace through king. See docs/expansions/military-deck.md.
const rows: Record<Suit, string> = {
  黑桃: '古锭刀 藤甲 酒 雷杀 雷杀 雷杀 雷杀 雷杀 酒 兵粮寸断 铁索连环 铁索连环 无懈可击',
  红桃: '无懈可击 火攻 火攻 火杀 桃 桃 火杀 闪 闪 火杀 闪 闪 无懈可击',
  梅花: '白银狮子 藤甲 酒 兵粮寸断 雷杀 雷杀 雷杀 雷杀 酒 铁索连环 铁索连环 铁索连环 铁索连环',
  方块: '朱雀羽扇 桃 桃 火杀 火杀 闪 闪 闪 酒 闪 闪 火攻 骅骝',
}

export const militaryDeck: Card[] = (Object.keys(rows) as Suit[]).flatMap(suit =>
  rows[suit].split(' ').map((name, index) => ({ name, suit, rank: index + 1 })),
)

export function slashNature(name: string) {
  if (name === '火杀') return 'fire'
  if (name === '雷杀') return 'thunder'
  return undefined
}
