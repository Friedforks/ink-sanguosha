import { ask,emit,label,opt,push } from '../../../shared'
import type { Game, Task } from '../../../types'
import { cardsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { FrontierRules } from '../contract'

export const announce=(g:Game,from:number,label:string,to?:number,amount?:number)=>
  emit(g,{type:'skill',from,label,...(to==null?{}:{to}),...(amount==null?{}:{amount})})
export const payable=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
export const inPlay=(g:Game,seat:number)=>g.active===seat&&g.phase==='出牌阶段'
export const spend=(g:Game,seat:number,name:string)=>{(g.turn.northPhase??={})[seat+':'+name]=true}
export const spent=(g:Game,seat:number,name:string)=>!!g.turn.northPhase?.[seat+':'+name]
export const atPhase=(g:Game,t:Task,step:Task)=>{
  if(t.northEntered?.includes(step.k)||!g.players[t.seat]?.alive||t.k==='playPhase'&&g.turn.skipPlay)return false
  push(g,step,{...t,northEntered:[...(t.northEntered??[]),step.k]})
  return true
}

/** Continuations keep choices private and serializable. No card moves before a complete choice. */
export function select(g:Game,seat:number,name:string,ids:number[],min:number,max:number,then:Task,action='弃置',optional=true,picked:number[]=[]){
  max=Math.min(max,ids.length)
  if(max<min)return
  const finish={...then,picked}
  if(picked.length===max){push(g,finish);return}
  const options=ids.filter(id=>!picked.includes(id)).map(id=>opt('card:'+id,label(g,id),
    {k:'northSelect',seat,name,ids,min,max,then,action,optional,picked:[...picked,id]}))
  if(picked.length>=min)options.push(opt('done',action+'所选的牌',finish))
  if(optional)options.push(opt('cancel','取消选择'))
  ask(g,seat,name+' · '+action+' '+(min===max?min:min+' 至 '+max)+' 张牌',options,{skill:name,selectedCards:picked})
  g.decision!.privateToActor=true
}

export const tools:FrontierRules={
  handle(g,t){
    if(t.k==='playPhase'&&!t.northEntered)delete g.turn.northPhase
    if(t.k!=='northSelect')return false
    select(g,t.seat,t.name,t.ids,t.min,t.max,t.then,t.action,t.optional,t.picked)
    return true
  }
}
