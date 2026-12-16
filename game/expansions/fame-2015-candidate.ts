import type { Hero } from '../catalog';

export const FAME_2015_PACK = 'fame2015' as const;
export const FAME_2015_PACK_NAME = '一将成名2015' as const;
export const FAME_2015_PACK_LABEL = '一将成名2015（部分收录）' as const;
export const FAME_2015_PORTRAIT_BASE = 600;

export const FAME_2015_OFFICIAL_IDS = Object.freeze({
  夏侯氏: 189,
  曹叡: 185,
  曹休: 186,
  朱治: 192,
  全琮: 193,
  公孙渊: 194,
  张嶷: 190,
  郭图逢纪: 195,
  孙休: 191,
  钟繇: 187,
  刘谌: 188,
} as const);

export type Fame2015Status = 'verified' | 'implementing';

export type Fame2015Source = {
  label: string;
  url: string;
  evidence: string;
};

export type Fame2015Candidate = {
  officialId: number;
  stableId: string;
  name: string;
  faction: Hero['faction'];
  hp: number;
  gender: Hero['gender'];
  skills: Hero['skills'];
  portrait: number;
  status: Fame2015Status;
  playable: boolean;
  blockers: readonly string[];
  placeholderArt: true;
  sources: readonly Fame2015Source[];
};

declare const __INK_CANDIDATE_FAME2015__: boolean | undefined;

export type Fame2015CandidateEnv = {
  INK_CANDIDATE_FAME2015?: string | undefined;
};

function getDefaultFame2015CandidateEnv(): Fame2015CandidateEnv {
  const runtime = globalThis as {
    process?: { env?: Record<string, string | undefined> };
  };
  return (runtime.process?.env ?? {}) as Fame2015CandidateEnv;
}

const XIAHOU_SOURCES: readonly Fame2015Source[] = [
  {
    label: '官方 API',
    url: 'https://www.sanguosha.cn/api/generals/189',
    evidence: 'HTTP 200; life=3; sex=2 (female)',
  },
  {
    label: '移动端英雄页',
    url: 'https://www.sanguosha.cn/hero-info.html?id=189',
    evidence: 'AJAX loads life=3, sex=2',
  },
  {
    label: '身份版详情页',
    url: 'https://www.sanguosha.cn/pc/hero-detail-189.html',
    evidence: 'Identity skills: 樵拾/燕语',
  },
  {
    label: '将5发布文章',
    url: 'https://www.sanguosha.cn/news-detail-185.html',
    evidence: 'Covers 将5/一将成名2015',
  },
];

const CAORUI_SOURCES: readonly Fame2015Source[] = [
  {
    label: '官方 API',
    url: 'https://www.sanguosha.cn/api/generals/185',
    evidence: 'HTTP 200; life=3; sex=1 (male)',
  },
  {
    label: '移动端英雄页',
    url: 'https://www.sanguosha.cn/hero-info.html?id=185',
    evidence: 'AJAX loads life=3, sex=1',
  },
  {
    label: '身份版详情页',
    url: 'https://www.sanguosha.cn/pc/hero-detail-185.html',
    evidence: 'Identity skills: 恢拓/明鉴/兴衰',
  },
  {
    label: '将5发布文章',
    url: 'https://www.sanguosha.cn/news-detail-185.html',
    evidence: 'Covers 将5/一将成名2015',
  },
];

function historicalGeneral(
  name: keyof typeof FAME_2015_OFFICIAL_IDS,
  faction: Hero['faction'], hp: number, portraitOffset: number, skills: Hero['skills'],
): Fame2015Candidate {
  const officialId = FAME_2015_OFFICIAL_IDS[name];
  return {
    officialId, stableId: `fame2015:${officialId}`, name, faction, hp, gender: '男',
    skills, portrait: FAME_2015_PORTRAIT_BASE + portraitOffset,
    placeholderArt: true, playable: true, status: 'verified', blockers: [],
    sources: [
      { label: '官方 API', url: `https://www.sanguosha.cn/api/generals/${officialId}`,
        evidence: `体力 ${hp}，男，${faction}` },
      { label: '身份版详情页', url: `https://www.sanguosha.cn/pc/hero-detail-${officialId}.html`,
        evidence: skills.map(skill => skill.name).join('、') },
    ],
  };
}

