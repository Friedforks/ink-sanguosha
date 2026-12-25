import { ringOffset, seatAt } from '../seat-order'
import { cardMeta, heroesForRuleset } from '../catalog';
import { attackRange, distance } from '../cards';
import type { Game } from '../types';
import {
  EVENT_INT_DIM,
  GLOBAL_DIM,
  HAND_INT_DIM,
  MAX_EVENTS,
  MAX_HAND,
  MAX_OPTIONS,
  MAX_SEATS,
  OPT_FLOAT_DIM,
  OPT_INT_DIM,
  PHASES,
  SEAT_FLOAT_DIM,
  SEAT_INT_DIM,
  cardNameToId,
  cardTypeToId,
  classifyPrompt,
  eventStageToId,
  eventTypeToId,
  factionToId,
  heroToId,
  lookupSymbolId,
  prefixToId,
  roleToIndex,
  suitToId,
} from './vocab';

export interface BinaryBatchBuffers {
  numEnvs: number;
  globalFeats: Float32Array;
  seatInts: Int16Array;
  seatFloats: Float32Array;
  handInts: Int16Array;
  eventInts: Int16Array;
  optInts: Int16Array;
  optFloats: Float32Array;
}

export function allocBatchBuffers(numEnvs: number): BinaryBatchBuffers {
  const sIntDim = SEAT_INT_DIM;
  const sFloatDim = SEAT_FLOAT_DIM;
  return {
    numEnvs,
    globalFeats: new Float32Array(numEnvs * GLOBAL_DIM),
    seatInts: new Int16Array(numEnvs * MAX_SEATS * sIntDim),
    seatFloats: new Float32Array(numEnvs * MAX_SEATS * sFloatDim),
    handInts: new Int16Array(numEnvs * MAX_HAND * HAND_INT_DIM),
    eventInts: new Int16Array(numEnvs * MAX_EVENTS * EVENT_INT_DIM),
    optInts: new Int16Array(numEnvs * MAX_OPTIONS * OPT_INT_DIM),
    optFloats: new Float32Array(numEnvs * MAX_OPTIONS * OPT_FLOAT_DIM),
  };
}

const CONSERVATIVE_PREFIXES = new Set(['pass', 'end', 'cancel', 'done']);
const AGGRESSIVE_CARDS = new Set([
  '杀', '火杀', '雷杀', '决斗', '南蛮入侵', '万箭齐发', '火攻',
  '过河拆桥', '顺手牵羊', '借刀杀人', '乐不思蜀', '兵粮寸断',
]);
const DEFENSIVE_CARDS = new Set([
  '闪', '桃', '酒', '无懈可击', '桃园结义', '八卦阵', '仁王盾',
  '藤甲', '白银狮子', '的卢', '绝影', '爪黄飞电', '骅骝',
]);

