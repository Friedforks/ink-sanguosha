import { attackRange, distance } from './cards'
import { describeCard } from './match-memory'
import { skill } from './shared'
import type { SeatStatus } from './status-types'
import type { Game } from './types'

export const spentSkillFlags: Record<string,string> = {
  涅槃:'nirvanaUsed', 乱武:'chaosUsed', 业炎:'infernoUsed', 雄乱:'xiong', 绽火:'blazeUsed',
  雄异:'kingdomXiongyi', 解烦:'mobileAidUsed', 伏枥:'mobileStall', 奋威:'btFenwei',
}
export const awakenedSkillFlags: Record<string,string> = {
  凿险:'凿险', 魂姿:'魂姿', 若愚:'若愚', 志继:'志继', 拜印:'拜印', 鸿举:'hongju', 破势:'poshi',
  自立:'mobileAwake', 勤学:'bt勤学', 潜心:'bt潜心', 成章:'jieChengzhang',
}

const seatLabel = (seat:number) => (seat + 1) + '号席'
const spentSkills = Object.entries(spentSkillFlags)
const awakenedSkills = Object.entries(awakenedSkillFlags)
const privateZones = [
  ['mobilePower','权','每张权使手牌上限加一。权可用于觉醒自立，获得排异后也可消耗。'],
  ['mobileBrews','醇','角色濒死时可移去一张醇，使其视为使用酒。'],
  ['mobileScepter','节钺','有标记牌时，红色手牌可当闪，黑色手牌可当无懈可击。准备阶段收回这些牌。'],
] as const

function hasAura(g:Game, source:number, printedGeneral:string, name:string) {
  const p=g.players[source]
  if (!p.alive) return false
  const possible=p.hero===printedGeneral || p.flags.avatarSkill===name || p.flags.gainedSkills?.includes(name)
    || g.active===source && g.turn.granted?.includes(name)
  return !!possible && skill(g,source,name)
}

