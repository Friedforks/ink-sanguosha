import { cardMeta, heroes } from '../catalog';
import { kingdomHeroes } from '../kingdoms-catalog';

export const MAX_SEATS = 8;
export const MAX_HAND = 16;
export const MAX_EVENTS = 48;
export const MAX_OPTIONS = 32;

export const GLOBAL_DIM = 40;
export const SEAT_INT_DIM = 9;
export const SEAT_FLOAT_DIM = 20;
export const COMP_SEAT_FLOAT_DIM = 24;
export const HAND_INT_DIM = 4;
export const EVENT_INT_DIM = 6;
export const OPT_INT_DIM = 8;
export const OPT_FLOAT_DIM = 8;

export function isCompetitiveMode(mode?: string): boolean {
  return mode === 'duel1v1' || mode === 'team2v2' || mode === 'team3v3';
}

export const PHASES = [
  '选将',
  '准备阶段',
  '判定阶段',
  '摸牌阶段',
  '出牌阶段',
  '弃牌阶段',
  '结束阶段',
] as const;

export const FACTIONS = ['未知', '魏', '蜀', '吴', '群', '神'] as const;
export const ROLES = ['主公', '忠臣', '反贼', '内奸'] as const;
export const SUITS = ['无', '黑桃', '红桃', '梅花', '方块'] as const;
export const CARD_TYPES = ['无', '基本', '锦囊', '延时', '武器', '防具', '+1马', '-1马'] as const;
export const EVENT_TYPES = [
  'pad',
  'skill',
  'damage',
  'heal',
  'draw',
  'judge',
  'dying',
  'death',
  'equip',
  'card',
  'status',
] as const;

export const EVENT_STAGES = [
  'none',
  'start',
  'target',
  'response',
  'redirect',
  'counter',
  'result',
  'finish',
] as const;

export const ACTION_PREFIXES = [
  'other',
  'card',
  'seat',
  'target',
  'hero',
  'skill',
  'pass',
  'end',
  'cancel',
  'invoke',
  'done',
  'recast',
  'pick',
  'spear',
  'qixi',
  'wusheng',
  'longdan',
  'guose',
  'liuli',
  'discard',
  'add',
  'top',
  'bottom',
  'hand',
  'visible',
  'faction',
  'axe',
  'confirm',
  'pick-general',
  'unit',
  'opening',
  'draft',
] as const;

const heroNames = Array.from(new Set(heroes.map((h) => h.name))).sort();
const cardNames = Array.from(new Set(Object.keys(cardMeta))).sort();
const skillNames = Array.from(new Set(heroes.flatMap((h) => h.skills.map((s) => s.name)))).sort();

export const heroToId = new Map<string, number>(heroNames.map((n, i) => [n, i + 1]));
export const cardNameToId = new Map<string, number>(cardNames.map((n, i) => [n, i + 1]));
export const skillToId = new Map<string, number>(skillNames.map((n, i) => [n, i + 1]));

const CARD_OFFSET = 1;
const HERO_OFFSET = CARD_OFFSET + cardNames.length;
const SKILL_OFFSET = HERO_OFFSET + heroNames.length;

export function lookupSymbolId(name: string | undefined): number {
  if (!name) return 0;
  const c = cardNameToId.get(name);
  if (c !== undefined) return c;
  const h = heroToId.get(name);
  if (h !== undefined) return HERO_OFFSET + h - 1;
  const s = skillToId.get(name);
  if (s !== undefined) return SKILL_OFFSET + s - 1;
  return 0;
}

export const factionToId = new Map<string, number>(FACTIONS.map((f, i) => [f, i]));
export const roleToIndex = new Map<string, number>(ROLES.map((r, i) => [r, i]));
export const suitToId = new Map<string, number>(SUITS.map((s, i) => [s, i]));
export const cardTypeToId = new Map<string, number>(CARD_TYPES.map((t, i) => [t, i]));
export const eventTypeToId = new Map<string, number>(EVENT_TYPES.map((t, i) => [t, i]));
export const eventStageToId = new Map<string, number>(EVENT_STAGES.map((s, i) => [s, i]));
export const prefixToId = new Map<string, number>(ACTION_PREFIXES.map((p, i) => [p, i]));

