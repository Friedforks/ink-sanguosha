/** Classic physical deck with all four EX cards, and the printed selections for each general pack. */
export type Suit = '黑桃' | '红桃' | '梅花' | '方块'
export type Card = { name: string; suit: Suit; rank: number }
export type CardType = '基本' | '锦囊' | '延时' | '武器' | '防具' | '+1马' | '-1马'
import { windEntries } from './expansions/wind.roster'
import { militaryRules } from './derived-card-rules'
import { fireExtraEntries } from './expansions/fire-extra.roster'
import { forestEntries } from './expansions/forest.roster'
import { mountainEntries } from './expansions/mountain.roster'
import { shadowEntries } from './expansions/shadow.roster'
import { thunderEntries } from './expansions/thunder.roster'
import { divine } from './expansions/divine.roster'
import {identityMobilePacks, playableIdentityMobileEntries, type IdentityMobilePack} from './expansions/identity-mobile.roster'
export const mythologyNames = {wind:'风',fire:'火',forest:'林',mountain:'山',shadow:'阴',thunder:'雷'} as const
export const expansionNames = {...mythologyNames,...identityMobilePacks}
export type Pack = 'standard' | keyof typeof expansionNames
export type Ruleset = 'standard' | 'expansion' | 'all' | Exclude<Pack,'standard'>
export type Hero = {
  pack: Pack
  name: string; faction: '魏' | '蜀' | '吴' | '群' | '神'; hp: number; gender: '男' | '女'
  skills: { name: string; description: string }[]; portrait: number
}
export type CardInfo = { type: CardType; description: string; range?: number }
const info = (type: CardType, description: string, range?: number): CardInfo => ({ type, description, ...(range ? {range} : {}) })
import { kingdomCardMeta } from './kingdoms-catalog'
export const cardMeta: Record<string, CardInfo> = {
  ...militaryRules,...kingdomCardMeta,
  杀: info('基本','出牌阶段通常限一次。对攻击范围内的一名其他角色使用，对方须出闪，否则受到你造成的1点伤害。'),
  闪: info('基本','杀或万箭齐发对你结算时，可使用一张闪抵消其对你的效果。有些技能也会要求打出闪。'),
  桃: info('基本','出牌阶段为自己回复1点体力，或在一名角色濒死时为其回复1点体力。'),
  决斗: info('锦囊','选择一名其他角色，由对方先开始，双方交替打出杀。无法应对的一方受到另一方造成的1点伤害。'),
  过河拆桥: info('锦囊','弃置一名其他角色手牌、装备区或判定区里的一张牌。手牌只能暗选。'),
  顺手牵羊: info('锦囊','获得距离1以内一名其他角色区域里的一张牌。手牌只能暗选。'),
  无中生有: info('锦囊','你摸两张牌。'),
  借刀杀人: info('锦囊','指定一名持有武器的其他角色和其攻击范围内的另一角色。前者须对后者使用杀，否则将武器交给你。'),
  南蛮入侵: info('锦囊','其他角色按行动顺序各打出一张杀，否则受到你造成的1点伤害。'),
  万箭齐发: info('锦囊','对所有其他角色使用。目标依次使用一张闪，否则受到你造成的1点伤害。'),
  桃园结义: info('锦囊','按行动顺序，各受伤角色回复1点体力。'),
  五谷丰登: info('锦囊','展示与存活人数相等的牌。按行动顺序，每名角色从剩余牌中选一张获得。'),
  无懈可击: info('锦囊','抵消锦囊对当前目标的效果，也可以抵消另一张无懈可击。'),
  乐不思蜀: info('延时','置于其他角色的判定区。判定结果非红桃时，该角色跳过出牌阶段。'),
  闪电: info('延时','置于自己的判定区。判定为黑桃2至9时，判定者受到3点无来源的雷电伤害。未命中时，此牌移至下一个可接收的判定区。'),
  诸葛连弩: info('武器','出牌阶段，你使用杀的次数不受通常限制。',1),
  雌雄双股剑: info('武器','对异性角色使用杀时，你可令目标选择弃一张手牌，或让你摸一张牌。',2),
  青釭剑: info('武器','你的杀结算时忽略目标的防具。',2),
  青龙偃月刀: info('武器','你的杀被闪抵消后，可再对同一目标使用一张杀。',3),
  丈八蛇矛: info('武器','可将两张手牌合为一张杀使用或打出。',3),
  贯石斧: info('武器','你的杀被闪抵消后，可弃置除这把斧以外的两张牌，令该杀仍造成伤害。',3),
  方天画戟: info('武器','当你使用的杀是最后一张手牌时，可多指定至多两个目标。',4),
  麒麟弓: info('武器','你的杀造成伤害时，可弃置目标装备区的一匹坐骑。',5),
  寒冰剑: info('武器','你的杀即将对有手牌或装备的目标造成伤害时，可防止此次伤害，改为依次弃其两张手牌或装备。只有一张时弃一张。',2),
  八卦阵: info('防具','需要使用或打出闪时可判定。若为红色，视为你已按要求使用或打出一张闪。'),
  仁王盾: info('防具','黑色的杀对你无效。'),
  的卢: info('+1马','其他角色计算与你的距离时增加1。'),
  绝影: info('+1马','其他角色计算与你的距离时增加1。'),
  爪黄飞电: info('+1马','其他角色计算与你的距离时增加1。'),
  赤兔: info('-1马','你计算与其他角色的距离时减少1，最低为1。'),
  大宛: info('-1马','你计算与其他角色的距离时减少1，最低为1。'),
  紫骍: info('-1马','你计算与其他角色的距离时减少1，最低为1。'),
}

