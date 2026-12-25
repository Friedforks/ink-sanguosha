import {duelHeroes} from '../game/ranked-pool'
import { cardMeta, deck, heroesForRuleset, team3v3Heroes, rulesetName, validRuleset, type Card, type Hero } from '../game/catalog'
import { cardOrigins } from '../game/card-sources'
import { heroInEdition } from '../game/god-zhaoyun-version'
import { isPerfectPair, kingdomDeck, kingdomHeroesForEdition } from '../game/kingdoms-catalog'
import { militaryDeck } from '../game/military-deck'
import { tableModes, type TableMode } from '../game/room-rules'
import { offeredSkillText, relatedSkillTexts, type SkillReference } from '../game/skill-references'

const commonRules = [
  '通常起手四张，存活角色依座次行动。回合依次为准备、判定、摸牌（通常两张）、出牌（可连续用牌或发动技能，亦可结束）、弃牌（手牌弃至当前体力）、结束。装备、判定、武将牌上的牌不计入手牌。技能可改变摸牌、上限、阶段及回合顺序。牌堆空则重洗弃牌堆，最多120轮。',
  '红桃方块为红，黑桃梅花为黑。A=1，J/Q/K=11/12/13。拼点各选一张手牌，发起方点数大于对方才赢。判定翻牌堆顶一张，改判后按最终花色点数结算。同一判定区不能放同名延时锦囊，后放先判。',
  '手牌默认暗置，装备、判定区及公开亮牌可见。选择暗手不能凭空指定牌名。获得、弃置、使用、打出为不同事件。',
  '主动技按阶段发动，转化技须付规定的牌，触发技在指定时机询问，锁定技自动生效，限定技通常每局一次，觉醒可改变状态或获得技能。主公技须满足资格。技能状态记录临时失效、额外技能、次数与标记。',
  '距离取存活角色两条路径中较短者，经坐骑及技能修正后对他人至少为1。通常攻击范围1，装备武器后看牌面范围。顺手牵羊等牌的距离限制单独计算。同栏新装备替换原装备，可触发失去装备效果。',
  '普、火、雷杀通常共用出牌阶段一次额度，须有合法目标。闪抵消杀，否则通常造成1点伤害。响应南蛮或决斗打出的杀不另行攻击，不耗出杀次数或酒。视为使用或打出按技能要求支付实体牌。',
  '出牌阶段通常可对自己用酒一次，本回合下一张使用的杀伤害+1。用杀即消耗酒的效果，即使被闪抵消。喝酒本身不造成伤害，未饮酒的杀照常造成基础伤害。自己濒死可用酒自救回1，不能用酒救人，自救与出牌饮酒分别计次。',
  '群体锦囊逐人结算。南蛮打杀、万箭用闪、决斗由目标先打杀再交替。无懈抵消当前锦囊效果或另一张无懈，反无懈可恢复原效果。五谷依次领取剩余明牌。重铸弃此牌摸一张，不发动此牌效果。',
  '体力≤0濒死，依次求桃直至体力≥1，负体力可能要多张桃。回复通常不超上限。失去体力不触发受伤技能。翻面者下次回合开始翻回正面并跳过该回合。横置表示连环，与翻面分别记录。',
  '横置者实际受到火或雷伤害时解除连环，按行动顺序将其实际伤害值传给其他横置者，各自结算防具和技能。传导不再扩散，普通伤害不传导。技能、装备及状态可修改常规，按相应牌文、时机及合法选项执行。',
]

const identityRules = '身份场。主公公开先手，初始体力与上限通常各+1。主忠消灭反贼和内奸即胜，主公阵亡通常反贼胜，内奸须独自存活。游戏继续时击杀反贼摸三张，主公杀忠臣弃光手牌和装备。身份人数见 table.roleCounts，区分公开身份与推测。'
const kingdomRules = '国战。从四名私有候选中选两名不同的同势力武将，起初均暗置，体力上限为主副将阴阳鱼之和向下取整。准备阶段或技能窗口可明置。明置确定势力，加入后该势力已确定人数超过开局总人数一半则成为独立野心家，各野心家分别求胜。首亮可摸二，双将全亮且余半鱼可摸一，珠联璧合可摸二或回一点体力。存活者势力均确定且一致则胜。势力已确定者击杀同势力弃光手牌装备，击杀异势力摸其余存活已确定与被击杀者同势力人数加一张。'

