import { attackRange, inAttackRange } from './cards'
import { jiaoziActive } from './expansions/mobile-assault'
import { describeCard } from './match-memory'
import { baobianSkills, skill } from './shared'
import type { SeatStatus } from './status-types'
import type { Game } from './types'

export const spentSkillFlags: Record<string,string> = {
  辉逝:'huishiSpent', 神霈:'shenpeiSpent',
  焚城:'fencheng', 涅槃:'nirvanaUsed', 乱武:'chaosUsed', 业炎:'infernoUsed', 雄乱:'xiong', 绽火:'blazeUsed',
  雄异:'kingdomXiongyi', 解烦:'mobileAidUsed', 伏枥:'mobileStall', 奋威:'btFenwei', 兴衰:'fameXingshuaiUsed',
}
export const awakenedSkillFlags: Record<string,string> = {
  天翊:'tianyiAwake',返乡:'fanxiang',
  举义:'juyi', 逢亮:'fengliang', 单骑:'danqi',
  凿险:'凿险', 魂姿:'魂姿', 若愚:'若愚', 志继:'志继', 拜印:'拜印', 鸿举:'hongju', 破势:'poshi',
  自立:'mobileAwake', 勤学:'bt勤学', 潜心:'bt潜心', 成章:'jieChengzhang',
}

