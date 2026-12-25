import { cardMeta } from '../catalog'
import {
  EVENT_INT_DIM, MAX_SEATS, eventTypeToId, eventStageToId,
  practiceCardToId, KINGDOM_SEAT_FLOAT_DIM,
} from './vocab-v3'
import type { PracticeV3Observation } from './observation-v3'

// Inputs come from this seat's observable tensor. Do not ask the engine for an
// attack distance, which could include a yet-unrevealed skill or private state.
const ranges = new Map<number, number>()
for (const [name, id] of practiceCardToId) {
  if (cardMeta[name]?.type === '武器') ranges.set(id, cardMeta[name].range ?? 1)
}

const played = eventTypeToId.get('card')
const actionStages = new Set(['none', 'start', 'response', 'counter'].map(s => eventStageToId.get(s)))
const categories = [
  ['桃'], ['闪'], ['杀', '火杀', '雷杀'], ['无懈可击'], ['南蛮入侵', '万箭齐发'],
  ['顺手牵羊', '过河拆桥'], ['乐不思蜀', '兵粮寸断'], ['无中生有'],
]
const counts = new Map<number, number>()
categories.forEach((names, index) => {
  for (const name of names) counts.set(practiceCardToId.get(name)!, index)
})

export function publicFeatures(obs: PracticeV3Observation): void {
  const { seatInts: si, seatFloats: sf, globalFeats: gf, eventInts: events,
    seatFloatDim: fd, seatIntDim: id } = obs
  const kingdoms = fd === KINGDOM_SEAT_FLOAT_DIM
  // These slots hold frequencies from the last public actions. The discard
  // pile's size is visible, but card names from unrevealed discards are not.
  const totals = [8, 15, 30, 4, 4, 11, 3, kingdoms ? 6 : 4]
  for (let i = 0; i < events.length; i += EVENT_INT_DIM) {
    if (events[i] !== played || !actionStages.has(events[i + 4])) continue
    const symbol = events[i + 3]
    if (!symbol) continue
    const group = kingdoms && symbol === practiceCardToId.get('知己知彼') ? 5
      : kingdoms && (symbol === practiceCardToId.get('以逸待劳') || symbol === practiceCardToId.get('远交近攻')) ? 7
      : counts.get(symbol)
    if (group != null) gf[28 + group]++
  }
  for (let i = 0; i < totals.length; i++) gf[28 + i] = Math.min(1, gf[28 + i] / totals[i])
  if (gf[0] || !sf[1]) return
  // Base seat distance and visible equipment only. The engine's legal menu
  // still decides which targets are valid after all skill modifiers.
  let living = 0, relative = 0
  for (let i = 0; i < MAX_SEATS; i++) living += sf[i * fd + 1]
  const reach = ranges.get(si[3]) ?? 1
  for (let i = 1; i < MAX_SEATS; i++) {
    if (!sf[i * fd + 1]) continue
    relative++
    const base = Math.min(relative, living - relative)
    const dist = Math.max(1, base + Number(!!si[i * id + 5]) - Number(!!si[6]))
    sf[i * fd + 12] = Math.min(1, dist / 5)
    sf[i * fd + 13] = Number(dist <= reach)
  }
}
