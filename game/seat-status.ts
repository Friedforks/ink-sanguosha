import { frontier } from "./expansions/frontier"
import { describeCard } from './match-memory'
import { identityHeroStatuses } from './hero-statuses'
import { kingdomAndRuleStatuses } from './kingdom-statuses'
import { skill, skillSourceId } from './shared'
import type { SeatStatus } from './status-types'
import type { Game } from './types'

const counters = [
  ['rage', '暴怒', '可消耗暴怒发动无前、神愤，或支付无谋的代价。'],
  ['army', '军略', '军略数量决定摧克可以选择的效果，也用于绽火。'],
  ['nightmare', '梦魇', '神关羽阵亡时会比较其他角色的梦魇数，最多者可能成为武魂的判定目标。'],
  ['oranges', '橘', '怀橘生效时，摸牌阶段多摸一张。受到伤害时移去一枚橘，防止此次伤害。'],
  ['endurance', '忍', '准备阶段至少四枚忍可触发拜印。取得极略后，可消耗忍发动技能。'],
] as const

const conversions = [
  ['拒战', '成为他人的杀的目标时可与其各摸一张，并限制其再对你用牌。', '用杀指定目标时可获得其一张牌，随后本回合不能再对其用牌。'],
  ['成略', '可摸一张、弃两张。', '可摸两张、弃一张。'],
  ['贞良', '可弃与「任」同色的牌，对攻击范围内一人造成伤害。', '回合外使用或打出与「任」同类别的牌后，可令一人摸牌。'],
  ['审时', '可交一张牌给手牌最多的其他角色，并对其造成伤害。', '受到其他角色伤害后，可看其手牌并交给其一张牌。'],
] as const