export const FAME_2015_CANDIDATES: readonly Fame2015Candidate[] = [
  {
    officialId: FAME_2015_OFFICIAL_IDS['夏侯氏'],
    stableId: `fame2015:${FAME_2015_OFFICIAL_IDS['夏侯氏']}`,
    name: '夏侯氏',
    faction: '蜀',
    hp: 3,
    gender: '女',
    skills: [
      {
        name: '樵拾',
        description: '其他角色的结束阶段，若该角色与夏侯氏手牌数相等，夏侯氏可与其各摸一张牌。',
      },
      {
        name: '燕语',
        description: '出牌阶段，夏侯氏可重铸任意张【杀】；若本阶段重铸过至少两张【杀】，出牌阶段结束时，可令一名男性角色摸两张牌。',
      },
    ],
    portrait: FAME_2015_PORTRAIT_BASE,
    status: 'verified',
    playable: true,
    blockers: [],
    placeholderArt: true,
    sources: XIAHOU_SOURCES,
  },
  {
    officialId: FAME_2015_OFFICIAL_IDS['曹叡'],
    stableId: `fame2015:${FAME_2015_OFFICIAL_IDS['曹叡']}`,
    name: '曹叡',
    faction: '魏',
    hp: 3,
    gender: '男',
    skills: [
      {
        name: '恢拓',
        description: '受到伤害后，你可以令一名角色判定；若为红色，该角色回复1点体力；若为黑色，该角色摸X张牌，X为此次伤害数。',
      },
      {
        name: '明鉴',
        description: '出牌阶段限一次，可将全部手牌交给一名其他角色；该角色下回合手牌上限+1，且可多使用一张【杀】。',
      },
      {
        name: '兴衰',
        description: '主公技，限定技。曹叡进入濒死时，你可以令其他魏势力角色依次选择是否令其回复1点体力；每位选择同意的角色在此次濒死结算结束后受到1点伤害。',
      },
    ],
    portrait: FAME_2015_PORTRAIT_BASE + 1,
    status: 'verified',
    playable: true,
    blockers: [],
    placeholderArt: true,
    sources: CAORUI_SOURCES,
  },
  historicalGeneral('曹休', '魏', 4, 2, [
    { name: '千驹', description: '锁定技。你每损失一点体力，到其他角色的距离就缩短一，最短为一。' },
    { name: '倾袭', description: '你的杀即将伤害目标且你装备了武器时，可让对方选择。弃掉与武器射程等量的手牌并弃掉这件武器，或承受额外一点伤害。' },
  ]),
  historicalGeneral('朱治', '吴', 4, 3, [
    { name: '安国', description: '每个出牌阶段限一次。选一件其他角色的装备，让对方将它收入手牌。如果因此能攻击到的人数减少，你摸一张牌。' },
  ]),
  historicalGeneral('全琮', '吴', 4, 4, [
    { name: '邀名', description: '你造成或受到伤害后，可让手牌少于你的人摸一张，或随机弃掉手牌多于你的人一张手牌。每回合只可发动一次。' },
  ]),
  historicalGeneral('公孙渊', '群', 4, 5, [
    { name: '怀异', description: '每个出牌阶段限一次。公开全部手牌。若红黑都有，选一种颜色全部弃掉，随后可从其他角色各取一张手牌或装备，人数不超过弃牌数。取到两张以上则失去一点体力。' },
  ]),
  historicalGeneral('张嶷', '蜀', 4, 6, [
    { name: '怃戎', description: '每个出牌阶段限一次。与另一人各暗选一张手牌，一同亮出。你亮杀而对方没亮闪时，弃掉杀并伤害对方一点。你亮的不是杀而对方亮闪时，弃掉自己的亮牌并拿走对方一张牌。' },
    { name: '矢志', description: '锁定技。体力恰好为一时，手中的闪只能作杀。' },
  ]),
  historicalGeneral('郭图逢纪', '群', 3, 7, [
    { name: '急攻', description: '进入出牌阶段时可摸两张牌。发动后，本回合的手牌上限改为你在这次出牌阶段造成的伤害点数。' },
    { name: '饰非', description: '需要闪时，可以让正在行动的人摸一张牌。若此人此时并非独自手牌最多，你弃掉一名手牌最多者的一张牌，这次视为已出闪。' },
  ]),
  historicalGeneral('孙休', '吴', 3, 8, [
    { name: '宴诛', description: '每个出牌阶段限一次，令另一人弃一张牌，或把所有装备交给你。收到这些装备后，你失去宴诛，兴学升至二级。' },
    { name: '兴学', description: '结束阶段可以让选中的人依次摸一张牌，再各自将一张牌放到牌堆顶。一级至多选当前体力值人数，二级改用体力上限。' },
    { name: '诏缚', description: '主公技，锁定技。你到某人的距离为一时，其他吴将的攻击范围也包含此人。' },
  ]),
  historicalGeneral('钟繇', '魏', 3, 9, [
    { name: '活墨', description: '需要使用基本牌时，可以把一张黑色的非基本牌放至牌堆顶，视为使用本回合你尚未用过的一种基本牌。不同属性的杀共用次数。' },
    { name: '佐定', description: '别人于自己的出牌阶段用黑桃牌选定目标后，若这阶段还没人受到伤害，你可以让其中一个目标摸一张。' },
  ]),
  historicalGeneral('刘谌', '蜀', 4, 10, [
    { name: '战绝', description: '你可以用所有手牌发起决斗，结算后你和受伤者各摸一张。本阶段你靠战绝摸到至少两张后，本回合不再能发动。' },
    { name: '勤王', description: '主公技。需要杀时，可先弃掉一张牌，依次请其他蜀将替你出杀。代出杀的人摸一张牌。' },
  ]),
];

