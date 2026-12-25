import { ringOffset, seatAt } from '../../game/seat-order'
import { cardMeta } from '../../game/catalog'
import {
  EVENT_INT_DIM,
  GLOBAL_DIM,
  HAND_INT_DIM,
  MAX_EVENTS,
  MAX_HAND,
  MAX_SEATS,
  OMNI_SEAT_FLOAT_DIM,
  PHASES,
  SEAT_FLOAT_DIM,
  SEAT_INT_DIM,
  cardNameToId,
  cardTypeToId,
  classifyPrompt,
  eventTypeToId,
  factionToId,
  heroToId,
  lookupSymbolId,
  roleToIndex,
  suitToId,
} from '../../game/practice/vocab'
import type { ReplayFrame, ReviewObservation } from '../../lib/replay'

const clamp01 = (v: number) => (!Number.isFinite(v) ? 0 : v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * Reconstructs a valid ReviewObservation from any full-scope ReplayFrame when
 * native server-side sampling (`frame.review`) is absent (e.g., 8-player,
 * 1v1, or previously archived matches).
 */
export function synthesizeReviewObservation(
  frames: ReplayFrame[],
  index: number,
): ReviewObservation | undefined {
  const frame = frames[index]
  if (!frame || frame.winner || frame.pending === null || frame.round < 1) return
  const players = frame.players
  const n = players.length
  if (n < 2 || n > MAX_SEATS) return

  const seat = frame.pending
  if (seat < 0 || seat >= n) return
  const selfP = players[seat]

  // --- 1. Global features [GLOBAL_DIM = 40] ---
  const global = new Array<number>(GLOBAL_DIM).fill(0)
  const phaseIdx = PHASES.indexOf(frame.phase as (typeof PHASES)[number])
  global[phaseIdx >= 0 ? phaseIdx : 7] = 1
  global[8] = clamp01(frame.round / 25)
  global[9] = clamp01(frame.deckCount / 108)
  global[10] = clamp01(frame.discardCount / 108)
  global[11] = n / MAX_SEATS

  let aliveCount = 0
  let deadRebels = 0
  let deadLoyalists = 0
  let deadRenegades = 0
  let lordHpRatio = 0
  for (const p of players) {
    if (p.alive) {
      aliveCount++
      if (p.role === '主公' && p.maxHp > 0) lordHpRatio = clamp01(p.hp / p.maxHp)
    } else {
      if (p.role === '反贼') deadRebels++
      else if (p.role === '忠臣') deadLoyalists++
      else if (p.role === '内奸') deadRenegades++
    }
  }
  global[12] = aliveCount / MAX_SEATS
  const myRoleIdx = roleToIndex.get(selfP.role ?? '')
  if (myRoleIdx !== undefined) global[13 + myRoleIdx] = 1
  global[17] = frame.active === seat ? 1 : 0
  global[18] = ringOffset(frame.active,seat,n,frame.tableOrder) / MAX_SEATS
  const prompt = frame.choice?.prompt ?? ''
  const promptType = classifyPrompt(prompt)
  global[23] = promptType / 18
  global[25] = deadRebels / 4
  global[26] = deadLoyalists / 2
  global[27] = deadRenegades

  const discardCards = frame.zones?.discard ?? []
  let dPeach = 0,
    dDodge = 0,
    dSlash = 0,
    dNullify = 0,
    dAoe = 0,
    dControl = 0,
    dIndulge = 0,
    dDraw2 = 0
  for (const c of discardCards) {
    if (c.name === '桃') dPeach++
    else if (c.name === '闪') dDodge++
    else if (c.name === '杀' || c.name === '火杀' || c.name === '雷杀') dSlash++
    else if (c.name === '无懈可击') dNullify++
    else if (c.name === '南蛮入侵' || c.name === '万箭齐发') dAoe++
    else if (c.name === '顺手牵羊' || c.name === '过河拆桥') dControl++
    else if (c.name === '乐不思蜀' || c.name === '兵粮寸断') dIndulge++
    else if (c.name === '无中生有') dDraw2++
  }
  global[28] = clamp01(dPeach / 8)
  global[29] = clamp01(dDodge / 15)
  global[30] = clamp01(dSlash / 30)
  global[31] = clamp01(dNullify / 4)
  global[32] = clamp01(dAoe / 4)
  global[33] = clamp01(dControl / 11)
  global[34] = clamp01(dIndulge / 3)
  global[35] = clamp01(dDraw2 / 4)
  global[37] =
    selfP.hero === '张飞' || selfP.equip.some((c) => c.name === '诸葛连弩') ? 1 : 0
  global[38] = clamp01((aliveCount - 1) / 4)
  global[39] = lordHpRatio

  // --- 2. Seat features rotated so rel=0 is self ---
  const seatInts = new Array<number>(MAX_SEATS * SEAT_INT_DIM).fill(0)
  const seatFloats = new Array<number>(MAX_SEATS * SEAT_FLOAT_DIM).fill(0)

  for (let rel = 0; rel < n; rel++) {
    const abs = seatAt(frame,seat,rel)
    const p = players[abs]
    const known = abs === seat
    const showHero = frame.phase !== '选将' || known || p.role === '主公' || !!p.hero
    const visHero = showHero ? p.hero : ''
    const visFaction = showHero ? p.faction : ''
    const visRoleStr = known || !p.alive || p.role === '主公' ? (p.role ?? '') : ''
    const visHp = showHero ? p.hp : 0
    const visMaxHp = showHero ? p.maxHp : 0

    const iBase = rel * SEAT_INT_DIM
    seatInts[iBase + 0] = heroToId.get(visHero) ?? 0
    seatInts[iBase + 1] = factionToId.get(visFaction) ?? 0
    seatInts[iBase + 2] = visRoleStr ? (roleToIndex.get(visRoleStr) ?? -1) + 1 : 0

    let weaponId = 0,
      armorId = 0,
      plusId = 0,
      minusId = 0
    for (const eq of p.equip) {
      const t = cardMeta[eq.name]?.type
      const cid = cardNameToId.get(eq.name) ?? 0
      if (t === '武器') weaponId = cid
      else if (t === '防具') armorId = cid
      else if (t === '+1马') plusId = cid
      else if (t === '-1马') minusId = cid
    }
    seatInts[iBase + 3] = weaponId
    seatInts[iBase + 4] = armorId
    seatInts[iBase + 5] = plusId
    seatInts[iBase + 6] = minusId
    if (p.judge.length > 0) seatInts[iBase + 7] = cardNameToId.get(p.judge[0].name) ?? 0
    if (p.judge.length > 1) seatInts[iBase + 8] = cardNameToId.get(p.judge[1].name) ?? 0

    const fBase = rel * SEAT_FLOAT_DIM
    seatFloats[fBase + 0] = 1
    seatFloats[fBase + 1] = p.alive ? 1 : 0
    seatFloats[fBase + 2] = rel === 0 ? 1 : 0
    seatFloats[fBase + 3] = frame.active === abs ? 1 : 0
    seatFloats[fBase + 4] = clamp01(visHp / 5)
    seatFloats[fBase + 5] = clamp01(visMaxHp / 5)
    seatFloats[fBase + 6] = clamp01((visMaxHp - visHp) / 5)
    seatFloats[fBase + 7] = p.alive && showHero && visHp <= 1 ? 1 : 0
    seatFloats[fBase + 8] = clamp01(p.handCount / 10)
    seatFloats[fBase + 9] = p.flipped ? 1 : 0
    seatFloats[fBase + 10] = p.chained ? 1 : 0
    seatFloats[fBase + 12] = p.alive && abs !== seat ? clamp01(Math.min(rel, n - rel) / 5) : 0
    seatFloats[fBase + 13] = p.alive && abs !== seat && Math.min(rel, n - rel) <= 1 ? 1 : 0
  }

  // --- 3. Own hand cards [16 * 4] ---
  const hand = new Array<number>(MAX_HAND * HAND_INT_DIM).fill(0)
  const ownHand = selfP.hand ?? []
  for (let i = 0; i < Math.min(ownHand.length, MAX_HAND); i++) {
    const c = ownHand[i]
    const base = i * HAND_INT_DIM
    hand[base + 0] = cardNameToId.get(c.name) ?? 0
    hand[base + 1] = cardTypeToId.get(cardMeta[c.name]?.type ?? '无') ?? 0
    hand[base + 2] = suitToId.get(c.suit) ?? 0
    hand[base + 3] = Math.max(0, Math.min(13, Math.trunc(c.rank)))
  }

  // --- 4. Recent public events up to `index` [48 * 6] ---
  const events = new Array<number>(MAX_EVENTS * EVENT_INT_DIM).fill(0)
  const collected: { t: number; from: number; to: number; sym: number; amt: number }[] = []
  const scanStart = Math.max(0, index - 24)
  for (let fi = scanStart; fi <= index; fi++) {
    for (const line of frames[fi].lines) {
      if (line.kind !== 'event' && line.kind !== 'log') continue
      const evType = line.nature === 'heal'
        ? 'heal'
        : line.action === '杀' || line.action === '决斗' || line.action === '南蛮入侵' || line.action === '万箭齐发'
          ? 'card'
          : line.text.includes('伤害')
            ? 'damage'
            : 'card'
      const tId = eventTypeToId.get(evType) ?? 0
      const fromRel = line.seat !== undefined && line.seat < n ? ringOffset(line.seat,seat,n,frame.tableOrder) : MAX_SEATS
      const toRel = line.target !== undefined && line.target < n ? ringOffset(line.target,seat,n,frame.tableOrder) : MAX_SEATS
      const sym = lookupSymbolId(line.action)
      const amt = Math.max(0, Math.min(20, Math.trunc(line.amount ?? 0)))
      collected.push({ t: tId, from: fromRel, to: toRel, sym, amt })
    }
  }
  const tail = collected.slice(-MAX_EVENTS)
  const startOffset = MAX_EVENTS - tail.length
  for (let i = 0; i < tail.length; i++) {
    const base = (startOffset + i) * EVENT_INT_DIM
    events[base + 0] = tail[i].t
    events[base + 1] = tail[i].from
    events[base + 2] = tail[i].to
    events[base + 3] = tail[i].sym
    events[base + 4] = 0
    events[base + 5] = tail[i].amt
  }

  // --- 5. Privileged centralized critic omni vector [8 * 12] ---
  const omni = new Array<number>(MAX_SEATS * OMNI_SEAT_FLOAT_DIM).fill(0)
  const limits = [4, 4, 3, 2, 4, 4, 6, 6]
  for (let rel = 0; rel < n; rel++) {
    const p = players[seatAt(frame,seat,rel)]
    const base = rel * OMNI_SEAT_FLOAT_DIM
    const roleIdx = roleToIndex.get(p.role ?? '')
    if (roleIdx !== undefined) omni[base + roleIdx] = 1
    const count = [0, 0, 0, 0, 0, 0, 0, 0]
    for (const c of p.hand ?? []) {
      const type = cardMeta[c.name]?.type
      if (c.name === '杀' || c.name === '雷杀' || c.name === '火杀') count[0]++
      else if (c.name === '闪') count[1]++
      else if (c.name === '桃') count[2]++
      else if (c.name === '无懈可击') count[3]++
      if (type === '锦囊' || type === '延时') count[4]++
      else if (type && ['武器', '防具', '+1马', '-1马'].includes(type)) count[5]++
      if (c.suit === '红桃' || c.suit === '方块') count[6]++
      else count[7]++
    }
    count.forEach((cnt, idx) => {
      omni[base + 4 + idx] = Math.min(1, cnt / limits[idx])
    })
  }

  return {
    version: 'identity5-v2',
    seat,
    turn: Math.max(1, frame.round),
    global,
    seatInts,
    seatFloats,
    hand,
    events,
    omni,
  }
}