export function classifyPrompt(prompt: string): number {
  if (!prompt) return 0;
  if (
    prompt.includes('选择你的武将') ||
    prompt.includes('选将') ||
    prompt.includes('轮选') ||
    prompt.includes('出场武将') ||
    prompt.includes('布阵') ||
    prompt.includes('先后')
  ) {
    return 1;
  }
  if (prompt.includes('出牌阶段')) return 2;
  if (prompt.includes('选择目标') || prompt.includes('指定') || prompt.includes('目标') || prompt.includes('行动权') || prompt.includes('先行动')) return 3;
  if (prompt.includes('闪')) return 4;
  if (prompt.includes('决斗')) return 17;
  if (prompt.includes('濒死') || prompt.includes('求桃')) return 18;
  if (prompt.includes('桃')) return 6;
  if (prompt.includes('无懈')) return 7;
  if (prompt.includes('弃牌') || prompt.includes('弃置')) return 8;
  if (prompt.includes('观星')) return 10;
  if (prompt.includes('五谷丰登')) return 11;
  if (prompt.includes('获得') || prompt.includes('抽') || prompt.includes('顺手') || prompt.includes('过河')) return 12;
  if (prompt.includes('改判') || prompt.includes('判定')) return 13;
  if (prompt.includes('交给') || prompt.includes('仁德') || prompt.includes('遗计')) return 14;
  if (prompt.includes('花色')) return 15;
  if (prompt.includes('势力')) return 16;
  if (prompt.includes('打出') && prompt.includes('杀')) return 5;
  if (prompt.includes('发动') || prompt.includes('是否')) return 9;
  return 0;
}

// Kingdoms dedicated vocabulary
export const KINGDOM_SEAT_INT_DIM = 10;
export const KINGDOM_SEAT_FLOAT_DIM = 20;
export const KINGDOM_FACTIONS = ['未知', '魏', '蜀', '吴', '群', '野心家'] as const;
export const KINGDOM_TRUE_FACTIONS = ['魏', '蜀', '吴', '群'] as const;
export const KINGDOM_ACTION_PREFIXES = [
  ...ACTION_PREFIXES,
  'kgHero',
  'kg',
  'kgRange',
  'head',
  'deputy',
  'both',
  'draw',
  'heal',
] as const;

const kgHeroNames = Array.from(new Set(kingdomHeroes.map((h) => h.name))).sort();
const kgSkillNames = Array.from(new Set(kingdomHeroes.flatMap((h) => h.skills.map((s) => s.name)))).sort();

export const kgHeroToId = new Map<string, number>(kgHeroNames.map((n, i) => [n, i + 1]));
export const kgSkillToId = new Map<string, number>(kgSkillNames.map((n, i) => [n, i + 1]));
export const kgFactionToId = new Map<string, number>(KINGDOM_FACTIONS.map((f, i) => [f, i]));
export const kgTrueFactionToIndex = new Map<string, number>(KINGDOM_TRUE_FACTIONS.map((f, i) => [f, i]));
export const kgPrefixToId = new Map<string, number>(KINGDOM_ACTION_PREFIXES.map((p, i) => [p, i]));

const KG_HERO_OFFSET = CARD_OFFSET + cardNames.length;
const KG_SKILL_OFFSET = KG_HERO_OFFSET + kgHeroNames.length;

export function lookupKgSymbolId(name: string | undefined): number {
  if (!name) return 0;
  const c = cardNameToId.get(name);
  if (c !== undefined) return c;
  const h = kgHeroToId.get(name);
  if (h !== undefined) return KG_HERO_OFFSET + h - 1;
  const s = kgSkillToId.get(name);
  if (s !== undefined) return KG_SKILL_OFFSET + s - 1;
  return 0;
}

const skillNamesByLen = [...skillNames].sort((a, b) => b.length - a.length);
const kgSkillNamesByLen = [...kgSkillNames].sort((a, b) => b.length - a.length);

export function extractPromptSkillId(prompt: string, isKg = false): number {
  if (!prompt) return 0;
  if (isKg) {
    const head = prompt.split(/[ ·：:（(]/)[0];
    if (kgSkillToId.has(head)) return lookupKgSymbolId(head);
    const m = /发动([^\s，,。：:·（(？?！!]{2,6})/.exec(prompt);
    if (m) {
      for (const s of kgSkillNamesByLen) {
        if (m[1].includes(s)) return lookupKgSymbolId(s);
      }
    }
    for (const s of kgSkillNamesByLen) {
      if (s.length >= 2 && prompt.includes(s)) return lookupKgSymbolId(s);
    }
    return 0;
  }
  const head = prompt.split(/[ ·：:（(]/)[0];
  if (skillToId.has(head)) return lookupSymbolId(head);
  const m = /发动([^\s，,。：:·（(？?！!]{2,6})/.exec(prompt);
  if (m) {
    for (const s of skillNamesByLen) {
      if (m[1].includes(s)) return lookupSymbolId(s);
    }
  }
  for (const s of skillNamesByLen) {
    if (s.length >= 2 && prompt.includes(s)) return lookupSymbolId(s);
  }
  return 0;
}

export function classifyKingdomPrompt(prompt: string): number {
  if (!prompt) return 0;
  if (prompt.includes('选择主将') || prompt.includes('选择同势力副将')) return 1;
  if (prompt.includes('是否明置')) return 16;
  if (prompt.includes('选择奖励')) return 9;
  return classifyPrompt(prompt);
}