export function fame2015CandidateEnabled(
  env?: Fame2015CandidateEnv,
): boolean {
  if (typeof __INK_CANDIDATE_FAME2015__ === 'boolean') {
    return __INK_CANDIDATE_FAME2015__;
  }

  const candidateEnv = env ?? getDefaultFame2015CandidateEnv();
  return candidateEnv.INK_CANDIDATE_FAME2015 === '1';
}

export const mobileFame2015Ids: Readonly<Record<string, number>> = FAME_2015_OFFICIAL_IDS;

export function playableFame2015Candidates(edition: 'classic' | 'mobile' = 'classic'): Fame2015Candidate[] {
  return FAME_2015_CANDIDATES.filter(
    (candidate) => candidate.playable && candidate.status === 'verified'
      && (edition === 'mobile' || candidate.officialId === FAME_2015_OFFICIAL_IDS.夏侯氏),
  );
}

export function mobileFame2015Heroes(): Hero[] {
  return fame2015CandidateHeroes('mobile');
}

export function fame2015CandidateHeroes(edition: 'classic' | 'mobile' = 'classic'): Hero[] {
  return playableFame2015Candidates(edition).map((candidate): Hero => ({
    pack: FAME_2015_PACK,
    name: candidate.name,
    faction: candidate.faction,
    hp: candidate.hp,
    gender: candidate.gender,
    skills: candidate.skills.map((skill) => ({
      name: skill.name,
      description: skill.description,
    })),
    portrait: candidate.portrait,
  }));
}

export function playableFame2015Heroes(
  env?: Fame2015CandidateEnv,
): Hero[] {
  return fame2015CandidateEnabled(env) ? fame2015CandidateHeroes() : [];
}

export function appendFame2015Heroes<T extends { portrait: number }>(
  base: readonly T[],
  enabled = fame2015CandidateEnabled(),
): Array<T | Hero> {
  if (!enabled) {
    return [...base];
  }

  const playableHeroes = fame2015CandidateHeroes();
  for (const hero of playableHeroes) {
    const collides = base.some((entry) => entry.portrait === hero.portrait);
    if (collides) {
      throw new Error(
        `fame2015 candidate portrait collision: ${hero.portrait} is already used by a base hero`,
      );
    }
  }

  return [...base, ...playableHeroes];
}

export function fame2015HeroAsset(name: string): string {
  const codePoints = Array.from(name).map((character) =>
    character.codePointAt(0)!.toString(16),
  );
  return `/assets/heroes/${codePoints.join('-')}.webp`;
}

export function fame2015CandidateByOfficialId(
  id: number,
): Fame2015Candidate | undefined {
  return FAME_2015_CANDIDATES.find((candidate) => candidate.officialId === id);
}