function relSeat(g: Game, absSeat: number | null | undefined, selfSeat: number, n: number): number {
  if (absSeat === null || absSeat === undefined || absSeat < 0 || absSeat >= n) return MAX_SEATS;
  return ringOffset(absSeat,selfSeat,n,g.tableOrder);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const CARD_OPT_RE = /^(?:card|wusheng|longdan|qixi|guose|liuli|discard|axe|spear|add|top|bottom|recast|pick|visible):(\d+)$/;
const TARGET_SEAT_RE = /^(?:seat|target):(\d+)$/;
const TAIL_NUM_RE = /:(\d+)$/;

function cardIdFromOption(optId: string): number | undefined {
  const m = CARD_OPT_RE.exec(optId);
  return m ? Number(m[1]) : undefined;
}

function targetSeatFromOption(optId: string, label: string, n: number, players: Game['players']): number | undefined {
  const m = TARGET_SEAT_RE.exec(optId);
  if (m) return Number(m[1]);
  const m2 = TAIL_NUM_RE.exec(optId);
  if (m2 && (optId.startsWith('give:') || optId.startsWith('yiji:') || optId.startsWith('fanjian:') || optId.startsWith('lijian:'))) {
    const idx = Number(m2[1]);
    if (idx >= 0 && idx < n) return idx;
  }
  for (let i = 0; i < n; i++) {
    const pname = players[i].name;
    if (label && pname && label.includes(pname)) return i;
  }
  return undefined;
}

/**
 * Zero-clone direct legal featurizer writing straight into pre-allocated TypedArrays at slot `envIdx`.
 * Strictly enforces identical seat-only legal visibility rules as `view(g, seat, false)`.
 */
export function encodeDecisionInto(
  g: Game,
  bufs: BinaryBatchBuffers,
  envIdx: number,
  blockedPlayOpts?: Set<string>,
): { seat: number; numOptions: number; optionIds: string[] } {
  const d = g.decision;
  if (!d) throw new Error('encodeDecisionInto called when g.decision is null');
  const seat = d.seat;
  const n = g.players.length;
  const selfP = g.players[seat];
  const promptType = classifyPrompt(d.prompt);
  const res = g.resolutionStack?.length ? g.resolutionStack[g.resolutionStack.length - 1] : g.lastResolution;

  // --- 1. Global features [GLOBAL_DIM = 40] ---
  const gOff = envIdx * GLOBAL_DIM;
  const gf = bufs.globalFeats;
  gf.fill(0, gOff, gOff + GLOBAL_DIM);

  const phaseIdx = PHASES.indexOf(g.phase as (typeof PHASES)[number]);
  gf[gOff + (phaseIdx >= 0 ? phaseIdx : 7)] = 1;
  gf[gOff + 8] = clamp01(g.round / 25);
  gf[gOff + 9] = clamp01(g.pile.length / 108);
  gf[gOff + 10] = clamp01(g.discard.length / 108);
  gf[gOff + 11] = n / MAX_SEATS;
  let aliveCount = 0, deadRebels = 0, deadLoyalists = 0, deadRenegades = 0;
  let lordHpRatio = 0;
  for (let i = 0; i < n; i++) {
    const p = g.players[i];
    if (p.alive) {
      aliveCount++;
      if (p.role === '主公' && p.maxHp > 0) lordHpRatio = clamp01(p.hp / p.maxHp);
    } else {
      if (p.role === '反贼') deadRebels++;
      else if (p.role === '忠臣') deadLoyalists++;
      else if (p.role === '内奸') deadRenegades++;
    }
  }
  gf[gOff + 12] = aliveCount / MAX_SEATS;
  const myRoleIdx = roleToIndex.get(selfP.role ?? '');
  if (myRoleIdx !== undefined) gf[gOff + 13 + myRoleIdx] = 1;
  gf[gOff + 17] = g.active === seat ? 1 : 0;
  gf[gOff + 18] = relSeat(g, g.active, seat, n) / MAX_SEATS;
  gf[gOff + 19] = res && res.phase === 'resolving' ? 1 : 0;
  gf[gOff + 20] = res && res.source === seat ? 1 : 0;
  gf[gOff + 21] = res && res.currentTarget === seat ? 1 : 0;
  gf[gOff + 22] = res && res.counter ? 1 : 0;
  gf[gOff + 23] = promptType / 18;
  gf[gOff + 24] = d.privateResponse ? 1 : 0;
  gf[gOff + 25] = deadRebels / 4;
  gf[gOff + 26] = deadLoyalists / 2;
  gf[gOff + 27] = deadRenegades;

  let dPeach = 0, dDodge = 0, dSlash = 0, dNullify = 0, dAoe = 0, dControl = 0, dIndulge = 0, dDraw2 = 0;
  const discardArr = g.discard;
  for (let i = 0; i < discardArr.length; i++) {
    const cname = g.cards[discardArr[i]]?.name;
    if (cname === '桃') dPeach++;
    else if (cname === '闪') dDodge++;
    else if (cname === '杀' || cname === '火杀' || cname === '雷杀') dSlash++;
    else if (cname === '无懈可击') dNullify++;
    else if (cname === '南蛮入侵' || cname === '万箭齐发') dAoe++;
    else if (cname === '顺手牵羊' || cname === '过河拆桥') dControl++;
    else if (cname === '乐不思蜀' || cname === '兵粮寸断') dIndulge++;
    else if (cname === '无中生有') dDraw2++;
  }
  gf[gOff + 28] = clamp01(dPeach / 8);
  gf[gOff + 29] = clamp01(dDodge / 15);
  gf[gOff + 30] = clamp01(dSlash / 30);
  gf[gOff + 31] = clamp01(dNullify / 4);
  gf[gOff + 32] = clamp01(dAoe / 4);
  gf[gOff + 33] = clamp01(dControl / 11);
  gf[gOff + 34] = clamp01(dIndulge / 3);
  gf[gOff + 35] = clamp01(dDraw2 / 4);
  gf[gOff + 36] = g.active === seat ? clamp01((g.turn?.slashes ?? 0) / 3) : 0;
  let hasCrossbow = selfP.hero === '张飞';
  if (!hasCrossbow) {
    for (let i = 0; i < selfP.equip.length; i++) {
      if (g.cards[selfP.equip[i]].name === '诸葛连弩') { hasCrossbow = true; break; }
    }
  }
  gf[gOff + 37] = hasCrossbow ? 1 : 0;
  gf[gOff + 38] = clamp01((aliveCount - 1) / 4);
  gf[gOff + 39] = lordHpRatio;

  // --- 2. Seat features rotated so rel=0 is self ---
  const siOff = envIdx * MAX_SEATS * SEAT_INT_DIM;
  const sfOff = envIdx * MAX_SEATS * SEAT_FLOAT_DIM;
  const si = bufs.seatInts;
  const sf = bufs.seatFloats;
  si.fill(0, siOff, siOff + MAX_SEATS * SEAT_INT_DIM);
  sf.fill(0, sfOff, sfOff + MAX_SEATS * SEAT_FLOAT_DIM);

  const myRange = selfP.alive ? attackRange(g, seat) : 1;
  const isDraft = g.phase === '选将';
  const freeDraft = g.draftMode === 'free';
  let rulesetHeroes: ReturnType<typeof heroesForRuleset> | null = null;

  for (let rel = 0; rel < n; rel++) {
    const abs = seatAt(g,seat,rel);
    const gp = g.players[abs];
    const known = abs === seat || !!g.winner;
    const showHero = !isDraft || known || gp.role === '主公' || freeDraft;
    const concealedFaction = isDraft && freeDraft && !known && !!gp.hero;
    let visFaction = showHero ? gp.faction : '';
    if (concealedFaction) {
      rulesetHeroes ??= heroesForRuleset(g.ruleset,g.edition);
      visFaction = rulesetHeroes.find((h) => h.name === gp.hero)?.faction ?? '';
    }
    const visHero = showHero ? gp.hero : '';
    const visHp = showHero ? gp.hp : 0;
    const visMaxHp = showHero ? gp.maxHp : 0;
    const visRoleStr = known || !gp.alive || gp.role === '主公' ? gp.role : '';

    const iBase = siOff + rel * SEAT_INT_DIM;
    const fBase = sfOff + rel * SEAT_FLOAT_DIM;

    si[iBase + 0] = heroToId.get(visHero) ?? 0;
    si[iBase + 1] = factionToId.get(visFaction) ?? 0;
    si[iBase + 2] = visRoleStr ? (roleToIndex.get(visRoleStr) ?? -1) + 1 : 0;

    let weaponId = 0, armorId = 0, plusId = 0, minusId = 0;
    for (let k = 0; k < gp.equip.length; k++) {
      const cname = g.cards[gp.equip[k]].name;
      const t = cardMeta[cname]?.type;
      const cid = cardNameToId.get(cname) ?? 0;
      if (t === '武器') weaponId = cid;
      else if (t === '防具') armorId = cid;
      else if (t === '+1马') plusId = cid;
      else if (t === '-1马') minusId = cid;
    }
    si[iBase + 3] = weaponId;
    si[iBase + 4] = armorId;
    si[iBase + 5] = plusId;
    si[iBase + 6] = minusId;
    if (gp.judge.length > 0) {
      const j0 = gp.judge[0];
      const j0Name = gp.flags.delayedAs?.[j0] ?? g.cards[j0].name;
      si[iBase + 7] = cardNameToId.get(j0Name) ?? 0;
    }
    if (gp.judge.length > 1) {
      const j1 = gp.judge[1];
      const j1Name = gp.flags.delayedAs?.[j1] ?? g.cards[j1].name;
      si[iBase + 8] = cardNameToId.get(j1Name) ?? 0;
    }

    const dDist = gp.alive && selfP.alive && abs !== seat ? distance(g, seat, abs) : 0;
    sf[fBase + 0] = 1;
    sf[fBase + 1] = gp.alive ? 1 : 0;
    sf[fBase + 2] = rel === 0 ? 1 : 0;
    sf[fBase + 3] = g.active === abs ? 1 : 0;
    sf[fBase + 4] = clamp01(visHp / 5);
    sf[fBase + 5] = clamp01(visMaxHp / 5);
    sf[fBase + 6] = clamp01((visMaxHp - visHp) / 5);
    sf[fBase + 7] = gp.alive && showHero && visHp <= 1 ? 1 : 0;
    sf[fBase + 8] = clamp01(gp.hand.length / 10);
    sf[fBase + 9] = gp.flags.flipped ? 1 : 0;
    sf[fBase + 10] = gp.flags.chained ? 1 : 0;
    sf[fBase + 11] = gp.flags.silenced ? 1 : 0;
    sf[fBase + 12] = gp.alive && abs !== seat ? clamp01(dDist / 5) : 0;
    sf[fBase + 13] = gp.alive && abs !== seat && dDist <= myRange ? 1 : 0;
    sf[fBase + 14] = res && res.source === abs ? 1 : 0;
    sf[fBase + 15] = res && res.currentTarget === abs ? 1 : 0;
  }

  // --- 3. Own hand cards ---
  const hiOff = envIdx * MAX_HAND * HAND_INT_DIM;
  const hi = bufs.handInts;
  hi.fill(0, hiOff, hiOff + MAX_HAND * HAND_INT_DIM);
  const handCount = Math.min(selfP.hand.length, MAX_HAND);
  for (let i = 0; i < handCount; i++) {
    const c = g.cards[selfP.hand[i]];
    const base = hiOff + i * HAND_INT_DIM;
    hi[base + 0] = cardNameToId.get(c.name) ?? 0;
    hi[base + 1] = cardTypeToId.get(cardMeta[c.name]?.type ?? '无') ?? 0;
    hi[base + 2] = suitToId.get(c.suit) ?? 0;
    hi[base + 3] = c.rank;
  }

  // --- 4. Recent public events ---
  const eiOff = envIdx * MAX_EVENTS * EVENT_INT_DIM;
  const ei = bufs.eventInts;
  ei.fill(0, eiOff, eiOff + MAX_EVENTS * EVENT_INT_DIM);
  const events = g.events;
  if (events && events.length > 0) {
    const startEv = Math.max(0, events.length - MAX_EVENTS);
    for (let i = startEv; i < events.length; i++) {
      const ev = events[i];
      const base = eiOff + (i - startEv) * EVENT_INT_DIM;
      ei[base + 0] = eventTypeToId.get(ev.type) ?? 0;
      ei[base + 1] = relSeat(g, ev.from, seat, n);
      ei[base + 2] = relSeat(g, ev.to, seat, n);
      ei[base + 3] = lookupSymbolId(ev.label);
      ei[base + 4] = eventStageToId.get(ev.stage ?? 'none') ?? 0;
      const amt = ev.amount ?? 0;
      ei[base + 5] = amt < 0 ? 0 : amt > 5 ? 5 : amt;
    }
  }

  // --- 5. Legal candidate options ---
  const oiOff = envIdx * MAX_OPTIONS * OPT_INT_DIM;
  const ofOff = envIdx * MAX_OPTIONS * OPT_FLOAT_DIM;
  const oi = bufs.optInts;
  const of = bufs.optFloats;
  oi.fill(0, oiOff, oiOff + MAX_OPTIONS * OPT_INT_DIM);
  of.fill(0, ofOff, ofOff + MAX_OPTIONS * OPT_FLOAT_DIM);

  const rawOptions = d.options;
  const numOpts = Math.min(rawOptions.length, MAX_OPTIONS);
  const optionIds = new Array<string>(numOpts);
  let hasEnd = false;
  for (let k = 0; k < numOpts; k++) {
    optionIds[k] = rawOptions[k].id;
    if (rawOptions[k].id === 'end') hasEnd = true;
  }

  // Build tiny Set of legally visible card IDs (own hand + all equip/judge)
  const visibleCards = new Set<number>(selfP.hand);
  for (let i = 0; i < n; i++) {
    const p = g.players[i];
    for (let k = 0; k < p.equip.length; k++) visibleCards.add(p.equip[k]);
    for (let k = 0; k < p.judge.length; k++) visibleCards.add(p.judge[k]);
  }
  if (g.reveals) {
    for (let i = 0; i < g.reveals.length; i++) {
      const cards = g.reveals[i].cards;
      for (let k = 0; k < cards.length; k++) {
        const c = cards[k] as { id?: number };
        if (typeof c.id === 'number') visibleCards.add(c.id);
      }
    }
  }

  let validCount = 0;
  for (let k = 0; k < numOpts; k++) {
    const o = rawOptions[k];
    const colon = o.id.indexOf(':');
    const prefix = colon >= 0 ? o.id.slice(0, colon) : o.id;
    const pId = prefixToId.get(prefix) ?? 0;
    const cId = cardIdFromOption(o.id);
    const cardObj =
      cId !== undefined && (visibleCards.has(cId) || prefix === 'top' || prefix === 'bottom' || prefix === 'pick')
        ? g.cards[cId]
        : undefined;
    const targetAbs = targetSeatFromOption(o.id, o.label, n, g.players);
    const tRel = relSeat(g, targetAbs, seat, n);
    let symId = 0;
    if (prefix === 'hero') symId = lookupSymbolId(o.id.slice(5));
    else if (prefix === 'skill') symId = lookupSymbolId(o.id.slice(6));
    else if (cardObj) symId = lookupSymbolId(cardObj.name);
    else {
      const head = o.label.split(/[ ·：（(]/)[0];
      symId = lookupSymbolId(head);
    }

    const iBase = oiOff + k * OPT_INT_DIM;
    const fBase = ofOff + k * OPT_FLOAT_DIM;
    oi[iBase + 0] = pId;
    oi[iBase + 1] = cardObj ? (cardNameToId.get(cardObj.name) ?? 0) : 0;
    oi[iBase + 2] = cardObj ? (suitToId.get(cardObj.suit) ?? 0) : 0;
    oi[iBase + 3] = cardObj ? cardObj.rank : 0;
    oi[iBase + 4] = tRel;
    oi[iBase + 5] = symId;
    oi[iBase + 6] = promptType;

    const blocked = hasEnd && o.id !== 'end' && blockedPlayOpts && blockedPlayOpts.has(o.id);
    of[fBase + 0] = blocked ? 0 : 1;
    if (!blocked) validCount++;
    of[fBase + 1] = CONSERVATIVE_PREFIXES.has(prefix) ? 1 : 0;
    of[fBase + 2] = cardObj && AGGRESSIVE_CARDS.has(cardObj.name) ? 1 : 0;
    of[fBase + 3] = cardObj && DEFENSIVE_CARDS.has(cardObj.name) ? 1 : 0;
  }
  if (validCount === 0 && numOpts > 0) {
    for (let k = 0; k < numOpts; k++) of[ofOff + k * OPT_FLOAT_DIM + 0] = 1;
  }

  return {seat,numOptions:numOpts,optionIds};
}
