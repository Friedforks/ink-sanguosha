import type { Game, Option, Task } from '../../../types'
import { addToHand, ask, label, moveToHand, opt, push, remove, shuffled, takeTop } from '../../../shared'
import { ruleFor } from '../../../military'
import { cardsOf } from '../../choices'
import { randomOne, asCard } from '../west/edict'
import { slash, selectMany } from '../west/core'

import { isProtected } from '../north/siege'
export const zones=(g:Game,s:number)=>[...cardsOf(g,s),...g.players[s].judge].filter(id=>!isProtected(g,id))
export const category=(name:string)=>{
  const type=ruleFor(name)?.type
  return type==='基本'?'基本':type==='锦囊'||type==='延时'?'锦囊':'装备'
}
export const isDamage=(name:string)=>slash(name)||['决斗','南蛮入侵','万箭齐发','火攻','闪电','水淹七军'].includes(name)
export const usedTurn=(g:Game,s:number,key:string):number=>g.turn.farUses?.[s]?.[key]??0
export function spendTurn(g:Game,s:number,key:string,n=1){
  const counts=(g.turn.farUses??={})[s]??={}
  counts[key]=(counts[key]??0)+n
}
export function batchGain(g:Game,s:number,ids:number[]){
  const unique=[...new Set(ids)].filter(id=>remove(g,id)!==false)
  addToHand(g,s,...unique)
  return unique
}
export function fromTop(g:Game,n:number){
  const ids:number[]=[]
  for(let i=0;i<n;i++){
    const id=takeTop(g)
    if(id==null)break
    ids.push(id);g.table.push(id)
  }
  return ids
}
export function gainRandom(g:Game,s:number,match:(id:number)=>boolean,n=1,source=g.pile){
  const ids=source.filter(match)
  if(!ids.length||!g.players[s].alive)return []
  if(n===1)return batchGain(g,s,[randomOne(g,ids)!])
  return batchGain(g,s,shuffled(g,ids).slice(0,n))
}
export const cardinal=(g:Game,s:number,id:number)=>g.players[s].hand.includes(id)
export function take(g:Game,s:number,to:number,n:number,reason:string,after:Task){
  const available=zones(g,to)
  if(!available.length||n<1){push(g,{...after,obtained:[]});return}
  push(g,{k:'farTake',seat:s,to,n,reason,after,obtained:[]})
}
export function costOptions(g:Game,s:number,skill:string,ids:number[],next:Task){
  const opts:Option[]=ids.map(id=>opt('card:'+id,label(g,id),{...next,card:id}))
  if(opts.length)ask(g,s,skill+' · 选择牌',[...opts,opt('pass','取消')],{skill})
}
export function native(g:Game,s:number,id:number,skill:string,extra={}){
  const name=g.cards[id].name
  return asCard(s,id,name,skill,extra)
}
export function selectTargets(g:Game,s:number,name:string,ids:number[],max:number,next:Task,required=false){
  selectMany(g,s,name,ids,max,next,{seats:true,mandatory:required})
}
export function randomGive(g:Game,s:number,to:number){
  const id=randomOne(g,g.players[s].hand)
  if(id!=null)moveToHand(g,to,id)
  return id
}

import { chooseZone } from '../../picks'
import type { FrontierRules } from '../contract'

export const common:FrontierRules={
  handle(g,t){
    const {seat,to,reason,obtained,after,n,card}=t
    switch(t.k){
      case 'farTake':
        if(!g.players[seat].alive||!g.players[to].alive||!zones(g,to).length||obtained.length>=n){push(g,{...after,obtained});break}
        chooseZone(g,seat,to,reason,{...t,k:'farTakeOne'});break
      case 'farTakeOne':
        moveToHand(g,seat,card)
        push(g,{...t,k:'farTake',obtained:cardinal(g,seat,card)?[...obtained,card]:obtained})
        break
      default:return false
    }
    return true
  }
}