export function seatStatus(g: Game, seat: number, canSeePrivate: boolean) {
  const p = g.players[seat], f = p.flags
  const statuses: SeatStatus[] = []
  const skillState: string[] = []
  const add = (effect: SeatStatus, legacy?: string) => {
    statuses.push(effect)
    skillState.push(legacy ?? (effect.value === undefined ? effect.label : effect.label + ' · ' + effect.value))
  }
  if (g.phase === '选将') return { statuses, skillState }

  function weather(id: string, label: string, sources: number[] | undefined, effect: string, tone: SeatStatus['tone']) {
    if (!sources?.length) return
    const unique = [...new Set(sources)]
    const from = unique.length > 1 ? '来源为' + unique.map(i => (i + 1) + '号席').join('、') + '。' : ''
    add({ id, label, tone, detail: from + effect + '各来源的效果在其下回合开始或阵亡时解除。',
      ...(unique.length === 1 ? {sourceSeat: unique[0]} : {}), ...(sources.length > 1 ? {value: sources.length} : {}) }, label)
  }
  function cardZone(id: string, label: string, cards: number[] | undefined, displayFaces: boolean, effect: string) {
    if (!cards?.length) return
    const visible = displayFaces ? cards.map(id => describeCard(g, id)).join('、') : ''
    const count = cards.length + ' 张'
    add({ id, label, value: cards.length, detail: effect + (visible ? '牌面为' + visible + '。' : '') }, label + ' · ' + (visible || count))
  }

  if (f.flipped) add({id:'flipped', label:'翻面', tone:'negative', detail:'武将牌背面朝上。若到下回合开始时仍是背面，将翻回正面并跳过该回合。'}, '武将牌背面朝上')
  if (f.chained) add({id:'chained', label:'连环', detail:'角色已横置。受到属性伤害时可能向其他横置角色传导。'})
  weather('fog', '大雾', f.fogFrom, '防止受到的非雷电伤害。', 'positive')
  weather('gale', '狂风', f.galeFrom, '每层令受到的火焰伤害增加一点。', 'negative')
  if (f.noJudge) add({id:'no-judge', label:'判定区废除', tone:'negative', detail:'不能再向此角色的判定区放置延时锦囊。'}, '判定区已废除')
  if (f.closedSlots?.length) add({id:'closed-slots', label:'装备栏废除', value:f.closedSlots.length, tone:'negative', detail:'无法装备以下栏位的牌：' + f.closedSlots.join('、') + '。'}, '已废除装备栏 · ' + f.closedSlots.join('、'))
  if (f.campOwner != null) add({id:'camp', label:'营', sourceSeat:f.campOwner,
    detail:'摸牌阶段多摸一张，出牌阶段可多使用一张杀，手牌上限加一。' + (f.campOwner === seat ? '结束阶段可移交此标记。' : '此角色回合结束时，劫营发动者可收走其全部手牌并收回标记。')}, '持有营标记')
  for (const [id, label, detail] of counters) {
    const value = f[id]
    if (typeof value === 'number' && value > 0) add({id,label,detail,value,tone:id === 'nightmare' ? 'negative' : 'positive'})
  }
  cardZone('fields', '田', f.fields, true, '屯田令此角色计算至他人的距离减去田数。')
  if (f.ren != null) {
    // Retain the way the card was put down even after losing the skill. Old
    // snapshots without a visibility marker can still use the printed source.
    const hidden = f.renFaceDown ?? (skillSourceId(g,seat,'明任') === 'mobile:identity:569')
    cardZone(hidden ? 'north-ren' : 'ren', '任', [f.ren], !hidden || canSeePrivate,
      '贞良以此牌的颜色或类别为准，结束阶段可用明任替换。')
  }
  cardZone('stars', '星', f.stars, canSeePrivate, f.mouFate==='success'?'星可直接使用或打出，准备阶段更替，数量影响空城判定。':'七星可与手牌等量交换，也可消耗星发动大雾或狂风。')
  cardZone('rong', '荣', f.rong, canSeePrivate, '征荣置于武将牌上的牌，可用于鸿举和清侧。')
  cardZone('kong', '箜声', f.kong, canSeePrivate, '结束阶段使用其中的装备牌并取回其余牌。')
  cardZone('reserve', '清俭', f.btReserve, canSeePrivate, '这些牌暂置于武将牌上，本回合结束时分配给其他角色。')
  cardZone('hidden-hand', '谦逊', f.btHidden, canSeePrivate, '手牌暂置于武将牌上，本回合结束时收回。')
  cardZone('army-held', '破军扣牌', f.mobileArmy, false, '这些牌暂时移出手牌区或装备区，本回合结束时归还。')
  if (!p.kingdom && p.hero === '界曹植') {
    const stats = g.stats?.seats[seat]
    const damage = (stats?.dealt ?? 0) + (stats?.taken ?? 0)
    add({id:'chengzhang', label:'成章', value:f.jieChengzhang ? '已觉醒' : damage + ' / 7',
      detail:f.jieChengzhang ? '酒诗已升级，每次翻面时随机获得牌堆中的一张锦囊。' : '累计造成或受到至少七点伤害后，在准备阶段觉醒。'},
    f.jieChengzhang ? '成章已觉醒 · 酒诗已升级' : '成章 · 累计伤害 ' + damage + ' / 7')
  }
  if (f.btSubstitute) add({id:'substitute',label:'替身',tone:'positive',detail:'到此角色下回合开始前，可以获得以其为目标、未对其造成伤害的杀。'}, '替身 · 未造成伤害的杀可收回')
  if (f.btNaked) add({id:'bt-naked',label:'裸衣',tone:'positive',detail:'到此角色下回合开始前，作为伤害来源使用杀或决斗造成的伤害增加一点。'}, '裸衣 · 杀与决斗伤害增加')
  const oathSource = g.turn.btOath?.[seat]
  if (oathSource !== undefined) add({id:'oath',label:'义绝',sourceSeat:oathSource,tone:'negative',detail:'本回合不能使用或打出手牌，非锁定技失效。来源角色对其使用的红桃杀伤害增加一点。'}, '义绝 · 本回合禁用手牌')
  if (g.turn.btSilenced?.[seat] && oathSource === undefined) add({id:'bt-silenced',label:'铁骑',tone:'negative',detail:'本回合非锁定技失效。'}, '本回合非锁定技失效')
  if (f.avatars?.length) {
    const faces = canSeePrivate ? f.avatars.join('、') : ''
    add({id:'avatars',label:'化身',value:f.avatars.length,detail:'可在回合开始或结束时更换化身。' + (faces ? '可选武将为' + faces + '。' : '')}, '化身 · ' + (faces || f.avatars.length + ' 张'))
    if (f.avatarHero && f.avatarSkill) add({id:'active-avatar',label:'当前化身',value:f.avatarHero,detail:'当前获得技能「' + f.avatarSkill + '」。'}, '当前化身 · ' + f.avatarHero + '／' + f.avatarSkill)
  }
  for (const [name, yang, yin] of conversions) {
    if (!p.kingdom && (f[name] !== undefined || skill(g,seat,name))) {
      add({id:'conversion-' + name,label:name,value:f[name] ? '阴' : '阳',detail:(f[name] ? yin : yang) + '发动后转换为另一面。'})
    }
  }
  for(const rule of frontier(g,'status'))rule.status?.(g,seat,canSeePrivate,add)
  for (const extra of [...kingdomAndRuleStatuses(g,seat,canSeePrivate), ...identityHeroStatuses(g,seat,canSeePrivate)]) add(extra)
  return { statuses, skillState }
}
