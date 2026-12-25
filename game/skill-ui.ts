import type { Card, Game } from './types'
import {frontierPrints} from './expansions/frontier/roster'
import {cardBatch,cardZone,type MultiCards} from './multi-cards'

export type SkillClass = '主动' | '转化' | '触发' | '锁定' | '限定' | '觉醒' | '转换'
const groups: Record<SkillClass, readonly string[]> = {
  主动: ['仁德','激将','制衡','苦肉','反间','结姻','青囊','离间','强袭','驱虎','天义','缔盟','神愤','无前','黄天','挑衅','制霸','直谏','飞军','罪论','决堰','魄袭','攻心','清侧','怀柔','极略'],
  转化: ['武圣','龙胆','奇袭','国色','倾国','急救','乱击','火计','看破','连环','断粮','酒池','蛊惑','急袭','龙魂'],
  触发: ['奸雄','护驾','反馈','鬼才','刚烈','突袭','裸衣','天妒','遗计','洛神','观星','铁骑','集智','克己','英姿','流离','连营','枭姬','闭月',
    '节命','双雄','猛进','放逐','行殇','颂威','再起','烈刃','英魂','好施','暴虐','琴音','七星','狂风','大雾','归心',
    '神速','据守','烈弓','天香','不屈','雷击','鬼道','巧变','屯田','放权','激昂','固政','悲歌','化身','新生','奇制','进趋','荐降','遗礼','整论','溃诛','立军','恃才','明任','镇骨','征荣','往烈','良姻','箜声','从谏','伪帝','涉猎','连破','摧克','夺锐','劫营'],
  锁定: ['空城','咆哮','马术','奇才','救援','谦逊','无双','血裔','八阵','祸首','巨象','肉林','崩坏','完杀','帷幕','狂暴','无谋','飞影',
    '狂骨','红颜','享乐','断肠','兵略','怀橘','掣政','寸目','父荫','谦节','庸肆','武神','武魂','忍戒','绝境','结营','军略','止啼'],
  限定: ['涅槃','乱武','业炎','雄乱','绽火','兴衰'],
  觉醒: ['凿险','志继','若愚','魂姿','鸿举','破势','拜印'],
  转换: ['审时','拒战','成略','贞良','龙怒'],
}
export const skillClasses: Record<string, SkillClass> = Object.fromEntries(
  (Object.keys(groups) as SkillClass[]).flatMap(kind => groups[kind].map(name => [name,kind])),
)
Object.assign(skillClasses, {
  血契:'主动',炽锋:'转化',迷弦:'主动',回弦:'锁定',照影:'锁定',借势:'转化',江令:'主动',合流:'锁定',
  良助:'触发',返乡:'觉醒',先辅:'锁定',筹策:'触发',精械:'主动',巧思:'主动',凌人:'触发',伏间:'锁定',
  星魂:'主动',天涛:'锁定',神霈:'限定',回天:'触发',
  慧识:'主动',天翊:'觉醒',辉逝:'限定',佐幸:'转化',
  傲才:'触发', 黩武:'主动', 咒缚:'主动', 影兵:'锁定', 设伏:'触发', 贲育:'触发', 绝策:'触发', 灭计:'主动', 焚城:'限定', 谏征:'触发', 专对:'触发', 天辩:'触发',
  功獒:'锁定', 举义:'觉醒', 威重:'锁定', 鸩毒:'触发', 戚乱:'触发', 夺刀:'触发', 暗箭:'锁定', 奔袭:'锁定', 图射:'触发', 立牧:'主动',
  啖酪:'触发', 鸡肋:'触发', 缓释:'触发', 弘援:'触发', 明哲:'触发', 自书:'锁定', 应援:'触发', 定品:'主动', 法恩:'触发', 渐营:'触发', 矢北:'锁定',
  谋溃:'触发', 忠勇:'触发', 伏骑:'锁定', 骄恣:'锁定', 凤魄:'触发', 双刃:'触发',
  援护:'触发', 离魂:'主动', 燃殇:'锁定', 悍勇:'触发', 抚蛮:'主动', 执义:'锁定',
  屯储:'触发', 输粮:'触发', 称象:'触发', 仁心:'触发', 峻刑:'主动', 御策:'触发', 慎行:'主动', 秉壹:'触发', 资援:'主动', 巨贾:'锁定',
  推锋:'触发', 匡弼:'主动', 辟撰:'触发', 通博:'触发', 狼袭:'触发', 亦算:'触发', 断发:'主动', 诱敌:'触发',
  戡难:'主动',
  龙吟:'触发', 横江:'触发', 冲阵:'触发',
  壮誓:'触发', 饮战:'锁定', 忠傲:'触发',
  困奋:'触发', 逢亮:'觉醒', 单骑:'觉醒', 怒斩:'锁定',
  歃盟:'主动', 兴乱:'触发',
  勤政:'锁定', 蒺藜:'触发', 豹变:'锁定',
  独进:'触发', 精策:'触发', 奋音:'触发',
  明鉴:'主动', 燕语:'主动', 恢拓:'触发', 樵拾:'触发',
  千驹:'锁定', 倾袭:'触发', 安国:'主动', 邀名:'触发', 怀异:'主动',
  怃戎:'主动', 矢志:'锁定', 急攻:'触发', 饰非:'触发', 宴诛:'主动', 兴学:'触发', 诏缚:'锁定',
  活墨:'转化', 佐定:'触发', 战绝:'转化', 勤王:'主动',
  骁果:'触发', 短兵:'触发', 奋迅:'主动', 狂斧:'触发', 神智:'触发', 淑慎:'触发', 义从:'锁定',
} satisfies Record<string, SkillClass>)
// A heading on an individual print takes precedence over the original skill's class.
// Changes of timing that have no heading belong to the specific print, not all namesakes.
type PrintClass = SkillClass | '使命' | '蓄力'
const retimed: Record<number, Record<string,PrintClass>> = {
  116:{潜袭:'触发'}, 136:{贞烈:'触发',秘计:'触发'}, 308:{狂骨:'触发'}, 366:{弓骑:'主动'},
  367:{疬火:'触发'}, 369:{将驰:'触发'}, 371:{安恤:'主动'}, 381:{趫猛:'触发'}, 389:{胆守:'触发'},
  430:{尚义:'主动'}, 433:{窃听:'触发'}, 434:{谮毁:'触发',骄矜:'触发'}, 435:{司敌:'触发'}, 443:{节钺:'触发'},
  441:{断粮:'主动'}, 442:{克己:'主动'}, 493:{良助:'主动'}, 496:{邀名:'蓄力'},
  503:{奔袭:'触发'}, 505:{安国:'触发'}, 509:{激将:'触发'}, 511:{眩惑:'主动'},
  512:{明策:'主动'}, 513:{奇袭:'主动'}, 514:{苦肉:'触发'}, 578:{天香:'主动'},
  564:{奋励:'触发',平寇:'触发'}, 576:{行殇:'主动',放逐:'主动'}, 583:{刚烈:'主动'}, 587:{趫猛:'触发'},
  617:{往烈:'触发'}, 638:{好施:'触发',缔盟:'主动'}, 654:{巧变:'触发',料势:'转化'}, 656:{震袭:'触发'},
  660:{逆固:'主动'}, 661:{凶图:'主动'}, 662:{炽沄:'触发',焰洄:'触发'}, 663:{良姻:'触发',箜声:'触发'},
  664:{负隅:'触发',瞻势:'触发'}, 665:{伺锋:'触发'}, 666:{合韵:'主动',音洄:'触发'}, 668:{征辟:'触发'}, 669:{避锋:'触发',宿望:'触发'},
  670:{闪袭:'转化',绮胄:'触发'}, 672:{武翊:'转化',摧锋:'触发'}, 674:{裨阙:'主动',忠纯:'触发'},
  675:{秉德:'主动',清滔:'触发'}, 691:{筑殿:'主动',罗材:'主动'}, 698:{维清:'主动',黍离:'主动'},
  589:{弓骑:'触发',解烦:'主动'}, 590:{谦逊:'触发'}, 642:{镇军:'触发'}, 655:{节钺:'触发'}, 673:{定品:'触发'},
}
const classByPrint=new Map<string,Map<string,PrintClass>>()
const printByName=new Map<string,string>()
for(const {id,entry} of frontierPrints){
  const key='mobile:identity:'+id
  const classes=new Map<string,PrintClass>()
  for(const row of entry.slice(4)){
    if(!Array.isArray(row))continue
    const [name,description]=row
    const heading=/^(?:主公技[，、。])?(锁定|觉醒|限定|使命|转换|蓄力)技/.exec(description)?.[1] as PrintClass|undefined
    const kind=heading??retimed[id]?.[name]
    if(kind)classes.set(name,kind)
  }
  if(classes.size){classByPrint.set(key,classes);printByName.set(entry[1],key)}
}
export function printedSkillClass(hero:string|undefined,name:string,heroId?:string){
  const specific=classByPrint.get(heroId??printByName.get(hero??'')??'')?.get(name)
  if(specific)return specific
  if(hero==='势邓艾')return ({屯田:'蓄力',凿险:'锁定',急袭:'触发'} as Record<string,string>)[name]??skillClasses[name]
  if(hero==='界孙权'&&name==='救援')return '触发'
  if(hero==='谋诸葛亮')return ({火计:'使命',看破:'触发'} as Record<string,string>)[name]??skillClasses[name]
  if(hero==='势魏延')return ({忠傲:'使命',狂骨:'触发',困奋:'锁定'} as Record<string,string>)[name]??skillClasses[name]
  return skillClasses[name]
}
export const acquiredDescriptions: Record<string,string> = {
  佐幸:'出牌阶段限一次。授予你佐幸的神郭嘉存活且体力上限大于一时，可令其减一点体力上限，然后视为使用一张普通锦囊。',
  威重:'锁定技。体力上限增加或减少后，你摸一张牌。',
  怒斩:'锁定技。单张锦囊转化的杀不计入使用次数，单张装备转化的杀多造成一点伤害。',
  急袭:'出牌阶段，你可以将一张田当顺手牵羊使用。',
  极略:'弃一枚忍，可发动鬼才、放逐、集智、制衡，或在出牌阶段获得完杀直到本回合结束。',
  怀柔:'出牌阶段，你可以重铸装备牌，每重铸一张，弃置该牌并摸一张。',
  清侧:'出牌阶段，你可以移去一张荣，弃置场上的一张牌。',
}
export type Layout = { top: number[]; bottom: number[] }
export type SkillCard = Card & { zone: '手牌' | '装备' | '明牌' | '观星' | '星' | '田' | '荣' | '箜' | '任' | '创' | '粮' | '书' | '所见手牌' | '判定区' }
export type SkillDecisionUI = {
  mode: 'menu' | 'choose' | 'stargaze'
  name?: string
  cards: SkillCard[]
  selected: number[]
  selectedSeats: number[]
  revealed: number[]
  layout?: Layout
}
export type DecisionOption = {
  heroId?:string
  id: string
  label: string
  targetSeat?: number
  cardId?: number
  skillName?: string
}
export type DecisionView = {
  id: string
  seat: number
  prompt: string
  options: DecisionOption[]
  skillUI?: SkillDecisionUI
  multiCards?: MultiCards
}

