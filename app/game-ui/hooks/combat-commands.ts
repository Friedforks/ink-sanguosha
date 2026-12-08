import type { PublicReveal } from '../../../game/reveals'
import type { TableFrame } from '../table-motion'
import { routesFor } from '../event-routes'

const blades: Record<string,string | undefined> = { 杀:'slash', 火杀:'fire', 雷杀:'thunder' }
const groups: Record<string,string | undefined> = { 南蛮入侵:'invasion', 万箭齐发:'arrows' }

/** Resolution is authoritative. A card declaration alone never implies a hit. */
export function brushCue(e:TableFrame) {
  if (e.type==='card') {
    if (e.stage==='counter' || e.label.startsWith('无懈可击')) return 'counter'
    if (e.label==='闪') return 'dodge'
    if (e.stage==='response' && blades[e.label]) return 'parry'
    return blades[e.label] ?? groups[e.label]
  }
  if (e.type==='status' && e.stage==='target' && groups[e.label]) return groups[e.label]+'-target'
  if (e.type==='damage') return 'impact-'+(e.nature ?? 'slash')
  if (e.type==='heal') return 'recover'
  if (e.type==='draw' || e.type==='dying' || e.type==='death') return e.type
}

export function combatCommands(frame:TableFrame) {
  const cue=brushCue(frame)
  return {
    cue, combatVfx:!!cue, flight:routesFor(frame).length>0, cutIn:frame.type==='skill',
    seatHit:frame.type==='damage' ? frame.to : undefined,
    chainPulse:frame.type==='damage' && frame.nature && frame.chainOrigin!=null && frame.to!=null
      ? [frame.chainOrigin,frame.to] as const : undefined,
    centerPile:frame.type==='card',
  }
}

/** Costs are safe only if the public reveal is adjacent and uniquely paired. Legacy rows use the hand anchor. */
export function physicalCosts(frame:TableFrame, reveals:readonly PublicReveal[]):number[] {
  if (frame.type!=='card' || frame.publicOrder==null || frame.from==null) return []
  const step=frame.stage==='response' || frame.stage==='counter' ? 'respond' : 'use'
  const order=frame.publicOrder
  const rows=reveals.filter(row=>row.step===step && row.seat===frame.from && row.title===frame.label &&
    row.publicOrder!=null && Math.abs(row.publicOrder-order)===1)
  return rows.length===1 ? rows[0].cards.map(card=>card.id) : []
}

