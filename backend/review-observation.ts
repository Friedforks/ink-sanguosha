import { seatAt } from '../game/seat-order'
import {cardMeta} from '../game/catalog'
import {allocBatchBuffers,encodeDecisionInto} from '../game/practice/observation'
import {roleToIndex} from '../game/practice/vocab'
import type {Game} from '../game/types'
import type {ReviewObservation} from '../lib/replay'

// The centralised critic additionally sees true roles and aggregate hand compositions.
// This encoder is used only by the full-frame writer in the self-hosted rules process.
export function reviewObservation(g:Game):ReviewObservation|undefined{
  if(g.players.length<2||g.players.length>8||g.mode==='kingdoms'||g.turns<1||g.winner||!g.decision)return
  const seat=g.decision.seat,buf=allocBatchBuffers(1)
  encodeDecisionInto(g,buf,0)
  const omni=Array<number>(8*12).fill(0)
  const limits=[4,4,3,2,4,4,6,6]
  for(let relative=0;relative<g.players.length;relative++){
    const p=g.players[seatAt(g,seat,relative)],base=relative*12
    const role=roleToIndex.get(p.role)
    if(role!==undefined)omni[base+role]=1
    const count=[0,0,0,0,0,0,0,0]
    for(const id of p.hand){
      const card=g.cards[id],type=cardMeta[card.name]?.type
      if(['杀','雷杀','火杀'].includes(card.name))count[0]++
      else if(card.name==='闪')count[1]++
      else if(card.name==='桃')count[2]++
      else if(card.name==='无懈可击')count[3]++
      if(type==='锦囊'||type==='延时')count[4]++
      else if(['武器','防具','+1马','-1马'].includes(type))count[5]++
      count[card.suit==='红桃'||card.suit==='方块'?6:7]++
    }
    count.forEach((n,i)=>omni[base+4+i]=Math.min(1,n/limits[i]))
  }
  return {version:'identity5-v2',seat,turn:g.turns,global:[...buf.globalFeats],seatInts:[...buf.seatInts],seatFloats:[...buf.seatFloats],hand:[...buf.handInts],events:[...buf.eventInts],omni}
}
