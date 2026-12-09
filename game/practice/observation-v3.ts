import { cardMeta, heroesForRuleset } from '../catalog';
import { isPerfectPair, kingdomHero } from '../kingdoms-catalog';
import { attackRange, distance } from '../cards';
import { teammateHand } from '../competition';
import type { Game } from '../types';
import {
  COMP_SEAT_FLOAT_DIM,
  EVENT_INT_DIM,
  GLOBAL_DIM,
  HAND_INT_DIM,
  KINGDOM_SEAT_FLOAT_DIM,
  KINGDOM_SEAT_INT_DIM,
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
  classifyKingdomPrompt,
  classifyPrompt,
  eventStageToId,
  eventTypeToId,
  extractPromptSkillId,
  factionToId,
  heroToId,
  isCompetitiveMode,
  kgFactionToId,
  kgHeroToId,
  kgPrefixToId,
  kgTrueFactionToIndex,
  lookupKgSymbolId,
  lookupSymbolId,
  prefixToId,
  roleToIndex,
  suitToId,
} from './vocab-v3';

export interface PracticeV3Observation {
  seat: number;
  numOptions: number;
  optionIds: string[];
  seatIntDim: number;
  seatFloatDim: number;
  globalFeats: Float32Array;
  seatInts: Int16Array;
  seatFloats: Float32Array;
  handInts: Int16Array;
  eventInts: Int16Array;
  optInts: Int16Array;
  optFloats: Float32Array;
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

const CARD_OPT_RE = /^(?:card|wusheng|longdan|qixi|guose|liuli|discard|axe|spear|add|top|bottom|recast|pick|visible):(\d+)$/;
const TARGET_SEAT_RE = /^(?:seat|target|unit|opening):(\d+)$/;
const TAIL_NUM_RE = /:(\d+)$/;

function relSeat(absSeat: number | null | undefined, selfSeat: number, n: number): number {
  if (absSeat === null || absSeat === undefined || absSeat < 0 || absSeat >= n) return MAX_SEATS;
  return (absSeat - selfSeat + n) % n;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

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

function isKnownIdentityAlly(selfRole: string | undefined, targetRole: string | undefined, sameSeat: boolean): boolean {
  if (sameSeat) return true;
  if (!selfRole || !targetRole) return false;
  if (selfRole === '主公' || selfRole === '忠臣') return targetRole === '主公' || targetRole === '忠臣';
  if (selfRole === '反贼') return targetRole === '反贼';
  return false;
}

function isKnownIdentityEnemy(selfRole: string | undefined, targetRole: string | undefined, sameSeat: boolean): boolean {
  if (sameSeat || !selfRole || !targetRole) return false;
  if (selfRole === '主公' || selfRole === '忠臣') return targetRole === '反贼' || targetRole === '内奸';
  if (selfRole === '反贼') return targetRole === '主公' || targetRole === '忠臣';
  if (selfRole === '内奸') return true;
  return false;
}

const ALIGN_ATTACK_CARDS = new Set([
  '杀', '火杀', '雷杀', '决斗', '火攻', '乐不思蜀', '兵粮寸断', '顺手牵羊', '过河拆桥', '铁索连环',
]);
const ALIGN_HELPFUL_SKILLS = new Set([
  '仁德', '青囊', '结姻', '护驾', '激将', '救援', '黄天', '颂威', '暴虐',
  '遗计', '节命', '补益', '举荐', '安恤', '直谏', '好施', '恩怨', '甘露', '明策', '授印',
]);

function computePublicAlignment(
  events: Game['events'] | undefined,
  players: Game['players'],
  visRolesByAbs: readonly string[],
  selfSeat: number,
): { lordAlign: number[]; relAlign: number[] } {
  const n = players.length;
  const lordAlign = new Array<number>(n).fill(0);
  const lord = players.findIndex((p) => p.role === '主公');
  if (lord >= 0) lordAlign[lord] = 1.0;
  if (events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const from = ev.from, to = ev.to;
      if (from === undefined || to === undefined || from === to || from < 0 || from >= n || to < 0 || to >= n) continue;
      if (ev.type === 'damage') {
        if (to === lord) lordAlign[from] -= 0.75;
        else if (lordAlign[to] <= -0.3) lordAlign[from] += 0.38;
        else if (lordAlign[to] >= 0.3 && from !== lord) lordAlign[from] -= 0.3;
      } else if (ev.type === 'heal') {
        if (to === lord) lordAlign[from] += 0.8;
        else if (lordAlign[to] <= -0.3) lordAlign[from] -= 0.5;
        else if (lordAlign[to] >= 0.35) lordAlign[from] += 0.35;
      } else if (ev.type === 'card' && ALIGN_ATTACK_CARDS.has(ev.label)) {
        if (ev.stage && ev.stage !== 'target') continue;
        if (to === lord) lordAlign[from] -= 0.55;
        else if (lordAlign[to] <= -0.3) lordAlign[from] += 0.25;
        else if (lordAlign[to] >= 0.35 && from !== lord) lordAlign[from] -= 0.2;
      } else if (ev.type === 'skill') {
        if (ALIGN_HELPFUL_SKILLS.has(ev.label)) {
          if (to === lord) lordAlign[from] += 0.5;
          else if (lordAlign[to] <= -0.3) lordAlign[from] -= 0.35;
          else if (lordAlign[to] >= 0.35) lordAlign[from] += 0.25;
        } else {
          if (to === lord) lordAlign[from] -= 0.45;
          else if (lordAlign[to] <= -0.3) lordAlign[from] += 0.22;
        }
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const r = visRolesByAbs[i];
    if (r === '主公' || r === '忠臣') lordAlign[i] = 1.0;
    else if (r === '反贼') lordAlign[i] = -1.0;
    else if (r === '内奸') lordAlign[i] = -0.15;
    else lordAlign[i] = Math.max(-1, Math.min(1, lordAlign[i]));
  }
  const myRole = players[selfSeat]?.role;
  if (myRole === '主公' || myRole === '忠臣') lordAlign[selfSeat] = 1.0;
  else if (myRole === '反贼') lordAlign[selfSeat] = -1.0;
  const relAlign = new Array<number>(n).fill(0);
  const aliveOthers = players.filter((p, idx) => idx !== selfSeat && p.alive).length;
  for (let i = 0; i < n; i++) {
    if (i === selfSeat) relAlign[i] = 1.0;
    else if (myRole === '主公' || myRole === '忠臣') relAlign[i] = lordAlign[i];
    else if (myRole === '反贼') relAlign[i] = -lordAlign[i];
    else if (aliveOthers <= 1) relAlign[i] = -1.0;
    else if (i === lord) relAlign[i] = players[lord].hp <= 2 ? 0.8 : -0.15;
    else relAlign[i] = -Math.abs(lordAlign[i]) * 0.5 - 0.1;
  }
  return { lordAlign, relAlign };
}

function fillEquipAndJudge(g: Game, gp: Game['players'][number], si: Int16Array, iBase: number): void {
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
}

function fillHandAndEvents(
  g: Game,
  seat: number,
  n: number,
  isKg: boolean,
  hi: Int16Array,
  ei: Int16Array,
): void {
  const selfP = g.players[seat];
  const handCount = Math.min(selfP.hand.length, MAX_HAND);
  for (let i = 0; i < handCount; i++) {
    const c = g.cards[selfP.hand[i]];
    const base = i * HAND_INT_DIM;
    hi[base + 0] = cardNameToId.get(c.name) ?? 0;
    hi[base + 1] = cardTypeToId.get(cardMeta[c.name]?.type ?? '无') ?? 0;
    hi[base + 2] = suitToId.get(c.suit) ?? 0;
    hi[base + 3] = c.rank;
  }
  const events = g.events;
  if (events && events.length > 0) {
    const startEv = Math.max(0, events.length - MAX_EVENTS);
    for (let i = startEv; i < events.length; i++) {
      const ev = events[i];
      const base = (i - startEv) * EVENT_INT_DIM;
      ei[base + 0] = eventTypeToId.get(ev.type) ?? 0;
      ei[base + 1] = relSeat(ev.from, seat, n);
      ei[base + 2] = relSeat(ev.to, seat, n);
      ei[base + 3] = isKg ? lookupKgSymbolId(ev.label) : lookupSymbolId(ev.label);
      ei[base + 4] = eventStageToId.get(ev.stage ?? 'none') ?? 0;
      const amt = ev.amount ?? 0;
      ei[base + 5] = amt < 0 ? 0 : amt > 5 ? 5 : amt;
    }
  }
}

/**
 * Browser inference encoder for InkTransformerNet v3 across all 6 standalone modes:
 * identity, military8, kingdoms, duel1v1, team2v2, team3v3.
 * Matches `ink-sanguosha-ai/ts/featurizer.ts` v3 strictly with zero hidden-info leakage.
 */
export function encodePracticeV3(g: Game): PracticeV3Observation {
  const d = g.decision;
  if (!d) throw new Error('encodePracticeV3 called when g.decision is null');
  const seat = d.seat;
  const n = g.players.length;
  const selfP = g.players[seat];
  const isKg = g.mode === 'kingdoms';
  const isComp = isCompetitiveMode(g.mode);
  const seatIntDim = isKg ? KINGDOM_SEAT_INT_DIM : SEAT_INT_DIM;
  const seatFloatDim = isKg ? KINGDOM_SEAT_FLOAT_DIM : isComp ? COMP_SEAT_FLOAT_DIM : SEAT_FLOAT_DIM;

  const gf = new Float32Array(GLOBAL_DIM);
  const si = new Int16Array(MAX_SEATS * seatIntDim);
  const sf = new Float32Array(MAX_SEATS * seatFloatDim);
  const hi = new Int16Array(MAX_HAND * HAND_INT_DIM);
  const ei = new Int16Array(MAX_EVENTS * EVENT_INT_DIM);
  const oi = new Int16Array(MAX_OPTIONS * OPT_INT_DIM);
  const of = new Float32Array(MAX_OPTIONS * OPT_FLOAT_DIM);

  const promptType = isKg ? classifyKingdomPrompt(d.prompt) : classifyPrompt(d.prompt);
  const res = g.resolutionStack?.length ? g.resolutionStack[g.resolutionStack.length - 1] : g.lastResolution;
  const phaseIdx = PHASES.indexOf(g.phase as (typeof PHASES)[number]);
  gf[phaseIdx >= 0 ? phaseIdx : 7] = 1;
  gf[8] = clamp01(g.round / 25);
  gf[9] = clamp01(g.pile.length / 108);
  gf[10] = clamp01(g.discard.length / 108);
  gf[11] = n / MAX_SEATS;
  gf[17] = g.active === seat ? 1 : 0;
  gf[18] = relSeat(g.active, seat, n) / MAX_SEATS;
  gf[19] = res && res.phase === 'resolving' ? 1 : 0;
  gf[20] = res && res.source === seat ? 1 : 0;
  gf[21] = res && res.currentTarget === seat ? 1 : 0;
  gf[22] = res && res.counter ? 1 : 0;
  gf[23] = promptType / 18;

  let dPeach = 0, dDodge = 0, dSlash = 0, dNullify = 0, dAoe = 0, dControl = 0, dIndulge = 0, dDraw2 = 0;
  for (let i = 0; i < g.discard.length; i++) {
    const cname = g.cards[g.discard[i]]?.name;
    if (cname === '桃') dPeach++;
    else if (cname === '闪') dDodge++;
    else if (cname === '杀' || cname === '火杀' || cname === '雷杀') dSlash++;
    else if (cname === '无懈可击') dNullify++;
    else if (cname === '南蛮入侵' || cname === '万箭齐发') dAoe++;
    else if (cname === '顺手牵羊' || cname === '过河拆桥' || (isKg && cname === '知己知彼')) dControl++;
    else if (cname === '乐不思蜀' || cname === '兵粮寸断') dIndulge++;
    else if (cname === '无中生有' || (isKg && (cname === '以逸待劳' || cname === '远交近攻'))) dDraw2++;
  }
  gf[28] = clamp01(dPeach / 8);
  gf[29] = clamp01(dDodge / 15);
  gf[30] = clamp01(dSlash / 30);
  gf[31] = clamp01(dNullify / 4);
  gf[32] = clamp01(dAoe / 4);
  gf[33] = clamp01(dControl / 11);
  gf[34] = clamp01(dIndulge / 3);
  gf[35] = clamp01(dDraw2 / (isKg ? 6 : 4));

  const myRange = selfP.alive ? attackRange(g, seat) : 1;
  const isDraft = g.phase === '选将';
  let hasCrossbow = selfP.hero === '张飞';
  if (!hasCrossbow) {
    for (let i = 0; i < selfP.equip.length; i++) {
      if (g.cards[selfP.equip[i]].name === '诸葛连弩') { hasCrossbow = true; break; }
    }
  }

  const rawOptions = d.options;
  const numOpts = Math.min(rawOptions.length, MAX_OPTIONS);
  const optionIds = new Array<string>(numOpts);
  for (let k = 0; k < numOpts; k++) optionIds[k] = rawOptions[k].id;

  const visibleCards = new Set<number>(selfP.hand);
  for (let i = 0; i < n; i++) {
    const p = g.players[i];
    if (isComp && i !== seat && teammateHand(g, seat, i)) {
      for (let k = 0; k < p.hand.length; k++) visibleCards.add(p.hand[k]);
    }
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

  if (isKg) {
    const myPrivateFaction = selfP.kingdom ? (kingdomHero(selfP.kingdom.head)?.faction ?? '') : '';
    const myEffectiveSide = selfP.role || myPrivateFaction;
    const iAmAmb = selfP.role.startsWith('野心家');
    let aliveCount = 0, revealedCount = 0, sameFactionRevealed = 0;
    for (let i = 0; i < n; i++) {
      const p = g.players[i];
      if (p.alive) aliveCount++;
      if (p.role) {
        revealedCount++;
        if (myPrivateFaction && p.role === myPrivateFaction) sameFactionRevealed++;
      }
    }
    gf[12] = aliveCount / MAX_SEATS;
    const myFacIdx = kgTrueFactionToIndex.get(myPrivateFaction);
    if (myFacIdx !== undefined) gf[13 + myFacIdx] = 1;
    gf[24] = iAmAmb ? 1 : 0;
    gf[25] = n > 0 ? revealedCount / n : 0;
    gf[26] = n > 0 ? sameFactionRevealed / n : 0;
    gf[27] = g.kingdomFirstReveal ? 1 : 0;
    gf[36] = selfP.kingdom?.headShown ? 1 : 0;
    gf[37] = selfP.kingdom?.deputyShown ? 1 : 0;
    gf[38] = clamp01((aliveCount - 1) / 7);
    const ambRisk = !selfP.role && !!myPrivateFaction && sameFactionRevealed + 1 > n / 2;
    gf[39] = ambRisk ? 1 : 0;

    const knownAlly = new Array<boolean>(n).fill(false);
    const knownEnemy = new Array<boolean>(n).fill(false);
    for (let rel = 0; rel < n; rel++) {
      const abs = (seat + rel) % n;
      const gp = g.players[abs];
      const known = abs === seat || !!g.winner;
      const k = gp.kingdom;
      const visHead = k && (known || k.headShown) ? k.head : '';
      const visDep = k && (known || k.deputyShown) ? k.deputy : '';
      const visFacStr = gp.role
        ? (gp.role.startsWith('野心家') ? '野心家' : gp.role)
        : (known ? myPrivateFaction : '');
      const visFacId = kgFactionToId.get(visFacStr) ?? 0;
      const iBase = rel * KINGDOM_SEAT_INT_DIM;
      const fBase = rel * KINGDOM_SEAT_FLOAT_DIM;
      si[iBase + 0] = kgHeroToId.get(visHead) ?? 0;
      si[iBase + 1] = visFacId;
      si[iBase + 2] = visFacId;
      fillEquipAndJudge(g, gp, si, iBase);
      si[iBase + 9] = kgHeroToId.get(visDep) ?? 0;

      const dDist = gp.alive && selfP.alive && abs !== seat ? distance(g, seat, abs) : 0;
      sf[fBase + 0] = 1;
      sf[fBase + 1] = gp.alive ? 1 : 0;
      sf[fBase + 2] = rel === 0 ? 1 : 0;
      sf[fBase + 3] = g.active === abs ? 1 : 0;
      sf[fBase + 4] = clamp01(gp.hp / 5);
      sf[fBase + 5] = clamp01(gp.maxHp / 5);
      sf[fBase + 6] = clamp01((gp.maxHp - gp.hp) / 5);
      sf[fBase + 7] = gp.alive && gp.hp <= 1 ? 1 : 0;
      sf[fBase + 8] = clamp01(gp.hand.length / 10);
      sf[fBase + 9] = gp.flags.flipped ? 1 : 0;
      sf[fBase + 10] = gp.flags.chained ? 1 : 0;
      sf[fBase + 11] = gp.flags.silenced ? 1 : 0;
      sf[fBase + 12] = gp.alive && abs !== seat ? clamp01(dDist / 5) : 0;
      sf[fBase + 13] = gp.alive && abs !== seat && dDist <= myRange ? 1 : 0;
      sf[fBase + 14] = res && res.source === abs ? 1 : 0;
      sf[fBase + 15] = res && res.currentTarget === abs ? 1 : 0;
      sf[fBase + 16] = k?.headShown ? 1 : 0;
      sf[fBase + 17] = k?.deputyShown ? 1 : 0;
      const isA = rel === 0 || (!iAmAmb && !!myEffectiveSide && !ambRisk && gp.role === myEffectiveSide);
      const isE = rel !== 0 && !!gp.role && (iAmAmb || gp.role.startsWith('野心家') || (!!myEffectiveSide && gp.role !== myEffectiveSide));
      knownAlly[abs] = isA;
      knownEnemy[abs] = isE;
      sf[fBase + 18] = isA ? 1 : 0;
      sf[fBase + 19] = isE ? 1 : 0;
    }
    fillHandAndEvents(g, seat, n, true, hi, ei);

    for (let k = 0; k < numOpts; k++) {
      const o = rawOptions[k];
      const colon = o.id.indexOf(':');
      const prefix = colon >= 0 ? o.id.slice(0, colon) : o.id;
      const pId = kgPrefixToId.get(prefix) ?? 0;
      let innerId = o.id;
      if (prefix === 'kg') {
        const parts = o.id.split(':');
        if (parts.length >= 3) innerId = parts.slice(2).join(':');
      }
      const cId = cardIdFromOption(innerId);
      const cardObj = cId !== undefined && (visibleCards.has(cId) || innerId.startsWith('top:') || innerId.startsWith('bottom:') || innerId.startsWith('pick:'))
        ? g.cards[cId] : undefined;
      let targetAbs: number | undefined;
      if (prefix === 'kgRange') {
        const tail = o.id.split(':')[2];
        if (tail !== undefined && /^\d+$/.test(tail)) targetAbs = Number(tail);
      }
      if (targetAbs === undefined) targetAbs = targetSeatFromOption(innerId, o.label, n, g.players);
      let symId = 0, isPairSyn = false;
      if (prefix === 'kgHero') {
        const hName = o.id.slice(7);
        symId = lookupKgSymbolId(hName);
        if (selfP.kingdom?.head) isPairSyn = isPerfectPair(selfP.kingdom.head, hName);
      } else if (innerId.startsWith('skill:')) symId = lookupKgSymbolId(innerId.slice(6));
      else if (cardObj) symId = lookupKgSymbolId(cardObj.name);
      else symId = lookupKgSymbolId(o.label.split(/[ ·：（(]/)[0]);

      const iBase = k * OPT_INT_DIM, fBase = k * OPT_FLOAT_DIM;
      oi[iBase + 0] = pId;
      oi[iBase + 1] = cardObj ? (cardNameToId.get(cardObj.name) ?? 0) : 0;
      oi[iBase + 2] = cardObj ? (suitToId.get(cardObj.suit) ?? 0) : 0;
      oi[iBase + 3] = cardObj ? cardObj.rank : 0;
      oi[iBase + 4] = relSeat(targetAbs, seat, n);
      oi[iBase + 5] = symId;
      oi[iBase + 6] = promptType;
      oi[iBase + 7] = extractPromptSkillId(d.prompt, true);
      of[fBase + 0] = 1;
      of[fBase + 1] = CONSERVATIVE_PREFIXES.has(prefix) ? 1 : 0;
      of[fBase + 2] = cardObj && AGGRESSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      of[fBase + 3] = cardObj && DEFENSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      if (targetAbs !== undefined && targetAbs >= 0 && targetAbs < n) {
        of[fBase + 4] = knownAlly[targetAbs] ? 1 : 0;
        of[fBase + 5] = knownEnemy[targetAbs] ? 1 : 0;
        of[fBase + 6] = g.players[targetAbs].alive && g.players[targetAbs].hp <= 1 ? 1 : 0;
      }
      of[fBase + 7] = isPairSyn ? 1 : 0;
    }
  } else if (isComp) {
    const comp = g.competition;
    const isDuel = g.mode === 'duel1v1';
    const is3v3 = g.mode === 'team3v3';
    const isCommander = (idx: number) => is3v3 && (idx === 1 || idx === 4);
    const actedSet = new Set(comp?.acted ?? []);
    let aliveCount = 0, allyHpSum = 0, enemyHpSum = 0, unactedAllies = 0, aliveAllies = 0;
    for (let i = 0; i < n; i++) {
      const p = g.players[i];
      if (p.alive) aliveCount++;
      const hpVal = p.alive ? Math.max(0, p.hp) : 0;
      if (p.role === selfP.role) {
        allyHpSum += hpVal;
        if (p.alive) {
          aliveAllies++;
          if (!actedSet.has(i)) unactedAllies++;
        }
      } else enemyHpSum += hpVal;
    }
    gf[12] = aliveCount / MAX_SEATS;
    gf[13] = selfP.role === '暖色' ? 1 : 0;
    gf[14] = selfP.role === '冷色' ? 1 : 0;
    gf[15] = isDuel ? 1 : 0;
    gf[16] = is3v3 ? 1 : 0;
    gf[24] = isCommander(seat) ? 1 : 0;
    gf[25] = isDuel && comp ? clamp01((comp.lineup[seat]?.length ?? 0) / 2) : 0;
    gf[26] = isDuel && comp ? clamp01((comp.lineup[1 - seat]?.length ?? 0) / 2) : 0;
    gf[27] = aliveAllies > 0 ? unactedAllies / aliveAllies : 0;
    gf[36] = g.active === seat ? clamp01((g.turn?.slashes ?? 0) / 3) : 0;
    gf[37] = hasCrossbow ? 1 : 0;
    gf[38] = clamp01((aliveCount - 1) / 5);
    if (is3v3) {
      const myCmd = seat < 3 ? 1 : 4;
      gf[39] = clamp01(0.5 + (g.players[myCmd].hp - g.players[5 - myCmd].hp) / 10);
    } else {
      gf[39] = clamp01(0.5 + (allyHpSum - enemyHpSum) / 10);
    }

    for (let rel = 0; rel < n; rel++) {
      const abs = (seat + rel) % n;
      const gp = g.players[abs];
      const known = abs === seat || !!g.winner || teammateHand(g, seat, abs);
      const showHero = !isDraft || known;
      const visHero = showHero ? gp.hero : '';
      const visFac = showHero ? gp.faction : '';
      const visHp = showHero ? gp.hp : 0;
      const visMax = showHero ? gp.maxHp : 0;
      const iBase = rel * SEAT_INT_DIM, fBase = rel * COMP_SEAT_FLOAT_DIM;
      si[iBase + 0] = heroToId.get(visHero) ?? 0;
      si[iBase + 1] = factionToId.get(visFac) ?? 0;
      si[iBase + 2] = gp.role === '暖色' ? 1 : gp.role === '冷色' ? 2 : 0;
      fillEquipAndJudge(g, gp, si, iBase);

      const dDist = gp.alive && selfP.alive && abs !== seat ? distance(g, seat, abs) : 0;
      const isAlly = gp.role === selfP.role;
      sf[fBase + 0] = 1;
      sf[fBase + 1] = gp.alive ? 1 : 0;
      sf[fBase + 2] = rel === 0 ? 1 : 0;
      sf[fBase + 3] = g.active === abs ? 1 : 0;
      sf[fBase + 4] = clamp01(visHp / 5);
      sf[fBase + 5] = clamp01(visMax / 5);
      sf[fBase + 6] = clamp01((visMax - visHp) / 5);
      sf[fBase + 7] = gp.alive && showHero && visHp <= 1 ? 1 : 0;
      sf[fBase + 8] = clamp01(gp.hand.length / 10);
      sf[fBase + 9] = gp.flags.flipped ? 1 : 0;
      sf[fBase + 10] = gp.flags.chained ? 1 : 0;
      sf[fBase + 11] = gp.flags.silenced ? 1 : 0;
      sf[fBase + 12] = gp.alive && abs !== seat ? clamp01(dDist / 5) : 0;
      sf[fBase + 13] = gp.alive && abs !== seat && dDist <= myRange ? 1 : 0;
      sf[fBase + 14] = res && res.source === abs ? 1 : 0;
      sf[fBase + 15] = res && res.currentTarget === abs ? 1 : 0;
      sf[fBase + 16] = isAlly ? 1 : 0;
      sf[fBase + 17] = isAlly ? 0 : 1;
      sf[fBase + 18] = isCommander(abs) ? 1 : 0;
      sf[fBase + 19] = actedSet.has(abs) ? 1 : 0;
      sf[fBase + 20] = isDuel && comp ? clamp01((comp.lineup[abs]?.length ?? 0) / 2) : 0;
      if (abs !== seat && teammateHand(g, seat, abs)) {
        let aSlash = 0, aDodge = 0, aSave = 0;
        for (let k = 0; k < gp.hand.length; k++) {
          const cn = g.cards[gp.hand[k]].name;
          if (cn === '杀' || cn === '火杀' || cn === '雷杀') aSlash++;
          else if (cn === '闪') aDodge++;
          else if (cn === '桃' || cn === '无懈可击') aSave++;
        }
        sf[fBase + 21] = clamp01(aSlash / 4);
        sf[fBase + 22] = clamp01(aDodge / 4);
        sf[fBase + 23] = clamp01(aSave / 4);
      }
    }
    fillHandAndEvents(g, seat, n, false, hi, ei);

    for (let k = 0; k < numOpts; k++) {
      const o = rawOptions[k];
      const colon = o.id.indexOf(':');
      const prefix = colon >= 0 ? o.id.slice(0, colon) : o.id;
      const pId = prefixToId.get(prefix) ?? 0;
      const cId = cardIdFromOption(o.id);
      const cardObj = cId !== undefined && (visibleCards.has(cId) || prefix === 'top' || prefix === 'bottom' || prefix === 'pick')
        ? g.cards[cId] : undefined;
      const targetAbs = targetSeatFromOption(o.id, o.label, n, g.players);
      let symId = 0, isOpenPool = false;
      if (prefix === 'hero') symId = lookupSymbolId(o.id.slice(5));
      else if (prefix === 'pick-general') {
        if (!o.label.startsWith('暗将')) { symId = lookupSymbolId(o.label.trim()); isOpenPool = true; }
      } else if (prefix === 'skill') symId = lookupSymbolId(o.id.slice(6));
      else if (cardObj) symId = lookupSymbolId(cardObj.name);
      else symId = lookupSymbolId(o.label.split(/[ ·：（(]/)[0]);

      const iBase = k * OPT_INT_DIM, fBase = k * OPT_FLOAT_DIM;
      oi[iBase + 0] = pId;
      oi[iBase + 1] = cardObj ? (cardNameToId.get(cardObj.name) ?? 0) : 0;
      oi[iBase + 2] = cardObj ? (suitToId.get(cardObj.suit) ?? 0) : 0;
      oi[iBase + 3] = cardObj ? cardObj.rank : 0;
      oi[iBase + 4] = relSeat(targetAbs, seat, n);
      oi[iBase + 5] = symId;
      oi[iBase + 6] = promptType;
      oi[iBase + 7] = extractPromptSkillId(d.prompt, false);
      of[fBase + 0] = 1;
      of[fBase + 1] = CONSERVATIVE_PREFIXES.has(prefix) ? 1 : 0;
      of[fBase + 2] = cardObj && AGGRESSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      of[fBase + 3] = cardObj && DEFENSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      if (targetAbs !== undefined && targetAbs >= 0 && targetAbs < n) {
        const tp = g.players[targetAbs];
        const same = tp.role === selfP.role;
        of[fBase + 4] = same ? 1 : 0;
        of[fBase + 5] = same ? 0 : 1;
        of[fBase + 6] = isCommander(targetAbs) || (tp.alive && tp.hp <= 1) ? 1 : 0;
      }
      of[fBase + 7] = isOpenPool ? 1 : 0;
    }
  } else {
    let aliveCount = 0, deadRebels = 0, deadLoyalists = 0, deadRenegades = 0, lordHpRatio = 0;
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
    gf[12] = aliveCount / MAX_SEATS;
    const myRoleIdx = roleToIndex.get(selfP.role ?? '');
    if (myRoleIdx !== undefined) gf[13 + myRoleIdx] = 1;
    gf[24] = d.privateResponse ? 1 : 0;
    gf[25] = deadRebels / 4;
    gf[26] = deadLoyalists / 2;
    gf[27] = deadRenegades;
    gf[36] = g.active === seat ? clamp01((g.turn?.slashes ?? 0) / 3) : 0;
    gf[37] = hasCrossbow ? 1 : 0;
    gf[38] = clamp01((aliveCount - 1) / 4);
    gf[39] = lordHpRatio;

    const freeDraft = g.draftMode === 'free';
    let rulesetHeroes: ReturnType<typeof heroesForRuleset> | null = null;
    const visRolesByAbs = new Array<string>(n).fill('');
    for (let rel = 0; rel < n; rel++) {
      const abs = (seat + rel) % n;
      const gp = g.players[abs];
      const known = abs === seat || !!g.winner;
      const showHero = !isDraft || known || gp.role === '主公' || freeDraft;
      const concealedFac = isDraft && freeDraft && !known && !!gp.hero;
      let visFaction = showHero ? gp.faction : '';
      if (concealedFac) {
        rulesetHeroes ??= heroesForRuleset(g.ruleset);
        visFaction = rulesetHeroes.find((h) => h.name === gp.hero)?.faction ?? '';
      }
      const visHero = showHero ? gp.hero : '';
      const visHp = showHero ? gp.hp : 0;
      const visMax = showHero ? gp.maxHp : 0;
      const visRoleStr = known || !gp.alive || gp.role === '主公' ? gp.role : '';
      visRolesByAbs[abs] = visRoleStr;

      const iBase = rel * SEAT_INT_DIM, fBase = rel * SEAT_FLOAT_DIM;
      si[iBase + 0] = heroToId.get(visHero) ?? 0;
      si[iBase + 1] = factionToId.get(visFaction) ?? 0;
      si[iBase + 2] = visRoleStr ? (roleToIndex.get(visRoleStr) ?? -1) + 1 : 0;
      fillEquipAndJudge(g, gp, si, iBase);

      const dDist = gp.alive && selfP.alive && abs !== seat ? distance(g, seat, abs) : 0;
      sf[fBase + 0] = 1;
      sf[fBase + 1] = gp.alive ? 1 : 0;
      sf[fBase + 2] = rel === 0 ? 1 : 0;
      sf[fBase + 3] = g.active === abs ? 1 : 0;
      sf[fBase + 4] = clamp01(visHp / 5);
      sf[fBase + 5] = clamp01(visMax / 5);
      sf[fBase + 6] = clamp01((visMax - visHp) / 5);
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
    const { lordAlign, relAlign } = computePublicAlignment(g.events, g.players, visRolesByAbs, seat);
    for (let rel = 0; rel < n; rel++) {
      const abs = (seat + rel) % n;
      const fBase = rel * SEAT_FLOAT_DIM;
      const ra = relAlign[abs];
      sf[fBase + 16] = clamp01((lordAlign[abs] + 1) * 0.5);
      sf[fBase + 17] = clamp01((ra + 1) * 0.5);
      sf[fBase + 18] = ra >= 0.35 ? 1 : 0;
      sf[fBase + 19] = ra <= -0.35 ? 1 : 0;
    }
    fillHandAndEvents(g, seat, n, false, hi, ei);

    const idPromptSkillSym = extractPromptSkillId(d.prompt, false);
    for (let k = 0; k < numOpts; k++) {
      const o = rawOptions[k];
      const colon = o.id.indexOf(':');
      const prefix = colon >= 0 ? o.id.slice(0, colon) : o.id;
      const pId = prefixToId.get(prefix) ?? 0;
      const cId = cardIdFromOption(o.id);
      const cardObj = cId !== undefined && (visibleCards.has(cId) || prefix === 'top' || prefix === 'bottom' || prefix === 'pick')
        ? g.cards[cId] : undefined;
      const targetAbs = targetSeatFromOption(o.id, o.label, n, g.players);
      let symId = 0;
      if (prefix === 'hero') symId = lookupSymbolId(o.id.slice(5));
      else if (prefix === 'skill') symId = lookupSymbolId(o.id.slice(6));
      else if (cardObj) symId = lookupSymbolId(cardObj.name);
      else symId = lookupSymbolId(o.label.split(/[ ·：（(]/)[0]);

      const iBase = k * OPT_INT_DIM, fBase = k * OPT_FLOAT_DIM;
      oi[iBase + 0] = pId;
      oi[iBase + 1] = cardObj ? (cardNameToId.get(cardObj.name) ?? 0) : 0;
      oi[iBase + 2] = cardObj ? (suitToId.get(cardObj.suit) ?? 0) : 0;
      oi[iBase + 3] = cardObj ? cardObj.rank : 0;
      oi[iBase + 4] = relSeat(targetAbs, seat, n);
      oi[iBase + 5] = symId;
      oi[iBase + 6] = promptType;
      oi[iBase + 7] = idPromptSkillSym;
      of[fBase + 0] = 1;
      of[fBase + 1] = CONSERVATIVE_PREFIXES.has(prefix) ? 1 : 0;
      of[fBase + 2] = cardObj && AGGRESSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      of[fBase + 3] = cardObj && DEFENSIVE_CARDS.has(cardObj.name) ? 1 : 0;
      if (targetAbs !== undefined && targetAbs >= 0 && targetAbs < n) {
        const tp = g.players[targetAbs];
        const knownA = isKnownIdentityAlly(selfP.role, visRolesByAbs[targetAbs], targetAbs === seat) ? 1 : 0;
        const knownE = isKnownIdentityEnemy(selfP.role, visRolesByAbs[targetAbs], targetAbs === seat) ? 1 : 0;
        const tra = relAlign[targetAbs];
        of[fBase + 4] = Math.max(knownA, clamp01(Math.max(0, tra)));
        of[fBase + 5] = Math.max(knownE, clamp01(Math.max(0, -tra)));
        of[fBase + 6] = tp.alive && tp.hp <= 1 ? 1 : 0;
      }
      of[fBase + 7] = selfP.hp < selfP.maxHp && cardObj?.name === '桃' ? 1 : 0;
    }
  }

  return {
    seat,
    numOptions: numOpts,
    optionIds,
    seatIntDim,
    seatFloatDim,
    globalFeats: gf,
    seatInts: si,
    seatFloats: sf,
    handInts: hi,
    eventInts: ei,
    optInts: oi,
    optFloats: of,
  };
}