// Print-edition card matrix and EX supplements, FAQ pp. 1–2:
// https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149
// For each suit, each row is one rank in A..K order; third entries are EX cards.
const rows: Record<Suit, string[]> = {
  红桃: ['桃园结义 万箭齐发','闪 闪','桃 五谷丰登','桃 五谷丰登','麒麟弓 赤兔','桃 乐不思蜀','桃 无中生有','桃 无中生有','桃 无中生有','杀 杀','杀 无中生有','桃 过河拆桥 闪电','闪 爪黄飞电'],
  黑桃: ['决斗 闪电','雌雄双股剑 八卦阵 寒冰剑','过河拆桥 顺手牵羊','过河拆桥 顺手牵羊','青龙偃月刀 绝影','乐不思蜀 青釭剑','杀 南蛮入侵','杀 杀','杀 杀','杀 杀','顺手牵羊 无懈可击','过河拆桥 丈八蛇矛','南蛮入侵 大宛'],
  方块: ['诸葛连弩 决斗','闪 闪','闪 顺手牵羊','闪 顺手牵羊','闪 贯石斧','杀 闪','杀 闪','杀 闪','杀 闪','杀 闪','闪 闪','桃 方天画戟 无懈可击','杀 紫骍'],
  梅花: ['决斗 诸葛连弩','杀 八卦阵 仁王盾','杀 过河拆桥','杀 过河拆桥','杀 的卢','杀 乐不思蜀','杀 南蛮入侵','杀 杀','杀 杀','杀 杀','杀 杀','借刀杀人 无懈可击','借刀杀人 无懈可击'],
}
export const deck: Card[] = (Object.keys(rows) as Suit[]).flatMap(suit =>
  rows[suit].flatMap((pair, rank) => pair.split(' ').map(name => ({name, suit, rank:rank+1}))))

