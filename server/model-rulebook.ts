import { cardMeta, deck, heroesForRuleset, rulesetName, validRuleset, type Card } from '../game/catalog'
import { cardOrigins } from '../game/card-sources'
import { heroInEdition } from '../game/god-zhaoyun-version'
import { isPerfectPair, kingdomDeck, kingdomHeroes } from '../game/kingdoms-catalog'
import { militaryDeck } from '../game/military-deck'
import { tableModes, type TableMode } from '../game/room-rules'
import { relatedSkillTexts } from '../game/skill-references'

const commonRules = [
  '起手通常四张牌。依座次轮流进行回合，跳过已阵亡者。回合依次为准备、判定、摸牌、出牌、弃牌、结束。通常摸两张；出牌阶段可连续使用合法牌或技能，也可结束出牌。弃牌阶段通常将手牌弃至当前体力值，装备、判定牌和武将牌上的牌均不占手牌数。技能可改变摸牌、上限、阶段或回合顺序。牌堆用尽时，将弃牌堆重新洗为牌堆。本桌最多120轮。',
  '红桃、方块为红色，黑桃、梅花为黑色。A为1，J/Q/K为11/12/13。拼点比较各自所选一张手牌的点数，发起方须严格大于对方才算赢。判定翻开牌堆顶的一张牌，先结算改判，再用最终花色和点数判定效果。同一判定区不能放同名延时锦囊，判定阶段后放入的先结算。',
  '手牌默认暗置，装备区、判定区和公开展示的牌可见。获得牌、弃置牌、使用牌和打出牌是不同事件。选择区域牌时按席位可见信息，在暗手中不能凭空指定牌名。',
  '主动技能按指定阶段使用，转化技要支付符合牌文的牌；触发技在指定时机询问，锁定技符合条件自动生效，限定技一般一局一次，觉醒技满足条件后改变状态或获得其他技能。主公技须具备相应资格。额外获得、临时失效、次数和标记数量查看当前各席技能状态。',
  '距离按两个方向数存活角色，取较短路径，应用坐骑及技能修正后其他角色距离至少1。通常攻击范围为1，武器牌上标明装备后的范围。攻击范围与顺手牵羊等牌的距离限制分别计算。同种装备栏使用新装备会替换旧装备，可能触发失去装备的效果。',
  '使用杀须有合法目标，普通杀、火杀、雷杀通常共享每个出牌阶段一次的次数。目标使用闪可以抵消此杀；未被抵消且伤害未被防止时，通常造成1点伤害。响应南蛮或决斗而打出的杀只满足响应要求，不会单独攻击、消耗出杀次数或消耗酒的效果。视为使用或打出按技能牌文结算，支付所选实体牌。',
  '当本局有酒或视为酒的能力时，出牌阶段通常限一次，对自己使用酒，本回合下一张使用的杀伤害+1。使用那张杀时消耗酒的效果，即使被闪抵消也不会留给后续杀。喝酒本身不造成伤害，未喝酒的杀命中照常造成基础伤害。自己濒死时可对自己使用酒回复1点，不能用酒救别人；濒死自救与出牌阶段饮酒的次数分别计算。',
  '群体锦囊对目标依次结算。南蛮需要打出杀，万箭需要使用闪；决斗从目标开始交替打出杀。无懈可击可以对当前锦囊效果或一张无懈使用，抵消后者的无懈可恢复原效果。五谷丰登依次从剩余明牌中选择。重铸是弃置指定牌再摸一张，不使用该牌的正常效果。',
  '体力降到0或以下进入濒死，依次求桃，需要回复到至少1才脱险；体力为负时可能需要多张。回复通常不超过上限。失去体力与伤害分别结算，失去体力不会发动“受到伤害后”的技能。翻面的角色下次开始回合时翻回正面并跳过该回合。横置表示连环，与翻面分别记录。',
  '横置角色实际受到火焰或雷电伤害时解除连环，并以其实际受到的伤害值依行动顺序传给其他横置者，各自结算防具和技能；传导的伤害不会再次扩散。普通伤害不传导。技能、装备或当前状态对通常规则的修改，以相应牌文、结算时机和引擎给出的合法选项为准。',
]

const identityRules = '身份场。主公公开、先手，初始体力和上限通常比武将牌高1。主公和忠臣消灭所有反贼、内奸即胜；反贼希望主公阵亡；内奸必须成为唯一幸存者。继续进行的牌局中，击杀反贼摸三张，主公击杀忠臣弃光自己的手牌和装备。身份人数见 table.roleCounts，私下推测与已公开身份须区别。'
const kingdomRules = '国战。每席从四张私有候选中选择两名不同的同势力武将作主副将，体力上限取两张牌阴阳鱼之和向下取整，每席主副将起初均暗置。明置时确定势力；若加入后该势力已确定人数超过开局总人数的一半，则成为独立的野心家。不能把所有野心家当队友。准备阶段及符合条件的技能窗口可明置。首亮可摸二；双将全亮且有多出的半鱼可摸一，珠联璧合可摸二或回复一点。存活者势力均确定且一致时胜利。已确定势力者击杀同势力弃光手牌和装备；击杀异势力摸其余存活已确定同势力人数加一张。'

