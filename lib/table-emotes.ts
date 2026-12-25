export const tableEmotes = {
  egg: { label: '臭鸡蛋', glyph: '🥚', action: '丢了一个臭鸡蛋' },
  bomb: { label: '炸弹', glyph: '💣', action: '抛来一枚炸弹' },
  flower: { label: '鲜花', glyph: '🌹', action: '送了一朵鲜花' },
  seal: { label: '玉玺', glyph: '👑', action: '亮出了擅立所授的玉玺' },
  tea: { label: '清茶', glyph: '🍵', action: '敬了一盏清茶' },
} as const
export type EmoteKind = keyof typeof tableEmotes
export type TableEmote = {
  seq: number
  from: number
  to: number
  kind: EmoteKind
  at: number
}
export const emoteCooldown = 3000
