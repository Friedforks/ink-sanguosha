import { knownSide } from '../game/kingdoms-cards'
import { kingdomHero, type KingdomFaction } from '../game/kingdoms-catalog'
import { kingdomSideOnShow } from '../game/kingdoms'
import type { MemoryRow } from '../game/match-memory'
import type { Game } from '../game/types'

type Relation = '自己' | '同势力' | '若现在明置则同势力' | '异势力' | '未确定'

function relation(mine: string | null, projected: string | null, other: string | null): Relation {
  // Wildcards win individually, even against another wildcard or someone still concealed.
  if (projected?.startsWith('野心家') || other?.startsWith('野心家')) return '异势力'
  if (!projected || !other) return '未确定'
  if (projected !== other) return '异势力'
  return mine ? '同势力' : '若现在明置则同势力'
}

export function surveyedGeneral(g: Game, actor: number | null, row: MemoryRow) {
  if (actor===null || row[0] !== actor || row[1] !== 'look' || !row[3]) return
  const prefix = /^(知己知彼|尚义) · /u.exec(row[3])
  if (!prefix || (prefix[1]==='尚义' && !row[4])) return
  // A glance at a hand records card names with suits and ranks, never a general.
  const general = row[2].length === 1 ? kingdomHero(row[2][0],g.edition) : undefined
  if (!general) return
  let seat = row[4]?.seat
  if (seat === undefined) {
    // Old saves identify the observed seat only by its display name.
    const name = row[3].slice(prefix[0].length)
    const matches = g.players.flatMap((p, i) => p.name === name ? [i] : [])
    if (matches.length !== 1) return
    seat = matches[0]
  }
  if (seat !== actor && g.players[seat]) return {seat, slot:row[4]?.slot, general}
}

type Slot = 'head'|'deputy'
type KnownGeneral = {name:string;slot?:Slot;public:boolean}

// Concealing the same general does not erase what was shown. Removal and
// replacement invalidate that slot, including private looks predating the change.
export function knownGenerals(g:Game,viewer:number|null,timeline:readonly MemoryRow[]){
  const known=new Map<number,Map<string,KnownGeneral>>()
  const forget=(seat:number,slot:Slot)=>{
    const pair=known.get(seat)
    if(!pair)return
    pair.delete(slot)
    // A legacy unpositioned look cannot safely be assigned to the remaining slot.
    for(const [key,entry] of pair)if(!entry.slot)pair.delete(key)
  }
  const record=(seat:number,entry:KnownGeneral)=>{
    let pair=known.get(seat)
    if(!pair)known.set(seat,pair=new Map())
    const key=entry.slot??entry.name
    const prev=pair.get(key)
    if(prev?.public&&prev.name===entry.name&&!entry.public)return
    if(entry.slot)pair.delete(entry.name)
    pair.set(key,entry)
  }
  for(const row of timeline){
    if(row[0]===-1&&row[1]==='event'){
      const e=row[2]
      if(e.type==='status'&&e.to!=null){
        if(e.label==='移除主将')forget(e.to,'head')
        if(e.label==='移除副将'||e.label==='变更副将')forget(e.to,'deputy')
      }
      if(e.type!=='skill'||e.from==null)continue
      const show=/^明置(主|副)将 · (.+)$/u.exec(e.label)
      if(show)record(e.from,{name:show[2],slot:show[1]==='主'?'head':'deputy',public:true})
    }else{
      const seen=surveyedGeneral(g,viewer,row)
      if(seen)record(seen.seat,{name:seen.general.name,slot:seen.slot,public:false})
    }
  }
  for(const seat of known.keys())for(const slot of g.players[seat]?.flags.kgRemovedSlots??[])forget(seat,slot)
  return known
}

/** Private decision context. Opponents' concealed generals never enter the calculation. */
export function kingdomPerspective(g: Game, seat: number, timeline: readonly MemoryRow[] = []) {
  if (g.mode !== 'kingdoms' || !g.players[seat]) return undefined
  const pair = g.players[seat].kingdom
  const generalFaction = pair ? kingdomHero(pair.head,g.edition)?.faction ?? null : null
  const publicSide = knownSide(g, seat) || null
  const sideIfRevealedNow = publicSide ?? (generalFaction ? kingdomSideOnShow(g, seat, 'head') : null)
  const surveyed = new Map<number, KingdomFaction>()
  for(const [target,pair] of knownGenerals(g,seat,timeline))for(const entry of pair.values()){
    if(entry.public)continue
    const general=kingdomHero(entry.name,g.edition)
    if(general)surveyed.set(target,general.faction)
  }
  return {
    generalFaction, publicSide, sideIfRevealedNow,
    players: g.players.map((_p, i) => {
      const side = knownSide(g, i) || null
      const scouted = !side ? surveyed.get(i) : undefined
      return {
        seat: i, publicSide: side,
        relation: i === seat ? '自己' as const : relation(publicSide, sideIfRevealedNow, side),
        ...(scouted ? {scoutedFaction: scouted} : {}),
      }
    }),
  }
}