/** The existing "keep" continuation contains the complete proposed layout, including older saved decisions. */
export function currentStargaze(g: Game): Layout | null {
  const layout = g.decision?.options.find((o) => o.id === 'keep')?.next[0]
  if (
    layout?.k !== 'arrange' ||
    !Array.isArray(layout.top) ||
    !Array.isArray(layout.bottom)
  )
    return null
  return { top: [...layout.top], bottom: [...layout.bottom] }
}

export function validStargaze(
  current: Layout,
  value: unknown,
): value is Layout {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Layout>
  if (!Array.isArray(candidate.top) || !Array.isArray(candidate.bottom))
    return false
  const offered = [...current.top, ...current.bottom]
  if (candidate.top.length + candidate.bottom.length !== offered.length)
    return false
  const ids = [...candidate.top, ...candidate.bottom]
  return (
    new Set(ids).size === ids.length &&
    ids.every((id) => Number.isInteger(id) && offered.includes(id))
  )
}

/** Only call for the authenticated person playing this seat. Never attach private card faces to public views. */
export function humanDecision(g: Game, d: DecisionView): DecisionView {
  const stored = g.competition?.pending[d.seat]??g.decision
  if (!stored || stored.id !== d.id || stored.seat !== d.seat) return d
  const batch=cardBatch(g)
  if(batch)d={...d,multiCards:batch.ui}
  const ctx = stored.skillContext,
    layout = currentStargaze(g),
    p = g.players[d.seat]
  const options = d.options.map((option, index) => {
    const next = stored.options[index]?.next
    const revealingChain = next?.[0]?.k === 'kgShow' &&
      (next[1]?.k === 'militaryRecast' || next[1]?.k === 'cardSelect' && next[1].conversion === '连环')
    const task = next?.[revealingChain ? 1 : 0]
    const actionId = revealingChain ? option.id.replace(/^kg:(?:head|deputy):/, '') : option.id
    const card = /^(?:card|add|equip|visible|liuli|discard|axe|wusheng|longdan|qixi|guose|shuangxiong|huoji|lianhuan|jiuchi|duanliang|spear|jixi|qiaobian|move|pick|horse|guidao):(\d+)$/.exec(actionId)
    const cardId = task?.k === 'militaryRecast' || task?.k === 'kingdomRecast' || task?.k === 'tRecast' || task?.k === 'fameYanyuRecast'
      ? task.card : card ? Number(card[1]) : undefined
    const star=cardId!==undefined&&g.players[d.seat].flags.mouFate==='success'&&g.players[d.seat].flags.stars?.includes(cardId)
    const name = star?'观星':task?.k === 'fameYanyuRecast' ? '燕语' :
      option.id.startsWith('skill:') ? option.id.slice(6) :
      task?.k === 'cardSelect' ? task.conversion :
      task?.k === 'payResponse' ? task.skill :
      task?.k === 'mobileFuhun' ? '父魂' :
      task?.k === 'mountSoul' ? '龙魂' :
      task?.k === 'militaryRecast' ? task.skill :
      task?.k === 'tRecast' ? '怀柔' :
      task?.k === 'windBluffCard' ? '蛊惑' :
      task?.k === 'mountShift' ? '巧变' :
      option.id === 'lord' && task?.k === 'skillEvent' ? task.name : undefined
    const print = name && option.id.startsWith('skill:') &&
      ((g.active === d.seat && g.turn.grantedSources?.[name]) || p.flags.frSources?.[name] || p.heroId)
    return {
      ...option,
      ...(cardId !== undefined ? { cardId } : {}),
      ...(name && (name==='父魂'||Object.hasOwn(skillClasses, name)||print&&classByPrint.get(print)?.has(name))
        ? { skillName: String(name) }
        : {}),
    }
  })
  if (!ctx && !layout && !options.some((o) => o.skillName))
    return { ...d, options }
  const selected = ctx?.selectedCards ?? [],
    revealed = ctx?.revealed ?? []
  const visibleIds = layout
    ? [...layout.top, ...layout.bottom]
    : [
        ...options.flatMap((o) => (o.cardId === undefined ? [] : [o.cardId])),
        ...selected,
        ...revealed,
      ]
  const cards: SkillCard[] = [...new Set(visibleIds)]
    .filter((id) => g.cards[id])
    .map((id) => ({
      ...g.cards[id],
      zone: layout ? '观星' : cardZone(g,d.seat,id),
    }))
  return {
    ...d,
    options,
    skillUI: {
      mode: layout ? 'stargaze' : ctx ? 'choose' : 'menu',
      name: layout ? '观星' : ctx?.skill,
      selected: [...selected],
      selectedSeats: [...(ctx?.selectedSeats ?? [])],
      revealed: [...revealed],
      cards,
      ...(layout ? { layout } : {}),
    },
  }
}