function publicModeRules(mode: TableMode) {
  if(mode==='duel1v1')return '单挑擂台。打倒对方三名武将。首发和替补登场均回满体力，通常摸四张。牛金改为摸两张加待命将数。先手首回合少摸一张。'
  if(mode==='team2v2')return '欢乐成双。一、四席暖色，二、三席冷色。两名敌将全部阵亡获胜，同队存活者共享手牌。'
  if(mode==='team3v3')return '统率三军。前三席冷色、后三席暖色，二、五席为主帅。主帅从十六名明将轮选，各取八人，再从己方八人中依次布置主帅与两名前锋。名称以国战开头的武将为单将明置，不使用双将规则。击败敌主帅获胜，主帅调度本方行动，双前锋可连动。'
  return mode === 'kingdoms' ? kingdomRules : identityRules
}

/** Rule questions in room chat can quote the same edition as the decision model. */
export function publicRulesForQuestion(mode: TableMode, text: string) {
  const modeTopic = /胜利条件|获胜条件|胜负|获胜|野心家|阴阳鱼|珠联璧合|首亮|明置|主忠|奖惩|(?:怎么|怎样|如何|才能|算)(?:样才|才)?赢|win condition|how (?:do|can) .*win/i
  const mechanics = /怎么|怎样|如何|什么|何时|是否|能否|可否|能不能|可以.*吗|多少|几张|几次|规则|机制|条件|请教|介绍|解释|讲讲/
  const overview = /玩法|游戏规则|规则是什么|(?:本局|身份场?|国战|军争|这局|三国杀)的?规则|怎么玩/
  const modeQuestion = modeTopic.test(text) && (mechanics.test(text) || /条件|胜负|win/i.test(text))
  if (!modeQuestion && !overview.test(text) && !mechanics.test(text)) return undefined
  const sections: string[] = []
  if (modeQuestion || overview.test(text)) sections.push(publicModeRules(mode))
  if (overview.test(text)) sections.push(commonRules[0])
  const topics = ['回合','摸牌','弃牌','牌堆','手牌上限','拼点','判定','距离','范围','装备','出杀次数','喝酒','饮酒','重铸','无懈','濒死','求桃','翻面','横置','传导']
  const terms = topics.filter(topic => text.includes(topic))
  const relevant = commonRules.map(rule => ({rule, matches:terms.filter(term => rule.includes(term)).length}))
    .filter(item => item.matches && !sections.includes(item.rule))
    .sort((a,b) => b.matches - a.matches)
  sections.push(...relevant.slice(0, 2).map(item => item.rule))
  return sections.length ? sections.join('\n') : undefined
}

export function ruleSettings(data: unknown) {
  const input = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const mode: TableMode = typeof input.mode === 'string' && Object.hasOwn(tableModes, input.mode) ? input.mode as TableMode : 'identity'
  return {
    mode,
    edition:input.edition==='mobile'?'mobile' as const:'classic' as const,
    ruleset: mode !== 'kingdoms' && validRuleset(input.ruleset,input.edition==='mobile'?'mobile':'classic') ? input.ruleset : 'standard' as const,
    godZhaoyunEdition: mode !== 'kingdoms' && input.godZhaoyunEdition === 'mountain' ? 'mountain' as const : 'mobile' as const,
  }
}

type Settings = ReturnType<typeof ruleSettings>
type PrintedHero = Pick<Hero, 'name' | 'faction' | 'gender' | 'hp' | 'skills'>
type DraftHero = Pick<PrintedHero, 'name' | 'faction' | 'hp'> & {skills: readonly SkillReference[]}
export type ModelReference = {
  text: string
  hasHero(hero: DraftHero): boolean
  skillRef(name: string, description: string): string | undefined
}
type Edition = {prefix: string; roster: PrintedHero[]; full?: ModelReference}
const editions = new Map<string, Edition>()
const suitSymbol = { 黑桃: '♠', 红桃: '♥', 梅花: '♣', 方块: '♦' }