export function identityHeroStatuses(g:Game, seat:number, canSeePrivate:boolean):SeatStatus[] {
  const p = g.players[seat]
  if (!p?.alive || g.phase === '选将' || g.phase === '发牌阶段') return []
  const f = p.flags, turn = g.turn, active = seat === g.active
  const rows:SeatStatus[] = []
  const add = (id:string, label:string, detail:string, fields:Pick<SeatStatus,'tone'|'sourceSeat'|'value'> = {}) =>
    rows.push({id,label,detail,...fields})

  // These rules are shared by the two modes. skill() only activates revealed kingdom generals.
  if (active && turn.luoyi) add('luoyi','裸衣','本回合由你造成的杀和决斗伤害增加一点。',{tone:'positive'})
  if (active && turn.tianyi) {
    const won = turn.tianyi === 'won'
    add('tianyi','天义',won?'本回合可额外使用一张杀，使用杀无距离限制且可多指定一个目标。':'本回合不能使用杀。',
      {tone:won?'positive':'negative',value:won?'赢':'未赢'})
  }
  if (active && typeof turn.doubleRed === 'boolean') add('shuangxiong','双雄','本回合可将'+(turn.doubleRed?'黑':'红')+'色手牌当决斗使用。',{tone:'positive'})
  if (active && turn.delegated && turn.extraTo == null) add('fangquan','放权','已跳过出牌阶段，回合结束时可弃一张手牌，令另一人获得额外回合。')
  if (turn.extraTo === seat) add('fangquan-extra','放权','当前回合结束后，你将获得一个额外回合。',{tone:'positive',sourceSeat:g.active})
  if (active && skill(g,seat,'完杀')) add('wansha','完杀','在你的回合，只有你和濒死角色自己可以用桃救援。',{tone:'positive'})
  if (f.windWounds?.length) add('windWounds','创','不屈的创牌。体力降至零或以下时，创牌点数各不相同即可存活，回复体力时移去相应数量。区内牌为'
    +f.windWounds.map((id:number)=>describeCard(g,id)).join('、')+'。',{value:f.windWounds.length})
  if (g.mode === 'kingdoms') return rows

  if (f.silenced) add('duanchang','断肠','本局失去全部武将技能。',{tone:'negative'})
  if (f.stolenSilence?.length) add('duorui','夺锐','直到你的下个回合结束，这些技能失效：'+f.stolenSilence.join('、')+'。',{tone:'negative'})
  if (f.mobileBrush) {
    // Pure-model spectators may see a hand, but may not inspect this private choice.
    // The recipient sees the face inside the decision when their turn begins.
    add('bifa','笔伐','回合开始时私看扣牌，可交给来源一张同类别手牌换取它，否则失去一点体力。',{tone:'negative',sourceSeat:f.mobileBrush.from})
  }
  for (const [flag,label,detail] of privateZones) {
    const cards:number[] | undefined = f[flag]
    if (cards?.length) add(flag,label,detail+(canSeePrivate?' 区内牌为'+cards.map(id=>describeCard(g,id)).join('、')+'。':''),{value:cards.length})
  }
  for (const [name,flag] of spentSkills) {
    if (f[flag] && name !== '雄异') add('spent-'+name,name,'限定技已发动，本局不能再次使用。',{value:'已使用'})
  }
  for (const [name,flag] of awakenedSkills) {
    if (f[flag] && name !== '成章') add('awakened-'+name,name,'已完成觉醒，本局不再重复触发。',{value:'已觉醒'})
  }

  if (turn.mobileSlow?.[seat] && skill(g,seat,'智迟')) add('zhichi','智迟','本回合后续对你结算的杀和普通锦囊无效。',{tone:'positive'})
  if (turn.xiongluanTo === seat) add('xiongluan-target','雄乱','本回合你不能使用或打出手牌，来源对你用牌无距离和次数限制。',{tone:'negative',sourceSeat:g.active})
  if (turn.noArmor?.includes(seat)) add('wuqian-target','无前','本回合你的防具失效。',{tone:'negative',sourceSeat:g.active})
  if (turn.btQingTargets?.includes(seat)) add('qingnang-target','青囊','本回合来源已对你发动青囊，不能再次选你。',{sourceSeat:g.active})
  if (turn.mobileDuelTarget != null && (active || turn.mobileDuelTarget === seat)) {
    const duration = turn.assaultPhase ? '本出牌阶段' : '本回合'
    const from = active ? '你' : seatLabel(g.active), to = active ? seatLabel(turn.mobileDuelTarget) : '你'
    add('xianzhen-target','陷阵',duration+'，'+from+'对'+to+'用牌无视防具、距离和次数限制。',{tone:active?'positive':'negative',sourceSeat:g.active})
  }
  for (const play of g.resolutionStack ?? []) {
    if (turn.btShield?.[play.id]?.includes(seat) && play.targets.some(t=>t.seat===seat && (t.state==='active'||t.state==='pending')))
      add('fenwei-'+play.id,'奋威','本次'+play.name+'对你无效，结算后解除。',{tone:'positive'})
  }
  const blocked: number[][] = turn.noTarget ?? []
  const cannotTarget = [...new Set(blocked.filter(([from])=>from===seat).map(([,to])=>seatLabel(to)))]
  const protectedFrom = [...new Set(blocked.filter(([,to])=>to===seat).map(([from])=>seatLabel(from)))]
  if (cannotTarget.length) add('juzhan-block','拒战','本回合你不能对'+cannotTarget.join('、')+'使用牌。',{tone:'negative'})
  if (protectedFrom.length) add('juzhan-protect','拒战',protectedFrom.join('、')+'本回合不能对你使用牌。',{tone:'positive'})

  for (const [source,owner] of g.players.entries()) {
    if (!owner.alive) continue
    if (owner.flags.mobileSong?.includes(seat)) add('songci-'+source,'颂词','本局已被'+seatLabel(source)+'选为颂词的目标，其不能再次对你发动颂词。',{sourceSeat:source})
    if (owner.flags.armyTargets?.includes(seat)) add('binglue-'+source,'兵略',seatLabel(source)+'再次对你发动飞军时，不再因此额外摸两张牌。',{sourceSeat:source})
    const due = (owner.flags.zhengPending as {on:number;to:number}[]|undefined)?.filter(entry=>entry.to===seat)
    if (due?.length) {
      const turns = [...new Set(due.map(({on})=>seatLabel(on)))]
      add('zhengu-'+source,'镇骨',turns.join('、')+'的回合结束时，你将手牌摸至或弃至与'+seatLabel(source)+'相同（雷包首印）。',{sourceSeat:source})
    }
    if (source!==seat && p.hp<p.maxHp && hasAura(g,source,'神张辽','止啼') && distance(g,source,seat)<=attackRange(g,source))
      add('zhiti-'+source,'止啼','你已受伤且在来源的攻击范围内，手牌上限减少一点。',{tone:'negative',sourceSeat:source})
  }
  if (f.chained && g.players.some((_,i)=>hasAura(g,i,'神刘备','结营')))
    add('jieying-chain','结营','你已横置，场上有结营生效，手牌上限增加两点。',{tone:'positive'})
  if (seat!==g.active && g.players[g.active].hero==='界高顺' && skill(g,g.active,'禁酒'))
    add('jinjiu','禁酒','界高顺的回合内，你不能使用酒，包括濒死时自救。',{tone:'negative',sourceSeat:g.active})
  if (turn.reviewGifts?.some((gift:{to:number})=>gift.to===seat))
    add('shenshi-gift','审时','本回合结束时，若你仍持有审时交给你的牌，交牌者将手牌补至四张。')

  if (!active) return rows
  if (turn.xiongluanTo != null) add('xiongluan-source','雄乱','本回合对'+seatLabel(turn.xiongluanTo)+'用牌不受距离和次数限制，对方不能使用或打出手牌。',{tone:'positive'})
  if (turn.mobileNoSlash || turn.mobileLongSlash) add('jiangchi','将驰',turn.mobileNoSlash?'本回合不能使用或打出杀。':'本回合可多使用一张杀，杀没有距离限制。',{tone:turn.mobileNoSlash?'negative':'positive'})
  if (turn.mobileOnlySelf) add('zishou','自守','本回合主动使用牌时，不能指定其他角色为目标。',{tone:'negative'})
  if (turn.mobileUseNoSlash) add('xianzhen-failed','陷阵',(turn.assaultPhase?'本出牌阶段':'本回合')+'拼点未赢，不能使用杀。',{tone:'negative'})
  if (turn.assaultKeepSlash) add('xianzhen-hand','陷阵','本回合你的杀不计入手牌上限。',{tone:'positive'})
  if (turn.mobileUnlimitedRange) add('gongqi','弓骑','本回合你的攻击范围无限。',{tone:'positive'})
  if (turn.freeSuits?.length) add('chenglue-suit','成略','本回合使用'+turn.freeSuits.join('、')+'花色的牌没有距离和次数限制。',{tone:'positive'})
  if (turn.btSurrender) add('zhaxiang','诈降','本回合可额外使用杀，红色杀无距离限制且不能用闪响应。',{tone:'positive'})
  if (turn.wanglieStop) add('wanglie','往烈','本回合不能继续主动使用牌。',{tone:'negative'})
  if (turn.mountedFreedom) add('jueyan-range','决堰','本出牌阶段使用牌无距离限制。',{tone:'positive'})
  if (turn.jueyan && turn.moreSlashes > 0) {
    const label = turn.btSurrender || turn.mobileLongSlash ? '额外出杀' : '决堰'
    add('extra-slashes',label,'本回合出杀次数的额外上限合计增加'+turn.moreSlashes+'次。',{tone:'positive',value:'+'+turn.moreSlashes})
  }
  if (turn.jueyan && turn.extraHand > 0) add('jueyan-hand','决堰','本回合手牌上限的额外修正合计为+'+turn.extraHand+'。',{tone:'positive',value:'+'+turn.extraHand})
  if (turn.yongsiLimit) add('yongsi','庸肆','本回合的基础手牌上限改为已损失的体力值。')
  if (turn.dragonMode) add('longnu','龙怒',turn.dragonMode==='fire'?'本回合红色手牌视为火杀，无距离限制。':'本回合锦囊手牌视为雷杀，无次数限制。',{value:turn.dragonMode==='fire'?'火':'雷',tone:'positive'})
  if (turn.poxiEnd) add('poxi','魄袭','出牌阶段结束，本回合手牌上限减少一点。',{tone:'negative'})
  if (turn.granted?.length) add('turn-skills','临时技能','本回合获得'+[...new Set<string>(turn.granted)].join('、')+'。',{tone:'positive'})
  return rows
}

