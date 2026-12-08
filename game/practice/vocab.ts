import trained from './trained-vocab.json'
export const MAX_SEATS = 8;
export const MAX_HAND = 16;
export const MAX_EVENTS = 48;
export const MAX_OPTIONS = 32;

export const GLOBAL_DIM = 40;
export const SEAT_INT_DIM = 9;
export const SEAT_FLOAT_DIM = 16;
export const HAND_INT_DIM = 4;
export const EVENT_INT_DIM = 6;
export const OPT_INT_DIM = 7;
export const OPT_FLOAT_DIM = 4;
export const OMNI_SEAT_FLOAT_DIM = 12;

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
] as const;

export const PROMPT_TYPES = [
  'other',
  'draft',
  'play_phase',
  'choose_target',
  'respond_dodge',
  'respond_slash',
  'respond_peach',
  'respond_nullify',
  'discard_phase',
  'invoke_skill',
  'stargaze',
  'harvest',
  'extract_card',
  'rejudge',
  'give_card',
  'choose_suit',
  'choose_faction',
  'duel',
  'dying',
] as const;

export const heroToId = new Map(Object.entries(trained.heroToId))
export const cardNameToId = new Map(Object.entries(trained.cardNameToId))
const skillToId = new Map(Object.entries(trained.skillToId))
const HERO_OFFSET = trained.heroOffset
const SKILL_OFFSET = trained.skillOffset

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
  if (prompt.includes('选择你的武将') || prompt.includes('选将')) return 1;
  if (prompt.includes('出牌阶段')) return 2;
  if (prompt.includes('选择目标') || prompt.includes('指定') || prompt.includes('目标')) return 3;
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