function faces(copies: Card[]) {
  const ranks = new Map<Card['suit'], number[]>()
  for (const {suit, rank} of copies) {
    if (!ranks.has(suit)) ranks.set(suit, [])
    ranks.get(suit)!.push(rank)
  }
  return Array.from(ranks, ([suit, values]) => suitSymbol[suit] + values.sort((a,b) => a-b).join(',')).join(' ')
}

// Only the finite public edition keys live in the Worker cache. A private table roster is per request.
function publicEdition(settings: Settings): Edition {
  const {mode, ruleset, godZhaoyunEdition: edition} = settings
  const key = [mode, ruleset, edition,settings.edition].join('/')
  const cached = editions.get(key)
  if (cached) return cached
  const kingdoms = mode === 'kingdoms'
  const kingdomHeroes=kingdomHeroesForEdition(settings.edition)
  const roster = kingdoms ? kingdomHeroes : (mode==='duel1v1'?duelHeroes(settings.edition):(mode==='team3v3'?team3v3Heroes:heroesForRuleset)(ruleset,settings.edition)).map(h => heroInEdition(h, edition))
  const heroNames = new Set(roster.map(h => h.name))
  const physical = kingdoms ? kingdomDeck : mode === 'standard' ? deck : [...deck, ...militaryDeck].filter(c=>mode!=='duel1v1'||c.name!=='闪电')
  const prints = new Map<string, Card[]>()
  for (const card of physical) {
    if (!prints.has(card.name)) prints.set(card.name, [])
    prints.get(card.name)!.push(card)
  }
  const lines = [
    '《墨阵三国杀 · 本局公开规则手册》' + tableModes[mode] + ' / ' + (kingdoms ? '经典国战双将' : mode==='team3v3'&&settings.edition==='mobile'&&ruleset==='all'?'全部武将含国战明将':rulesetName(ruleset)),
    '图鉴说明可用规则。实际角色、手牌及私看资料见本席视图。', ...commonRules,
    publicModeRules(mode),
    '【游戏牌】本局实体牌共' + physical.length + '张。花色后列印刷点数，重复值各算一张，与洗牌顺序无关。',
  ]
  for (const { name, skills } of cardOrigins) {
    const copies = prints.get(name) ?? []
    // 蛊惑 declares play-phase names in this physical deck. Its dying response can also declare 酒.
    const sources = skills.filter(s => s.modes.includes(kingdoms ? '国战' : '身份') && heroNames.has(s.hero) &&
      (s.skill !== '蛊惑' || copies.length > 0 || name === '酒'))
    if (!copies.length && !sources.length) continue
    const info = cardMeta[name]
    lines.push(name + '｜' + info.type + (info.range ? '·范围' + info.range : '') + '｜' +
      (copies.length ? faces(copies) : '无实体牌') +
      (sources.length ? '｜可由' + sources.map(s => s.hero + '·' + s.skill).join('、') : '') + '｜' + info.description)
  }
  if (kingdoms) {
    const pairs = kingdomHeroes.flatMap((a, index) => kingdomHeroes.slice(index + 1).filter(b => isPerfectPair(a.name, b.name)).map(b => a.name + '与' + b.name))
    lines.push('【珠联璧合】' + pairs.join('、'))
  }
  const book = {prefix: lines.join('\n') + '\n', roster}
  editions.set(key, book)
  return book
}

type ProjectedSeat = {hero?: string; kingdom?: {head?: string; deputy?: string}; skills?: readonly SkillReference[]}
type ProjectedTable = {phase?: string; players?: readonly ProjectedSeat[]; draft?: readonly DraftHero[]}
type Options = {options: readonly {id: string}[]}

