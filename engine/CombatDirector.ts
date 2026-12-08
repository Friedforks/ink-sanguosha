import type { PublicReveal } from '../game/reveals'
import type { TableFrame } from '../app/game-ui/table-motion'
import { combatCommands, physicalCosts } from '../app/game-ui/hooks/combat-commands'
import type { PixiEngineHost } from './PixiEngineHost'
import { CombatVfxSystem } from './systems/CombatVfxSystem'
import { CardFlightSystem } from './systems/CardFlightSystem'
import { SkillCutInSystem } from './systems/SkillCutInSystem'

export type PublicActor = {name:string; faction:string; portrait?:string}
export type DirectorBeat = {
  frame:TableFrame|null; scope:string; actor?:PublicActor; quick?:boolean; reveals?:readonly PublicReveal[]
}

export class CombatDirector {
  private combat:CombatVfxSystem
  private cards:CardFlightSystem
  private skills:SkillCutInSystem
  private previous=''
  constructor(private host:PixiEngineHost) {
    this.combat=new CombatVfxSystem(host)
    this.cards=new CardFlightSystem(host)
    this.skills=new SkillCutInSystem(host)
  }
  commit({frame,scope,actor,quick,reveals}:DirectorBeat) {
    const token=scope+'/'+(frame?.seq ?? 'idle')
    if (this.previous===token) return
    this.previous=token
    this.clear()
    const stage=this.host.bridge.stage
    if (!frame || document.hidden || stage.dataset.pixiState!=='ready') return
    const cmd=combatCommands(frame)
    if (cmd.flight) this.cards.play(frame,physicalCosts(frame,reveals ?? []))
    if (cmd.combatVfx) this.combat.play(frame)
    if (cmd.cutIn) this.skills.play(frame,actor,quick)
    if (cmd.flight || cmd.cutIn || cmd.combatVfx) {
      stage.dataset.vfxActive=String(frame.seq)
      if (cmd.cue) stage.dataset.brushCue=cmd.cue
      if (cmd.cutIn) stage.dataset.cutIn=frame.label
    }
  }
  private clear() {
    this.combat.clear()
    this.cards.clear()
    this.skills.clear()
    const data=this.host.bridge.stage.dataset
    delete data.vfxActive
    delete data.brushCue
    delete data.cutIn
  }
  destroy() {
    this.clear()
    this.combat.destroy()
    this.cards.destroy()
    this.skills.destroy()
  }
}

