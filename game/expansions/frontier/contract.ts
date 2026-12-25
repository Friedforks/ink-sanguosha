import type { Entry, Pack } from '../../catalog'
import type { Game, Option, PublicEvent, Task } from '../../types'
import type { SeatStatus } from '../../status-types'

export type FrontierPrint = {
  id: number
  entry: Entry
  pack?: Pack
  /** A reprint can keep a skill name but change its effect. Such names bypass the old implementation. */
  replaces?: string[]
}

export type FrontierUse = {
  from:number; name:string; targets:number[]; ids:number[]; playId?:number
  respondTo?:number; respondPlayId?:number
  ride?:{direction:1|-1;visited:number[]}
  nature?:'fire'|'thunder'; conversion?:string; response?:boolean; respondOnly?:boolean
}

export interface FrontierRules {
  /** Pre-dispatch. Return true only if this handler has consumed or requeued the task. */
  handle?(g:Game, t:Task):boolean
  options?(g:Game, seat:number, options:Option[]):void
  response?(g:Game, req:Task, options:Option[]):void
  blockedResponse?(g:Game,seat:number,name:string,ids:number[]):boolean
  /** Offer a legal target edit before costs/events. Resume the cardCommit with frontierTargets set. */
  changeTargets?(g:Game,t:Task,targets:number[]):boolean
  /** Use the supplied arrays to enqueue tasks before effects and after resolution respectively. */
  use?(g:Game, card:FrontierUse, before:Task[], after:Task[]):void
  /** Movement and public event callbacks may queue tasks, never issue a prompt inline. */
  endPlay?(g:Game,seat:number,steps:Task[]):void
  flip?(g:Game,seat:number,flipped:boolean):void
  equip?(g:Game,seat:number,id:number):void
  exempt?(g:Game,seat:number,id:number):boolean
  handLocked?(g:Game,seat:number,id:number):boolean
  gain?(g:Game, seat:number, ids:number[]):void
  loss?(g:Game, seat:number, id:number, zone:'hand'|'equip'|'judge'):void
  inDiscard?(g:Game,seat:number|undefined,id:number):void
  discarded?(g:Game, seat:number|undefined, id:number):void
  event?(g:Game, e:PublicEvent):void
  shown?(g:Game,seat:number|undefined,ids:number[]):void
  /** Fully modified damage. Resume the supplied frontierHit continuation after a declined defense. */
  defend?(g:Game,t:Task,n:number):boolean
  /** Incoming damage after armor, before HP changes. Zero prevents the hit. */
  beforeHp?(g:Game,t:Task,n:number):number
  /** Check the fallen hero's death skills before they cease to be active. */
  death?(g:Game, seat:number, killer:number|null):void
  /** Release cards only after the hero is dead, including on a game-ending kill. */
  afterDeath?(g:Game, seat:number):void
  /** All numeric adjustments are additive. */
  contestBonus?(g:Game,seat:number,id:number):number
  distance?(g:Game, from:number, to:number, ignored:number[]):number
  inRange?(g:Game,from:number,to:number,ignored:number[]):boolean
  hpLost?(g:Game,t:Task,n:number):void
  range?(g:Game, seat:number, ignored:number[]):number
  limit?(g:Game, seat:number):number
  slashBonus?(g:Game, seat:number, costs:number[]):number
  targetBonus?(g:Game, from:number, name:string, costs:number[]):number
  freeUse?(g:Game,seat:number,name:string,costs:number[]):boolean
  freeSlash?(g:Game, from:number, costs:number[]):boolean
  drawBonus?(g:Game, seat:number):number
  /** Prohibition wins over range extensions. */
  prohibit?(g:Game, from:number, to:number, name:string, costs:number[]):boolean
  freeRange?(g:Game, from:number, to:number, name:string, costs:number[]):boolean
  blocked?(g:Game, seat:number, name:string, costs:number[]):boolean
  status?(g:Game, seat:number, privateView:boolean, add:(status:SeatStatus)=>void):void
}