export type Entry = [Hero['faction'], string, number, Hero['gender'], ...[string,string][]]
const entries: Entry[] = [
  ['魏','曹操',4,'男',['奸雄','受到伤害后，可获得造成该次伤害且仍在结算中的牌。'],['护驾','主公技。需要闪时可请其他魏将按顺序代为打出。']],
  ['魏','司马懿',3,'男',['反馈','受到伤害后，可从伤害来源的手牌或装备区获得一张牌。'],['鬼才','任一角色的判定牌生效前，可用一张手牌替换它。']],
  ['魏','夏侯惇',4,'男',['刚烈','受到伤害后可判定。若结果非红桃，伤害来源须弃两张手牌或受到你造成的1点伤害。']],
  ['魏','张辽',4,'男',['突袭','可放弃摸牌阶段的摸牌，改为从一至两名其他角色各获得一张手牌。']],
  ['魏','许褚',4,'男',['裸衣','摸牌阶段可少摸一张。本回合你用杀或决斗造成的伤害增加1。']],
  ['魏','郭嘉',3,'男',['天妒','可获得自己的生效判定牌。'],['遗计','每受到1点伤害，可摸两张牌，并将其中任意张交给其他角色。']],
  ['魏','甄姬',3,'女',['倾国','需要使用或打出闪时，可以用一张黑色手牌当闪。'],['洛神','准备阶段可反复判定。黑色结果归你，红色结果结束此次洛神。']],
  ['蜀','刘备',4,'男',['仁德','出牌阶段可把手牌交给其他角色。该阶段累计交出至少两张时回复1点体力，每阶段最多回复一次。'],['激将','主公技。需要杀时可请其他蜀将按顺序代为出杀。']],
  ['蜀','关羽',4,'男',['武圣','可将一张红色手牌或装备当杀使用或打出。']],
  ['蜀','张飞',4,'男',['咆哮','出牌阶段使用杀没有次数限制。']],
  ['蜀','诸葛亮',3,'男',['观星','准备阶段可观看牌堆顶至多五张牌，数量等于存活人数与五的较小值，并自行排列到牌堆顶或底。'],['空城','锁定技。没有手牌时，其他角色不能指定你为杀或决斗的目标。']],
  ['蜀','赵云',4,'男',['龙胆','可将杀当闪，或将闪当杀使用或打出。']],
  ['蜀','马超',4,'男',['马术','锁定技。你计算与其他角色的距离时减1。'],['铁骑','使用杀指定目标后可判定，若为红色，该目标不能以闪响应此杀。']],
  ['蜀','黄月英',3,'女',['集智','使用非延时锦囊时可以摸一张牌。'],['奇才','锁定技。你使用锦囊时不受距离限制。']],
  ['吴','孙权',4,'男',['制衡','出牌阶段限一次，可弃置任意张牌，再摸等量的牌。'],['救援','主公技、锁定技。濒死时，其他吴将对你使用桃额外回复1点。']],
  ['吴','甘宁',4,'男',['奇袭','可将一张黑色手牌或装备当过河拆桥使用。']],
  ['吴','吕蒙',4,'男',['克己','若在出牌阶段没有使用或打出杀，可跳过弃牌阶段。']],
  ['吴','黄盖',4,'男',['苦肉','出牌阶段可失去1点体力，然后摸两张牌。']],
  ['吴','周瑜',3,'男',['英姿','摸牌阶段可多摸一张牌。'],['反间','出牌阶段限一次，令其他角色猜一种花色，再随机获得你的一张手牌并展示。猜错时受到你造成的1点伤害。']],
  ['吴','大乔',3,'女',['国色','可将一张方块手牌或装备当乐不思蜀使用。'],['流离','成为杀的目标时，可弃置一张牌，将此杀转移给自己攻击范围内除使用者外的另一名合法角色。']],
  ['吴','陆逊',3,'男',['谦逊','锁定技。不能成为顺手牵羊和乐不思蜀的目标。'],['连营','失去最后一张手牌后，可摸一张牌。']],
  ['吴','孙尚香',3,'女',['结姻','出牌阶段限一次，可弃两张手牌并选择一名受伤男性，你与其各回复1点体力。'],['枭姬','每失去装备区的一张牌，可摸两张牌。']],
  ['群','华佗',3,'男',['急救','回合外可将一张红色手牌或装备当桃使用。'],['青囊','出牌阶段限一次，可弃一张手牌，令一名受伤角色回复1点体力。']],
  ['群','吕布',4,'男',['无双','锁定技。你的杀需要两张闪抵消。与你决斗的对手每次须连续打出两张杀。']],
  ['群','貂蝉',3,'女',['离间','出牌阶段限一次，可弃一张牌，令两名男性角色进行决斗。'],['闭月','结束阶段可摸一张牌。']],
]
// Original fire-pack identity rules, 2010 FAQ pp. 14–15 (six generals compatible with the classic deck).
// https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149#page=14
const fireEntries: Entry[] = [
  ['魏','典韦',4,'男',['强袭','每个出牌阶段限一次。失去1点体力或弃一张武器，令攻击范围内一名其他角色受到你造成的1点伤害。计算范围时移除用作代价的武器。']],
  ['魏','荀彧',3,'男',['驱虎','每个出牌阶段限一次，与体力比你高的一名角色拼点。你赢时，从对方攻击范围内选一人，令对方对其造成1点伤害。未赢则由对方对你造成1点伤害。'],['节命','每受到1点伤害，可选一名角色，让其将手牌补至体力上限，最多补到五张。']],
  ['吴','太史慈',4,'男',['天义','每个出牌阶段限一次，与另一名角色拼点。若赢，本回合攻击范围无限、可多用一次杀，每次主动用杀可多选一个目标。未赢则本回合不能使用杀，仍可打出杀。']],
  ['群','袁绍',4,'男',['乱击','出牌阶段可将两张花色相同的手牌一同当万箭齐发使用。'],['血裔','主公技。锁定技。每有一名其他群势力角色存活，你的手牌上限增加两张。']],
  ['群','颜良文丑',4,'男',['双雄','摸牌阶段可改为判定并获得生效的判定牌。本回合出牌阶段，你可以将颜色与判定结果不同的一张手牌当决斗使用。']],
  ['群','庞德',4,'男',['马术','锁定技。计算自己到其他角色的距离时减一，最低为一。'],['猛进','你的杀被闪抵消后，你可以弃置目标一张手牌或装备。对方的手牌随机弃置。']],
]
function makeHeroes(rows:Entry[],pack:Pack,offset:number):Hero[]{
  return rows.map(([faction,name,hp,gender,...skills],i)=>({
    faction,name,hp,gender,pack,skills:skills.map(([name,description])=>({name,description})),portrait:offset+i,
  }))
}
export const standardHeroes=makeHeroes(entries,'standard',0)
export const fireHeroes=makeHeroes([...fireEntries,...fireExtraEntries],'fire',standardHeroes.length)
export const mythologyHeroes=[...standardHeroes,...fireHeroes,...makeHeroes(windEntries,'wind',33),
  ...makeHeroes(forestEntries,'forest',41),...makeHeroes(mountainEntries,'mountain',49),
  ...makeHeroes(shadowEntries,'shadow',57),...makeHeroes(thunderEntries,'thunder',65),
  ...divine.flatMap(([pack,entry],i)=>makeHeroes([entry],pack,73+i))]
const newHeroes=(Object.keys(identityMobilePacks) as IdentityMobilePack[]).flatMap((pack,i)=>
  makeHeroes(playableIdentityMobileEntries(pack),pack,100+i*100))
export const heroes=[...mythologyHeroes,...newHeroes]
export function heroesForRuleset(ruleset:Ruleset='standard') {
  if (ruleset === 'standard') return standardHeroes
  return ruleset === 'all' ? heroes : ruleset === 'expansion' ? mythologyHeroes : heroes.filter(h => h.pack === 'standard' || h.pack === ruleset)
}
export function rulesetName(mode:Ruleset='standard') {
  return mode === 'standard' ? '标准版' : mode === 'expansion' ? '神话再临 · 六包' : mode==='all' ? '全部身份武将' : mode in identityMobilePacks ? expansionNames[mode] : '神话再临 · '+expansionNames[mode]
}
export function validRuleset(mode:unknown):mode is Ruleset {
  return mode==='standard'||mode==='expansion'||mode==='all'||typeof mode==='string'&&Object.hasOwn(expansionNames,mode)
}
