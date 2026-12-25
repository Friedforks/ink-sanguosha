/** Shared by the V16 incremental trainer and inference. Never take a raw
 * Game or inspect continuations. IDs and tags are categorical keys, not
 * positions in the original V16 vocabulary. */
import { cardMeta, identityHero, type Hero } from '../../game/catalog'
import { isKingdomPair, isPerfectPair, kingdomHero, kingdomHeroesForEdition, kingdomPairHp, kingdomSkillAt, type KingdomHero } from '../../game/kingdoms-catalog'
import type { PrintedSkill } from '../../game/editions'
import type { DecisionOption, DecisionView } from '../../game/skill-ui'
import type { Board } from './v8-belief-features'
import type { V8Context } from './v8-core'
import { buildHeroAttrVector } from './vocab'

export type MobileRow = { id: string, hero: string, tag: string, x: number[] }
type Print = Hero | KingdomHero
const bit = (flag: boolean | undefined) => flag ? 1 : 0
const printKey = (h: Print) => h.edition === 'classic' ? h.name : h.heroId ?? h.name
// Keep this list in the exact order of buildHeroAttrVector.
const attrNames = [
  'draw', 'onDamage', 'pierce', 'judge', 'reach', 'convert', 'heal', 'take', 'defend',
  'limited', 'awaken', 'locked', 'lordSkill', 'extraPlay', 'control', 'contest', 'element',
  'support', 'hp', 'active',
] as const

export const draftFeatureNames = [
  'old', ...attrNames, 'skills', 'female', 'wei', 'shu', 'wu', 'qun', 'specialFaction',
  'lord', 'loyal', 'rebel', 'spy', 'lordSameFaction', 'usableLordSkill', 'courtSupport',
  'rebelAttack', 'spySurvival', 'commander', 'commanderDefense', 'teammateSameFaction',
  'lineup', 'lineupDepth', 'pairHp', 'pairHalf', 'mates', 'perfect', 'head', 'deputy',
  'pick', 'vanguard', 'duel', 'team', 'mobile', 'players',
] as const

function draftPrint(b: Board, o: DecisionOption) {
  if (o.id.startsWith('kgHero:')) return kingdomHero(o.id.slice(7), b.edition)
  if (o.id.startsWith('pick-general:')) {
    // A blind index is not evidence about the general underneath.
    const slot = b.competition?.pool[Number(o.id.slice('pick-general:'.length))]
    if (!slot?.hero || o.label.startsWith('暗将')) return
    return identityHero(slot.hero, b.edition, slot.heroId ?? o.heroId)
  }
  if (!o.id.startsWith('hero:')) return
  const key = o.id.slice(5)
  const id = o.heroId ?? (/^(mobile|ink|classic):/.test(key) ? key : undefined)
  return identityHero(key, b.edition, id)
}

