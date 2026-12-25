import type { Game, Task, Option } from '../../../types'
import { ask, discard, emit, label, opt, push, skill, remove } from '../../../shared'
import { cardsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { FrontierRules } from '../contract'

export const slash = (name:string) => ['杀','火杀','雷杀'].includes(name)
export const spent = (g:Game,key:string) => !!g.turn.westSpent?.[key]
export const pay = (g:Game,key:string) => { (g.turn.westSpent??={})[key]=true }
export const usable = (g:Game,seat:number,handOnly=false) =>
  (handOnly?g.players[seat].hand:cardsOf(g,seat)).filter(id=>!jileiLocked(g,seat,id))
export const event = (g:Game,from:number,label:string,to?:number) => emit(g,{type:'skill',from,label,to})
export function action(options:Option[],seat:number,name:string,note:string,k:string,extra={}){
  options.push(opt('skill:'+name,name+' · '+note,{k,seat,name,...extra}))
}
/** Persisted continuation guard. A declined optional skill may not trigger again on the same event. */
export function before(g:Game,t:Task,key:string,...steps:Task[]){
  if(t[key])return false
  push(g,...steps,{...t,[key]:true})
  return true
}
export function contest(g:Game,a:number,b:number,name:string,after:Task) {
  if(g.players[a]?.alive&&g.players[b]?.alive&&g.players[a].hand.length&&g.players[b].hand.length&&!skill(g,b,'谦节'))
    push(g,{k:'fireContestPick',seat:a,picker:a,to:b,name,after:{...after,a,b}})
}
export function selectMany(g:Game, seat:number, name:string, values:number[], max:number, next:Task, options:{min?:number;seats?:boolean;mandatory?:boolean;prompt?:string;cancel?:Task[]}={}){
  values=[...new Set(values)]
  if(values.length&&max>0)pickMany(g,{k:'westSelect',seat,name,values,max:Math.min(max,values.length),next,min:1,selected:[],...options})
}
function pickMany(g:Game,t:Task){
  const {seat,name,values,selected,min,max,next,seats}=t
  if(selected.length>=max){push(g,{...next,selected});return}
  const options:Option[]=values.filter((i:number)=>!selected.includes(i)).map((i:number)=>
    opt((seats?'target:':'card:')+i,seats?g.players[i].name+' · '+g.players[i].hero:label(g,i),{...t,selected:[...selected,i]}))
  if(selected.length>=min)options.push(opt('done','完成选择',{...next,selected}))
  if(!t.mandatory)options.push(opt('pass','取消',...(t.cancel??[])))
  ask(g,seat,name+' · '+(t.prompt??(seats?'选择角色':'选择牌'))+'（已选 '+selected.length+' / '+max+'）',options,
    seats?{skill:name,selectedSeats:selected}:{skill:name,selectedCards:selected})
}
export function pile(g:Game,seat:number,name:string):number[]{
  return g.players[seat].flags.westPiles?.[name]??[]
}
export function storeCards(g:Game,seat:number,name:string,ids:number[]){
  const all=g.players[seat].flags.westPiles??={}
  const dest=all[name]??=[]
  for(const id of ids)if(remove(g,id)!==false)dest.push(id)
}
export function grant(g:Game,seat:number,...names:string[]){
  const f=g.players[seat].flags
  f.gainedSkills=[...new Set([...(f.gainedSkills??[]),...names])]
}
export function revoke(g:Game,seat:number,...names:string[]){
  const f=g.players[seat].flags
  f.gainedSkills=f.gainedSkills?.filter((n:string)=>!names.includes(n))??[]
  for(const name of names)if(f.frSources)delete f.frSources[name]
}
export function oncePerRound(g:Game,seat:number,name:string){
  return g.players[seat].flags.westRound?.[name]===g.round
}
export function markRound(g:Game,seat:number,name:string){
  (g.players[seat].flags.westRound??={})[name]=g.round
}
export function off(g:Game,seat:number,name:string){
  const f=g.players[seat].flags
  // Losing a skill survives turn cleanup. A simultaneous theft must not hide that loss.
  f.lostSkills=[...new Set([...(f.lostSkills??[]),name])]
  if(f.stolenSilence?.includes(name)){
    f.stolenSilence=f.stolenSilence.filter((n:string)=>n!==name)
    if(!f.stolenSilence.length){delete f.stolenSilence;delete f.releaseAfterTurn}
  }
}
export const core:FrontierRules={
  afterDeath(g,seat){
    const zones=g.players[seat].flags.westPiles
    if(zones)for(const ids of Object.values(zones) as number[][])
      for(const id of [...ids])discard(g,id,'move')
  },
  status(g,seat,privateView,add){
    const zones=g.players[seat].flags.westPiles
    if(zones)for(const [name,ids] of Object.entries(zones) as [string,number[]][])
      if(ids.length)add({id:'westPile:'+name,label:name,value:ids.length,detail:privateView&&!['伺锋','待分配的伺锋','威'].includes(name)&&(!name.startsWith('箜声·')||name==='箜声·'+(seat+1))?ids.map(id=>label(g,id)).join('、'):'置于武将牌上，共 '+ids.length+' 张。'})
  },
  handle(g,t){
    if(t.k==='playPhase')delete g.turn.westSpent
    if(t.k==='westSelect'){pickMany(g,t);return true}
    if(t.k==='westDiscard'){for(const card of t.selected)discard(g,card);return true}
    return false
  }
}
