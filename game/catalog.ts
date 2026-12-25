/** Classic physical deck with all four EX cards, and the printed selections for each general pack. */
export type Suit = '黑桃' | '红桃' | '梅花' | '方块'
export type Card = { name: string; suit: Suit; rank: number }
export type CardType = '基本' | '锦囊' | '延时' | '武器' | '防具' | '+1马' | '-1马'
import { kingdomHero } from './kingdoms-catalog'
import { windEntries } from './expansions/wind.roster'
import { militaryRules } from './derived-card-rules'
import { fireExtraEntries } from './expansions/fire-extra.roster'
import { forestEntries } from './expansions/forest.roster'
import { mountainEntries } from './expansions/mountain.roster'
import { shadowEntries } from './expansions/shadow.roster'
import { thunderEntries } from './expansions/thunder.roster'
import { divine } from './expansions/divine.roster'
import { classicPrint, baseIds, printHero, xiaoguoText, type Edition, type Print, type PrintedSkill } from './editions'
import { duelPrints } from './expansions/frontier/duel-roster'
import { frontierPrints } from './expansions/frontier/roster'
import {mobileIdentityRoster, identityMobilePacks, playableIdentityMobileEntries, type IdentityMobilePack} from './expansions/identity-mobile.roster'
import { FAME_2015_PACK_NAME, mobileFame2015Heroes, mobileFame2015Ids, FAME_2015_PACK, FAME_2015_PACK_LABEL, fame2015CandidateEnabled, playableFame2015Heroes } from './expansions/fame-2015-candidate'
export const mythologyNames = {wind:'风',fire:'火',forest:'林',mountain:'山',shadow:'阴',thunder:'雷'} as const
export const expansionNames = {
  ...mythologyNames,
  ...identityMobilePacks,
  ...(fame2015CandidateEnabled() ? { [FAME_2015_PACK]: FAME_2015_PACK_LABEL } : {}),
}
const mobileOnlyPacks = { fame2013:'一将成名2013', fame2014:'一将成名2014', fame2016:'一将成名2016', fame2017:'原创设计2017', mou:'谋系列', shi:'势系列' } as const
export type Pack = 'standard' | keyof typeof expansionNames | 'fame2015' | keyof typeof mobileOnlyPacks
export type Ruleset = 'standard' | 'expansion' | 'all' | Exclude<Pack,'standard'>
export type Hero = Print & {
  pack: Pack
  name: string; faction: '魏' | '蜀' | '吴' | '群' | '神' | '魔'; hp: number; gender: '男' | '女'
  skills: PrintedSkill[]; portrait: number
}
export type CardInfo = { type: CardType; description: string; range?: number }
const info = (type: CardType, description: string, range?: number): CardInfo => ({ type, description, ...(range ? {range} : {}) })
import { kingdomCardMeta } from './kingdoms-catalog'
export const cardMeta: Record<string, CardInfo> = {
  ...militaryRules,...kingdomCardMeta,
  '陷坚·武器': info('武器','陷坚占用武器栏。失去时恢复原牌名，并受到折锐造成的一点伤害。',1),
  '陷坚·防具': info('防具','陷坚占用防具栏。失去时恢复原牌名，并受到折锐造成的一点伤害。'),
  '陷坚·+1马': info('+1马','陷坚占用防御坐骑栏。失去时恢复原牌名，并受到折锐造成的一点伤害。'),
  '陷坚·-1马': info('-1马','陷坚占用进攻坐骑栏。失去时恢复原牌名，并受到折锐造成的一点伤害。'),
  七宝刀: info('武器','连计衍生装备。以杀攻击时忽略防具，对未受伤目标伤害提高一点。',2),
  美人计: info('锦囊','选择一名有手牌的其他男性。每名女性依次取得他一张手牌，再交给你一张手牌。你与该男性中手牌较少者对较多者造成一点伤害。'),
  笑里藏刀: info('锦囊','另一名角色先按照已损失体力摸牌，最多摸五张，随后受到你的一点伤害。'),
  愁醴: info('基本','魔曹植的衍生牌。同花色的无点数酒，不占手牌上限。从手牌使用后返回，须使用同花色锦囊才可再用。'),
  霹雳车: info('武器','衍生装备。对另一名角色造成伤害时，可令其弃置装备区的全部牌。',9),
  '大攻车·进击': info('武器','衍生装备，耐久二。独占装备区。造成伤害时可消耗一点耐久，让伤害增加当前轮数，至多增加三点。除渠冲外，移出装备区改为减一点耐久。耗尽即销毁。',9),
  '大攻车·守御': info('武器','衍生装备，耐久三。独占装备区。每受一点伤害，自动用一点耐久抵消。除渠冲外，移出装备区改为减一点耐久。耗尽即销毁。',9),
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
  元戎精械弩: info('武器','精械改造。攻击范围为三，出牌阶段使用杀没有通常的次数限制。',3),
  先天八卦阵: info('防具','精械改造。需要闪时可判定，花色不是黑桃便可视为闪。'),
  仁王金刚盾: info('防具','精械改造。黑色杀和红桃杀对你无效。'),
  照月狮子盔: info('防具','精械改造。每次受到的伤害最多一点。失去装备区中的本牌后回复一点体力，再摸两张牌。'),
  桐油百韧甲: info('防具','精械改造。普通杀、南蛮入侵、万箭齐发无效。每次火焰伤害加一，阻止进入连环状态。'),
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
export const heroes=[...mythologyHeroes,...newHeroes,...playableFame2015Heroes()]

const extraPrints: [number,Pack,Entry][] = [
  [120,'breakthrough',['群','界华雄',6,'男',['耀武','锁定技。受到杀的伤害时，若为红杀，来源可选回复一点或摸一张。否则你摸一张。']]],
  [234,'breakthrough',['蜀','界诸葛亮',3,'男',['观星','准备阶段可重排顶五张牌，存活少于四人则看三张。若全部放到底，结束阶段可再观星一次。'],['空城','锁定技。没有手牌时不能成为杀或决斗的目标。']]],
  [237,'breakthrough',['魏','界甄姬',3,'女',['洛神','准备阶段可判定，黑牌归你且本回合不计手牌上限，然后可继续判定。'],['倾国','可以将黑色手牌当闪。']]],
  [238,'breakthrough',['群','界貂蝉',3,'女',['离间','出牌阶段限一次，弃一张牌，使一名其他男性角色向另一名其他男性角色发起决斗。'],['闭月','结束阶段可摸一张，若没有手牌则改为摸两张。']]],
  [262,'breakthrough',['蜀','界卧龙诸葛亮',3,'男',['八阵','锁定技。防具栏为空时视为装备八卦阵。'],['火计','可以红色牌当火攻。'],['看破','可以黑色牌当无懈可击。']]],
  [263,'breakthrough',['魏','界典韦',4,'男',['强袭','出牌阶段对每名其他角色各限一次。失去一点体力或弃一张武器，对攻击范围内的目标造成一点伤害。']]],
  [264,'breakthrough',['魏','界荀彧',3,'男',['驱虎','出牌阶段限一次，与体力更高的角色拼点。赢则指定其攻击范围内一人，令其对该人造成一点伤害，否则其对你造成一点伤害。'],['节命','每受一点伤害，可令一人摸两张，再看其手牌是否少于体力上限。若少于，你摸一张。']]],
  [290,'breakthrough',['魏','界邓艾',4,'男',['屯田','回合外失去牌后可判定。红桃归手，其余置为田。你计算至他人的距离减去田数。'],['凿险','觉醒技。准备阶段有三张或更多田，减一点体力上限并获得急袭。']]],
  [64,'sp',['群','SP公孙瓒',4,'男',['义从','锁定技。体力至少三点时，你到其他人的距离减一。体力不足三点时，其他人到你的距离加一。']]],
  [82,'sp',['魏','乐进',4,'男',['骁果',xiaoguoText]]],
  [87,'sp',['吴','丁奉',4,'男',['短兵','使用杀时，可以额外指定一名距离为一的目标。'],['奋迅','每个出牌阶段限一次，弃一张牌并指定另一人，本回合你到该角色的距离变为一。']]],
  [88,'sp',['群','潘凤',4,'男',['狂斧','杀对目标造成伤害后，可弃掉其一件装备，或将它移至自己空置的对应栏。']]],
  [314,'sp',['蜀','甘夫人',3,'女',['淑慎','每回复一点体力，可让一名其他角色摸一张牌。'],['神智','准备阶段可弃光手牌。若弃牌数至少为当前体力，回复一点体力。']]],
]
const byEntry = new Map(mobileIdentityRoster.map(({entry,id})=>[entry,id]))
const ids=(Object.keys(identityMobilePacks) as IdentityMobilePack[]).flatMap(pack=>
  playableIdentityMobileEntries(pack).map(entry=>byEntry.get(entry)!))
// Mobile ID 346 is the Thunder Yuan Shu. ID 151 has a different skill set.
const thunderYuanShu = mythologyHeroes.find(h => h.name === '袁术')!
const addedMobilePrints: [number, Pack, Entry][] = [
  [643,'shi',['魏','势邓艾',4,'男',
    ['屯田','蓄力从零点、零上限开始。失去非伤害牌后蓄力一点。任一回合开始时若已蓄满，摸一张并增加一点上限。出牌阶段限一次，消耗任意正数蓄力，选至多等量角色各随机获得牌堆一张红桃。'],
    ['凿险','锁定技。单次消耗至少三、五、七点蓄力时，分别从弃牌堆收取一张无中生有、无懈可击、五谷丰登，达到多档可同时收取。'],
    ['急袭','任一回合结束时，可弃置该回合角色一张牌，然后对本回合曾成为你用牌目标的任意名其他角色使用一张不计距离的顺手牵羊。']]],
  [645,'sp',['神','神姜维',4,'男',
    ['星魂','出牌阶段限一次。查看牌堆顶五张，可用手牌等量交换并重新排序。指定另一人从你的手牌和牌堆顶共展示五张，对其逐张使用展示的杀。'],
    ['天涛','锁定技。结束阶段，弃尽自己一个区域的牌，再依次弃置任选其他角色相同区域各一张。因此被弃掉非杀牌的其他角色各失去一点体力。'],
    ['神霈','限定技。进入濒死时，可按本局累计进入濒死的次数回复体力，向一人造成相同点数雷电伤害并获得回天。'],
    ['回天','由神霈解锁。体力比你多的角色结束回合时，可摸一张并获得一个额外回合。发动后，下一轮开始时你死亡。']]],
  [235,'breakthrough',['吴','界孙权',4,'男',
    ['制衡','每个出牌阶段一次。弃至少一张手牌或装备，摸等量的牌。若弃掉了全部手牌且至少有一张手牌，再多摸一张。'],
    ['救援','主公技。其他吴将对自己用桃且体力高于你时，其可以让你代为回复一点体力，自己摸一张牌。']]],
  [571,'mou',['蜀','谋诸葛亮',3,'男',
    ['火计','使命技。每个出牌阶段一次，对一名其他角色和除你外与其同势力的角色各造成一点火焰伤害。准备阶段，若对他人累计造成的火焰伤害不少于开局人数，失去火计、看破，获得观星、空城。此前进入濒死则使命失败。'],
    ['看破','轮初清空旧记录，可秘密记录若干与上次不同的牌名，全局最多记录四个。他人使用对应牌时，可消耗该记录令牌无效，自己摸一张。']]],
  [615,'shi',['蜀','势魏延',4,'男',
    ['壮誓','出牌阶段开始，可弃若干手牌，令本阶段前等量张牌无距离限制且不能被响应。也可失去若干体力，使本阶段前等量张牌不计次数。两项可兼选。'],
    ['饮战','锁定技。杀造成伤害时，若你的体力不高于目标，伤害加一；手牌不多于目标，结算后弃其一张牌。两项均成立则你还回复一点体力并取得该牌。'],
    ['忠傲','使命技。开局获得狂骨。击杀角色后升级狂骨。此阶段用牌数少于壮誓弃牌数则摸一张，少于其失去体力数则回复一点，满体力改摸一张。此前进入濒死或不发动壮誓则失去壮誓，获得困奋。']]],
  [65,'sp',['蜀','SP孙尚香',3,'女',['良助','一名角色在自己的出牌阶段回复体力后，可由你摸一张，或让该角色摸两张。'],['返乡','觉醒技。准备阶段，若存活角色中有人因良助摸过两张牌且当前受伤，你加一点体力上限并回复一点体力，失去良助，获得枭姬。']]],
  [215,'sp',['魏','戏志才',3,'男',['天妒','你的判定结果确定后，可以收下判定牌。'],['先辅','锁定技。开局指定一名其他角色。其受到伤害后若存活，你受到等量无来源普通伤害。其回复体力后，你也回复等量体力。'],['筹策','每受一点伤害可判定一次。黑色时弃置一名角色区域内一张牌，红色时令一名角色摸一张，若选中先辅对象则摸两张。']]],
  [258,'sp',['魏','马钧',3,'男',['精械','出牌阶段可展示手牌或装备区中的诸葛连弩或防具，将它升级。进入濒死时可重铸一张防具，将体力回复至一点。'],['巧思','出牌阶段限一次。以水转百戏图赢牌，再弃置等量牌或将等量牌交给另一人。墨阵自定注水规则。共注水三次，基本池一滴、锦囊池两滴、装备池三滴注满。每满一池随机得到牌堆中一张对应牌并清空该池。']]],
  [288,'sp',['魏','曹婴',4,'女',['凌人','出牌阶段限一次。使用杀或伤害锦囊指定目标后，猜其中一人手牌里有哪些类别。猜中至少一项，对其伤害加一。至少两项再摸两张。全对再获得奸雄、行殇，持续至下回合开始。'],['伏间','锁定技。结束阶段若所有存活角色都有手牌，随机查看一名其他角色的部分手牌，张数取全场手牌最少者的手牌数。']]],
  [336,'sp',['神','神郭嘉',3,'男',['慧识','出牌阶段限一次。体力上限不足十时可判定。若花色未重复且上限仍不足十，可加一点体力上限再判。最后可把全部生效判定牌交给一人。若其手牌全场最多，你减一点体力上限。'],['天翊','觉醒技。准备阶段，若存活角色都受过伤害，加两点体力上限，回复一点体力，再令一名角色获得佐幸。'],['辉逝','限定技。出牌阶段指定一名角色。若其有尚未发动的觉醒技且你的体力上限不低于存活人数，选一个视为已满足觉醒条件，否则令其摸四张。最后你减两点体力上限。']]],
  [80,'sp',['吴','诸葛恪',3,'男',['傲才','回合外需要基本牌时，可私看牌堆顶两张，使用或打出其中一张符合要求的牌。'],['黩武','出牌阶段，你可选攻击范围内一名其他角色，按其体力弃牌，最少一张，再对其造成一点伤害。若因此令其濒死，你失去一点体力，本回合不能再发动。']]],
  [81,'sp',['群','张宝',3,'男',['咒缚','每个出牌阶段限一次。用一张手牌给其他角色施咒，此牌用作其下次判定牌。每回合结束时，本回合被移去咒的角色各失去一点体力。'],['影兵','锁定技。带咒者使用与咒同花色的牌后，你摸一张牌。同一张咒第二次令你摸牌后移去。']]],
  [91,'sp',['魏','程昱',3,'男',['设伏','结束阶段可扣置一张手牌，秘密记录尚未设伏的基本牌或锦囊牌名。回合外其他人使用相应的牌时，可移去该伏兵令此牌无效。'],['贲育','受到伤害后，你可补牌至来源手牌数，最多补至五张。也可弃置比来源手牌数更多的手牌，对其造成一点伤害。']]],
  [133,'fame2013',['群','李儒',3,'男',['绝策','结束阶段可对一名没有手牌的其他角色造成一点伤害。'],['灭计','每个出牌阶段限一次。将一张黑色锦囊放在牌堆顶，令其他角色弃一张锦囊或依次弃两张非锦囊，不足时弃一张。'],['焚城','限定技。出牌阶段令其他人依次选择弃牌或承受两点火焰伤害。第一人至少弃一张，此后至少比上家多弃一张，受伤后重新从一张起算。']]],
  [230,'sp',['蜀','秦宓',3,'男',['谏征','其他人使用杀时，若你在其攻击范围内且不是目标，可将一张手牌放回牌堆顶，取消所有目标。若杀不是黑色，改为仅指定你。'],['专对','使用杀或成为杀的目标后，你可与对方拼点。若你赢，进攻时对方不能响应此杀，防守时此杀对你无效。'],['天辩','拼点时可改用牌堆顶牌。你的红桃拼点牌按 K 计算。']]],
  [206,'sp',['魏','李通',4,'男',['推锋','每受一点伤害，可将一张牌存作锋。准备阶段移去所有锋，每移去一张便摸两张牌，且本回合可多用一张杀。']]],
  [219,'fame2016',['吴','孙登',4,'男',['匡弼','出牌阶段限一次。指定一名有牌的其他角色，由其选一至三张牌暂存于你的武将牌上。你的下回合开始时收下这些牌，对方摸等量牌。']]],
  [232,'sp',['群','蔡邕',3,'男',['辟撰','使用黑桃牌或成为他人使用黑桃牌的目标后，可将牌堆顶一张牌收作书，最多四张。每张书使手牌上限加一。'],['通博','摸牌阶段结束时，可用任意张牌换出等量的书。交换后若书集齐四种花色，将所有书分给其他角色。']]],
  [259,'sp',['群','李傕',6,'男',['狼袭','准备阶段可选择体力值不高于你的一名其他角色，对其随机造成零、一或两点伤害。'],['亦算','出牌阶段限一次。你使用的锦囊进入弃牌堆时，可减一点体力上限取回该牌。']]],
  [286,'sp',['吴','周鲂',3,'男',['断发','出牌阶段，可弃任意张黑色牌并摸等量牌。本阶段以此弃牌的累计张数不得超过体力上限。'],['诱敌','结束阶段可指定一名其他角色弃你一张手牌。弃牌不是黑色时你摸一张，不是杀时你获得对方一张牌，两项可同时生效。']]],
  [90,'sp',['魏','诸葛诞',4,'男',['功獒','锁定技。其他角色阵亡后，你的体力上限加一，然后回复一点体力。'],['举义','觉醒技。准备阶段，若已受伤且体力上限超过存活人数，将手牌补至体力上限，再获得崩坏和威重。']]],
  [92,'sp',['群','何太后',3,'女',['鸩毒','其他角色开始出牌阶段时，你可以弃一张手牌，令其视为使用酒，再由你对其造成一点伤害。'],['戚乱','每个回合结束时，你可以按本回合由你击杀的人数，每人摸三张牌。']]],
  [129,'fame2013',['吴','潘璋马忠',4,'男',['夺刀','受到杀的伤害后，可弃一张牌，拿走伤害来源装备区中的武器。'],['暗箭','锁定技。杀命中时，若你在受害者攻击范围之外，此伤害增加一点。']]],
  [177,'fame2014',['蜀','吴懿',4,'男',['奔袭','锁定技。你的回合内，每使用一张牌，到其他人的距离本回合减一。你至所有其他角色距离均为一时，无视其防具，杀可额外选择一个目标。']]],
  [239,'sp',['群','刘焉',3,'男',['图射','非装备牌指定目标后，若手中没有基本牌，可按此次指定的目标人数摸牌。'],['立牧','出牌阶段，可用一张方块牌当乐不思蜀对自己使用，随后回复一点体力。判定区有牌时，对攻击范围内的其他角色用牌不受距离和次数限制。']]],
  [66,'sp',['魏','杨修',3,'男',['啖酪','一张锦囊同时指定你与其他角色为目标时，你可摸一张牌，使该锦囊对你无效。'],['鸡肋','受到伤害后，可声明基本、锦囊或装备中的一类。伤害来源本回合不能使用、打出或弃置该类手牌。']]],
  [84,'sp',['吴','诸葛瑾',3,'男',['缓释','判定牌生效前，你可以让判定角色查看你的手牌，从你的手牌或装备区挑选一张代替判定牌。'],['弘援','摸牌阶段可少摸一张，令一至两名其他角色各摸一张。'],['明哲','回合外因使用、打出或弃置而失去红色牌时，你可摸一张牌。']]],
  [89,'sp',['蜀','马良',3,'男',['自书','锁定技。自己回合每次获得牌后额外摸一张，此额外摸牌不再触发。回合外获得的牌若到该回合结束时仍在手中，置入弃牌堆。'],['应援','在你回合内，使用的基本牌或普通锦囊结算完毕且仍在弃牌堆中时，可将其交给另一名角色。每种牌名每回合限一次。']]],
  [176,'fame2014',['魏','陈群',3,'男',['定品','出牌阶段可弃一张本回合未使用或弃置过的类别的手牌，令受伤角色判定。黑色则其按已损体力摸牌，本回合不能再选其为定品目标。红色则你翻面。'],['法恩','有人翻面或进入连环状态后，你可令其摸一张牌。']]],
  [183,'fame2014',['群','沮授',3,'男',['渐营','出牌阶段，使用的牌与此阶段上次使用的牌花色或点数相同时，你可摸一张牌。'],['矢北','锁定技。每回合首次受到伤害后回复一点体力，此后每次受到伤害后失去一点体力。']]],
  [94,'sp',['蜀','李丰',3,'男',['屯储','摸牌阶段没有粮时，可多摸两张，再将任意张手牌扣作粮。只要还有粮，就无法使用杀。'],['输粮','任一角色进入结束阶段时，若手牌数不足其体力值，可将一张粮移入弃牌堆，让该角色摸两张牌。']]],
  [123,'fame2013',['魏','曹冲',3,'男',['称象','受到伤害后，可翻开牌堆顶四张牌，拿走其中点数合计至多十三的任意张牌。其余置入弃牌堆。'],['仁心','其他角色仅有一点体力且即将受到伤害时，可将自己的武将牌翻面并弃一张装备牌，防止此次伤害。']]],
  [125,'fame2013',['魏','满宠',3,'男',['峻刑','出牌阶段限一次。弃任意张手牌，指定一名其他角色。其可弃一张类别与你所弃牌均不同的手牌，否则翻面并摸等量牌。'],['御策','受到伤害后，可亮出一张手牌。伤害来源可弃一张类别与之不同的手牌，若未弃，你回复一点体力。']]],
  [182,'fame2014',['吴','顾雍',3,'男',['慎行','出牌阶段可弃掉两张牌，再摸一张。'],['秉壹','结束阶段可亮出全部手牌。同为红色或同为黑色时，指定不超过手牌数的角色各摸一张，可选自己。']]],
  [207,'sp',['蜀','糜竺',3,'男',['资援','出牌阶段限一次。把点数合计恰为十三的手牌交给一名其他角色，再令其回复一点体力。'],['巨贾','锁定技。开局多摸等于体力上限的牌。手牌上限也增加当前体力上限的数值。']]],
  [60,'sp',['群','伏完',4,'男',['谋溃','你用杀指定目标后，可摸一张牌或弃掉目标的一张手牌或装备。若发动后此杀被该目标用闪抵消，对方弃掉你的一张手牌或装备。']]],
  [178,'sp',['蜀','周仓',4,'男',['忠勇','出牌阶段，若目标使用闪抵消你的杀，可将这张闪交给除该目标外的一人。若交给别人，你还可对原目标再用一张杀。']]],
  [214,'sp',['群','麹义',4,'男',['伏骑','锁定技。你使用牌时，其他角色中到你距离为一的人不能使用或打出牌响应此牌。'],['骄恣','锁定技。若你的手牌比其他存活角色都多，你造成或受到的伤害增加一点。']]],
  [247,'sp',['蜀','马云騄',4,'女',['凤魄','你在出牌阶段使用的首张杀或决斗若只指定了一名目标，可按其手牌中的方块数摸牌，或令此牌的伤害增加该数值。'],['马术','锁定技。你到其他角色的距离缩短一，最短为一。']]],
  [317,'sp',['群','纪灵',4,'男',['双刃','出牌阶段开始时，可与另一人拼点。若赢，视为对其或与其同势力的一名其他角色使用杀，不计次数。若未赢，立即结束出牌阶段。']]],
  [76,'sp',['魏','曹洪',4,'男',['援护','结束阶段可把一张装备放入一名角色空闲的相应栏位。若为武器，你弃掉与其距离为一的一名角色区域中的一张牌。防具令受援者摸一张牌，坐骑令其回复一点体力。']]],
  [71,'sp',['群','SP貂蝉',3,'女',['离魂','出牌阶段限一次。弃一张牌并翻面，取走一名男性角色的全部手牌。该阶段结束时，按其当前体力值交还等量的牌。'],['闭月','结束阶段可以摸一张牌。']]],
  [100,'sp',['群','兀突骨',15,'男',['燃殇','锁定技。每受到一点火焰伤害，累积一枚燃。每次结束阶段，失去等同于燃总数的体力。'],['悍勇','使用南蛮入侵或万箭齐发时，若体力值小于当前轮数，可使该牌造成的伤害增加一点。']]],
  [211,'sp',['蜀','马忠',4,'男',['抚蛮','出牌阶段可把一张杀交给其他角色，每人每阶段最多一次。对方使用这张牌时，你摸一张牌。']]],
  [354,'sp',['蜀','张翼',4,'男',['执义','锁定技。若本回合使用或打出过基本牌，在本回合结束阶段选择摸一张牌，或视为使用其中一种基本牌。']]],
  [287,'sp',['群','刘繇',4,'男',['戡难','出牌阶段可与一名本阶段未以戡难挑战过的其他角色拼点。发动前，本阶段发动次数须少于当前体力。胜者下一张使用的杀伤害基数加一，平点双方均不获得加成。你获胜后本阶段不能再发动。']]],
  [126,'fame2013',['蜀','关平',4,'男',['龙吟','一名角色在自己的出牌阶段使用杀时，你可弃一张牌，让此杀不占用次数。若此杀为红色，你还摸一张牌。']]],
  [321,'sp',['魏','臧霸',4,'男',['横江','每受到一点伤害，可令当前行动者本回合的手牌上限降低一。回合结束时，若其未在弃牌阶段弃牌，你每次发动各摸一张牌。']]],
  [70,'sp',['群','SP赵云',3,'男',['龙胆','可把手牌中的杀当闪，或把闪当杀使用或打出。'],['冲阵','每次以龙胆使用或打出手牌时，可立刻从对方手中随机取一张牌。']]],
  [99,'sp',['魏','SP姜维',4,'男',
    ['困奋','锁定技。结束阶段失去一点体力，随后摸两张牌。逢亮觉醒后，改为由你选择是否这样做。'],
    ['逢亮','觉醒技。首次进入濒死时，体力上限减一，回复至两点体力，获得挑衅，困奋改为可选。']]],
  [68,'sp',['魏','SP关羽',4,'男',
    ['武圣','可以用一张红色手牌或装备当杀使用或打出。'],
    ['单骑','觉醒技。准备阶段若手牌数超过体力值且主公并非刘备，体力上限减一，获得马术和怒斩。']]],
  [137,'breakthrough',['蜀','界关兴张苞',4,'男',
    ['父魂','可以用两张手牌当普通杀使用或打出。自己出牌阶段使用的父魂杀造成伤害后，本回合获得武圣和咆哮。']]],
  [396,'sp',['蜀','陈震',3,'男',['歃盟','出牌阶段限一次。你可以弃两张同为红色或同为黑色的手牌，让一名其他角色摸两张牌，然后自己摸三张。']]],
  [274,'sp',['群','樊稠',4,'男',['兴乱','出牌阶段限一次。你使用的牌若只指定一个目标，结算完后可从牌堆获得一张点数为六的牌。']]],
  [401,'sp',['吴','骆统',4,'男',['勤政','锁定技。累计你使用或打出的牌。每满三张，从牌堆随机获得一张杀或闪；每满五张获得一张桃或酒；每满八张获得一张无中生有或决斗。各项可同时结算。']]],
  [293,'sp',['蜀','沙摩柯',4,'男',['蒺藜','每个回合分别计数。你使用或打出一张牌时，若它的序号等于你此时的攻击范围，可以摸等量的牌。']]],
  [78,'sp',['蜀','夏侯霸',4,'男',['豹变','锁定技。体力至多三点时拥有挑衅，至多两点时另有咆哮，恰为一点时再获得神速。体力变化后立即重新计算。']]],
  [59,'sp',['吴','凌操',4,'男',['独进','摸牌阶段可额外摸一张牌。若如此做，装备区每有两张牌，再多摸一张。']]],
  [93,'sp',['吴','留赞',4,'男',['奋音','在自己的回合内使用牌时，若它与本回合自己使用的上一张牌一红一黑，摸一张牌。']]],
  [124,'fame2013',['魏','郭淮',4,'男',['精策','出牌阶段结束时，若你本回合使用的牌数达到当前体力值，可摸两张牌。']]],
  [560, 'breakthrough', ['魏','界曹休',4,'男',
    ['千驹','锁定技。你每损失一点体力，到其他角色的距离就缩短一，最短为一。'],
    ['倾袭','每回合限一次。对其他角色造成伤害时，可让对方选择多受一点伤害，或弃掉若干手牌。弃牌数为四减去你到对方的距离，至少一张。']]],
  [284, 'breakthrough', ['群','界董卓',8,'男',
    ['酒池','可把黑桃手牌当酒使用。受酒加成的杀实际造成伤害后，本回合免于崩坏。'],
    ...mythologyHeroes.find(h => h.name === '董卓')!.skills.filter(s => s.name !== '酒池').map(s => [s.name,s.description] as [string,string])]],
  [370, 'breakthrough', ['蜀','界廖化',4,'男',
    ['当先','锁定技。回合开始时从弃牌堆取一张杀，再执行额外的出牌阶段。'],
    ['伏枥','限定技。濒死时可将体力回复到存活势力数。回复后若你是全场体力唯一最高者，翻面。']]],
  [372, 'breakthrough', ['群','界刘表',3,'男',
    ['自守','摸牌时可额外摸存活势力数张牌，代价是本回合用牌只能以自己为目标。'],
    ['宗室','锁定技。手牌上限增加存活势力数。准备阶段手牌多于当前体力时，本回合用杀没有次数上限。']]],
]
const originalMobileHeroes:Hero[] = [
  ...mythologyHeroes.flatMap(h=>baseIds[h.name]?[printHero(h,'identity',baseIds[h.name])]:[]),
  printHero({...thunderYuanShu, name:'仲帝袁术'}, 'identity', 346),
  ...newHeroes.map((h,i)=>printHero(h,'identity',ids[i])),
  ...mobileFame2015Heroes().map(h=>printHero(h,'identity',mobileFame2015Ids[h.name])),
  ...[...extraPrints, ...addedMobilePrints].map(([id,pack,entry])=>printHero(makeHeroes([entry],pack,3000+id)[0],'identity',id)),
]
export const mobileHeroes:Hero[]=[...originalMobileHeroes,
  ...frontierPrints.map(({id,entry,pack})=>printHero(makeHeroes([entry],pack??'sp',3000+id)[0],'identity',id)),
]
export const expansionNamesFor=(edition?:Edition)=>edition==='mobile'?{...expansionNames,...mobileOnlyPacks,fame2015:FAME_2015_PACK_NAME}:expansionNames
// These are original Ink designs. The numeric mobile registry is exclusively
// for prints that can be reconciled against the mobile source catalogue.
function inkDemon(key:string,portrait:number,name:string,faction:Hero['faction'],gender:Hero['gender'],hp:number,skills:Record<string,string>):Hero {
  const heroId='ink:identity:'+key
  return {heroId,portrait,name,faction,gender,hp,pack:'sp',edition:'mobile',
    skills:Object.entries(skills).map(([name,description])=>({name,description,skillId:heroId+':'+name}))}
}
export const inkDemonHeroes = [
  inkDemon('mo-lvbu',4101,'魔吕布','群','男',4,{
    血契:'出牌阶段限一次，指定另一名角色为宿敌，持续到你下回合开始。你与宿敌每回合首次向对方造成直接伤害时各加一点。宿敌阵亡后，你摸两张牌。',
    炽锋:'每个出牌阶段各限一次。你可把一张手牌中的装备当火杀使用，或把一张锦囊手牌当决斗使用。火杀仍计入用杀次数。',
  }),
  inkDemon('mo-diaochan',4102,'魔貂蝉','群','女',3,{
    迷弦:'出牌阶段限一次，弃一张手牌指定另一人，令其从牌堆获得一张杀。你下回合前，此人首次使用单目标杀时，你可将目标换为除出牌者外的另一名合法角色，无视距离。',
    回弦:'锁定技。迷弦标记的杀每对一名目标造成一次直接伤害，你摸两张牌。未改变目标也生效。',
  }),
  inkDemon('mo-simayi',4103,'魔司马懿','魏','男',3,{
    照影:'锁定技。场上有人受到杀、决斗、火攻、南蛮入侵或万箭齐发的伤害后，记下该牌名。你每次受到伤害后，从牌堆获得一张闪。',
    借势:'出牌阶段，你可将一张闪当照影记下的牌使用。每个牌名每阶段限一次。记录的杀按普通杀使用，遵守用杀次数。',
  }),
  inkDemon('mo-sunquan',4104,'魔孙权','吴','男',4,{
    江令:'出牌阶段限一次，暗选一道军令。本阶段下一张指定单一目标的杀获得对应效果。破阵增加一点伤害，渡江令目标不能出闪，焚舟无视防具。',
    合流:'锁定技。江令生效前，目标猜测你的军令。猜中则你与目标各摸一张牌，猜错则你摸两张牌。猜测不会取消军令。',
  }),
]
// Keep duel candidates addressable by ID without adding them to identity or command pools.
export const mobileDuelHeroes:Hero[]=duelPrints.map(({id,entry})=>printHero(makeHeroes([entry],'standard',3000+id)[0],'identity',id))
export const playableMobileHeroes:Hero[]=[...mobileHeroes,...inkDemonHeroes]
// Three distinct, face-up single generals for 3v3 only. Preserve the national
// printing's IDs and skill texts, but use the single-general health budget.
const commandKingdomPrints:Hero[]=['关羽','黄月英','许褚'].map(name=>{
  const print=kingdomHero(name,'mobile')!
  const single=mobileHeroes.find(h=>h.name===name)!
  return {...print,name:'国战'+name,pack:'standard',hp:single.hp}
})
const commandMobileHeroes=[...playableMobileHeroes,...commandKingdomPrints]
// A saved RNG state is meaningful only against the exact ordered population used to create it.
const originalPool=[...originalMobileHeroes,...inkDemonHeroes]
const originalCommandPool=[...originalPool,...commandKingdomPrints]
const originalPools=new Map<Ruleset,Hero[]>([['all',originalPool]])
export function team3v3Heroes(ruleset:Ruleset='all',edition?:Edition,poolRevision=2):Hero[] {
  if(ruleset==='all'&&edition==='mobile')return poolRevision===1?originalCommandPool:commandMobileHeroes
  return heroesForRuleset(ruleset,edition,poolRevision)
}
const mobilePools=new Map<Ruleset,Hero[]>([['all',playableMobileHeroes]])
const classicHeroes=heroes.map(h=>classicPrint(h,'identity'))
const classicPools=new Map<Ruleset,Hero[]>([['all',classicHeroes]])
const printIndex=new Map([...classicHeroes,...commandMobileHeroes,...mobileDuelHeroes].map(h=>[h.heroId!,h]))
const byMobileName=new Map([...commandMobileHeroes,...mobileDuelHeroes].map(h=>[h.name,h]))
export function identityHero(name:string,edition?:Edition,id?:string) {
  if(id){
    const hero=printIndex.get(id)
    return !edition||hero?.edition===edition?hero:undefined
  }
  return edition==='mobile'?byMobileName.get(name):heroes.find(h=>h.name===name)
}
export function heroesForRuleset(ruleset:Ruleset='standard',edition?:Edition,poolRevision=2):Hero[] {
  if(edition){
    const original=edition==='mobile'&&poolRevision===1
    const source=original?originalPool:edition==='mobile'?playableMobileHeroes:classicHeroes
    const cache=original?originalPools:edition==='mobile'?mobilePools:classicPools
    let pool=cache.get(ruleset)
    if(!pool){
      pool=source.filter(h=>h.pack==='standard'||(ruleset==='expansion'?Object.hasOwn(mythologyNames,h.pack):h.pack===ruleset))
      cache.set(ruleset,pool)
    }
    return pool
  }
  if (ruleset === 'standard') return standardHeroes
  if (ruleset === 'fame2015') return [...standardHeroes, ...playableFame2015Heroes()]
  return ruleset === 'all' ? heroes : ruleset === 'expansion' ? mythologyHeroes : heroes.filter(h => h.pack === 'standard' || h.pack === ruleset)
}
export function rulesetName(mode:Ruleset='standard') {
  if (mode==='fame2013'||mode==='fame2014'||mode==='fame2016'||mode==='fame2017'||mode==='mou'||mode==='shi') return mobileOnlyPacks[mode]
  return mode === 'standard' ? '标准版' : mode === 'expansion' ? '神话再临 · 六包' : mode==='all' ? '全部身份武将' : mode==='fame2015' ? FAME_2015_PACK_LABEL : mode in identityMobilePacks ? expansionNames[mode] : '神话再临 · '+expansionNames[mode]
}
export function validRuleset(mode:unknown,edition?:Edition):mode is Ruleset {
  if (edition==='mobile' && typeof mode==='string' && Object.hasOwn(mobileOnlyPacks,mode)) return true
  return mode==='standard'||mode==='expansion'||mode==='all'||(typeof mode==='string'&&(Object.hasOwn(expansionNames,mode)||(mode==='fame2015'&&(edition==='mobile'||fame2015CandidateEnabled()))))
}
export function packName(pack: Pack): string {
  if (pack==='fame2013'||pack==='fame2014'||pack==='fame2016'||pack==='fame2017'||pack==='mou'||pack==='shi') return mobileOnlyPacks[pack]
  return pack === 'standard' ? '标准' : pack === 'fame2015' ? FAME_2015_PACK_LABEL : expansionNames[pack]
}