export function draftRows(b: Board, d: DecisionView, oldId: string): MobileRow[] {
  const me = b.players[d.seat]
  if (!me || d.options.length < 2 || !/^(hero|kgHero|pick-general):/.test(d.options[0].id)) return []
  const kg = b.mode === 'kingdoms', duel = b.mode === 'duel1v1'
  const picking = d.options[0].id.startsWith('pick-general:')
  const lineup = b.competition?.rosters[d.seat]?.lineup ?? []
  const forming = !picking && (duel || b.mode === 'team3v3')
  const commander = forming && !duel && !lineup.length
  const head = kg ? /为(.+)选择同势力副将/.exec(d.prompt)?.[1] : undefined
  const tag = kg ? head ? 'deputy' : 'head' : picking ? 'pick' : forming ? 'lineup' : 'hero'
  const lord = b.roleCounts ? b.players.find(p => p.role === '主公') : undefined
  const first = lineup.length ? identityHero(lineup[0], b.edition) : undefined
  const ownRole = b.roleCounts ? me.role : undefined
  const rows: MobileRow[] = []
  for (const o of d.options) {
    const h = draftPrint(b, o)
    if (!h) continue
    const skills = kg ? h.skills.filter(s => kingdomSkillAt(s, head ? 'deputy' : 'head')) : h.skills
    const a = buildHeroAttrVector(h.hp, skills, kg)
    const mates = !kg ? [] : head ? [head] : (b.kingdomCandidates ?? []).filter(m => isKingdomPair(h.name, m))
    const pair = Math.max(0, ...mates.map(m => head ? kingdomPairHp(m, h.name, b.edition) : kingdomPairHp(h.name, m, b.edition)))
    const court = ownRole === '忠臣' || ownRole === '主公'
    const ally = b.mode === 'team2v2' && b.players.some(p => p.seat !== me.seat && p.role === me.role && p.faction === h.faction)
    const x = [
      bit(o.id === oldId), ...a, skills.length / 4, bit(h.gender === '女'),
      bit(h.faction === '魏'), bit(h.faction === '蜀'), bit(h.faction === '吴'), bit(h.faction === '群'), bit(/^(神|魔)$/.test(h.faction)),
      bit(ownRole === '主公'), bit(ownRole === '忠臣'), bit(ownRole === '反贼'), bit(ownRole === '内奸'),
      bit(lord?.faction === h.faction), bit(ownRole === '主公' && skills.some(s => s.description.includes('主公技'))),
      bit(court) * (a[6] + a[17]), bit(ownRole === '反贼') * (a[2] + a[13]), bit(ownRole === '内奸') * (a[6] + a[8]),
      bit(commander), bit(commander) * (a[8] + a[18]), bit(ally || first?.faction === h.faction),
      bit(forming), lineup.length / 3, pair / 5, bit(!Number.isInteger(pair)), mates.length / 3,
      bit(mates.some(m => isPerfectPair(h.name, m))), bit(kg && !head), bit(!!head),
      bit(picking), bit(forming && !duel && !commander), bit(duel), bit(!!b.competition && !duel), bit(b.edition === 'mobile'), b.players.length / 8,
    ]
    rows.push({ id: o.id, hero: printKey(h), tag, x })
  }
  // Leave a legacy blind choice alone. Never teach the model a blind-slot prior.
  return rows.length > 1 && rows.some(row => row.id === oldId) ? rows : []
}

export const actFeatureNames = [
  'old', 'base', 'play', 'target', 'response', 'skill', 'pass', 'end', 'confirm', 'used', 'repeats',
  'cost', 'invoke', 'ally', 'enemy', 'self', 'known', 'rel', 'harm', 'help', 'aligned', 'friendlyFire', 'helpEnemy',
  'targetMenu', 'discard', 'rescue', 'counter', 'protectSelf', 'active', 'wounded', 'critical', 'hp', 'hand',
  'overLimit', 'armor', 'ownEquip', 'hasSlash', 'hasPeach', 'hasDodge', 'hpCost', 'unsafeCost', 'lastPeach',
  'lastDodge', 'payEquip', 'rank', 'red', 'slash', 'dodge', 'peach', 'wine', 'trick', 'delayed', 'aoe',
  'aoeNet', 'elemental', 'recast', 'equip', 'occupied', 'removeLion', 'wineSlash', 'draw', 'heal', 'damage',
  'control', 'give', 'defend', 'convert', 'limited', 'targetHp', 'targetWounded', 'targetCritical', 'targetEmpty',
  'targetHand', 'targetEquip', 'targetJudge', 'targetArmor', 'targetChained', 'targetFlipped', 'targetLeader',
  'targetSilenced', 'targetFog', 'targetGale', 'blockedSlash', 'fireVine', 'chainNet', 'finish', 'save',
  'head', 'deputy', 'reveal', 'mobile', 'team', 'duel', 'players',
] as const

type Player = Board['players'][number]
type Skill = { source: string, print?: PrintedSkill }
const nationalPrints = new Map(kingdomHeroesForEdition('mobile').map(h => [h.heroId, h]))