const seatLabel = (seat:number) => (seat + 1) + '号席'
const spentSkills = Object.entries(spentSkillFlags)
const awakenedSkills = Object.entries(awakenedSkillFlags)
const privateZones = [
  ['mobileFeng','锋','准备阶段移去所有锋，每张让你摸两张牌且本回合多用一张杀。'],
  ['mobileBooks','书','每张书使手牌上限增加一，摸牌阶段结束时可用通博交换。'],
  ['mobileGrain','粮','仍有粮时不能使用杀，但可按要求打出杀。任一角色结束阶段开始时，可移去一张粮令手牌少于体力的该角色摸两张。'],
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
  if(f.inkRival!=null)add('inkRival','血契','宿敌是'+seatLabel(f.inkRival)+'。双方每回合首次直接伤害加一，至你下回合开始。',{sourceSeat:f.inkRival})
  if(f.inkString!=null)add('inkString','迷弦','可改变'+seatLabel(f.inkString)+'下一张单目标杀的目标，至你下回合开始。',{sourceSeat:f.inkString})
  if(f.inkEcho?.length)add('inkEcho','照影','可用闪转化为'+f.inkEcho.join('、')+'。',{value:f.inkEcho.length})
  if(active&&turn.inkOrder&&g.phase==='出牌阶段')add('inkOrder','江令',canSeePrivate?'暗令为'+turn.inkOrder+'。':'暗令待揭晓。')
  for(const [source,owner] of g.players.entries()){
    if(owner.flags.inkRival===seat)add('inkRival-'+source,'宿敌','与'+seatLabel(source)+'互为宿敌，至其下回合开始。',{sourceSeat:source,tone:'negative'})
    if(owner.flags.inkString===seat)add('inkString-'+source,'迷弦','下一张单目标杀可被'+seatLabel(source)+'改换目标，至其下回合开始。',{sourceSeat:source,tone:'negative'})
  }
  if(p.heroId==='mobile:identity:571'){
    add('mouFire','火计',f.mouFate==='success'?'使命成功，观星、空城已生效。':f.mouFate==='failed'?'使命失败，保留火计和看破。':'向他人造成的火焰伤害，达到'+g.players.length+'点后于准备阶段完成使命。',{value:f.mouDamage??0})
    if(canSeePrivate&&f.mouFate!=='success')add('kanpo','看破','当前记录为'+(f.kanpo?.join('、')||'无')+'，全局剩余记录次数。',{value:4-(f.kanpoUsed??0)})
  }
  if(p.heroId==='mobile:identity:615')add('zhongao','忠傲',f.shiFate==='success'?'使命成功，狂骨可背水。':f.shiFate==='failed'?'失去壮誓，获得困奋。':'击杀角色可升级狂骨，进入濒死或放弃壮誓则失败。')
  if(active&&turn.zhuangshi&&g.phase==='出牌阶段'){
    const z=turn.zhuangshi
    add('zhuangshi','壮誓','无距离且不可响应剩余'+Math.max(0,z.cards-z.used)+'张，不计次数剩余'+Math.max(0,z.hp-z.used)+'张。')
  }
  if(p.heroId==='mobile:identity:643')add('shiCharge','蓄力','失去非伤害牌时蓄力。满蓄力时，下个回合开始摸一张并增加上限。',{value:(f.shiCharge??0)+'/'+(f.shiCap??0)})
  if(f.huitianUsed)add('huitian','回天','下轮开始时死亡。')
  if(f.shenpeiCount&&!f.shenpeiSpent)add('shenpei','神霈','本局进入濒死的次数。',{value:f.shenpeiCount})
  if(f.xianfu!=null)add('xianfu','先辅','跟随'+seatLabel(f.xianfu)+'受到伤害或回复体力。',{sourceSeat:f.xianfu})
  if(f.zuoxingFrom!=null)add('zuoxing','佐幸','由'+seatLabel(f.zuoxingFrom)+'授予。消耗其体力上限视为使用普通锦囊。',{sourceSeat:f.zuoxingFrom})
  if(f.lingrenGrant)add('lingren','凌人','获得奸雄与行殇，至下回合开始。')
  if(f.huishiReady&&!f[awakenedSkillFlags[f.huishiReady]])add('huishiReady','辉逝',f.huishiReady+'已满足觉醒条件，到相应时机发动。')
  if(f.liangzhuTargets?.length&&!f.fanxiang)add('liangzhu','良助','曾因良助摸两张的角色为'+f.liangzhuTargets.map(seatLabel).join('、')+'。')
  if(f.mobileKuangbi?.length)add('mobileKuangbi','匡弼','下回合开始时收下暂存牌，提供牌的角色摸等量牌。',{value:f.mobileKuangbi.length,sourceSeat:f.kuangbiSources?.[0]?.from})
  if(active&&turn.tuifengBonus)add('tuifengBonus','推锋','本回合额外可用杀的次数。',{value:turn.tuifengBonus})
  if(active&&turn.duanfaCount&&g.phase==='出牌阶段')add('duanfaCount','断发','本阶段已通过断发弃置的牌数，最多为体力上限。',{value:turn.duanfaCount})
  if(f.ranshang)add('ranshang','燃','每到结束阶段，燃殇令你失去等量体力。',{tone:'negative',value:f.ranshang})
  if(active && turn.lihunTarget!=null)add('lihun','离魂','出牌阶段结束时，按'+seatLabel(turn.lihunTarget)+'当时的体力交还牌。',{sourceSeat:turn.lihunTarget})
  if(canSeePrivate && f.fumanCards)for(const id of p.hand){
    const source=f.fumanCards[id]
    if(source!=null)add('fuman-'+id,'抚蛮','使用'+describeCard(g,id)+'时，'+seatLabel(source)+'摸一张牌。',{sourceSeat:source})
  }
  if(turn.zhiyiBasics?.[seat]?.length && skill(g,seat,'执义'))add('zhiyi','执义','本回合使用或打出的基本牌种类。',{value:turn.zhiyiBasics[seat].join('、')})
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
  if(active&&skill(g,seat,'奔袭'))add('benxi','奔袭','本回合已使用'+(turn.benxi??0)+'张牌，距离减'+(turn.benxi??0)+'。到所有其他人距离均为一时，可额外选择一个杀的目标并无视防具。',{value:turn.benxi??0})
  if(turn.qiluan?.[seat])add('qiluan','戚乱','本回合结束时，可按击杀人数每人摸三张牌。',{value:turn.qiluan[seat]})
  if(p.judge.length&&skill(g,seat,'立牧'))add('limu','立牧','向攻击范围内其他角色用牌不受距离和次数限制。')
  if(turn.jilei?.[seat])add('jilei','鸡肋','本回合无法使用、打出或弃置指定类别的手牌。',{value:turn.jilei[seat].join('、'),sourceSeat:turn.jileiSource?.[seat]})
  if(turn.shibei?.[seat])add('shibei','矢北','本回合再次受到伤害后失去一点体力。')
  if(active&&g.phase==='出牌阶段'&&turn.jianying)add('jianying','渐营','与上一张牌的花色或点数相同可摸一张。',{value:turn.jianying.suit+' '+turn.jianying.rank})
  if(active&&turn.dingpinTypes?.length)add('dingpin','定品','本回合不能再以这些类别的牌发动。',{value:turn.dingpinTypes.join('、')})
  if(turn.dingpinBlocked?.includes(seat))add('dingpin-blocked','定品','本回合不能再成为定品的目标。',{sourceSeat:g.active})
  if(active&&turn.yingyuan?.length)add('yingyuan','应援','本回合已经赠出的牌名。',{value:turn.yingyuan.join('、')})
  const pendingZishu=turn.zishuCards?.[seat]?.filter((id:number)=>p.hand.includes(id)).length
  if(pendingZishu)add('zishu','自书','本回合结束时，仍在手中的回合外所得牌将进入弃牌堆。',{value:pendingZishu})
  if (jiaoziActive(g,seat)) add('jiaozi','骄恣','手牌数为全场唯一最多，造成和受到的伤害各增加一点。',{value:'+1'})
  if (active && g.phase==='出牌阶段' && turn.fengpoFirst && skill(g,seat,'凤魄'))
    add('fengpo','凤魄','本阶段已经使用过杀或决斗。',{value:'已过时机'})
  for(const play of g.resolutionStack??[]){
    if(turn.fuqi?.[play.id]?.includes(seat)&&play.source!=null)
      add('fuqi-'+play.id,'伏骑','不能使用或打出牌响应'+seatLabel(play.source)+'的'+play.name+'。',{sourceSeat:play.source,tone:'negative'})
    if(turn.moukui?.[play.id]&&Object.values(turn.moukui[play.id]).includes(seat)&&play.source!=null)
      add('moukui-'+play.id,'谋溃','若使用闪抵消此杀，须弃置'+seatLabel(play.source)+'的一张手牌或装备。',{sourceSeat:play.source})
  }
  if (f.kannanBonus) {
    const sources=[...new Set<number>(f.kannanSources??[])]
    add('kannan','戡难','下一张使用的杀伤害基数增加'+f.kannanBonus+'，跨回合保留，使用时消耗。来自'+sources.map(seatLabel).join('、')+'。',
      {tone:'positive',value:'+'+f.kannanBonus,sourceSeat:sources[0]})
  }
  if (active && g.phase==='出牌阶段' && turn.kannanTargets?.length && skill(g,seat,'戡难'))
    add('kannan-used','戡难拼点','本阶段已挑战'+turn.kannanTargets.map(seatLabel).join('、')+'。'+(turn.mobileUsed?.戡难?'已经获胜，本阶段不能再发动。':'次数上限随当前体力变化。'),
      {value:turn.kannanTargets.length+'/'+p.hp})
  if (active && turn.hengjiang) {
    for(const [source,count] of Object.entries<number>(turn.hengjiang))
      add('hengjiang-'+source,'横江','本回合手牌上限减少'+count+'。若未在弃牌阶段弃牌，回合结束时'+seatLabel(Number(source))+'摸'+count+'张牌。',{tone:'negative',sourceSeat:Number(source),value:'-'+count})
  }
  if (active && turn.longyinRefunds)
    add('longyin','龙吟','本回合已有'+Object.keys(turn.longyinRefunds).length+'张杀未占用使用次数。',{tone:'positive',value:Object.keys(turn.longyinRefunds).length})
  if (skill(g,seat,'勤政')) {
    const count=f.qinzhengCount??0
    add('qinzheng','勤政','累计使用或打出'+count+'张牌。距获得杀或闪还需'+(3-count%3)+'张，桃或酒还需'+(5-count%5)+'张，无中生有或决斗还需'+(8-count%8)+'张。',{value:count})
  }
  if (skill(g,seat,'蒺藜')) {
    const count=turn.jiliCounts?.[seat]??0, range=attackRange(g,seat)
    add('jili','蒺藜','本回合已使用或打出'+count+'张牌。当前攻击范围为'+range+'，换装后按新范围计算。',{value:count})
  }
  if (skill(g,seat,'豹变')) {
    const granted=baobianSkills(p.hp)
    add('baobian','豹变',granted.length?'随体力获得'+granted.join('、')+'。体力变化时重新计算。':'体力降至三点开始获得技能。',{value:granted.length})
  }
  if (active && turn.fameJigong != null) add('jigong','急攻','本回合手牌上限为发动急攻的出牌阶段造成的伤害点数。',{value:turn.fameJigong})
  if (active && turn.fameZhanjueLocked) add('zhanjue','战绝','本回合战绝失效，下回合恢复。',{tone:'negative',value:'已失效'})
  if (turn.fameBasics?.[seat]?.length && skill(g,seat,'活墨'))
    add('huomo','活墨','本回合已使用的基本牌有'+turn.fameBasics[seat].join('、')+'，不能再以活墨使用。',{value:turn.fameBasics[seat].length})
  if (f.fameXingxue) add('xingxue','兴学','已失去宴诛，兴学至多可选择等于体力上限的人数。',{value:'二级'})
  if (p.hp===1 && skill(g,seat,'矢志')) add('shizhi','矢志','体力为一，所有手牌中的闪只能作杀。',{tone:'negative'})
  if (f.fameMingjian || active && turn.fameMingjian) {
    const mingjian = (pending:boolean, sources:(number|undefined)[]) => {
      const known = sources.filter((source):source is number => source!==undefined).map(seatLabel)
      const message = (pending?'下回合':'本回合')+'手牌上限和出杀次数各增加'+sources.length+'。'+(known.length?'来自'+known.join('、')+'。':'')
      add(pending?'mingjian-pending':'mingjian-active','明鉴',message,{tone:'positive',sourceSeat:sources[0],value:(pending?'待生效':'')+'+'+sources.length})
    }
    if (f.fameMingjian) mingjian(true,f.fameMingjianGrants??[f.fameMingjianFrom])
    if (active && turn.fameMingjian) mingjian(false,turn.fameMingjian.grants??[turn.fameMingjian.from])
  }
  if (active && g.phase === '出牌阶段' && turn.fameYanyuActive && turn.fameYanyuReforged && skill(g,seat,'燕语'))
    add('yanyu','燕语','本阶段已重铸的杀。至少两张时，阶段结束可让一名男性角色摸两张牌。',{value:turn.fameYanyuReforged})

  if (f.silenced) add('duanchang','断肠','本局失去全部武将技能。',{tone:'negative'})
  if (f.lostSkills?.length) add('lost-skills','已失去技能','本局已失去'+f.lostSkills.join('、')+'。',{tone:'negative'})
  if (f.stolenSilence?.length) add('duorui','夺锐','直到你的下个回合结束，这些技能失效：'+f.stolenSilence.join('、')+'。',{tone:'negative'})
  if(active&&turn.duwuDisabled)add('duwu','黩武','本回合不能再次发动。',{tone:'negative'})
  if(f.zhoufu)add('zhoufu','咒','下次判定使用此牌，使用同花色的牌触发影兵。'+(canSeePrivate?describeCard(g,f.zhoufu.card):''),{value:f.zhoufu.count+'/2',sourceSeat:f.zhoufu.from})
  if(turn.curseRemoved?.[seat]!=null)add('curse-removed','咒已移除','回合结束时将失去一点体力。',{sourceSeat:turn.curseRemoved[seat],tone:'negative'})
  if(f.shefu&&Object.keys(f.shefu).length)add('shefu','伏兵',canSeePrivate?Object.keys(f.shefu).map(name=>name+' · '+describeCard(g,f.shefu[name])).join('，'):'记录的牌名及扣牌仅自己可见。',{value:Object.keys(f.shefu).length})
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
    if (source!==seat && p.hp<p.maxHp && hasAura(g,source,'神张辽','止啼') && inAttackRange(g,source,seat))
      add('zhiti-'+source,'止啼','你已受伤且在来源的攻击范围内，手牌上限减少一点。',{tone:'negative',sourceSeat:source})
  }
  if (f.chained && g.players.some((_,i)=>hasAura(g,i,'神刘备','结营')))
    add('jieying-chain','结营','你已横置，场上有结营生效，手牌上限增加两点。',{tone:'positive'})
  if (seat!==g.active && g.players[g.active].hero==='界高顺' && skill(g,g.active,'禁酒'))
    add('jinjiu','禁酒','界高顺的回合内，你不能使用酒，包括濒死时自救。',{tone:'negative',sourceSeat:g.active})
  if (turn.reviewGifts?.some((gift:{to:number})=>gift.to===seat))
    add('shenshi-gift','审时','本回合结束时，若你仍持有审时交给你的牌，交牌者将手牌补至四张。')

  if (!active) return rows
  if (turn.jieJiuchiSafe) add('jie-jiuchi','酒池','本回合免于崩坏。',{tone:'positive'})
  if (turn.jieZongshiUnlimited) add('jie-zongshi','宗室','本回合使用杀没有次数上限。',{tone:'positive'})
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