function renderReference(settings: Settings, book: Edition, roster: readonly PrintedHero[], extra: readonly SkillReference[], full: boolean): ModelReference {
  const kingdoms = settings.mode === 'kingdoms'
  const lines = [(full ? '【可选武将】' : '【本席已知武将与技能】') + '势力、性别、' +
    (kingdoms ? '阴阳鱼' : '体力') + '和技能。尾标区分同名技能的版本。']
  const texts = new Map<string, Map<string, string>>()
  const glossary: string[] = []
  function reference({name, description}: SkillReference): string {
    let variants = texts.get(name)
    if (!variants) { variants = new Map(); texts.set(name, variants) }
    const existing = variants.get(description)
    if (existing) return existing
    const id = variants.size ? name + '·' + (variants.size + 1) : name
    variants.set(description, id)
    glossary.push(id + '｜' + description)
    return id
  }
  function relations(skills: readonly SkillReference[], heroName?: string): string[] {
    const visited = new Set<string>(), links: string[] = []
    const queue = skills.map(s => s.name)
    for (let i = 0; i < queue.length; i++) {
      const name = queue[i]
      if (visited.has(name)) continue
      visited.add(name)
      const children = relatedSkillTexts(name, {kingdoms, heroName, edition:settings.godZhaoyunEdition})
      if (children.length) {
        links.push(name + '→' + children.map(reference).join('、'))
        queue.push(...children.map(child => child.name))
      }
    }
    return links
  }
  for (const hero of roster) {
    const links = relations(hero.skills, hero.name)
    lines.push([hero.name, hero.faction, hero.gender, hero.hp, hero.skills.map(reference).join('、'), ...links].join('｜'))
  }
  for (const skill of extra) {
    if (texts.get(skill.name)?.has(skill.description)) continue
    reference(skill)
    lines.push(...relations([skill]))
  }
  lines.push('【技能与衍生技能牌文】', ...glossary, '【当前请求】', '')
  const printed = new Map(roster.map(h => [h.name, h]))
  return {
    text:book.prefix + lines.join('\n'),
    skillRef:(name, description) => texts.get(name)?.get(description),
    hasHero(hero) {
      const known = printed.get(hero.name)
      return !!known && known.faction === hero.faction && known.hp === hero.hp &&
        known.skills.length === hero.skills.length &&
        known.skills.every((s,i) => s.name === hero.skills[i].name && s.description === hero.skills[i].description)
    },
  }
}

/** Select only from the caller's existing seat projection. Never inspect the private engine here.
 * Draft and standalone lookups get the entire edition. Later calls retain the same rules/card
 * prefix and every known, acquired or offered skill; unselected bench generals stay in the index. */
export function modelReference(input: unknown, decision?: Options): ModelReference {
  const settings = ruleSettings(input)
  const book = publicEdition(settings)
  const view = input as ProjectedTable | null
  if (!view?.phase || (view.phase === '选将' && (settings.edition==='classic'||!view.draft?.length)) || !Array.isArray(view.players)) {
    return book.full ??= renderReference(settings, book, book.roster, [], true)
  }

  const names = new Set(view.draft?.map(h => h.name))
  const extra: SkillReference[] = []
  for (const p of view.players as readonly ProjectedSeat[]) {
    if (settings.mode !== 'kingdoms' && p.hero) names.add(p.hero)
    if (p.kingdom?.head) names.add(p.kingdom.head)
    if (p.kingdom?.deputy) names.add(p.kingdom.deputy)
    if (p.skills) extra.push(...p.skills)
  }
  if (decision) {
    for (const option of decision.options) {
      if (!/^(?:avatar|steal):/.test(option.id)) continue
      const offered = offeredSkillText(option.id, settings.godZhaoyunEdition)
      if (offered) extra.push(offered)
    }
  }
  // Changes to seat order, UI status and the order of legal targets must not churn the prompt prefix.
  extra.sort((a,b) => a.name.localeCompare(b.name, 'zh') || a.description.localeCompare(b.description, 'zh'))
  return renderReference(settings, book, book.roster.filter(h => names.has(h.name)), extra, false)
}

export function modelRulebook(input: unknown, decision?: Options): string {
  return modelReference(input, decision).text
}