function ownSkills(b: Board, me: Player) {
  const slots = me.kingdom
  const head = slots ? kingdomHero(slots.head ?? '', b.edition) : identityHero(me.hero, b.edition, me.heroId)
  const deputy = slots ? kingdomHero(slots.deputy ?? '', b.edition) : undefined
  const skills = new Map<string, Skill>()
  function add(h: Print | undefined, slot?: 'head' | 'deputy') {
    if (!h) return
    for (const print of h.skills) {
      if (slot && !kingdomSkillAt(print, slot)) continue
      skills.set(print.name, { source: printKey(h), print })
    }
  }
  add(head, slots ? 'head' : undefined)
  add(deputy, 'deputy')
  const main = head ? printKey(head) : deputy ? printKey(deputy) : ''
  for (const name of me.extraSkills ?? []) {
    if (skills.has(name)) continue
    const id = me.extraSkillSources?.[name]
    const source = id ? nationalPrints.get(id) ?? identityHero('', b.edition, id) : undefined
    skills.set(name, { source: source ? printKey(source) : main, print: source?.skills.find(s => s.name === name) })
  }
  for (const name of me.disabledSkills ?? []) skills.delete(name)
  return { skills, main, deputy: deputy ? printKey(deputy) : '' }
}

const armor = (p?: Player) => Number(p?.statuses?.find(s => s.id === 'armor')?.value ?? 0) || 0
const hasEquip = (p: Player | undefined, name: string) => !!p?.equip.some(c => c.name === name)
const slash = (name: string) => /^(火杀|雷杀|杀)$/.test(name)
const attackCard = /^(杀|火杀|雷杀|南蛮入侵|万箭齐发|决斗|火攻|借刀杀人|水淹七军|兵粮寸断|乐不思蜀|顺手牵羊|过河拆桥)$/
const aidCard = /^(桃|桃园结义|无中生有|五谷丰登|以逸待劳)$/
const hostileSkill = /^(突袭|离间|反间|决斗|强袭|破军|雷击|铁骑|烈弓|挑衅|黩武|奇袭|国色|急袭|火计|断粮|谋诛|狼袭|谗言)$/
const aidSkill = /^(青囊|结姻|仁德|遗计|明策|举荐|慷忾|遗礼|节命|好施|应援|直谏|明鉴|先辅|补益|弘援|输粮|资援|良助|法恩|抚蛮|义烈)$/
const cardToken = /^(?:card|discard|equip|visible|pick|add|move|recast|axe|spear|wusheng|longdan|huoji|dushi|lianhuan|qixi|guose|jiuchi|duanliang|jixi|guidao|liuli|qiaobian|shuangxiong|horse):(\d+)(?::lianhuan)?$/
const knownCard = (name?: string) => name && Object.hasOwn(cardMeta, name) ? name : ''
const skillLabel = (text: string) => text.replace(/^明置[主副]将 · /, '').replace(/^是否发动|^发动/, '').split(/[ ·：？（]/, 1)[0]

/** The tag is a catalog key or a small fixed action category. Never record
 * raw prompts, personal names, opaque card/seat IDs, or an unknown card face. */
