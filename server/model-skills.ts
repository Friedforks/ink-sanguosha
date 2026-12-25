import type { view } from '../game/engine'
import { awakenedSkillFlags, spentSkillFlags } from '../game/hero-statuses'
import { kingdomSkillAt } from '../game/kingdoms'
import { kingdomHero } from '../game/kingdoms-catalog'
import type { MemoryRow } from '../game/match-memory'
import { acquiredSkillText, seatHero } from '../game/seat-skills'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { knownGenerals } from './kingdom-perspective'

type BoardPlayer = ReturnType<typeof view>['players'][number]
type Slot = 'head' | 'deputy'
type ModelSkill = {name: string; description: string; source?: string; status?: string}
const slots = ['head','deputy'] as const

function skillStatus(g: Game, p: BoardPlayer, ability: ModelSkill, slot?: Slot, concealed?: string) {
  const {name} = ability
  const flags = g.players[p.seat].flags
  if (!p.alive) return '已阵亡'
  if (p.silenced || p.disabledSkills?.includes(name) || slot && flags.kgDisabledSlots?.includes(slot)) return '已失效'
  if (flags[spentSkillFlags[name]]) return '已使用'
  if (flags[awakenedSkillFlags[name]]) return '已觉醒'
  if (concealed) return concealed
  if (!skill(g,p.seat,name,true)) return ability.description.includes('主公技') && p.role !== '主公' ? '非主公' : '已失效'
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
        if (g.players[p.seat].flags.kgRemovedSlots?.includes(slot)) continue
        const seen = remembered?.get(slot)
        const name = p.kingdom[slot] ?? seen?.name
        const general = name && kingdomHero(name,g.edition)
        if (!general) continue
        identified.add(general.name)
        const shown = slot === 'head' ? p.kingdom.headShown : p.kingdom.deputyShown
        const concealed = !shown && (p.kingdom[slot] || seen?.public ? '需明置' : '私看·需明置')
        for (const ability of general.skills) if (kingdomSkillAt(ability,slot)) add(ability,slot==='head'?'主将':'副将',slot,concealed || undefined)
      }
      for (const seen of remembered?.values() ?? []) {
        if (seen.slot || identified.has(seen.name)) continue
        for (const ability of kingdomHero(seen.name,g.edition)?.skills ?? [])
          if(kingdomSkillAt(ability))add(ability,'私看武将（部位未记录）',undefined,'私看·需明置')
      }
    } else {
      for (const ability of seatHero({...p,extraSkills:undefined})?.skills ?? []) add(ability)
    }
    for (const name of p.extraSkills ?? []) {
      const temporary = g.active === p.seat && g.turn.granted?.includes(name)
      add(acquiredSkillText(name,p.godZhaoyunEdition,p.extraSkillSources?.[name]),temporary?'本回合获得':'获得')
    }
    return skills
  })
}