export function ruleSettings(data: unknown) {
  const input = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const mode: TableMode = typeof input.mode === 'string' && Object.hasOwn(tableModes, input.mode) ? input.mode as TableMode : 'identity'
  return {
    mode,
    ruleset: mode !== 'kingdoms' && validRuleset(input.ruleset) ? input.ruleset : 'standard' as const,
    godZhaoyunEdition: mode !== 'kingdoms' && input.godZhaoyunEdition === 'mountain' ? 'mountain' as const : 'mobile' as const,
  }
}

const cache = new Map<string, string>()
const suitSymbol = { 黑桃: '♠', 红桃: '♥', 梅花: '♣', 方块: '♦' }

/** A deterministic prefix shared by all seats, private decisions and public chat.
 * It depends only on public rules, never on the deal, draft pool, or player names. */
export function modelRulebook(input: unknown): string {
  const { mode, ruleset, godZhaoyunEdition: edition } = ruleSettings(input)
  const key = [mode, ruleset, edition].join('/')
  const cached = cache.get(key)
  if (cached) return cached

  const kingdoms = mode === 'kingdoms'
  const roster = kingdoms ? kingdomHeroes : heroesForRuleset(ruleset).map(h => heroInEdition(h, edition))
  const heroNames = new Set(roster.map(h => h.name))
  const physical = kingdoms ? kingdomDeck : mode === 'standard' ? deck : [...deck, ...militaryDeck]
  const prints = new Map<string, Card[]>()
  for (const card of physical) {
    const copies = prints.get(card.name) ?? []
    copies.push(card)
    prints.set(card.name, copies)
  }

  const lines = [
    '《墨阵三国杀 · 本局公开规则手册》' + tableModes[mode] + ' / ' + (kingdoms ? '经典国战双将' : rulesetName(ruleset)),
    '以下为静态规则与可选武将图鉴，名单不能说明谁正在使用、持有或私下看过这些牌。只从后面的席位视图判断实际牌局。', ...commonRules,
    kingdoms ? kingdomRules : identityRules,
    '【游戏牌】本局实体牌共' + physical.length + '张。每项列类别、印刷牌面、技能来源和效果；实体牌面只说明组成，不能推出洗牌后的顺序。',
  ]
  for (const { name, skills } of cardOrigins) {
    const copies = prints.get(name) ?? []
    // 蛊惑 declares play-phase names in this physical deck. Its dying response can also declare 酒.
    const sources = skills.filter(s => s.modes.includes(kingdoms ? '国战' : '身份') && heroNames.has(s.hero) &&
      (s.skill !== '蛊惑' || copies.length > 0 || name === '酒'))
    if (!copies.length && !sources.length) continue
    const info = cardMeta[name]
    lines.push(name + '｜' + info.type + (info.range ? '·范围' + info.range : '') + '｜' +
      (copies.length ? copies.map(c => suitSymbol[c.suit] + c.rank).join(' ') : '无实体牌') +
      (sources.length ? '｜可由' + sources.map(s => s.hero + '·' + s.skill).join('、') : '') + '｜' + info.description)
  }
  lines.push('【可选武将】势力、性别、' + (kingdoms ? '单将阴阳鱼' : '基础体力') + '和技能。数字尾标区分同名技能的不同牌文。')
  const texts = new Map<string, Map<string, string>>()
  const glossary: string[] = []
  function reference(name: string, description: string): string {
    let variants = texts.get(name)
    if (!variants) { variants = new Map(); texts.set(name, variants) }
    const existing = variants.get(description)
    if (existing) return existing
    const id = variants.size ? name + '·' + (variants.size + 1) : name
    variants.set(description, id)
    glossary.push(id + '｜' + description)
    return id
  }
  for (const hero of roster) {
    const visited = new Set<string>()
    const relations: string[] = []
    const context = { kingdoms, heroName: hero.name, edition }
    const queue = hero.skills.map(s => s.name)
    for (let i = 0; i < queue.length; i++) {
      const skill = queue[i]
      if (visited.has(skill)) continue
      visited.add(skill)
      const children = relatedSkillTexts(skill, context)
      if (children.length) {
        relations.push(skill + '→' + children.map(child => reference(child.name, child.description)).join('、'))
        queue.push(...children.map(child => child.name))
      }
    }
    lines.push([hero.name, hero.faction, hero.gender, hero.hp, hero.skills.map(s => reference(s.name, s.description)).join('、'), ...relations].join('｜'))
  }
  lines.push('【技能与衍生技能牌文】', ...glossary)
  if (kingdoms) {
    const pairs = kingdomHeroes.flatMap((a, index) => kingdomHeroes.slice(index + 1).filter(b => isPerfectPair(a.name, b.name)).map(b => a.name + '与' + b.name))
    lines.push('【珠联璧合】' + pairs.join('、'))
  }
  const book = lines.join('\n') + '\n【当前请求】\n'
  cache.set(key, book)
  return book
}
