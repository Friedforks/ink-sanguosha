import type { view } from '../game/engine'
import { kingdomHero } from '../game/kingdoms-catalog'
import type { MemoryRow } from '../game/match-memory'
import { acquiredSkillText, seatHero } from '../game/seat-skills'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { surveyedGeneral } from './kingdom-perspective'

type BoardPlayer = ReturnType<typeof view>['players'][number]
type Slot = 'head' | 'deputy'
type KnownGeneral = {name: string; slot?: Slot; public: boolean}
type ModelSkill = {name: string; description: string; source?: string; status?: string}
const slots = ['head','deputy'] as const

// Seats retain public declarations after Qingcheng conceals a general again.
// Private looks belong exclusively to the viewer. Never fill in missing names
// from the server's secret pair, even if a survey record predates slot tracking.
function knownGenerals(g: Game, viewer: number | null, timeline: readonly MemoryRow[]) {
  const known = new Map<number,Map<string,KnownGeneral>>()
  const record = (seat:number, general:KnownGeneral) => {
    let pair=known.get(seat)
    if (!pair) known.set(seat,pair=new Map())
    const key=general.slot ?? general.name
    if (!pair.get(key)?.public) pair.set(key,general)
  }
  for (const row of timeline) {
    if (row[0] === -1 && row[1] === 'event') {
      const event = row[2]
      if (event.type !== 'skill' || event.from === undefined) continue
      const show = /^明置(主|副)将 · (.+)$/u.exec(event.label)
      if (show) record(event.from,{slot:show[1]==='主'?'head':'deputy', name:show[2],public:true})
    } else {
      const seen=surveyedGeneral(g,viewer,row)
      if (seen) record(seen.seat,{name:seen.general.name,slot:seen.slot,public:false})
    }
  }
  return known
}

const spent: Record<string,string> = {
  涅槃:'nirvanaUsed', 乱武:'chaosUsed', 业炎:'infernoUsed', 雄乱:'xiong', 绽火:'blazeUsed',
  雄异:'kingdomXiongyi', 解烦:'mobileAidUsed', 伏枥:'mobileStall',
}
const awakened: Record<string,string> = {
  凿险:'凿险', 魂姿:'魂姿', 若愚:'若愚', 志继:'志继', 拜印:'拜印', 鸿举:'hongju', 破势:'poshi',
  自立:'mobileAwake', 勤学:'bt勤学', 潜心:'bt潜心', 成章:'jieChengzhang',
}

function skillStatus(g: Game, p: BoardPlayer, ability: ModelSkill, slot?: Slot, concealed?: string) {
  const {name} = ability
  const flags = g.players[p.seat].flags
  if (!p.alive) return '已阵亡'
  if (p.silenced || p.disabledSkills?.includes(name) || slot && flags.kgDisabledSlots?.includes(slot)) return '已失效'
  if (flags[spent[name]]) return '已使用'
  if (flags[awakened[name]]) return '已觉醒'
  if (concealed) return concealed
  if (!skill(g,p.seat,name)) return ability.description.includes('主公技') && p.role !== '主公' ? '非主公' : '已失效'
}

/** One seat-indexed copy of each general's visible skill text for a model decision or public chat. */
export function modelSkillRoster(g: Game, players: BoardPlayer[], viewer: number | null, timeline: readonly MemoryRow[] = []): ModelSkill[][] {
  const known = g.mode === 'kingdoms' ? knownGenerals(g,viewer,timeline) : undefined
  return players.map(p => {
    const skills: ModelSkill[] = []
    const add = (ability: ModelSkill, source?: string, slot?: Slot, concealed?: string) => {
      const status = skillStatus(g,p,ability,slot,concealed)
      skills.push({...ability,...(source?{source}:{}),...(status?{status}:{})})
    }
    if (p.kingdom) {
      const remembered = known?.get(p.seat)
      const identified = new Set<string>()
      for (const slot of slots) {
        const seen = remembered?.get(slot)
        const name = p.kingdom[slot] ?? seen?.name
        const general = name && kingdomHero(name)
        if (!general) continue
        identified.add(general.name)
        const shown = slot === 'head' ? p.kingdom.headShown : p.kingdom.deputyShown
        const concealed = !shown && (p.kingdom[slot] || seen?.public ? '需明置' : '私看·需明置')
        for (const ability of general.skills) add(ability,slot==='head'?'主将':'副将',slot,concealed || undefined)
      }
      for (const seen of remembered?.values() ?? []) {
        if (seen.slot || identified.has(seen.name)) continue
        for (const ability of kingdomHero(seen.name)?.skills ?? [])
          add(ability,'私看武将（部位未记录）',undefined,'私看·需明置')
      }
    } else {
      for (const ability of seatHero({...p,extraSkills:undefined})?.skills ?? []) add(ability)
    }
    for (const name of p.extraSkills ?? []) {
      const temporary = g.active === p.seat && g.turn.granted?.includes(name)
      add(acquiredSkillText(name,p.godZhaoyunEdition),temporary?'本回合获得':'获得')
    }
    return skills
  })
}