export function actRows(c: V8Context, oldId: string): MobileRow[] {
  const { b, d, rel } = c, me = b.players[d.seat]
  if (!me || d.options.length < 2 || !d.options.some(o => o.id === oldId)) return []
  const { skills, main, deputy } = ownSkills(b, me)
  if (!main) return []
  const hand = me.hand ?? [], mine = [...hand, ...me.equip]
  const peaches = hand.filter(t => t.name === '桃').length, dodges = hand.filter(t => t.name === '闪').length
  const hasSlash = hand.some(t => slash(t.name))
  const play = d.options.some(o => o.id === 'end'), targetMenu = d.options.some(o => o.targetSeat != null)
  const rescue = d.prompt.startsWith('是否救 '), counter = d.prompt.startsWith('是否无懈')
  const response = rescue || counter || /^(响应|请打出|决斗：向|是否为 .+ 的(?:激将|护驾))/.test(d.prompt)
  const discard = /^(弃牌阶段|手牌上限)|选择弃置的牌/.test(d.prompt)
  const resolving = b.resolution?.phase === 'resolving' ? b.resolution : undefined
  const dying = rescue ? b.players.find(p => p.alive && p.hp <= 0 && d.prompt.startsWith('是否救 ' + p.name + '（')) : undefined
  const keyword = skillLabel(d.prompt)
  const promptSkill = skills.has(keyword) ? keyword : [...skills.keys()].find(s => d.prompt.startsWith('是否以' + s)) ?? ''
  const played = hand.find(t => t.id === c.lastCard)
  const contextCard = knownCard(keyword)
  const mass = (test: (p: Player) => boolean) => b.players.reduce((v, p) =>
    p.alive && test(p) ? v + rel[p.seat] * (p.hp <= 1 ? 2 : 1) : v, 0) / b.players.length
  return d.options.map(o => {
    const v = o.id.replace(/^kg:(?:head|deputy):/, '')
    const pass = /^(pass|cancel|end|skip|keep)$/.test(v)
    const confirm = /^(confirm|done)$/.test(v)
    const recast = v.startsWith('recast:')
    const target = o.targetSeat == null ? undefined : b.players[o.targetSeat]
    const affected = target ?? (rescue ? dying : (counter || v === 'invoke') && resolving?.currentTarget != null
      ? b.players[resolving.currentTarget] : undefined)
    const r = affected ? rel[affected.seat] : 0
    const self = affected?.seat === me.seat, ally = r > 0, enemy = r < 0
    const known = !!affected && (self || !!affected.role)
    const label = target ? '' : o.label
    const candidate = o.skillName ?? (v.startsWith('skill:') ? v.slice(6) : skillLabel(label))
    const skill = skills.has(candidate) ? candidate : promptSkill
    const info = skills.get(skill)
    const explicitSlot = /^(?:kg|kgRange):(head|deputy):/.exec(o.id)?.[1]
    const hero = (explicitSlot === 'deputy' || v === 'deputy') && deputy ? deputy : info?.source ?? main
    const id = o.cardId ?? Number(cardToken.exec(v)?.[1])
    const paid = mine.find(t => t.id === id)
    // Harvest, visible equipment and inspected cards already carry a face in
    // this seat's menu. Never resolve an ID through the global deck.
    const printed = paid?.name ?? (Number.isFinite(id) ? knownCard(/([^ ·（]+)（/.exec(label)?.[1]) : '')
    const conversion = knownCard(/(?:作(?:为)?|当|视为)(?:一张)?(?:普通)?(火杀|雷杀|杀|闪|桃|酒|无懈可击|火攻|决斗|铁索连环|过河拆桥|乐不思蜀|兵粮寸断|顺手牵羊|以逸待劳)/.exec(label)?.[1])
    const name = pass || confirm || recast ? '' : target ? (contextCard === '杀' && played && slash(played.name) ? played.name : contextCard)
      : conversion || printed
    const tag = pass || confirm ? v : recast ? 'recast' : skill || name ||
      (target ? 'target' : response ? 'response' : discard ? 'discard' : v === 'invoke' ? 'invoke' : play ? 'play' : 'action')
    const effect = pass || confirm ? '' : (info?.print?.description ?? '') + ' ' + label
    const hpCost = /(?:你(?:可|可以|须)?|^|[。； ，])(?:失去|受到)(?:一|1)点(?:体力(?!上限)|伤害)/.test(effect)
    const heal = /^(桃|桃园结义)$/.test(name) || /回复.{0,4}体力/.test(effect)
    const damage = slash(name) || /^(决斗|南蛮入侵|万箭齐发|火攻|水淹七军)$/.test(name) || /造成.{0,8}伤害/.test(effect)
    const control = /^(顺手牵羊|过河拆桥|乐不思蜀|兵粮寸断)$/.test(name) || /跳过|翻面|不能响应|弃置其|获得其/.test(effect)
    const give = /交给.{0,6}角色|交给其|令其摸|令另一名/.test(effect)
    const chain = name === '铁索连环'
    const harm = !pass && !confirm && !recast && !rescue && !counter && (attackCard.test(name) || hostileSkill.test(skill) ||
      (chain && !!target && !target.chained) || /对(?:其|他|该角色|目标)造成|弃置其|获得其.{0,6}牌|令其失去/.test(effect))
    const help = !pass && !confirm && !recast && !counter && (rescue || aidCard.test(name) || aidSkill.test(skill) ||
      (chain && !!target?.chained) || /令(?:其|他|该角色|目标)(?:摸|回复|获得护甲)|交给其/.test(effect))
    const aligned = (bit(help) - bit(harm)) * r
    const type = cardMeta[name]?.type
    const equip = type === '武器' || type === '防具' || !!type?.endsWith('马')
    const occupied = equip && me.equip.find(t => cardMeta[t.name]?.type === type)
    const aoe = /^(南蛮入侵|万箭齐发|桃园结义|五谷丰登)$/.test(name)
    const aoeNet = !aoe ? 0 : harm ? -mass(p => p.seat !== me.seat && !hasEquip(p, '藤甲')) : mass(p => name === '五谷丰登' || p.hp < p.maxHp)
    const elemental = /^(火杀|雷杀|火攻)$/.test(name)
    const vine = hasEquip(target, '藤甲'), black = paid ?? played
    const blocked = slash(name) && !hasEquip(me, '青釭剑') && ((name === '杀' && vine) ||
      (hasEquip(target, '仁王盾') && /^(黑桃|梅花)$/.test(black?.suit ?? '')))
    const x = [
      bit(o.id === oldId), bit(o.id === c.base), bit(play), bit(!!target), bit(response), bit(!!skill && !pass),
      bit(pass), bit(v === 'end'), bit(confirm), bit(c.used.has(o.id)), c.repeats,
      bit(!!paid), bit(v === 'invoke' || v.startsWith('skill:')), bit(ally), bit(enemy), bit(self), bit(known), r,
      bit(harm), bit(help), aligned, bit(harm && !help && ally), bit(help && !harm && enemy),
      bit(targetMenu), bit(discard), bit(rescue), bit(counter), bit(response && !pass && (self || (!rescue && !counter))),
      bit(b.active === d.seat), bit(me.hp < me.maxHp), bit(me.hp <= 1), me.hp / 5, me.handCount / 7,
      Math.max(0, me.handCount - me.hp) / 5, armor(me) / 3, me.equip.length / 4, bit(hasSlash), bit(!!peaches),
      bit(!!dodges), bit(hpCost), bit(hpCost && me.hp <= 1), bit(paid?.name === '桃' && peaches === 1),
      bit(paid?.name === '闪' && dodges === 1), bit(me.equip.some(t => t.id === id)), (paid?.rank ?? 0) / 13,
      bit(/^(红桃|方块)$/.test(paid?.suit ?? '')), bit(slash(name)), bit(name === '闪'), bit(name === '桃'), bit(name === '酒'),
      bit(type === '锦囊'), bit(type === '延时'), bit(aoe), aoeNet, bit(elemental), bit(recast), bit(equip),
      bit(!!occupied), bit(occupied && occupied.name === '白银狮子' && me.hp < me.maxHp), bit(name === '酒' && hasSlash),
      bit(name === '无中生有' || /摸.{0,3}张|补至/.test(effect)), bit(heal), bit(damage), bit(control), bit(give),
      bit(/防止|抵消|防具|护甲|伤害减/.test(effect)), bit(!!conversion), bit(effect.includes('限定技')),
      (affected?.hp ?? 0) / 5, bit(!!affected && affected.hp < affected.maxHp), bit(!!affected && affected.hp <= 1),
      bit(affected?.handCount === 0), (affected?.handCount ?? 0) / 7, (affected?.equip.length ?? 0) / 4,
      (affected?.judge.length ?? 0) / 2, armor(affected) / 3, bit(!!affected?.chained), bit(!!affected?.flipped),
      bit(!!affected && (b.mode === 'team3v3' ? [1, 4].includes(affected.seat) : !b.competition && !me.kingdom && affected.role === '主公')),
      bit(!!affected?.silenced), bit(!!affected?.fog), bit(!!affected?.gale), bit(blocked), bit(vine && /^(火杀|火攻)$/.test(name)),
      elemental && target?.chained ? -mass(p => !!p.chained && p !== target) : 0,
      bit(damage && enemy && !!affected && affected.hp <= 1 && !blocked), bit(help && ally && !!affected && affected.hp <= 1),
      bit(!!me.kingdom && hero === main && !!me.kingdom.head), bit(hero === deputy), bit(!!explicitSlot || /^(head|deputy|both)$/.test(v)),
      bit(b.edition === 'mobile'), bit(!!b.competition && b.mode !== 'duel1v1'), bit(b.mode === 'duel1v1'), b.players.length / 8,
    ]
    return { id: o.id, hero, tag, x }
  })
}
