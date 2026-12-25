import type {Game,Task} from '../../../types'
import {ask,emit,label,opt,order, nextSeat,push,random,log,remove,takeTop,moveToHand} from '../../../shared'
import {canSlash} from '../../../cards'
import {rememberLook} from '../../../match-memory'
import {ruleFor} from '../../../military'
import {revealUse} from '../../../reveals'
import {movable} from '../../mountain'
import {cardsOf,chooseSeat} from '../../choices'
import {jileiLocked} from '../../mobile-council'

export const ownPhase=(g:Game,seat:number)=>g.active===seat&&g.phase==='出牌阶段'
export const used=(g:Game,skill:string)=>!!g.turn.mobileUsed?.[skill]
export function spend(g:Game,skill:string){(g.turn.mobileUsed??={})[skill]=true}
export const typeOf=(g:Game,id:number)=>ruleFor(g.cards[id].name).type
export const cardKind=(g:Game,id:number)=>{
  const t=typeOf(g,id)
  return t==='基本'?t:t==='锦囊'||t==='延时'?'锦囊':'装备'
}
export const movableCards=(g:Game)=>order(g,g.active).flatMap(owner=>
  [...g.players[owner].equip,...g.players[owner].judge].filter(card=>movable(g,owner,card).length).map(card=>({owner,card})))
export const canDiscard=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
export function mark(g:Game,seat:number,name:string,to?:number,amount?:number){
  emit(g,{type:'skill',from:seat,to,label:name,amount})
}
export const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})
export const slashTargets=(g:Game,seat:number,long=false,costs:number[]=[])=>order(g,nextSeat(g,seat)).filter(i=>canSlash(g,seat,i,costs,long))
export function strike(g:Game,seat:number,to:number,name:string,long=false,ignoreArmor=false){
  if(!canSlash(g,seat,to,[],long))return
  revealUse(g,'use',seat,'杀',[],name)
  if(ownPhase(g,seat))g.turn.usedSlashDuringPlay=true
  push(g,{k:'slash',from:seat,to,black:false,name:'杀',physicals:[],ignoreDistance:long,ignoreArmor})
}

export function askMove(g:Game,seat:number,name:string,optional=false){
  const options=movableCards(g).map(({owner,card})=>opt('move:'+card,g.players[owner].name+' · '+label(g,card),{k:'eastMoveDest',seat,name,owner,card}))
  if(!options.length)return
  if(optional)options.push(opt('pass','取消移动'))
  ask(g,seat,name+' · 移动场上的牌',options,{skill:name})
}

/** Keep uncommitted choices on the task, so cancel and reload never spend cards. */
export function selectCards(g:Game,seat:number,name:string,ids:number[],n:number,then:Task,picks:number[]=[],optional=true){
  const pool=ids.filter(i=>!picks.includes(i))
  if(n===picks.length){push(g,{...then,picks});return}
  if(pool.length<n-picks.length)return
  const choices=pool.map(card=>opt('card:'+card,label(g,card),{k:'eastSelect',seat,name,ids,n,then,picks:[...picks,card],optional}))
  if(optional)choices.push(opt('pass','取消选择'))
  ask(g,seat,name+' · 还需选择 '+(n-picks.length)+' 张牌',choices,{skill:name,selectedCards:picks})
  g.decision!.privateToActor=true
}
export function common(g:Game,t:Task){
  switch(t.k){
    case 'eastBatch':chooseBatch(g,t.seat,t.name,t.ids,t.min,t.max,t.then,t.picks,t.optional);return true
    case 'eastMany':chooseMany(g,t.seat,t.name,t.ids,t.min,t.max,t.then,t.seats,t.optional);return true
    case 'eastDistribute':distribute(g,t.seat,t.name,t.ids);return true
    case 'eastDistributeTo':
      chooseSeat(g,t.seat,t.name,'把'+label(g,t.card)+'交给谁',order(g,t.seat),{...t,k:'eastDistributeHand'},false)
      if(g.decision)g.decision.privateToActor=true
      return true
    case 'eastDistributeHand':
      push(g,{k:'moveHand',to:t.to,card:t.card},{k:'eastDistribute',seat:t.seat,name:t.name,ids:t.ids})
      return true
    case 'eastArrange':arrange(g,t.seat,t.name,t.ids,t.top,t.bottom);return true
    case 'eastMoveDest':
      chooseSeat(g,t.seat,t.name,'选择移入的区域主人',movable(g,t.owner,t.card),{...t,k:'mountMoveCommit'},false)
      return true
    case 'eastSelect':
      selectCards(g,t.seat,t.name,t.ids,t.n,t.then,t.picks,t.optional)
      return true
    case 'eastStrike':
      strike(g,t.seat,t.to,t.name,t.long,t.ignoreArmor)
      return true
  }
  return false
}
/** Resolve these windows before the original task. Other pre-dispatch modules can still see the continuation. */
export function precede(g:Game,t:Task,key:string,steps:Task[]){
  if(!steps.length||t[key])return false
  push(g,...steps,{...t,[key]:true})
  return true
}
export const areas=(g:Game,seat:number)=>[...cardsOf(g,seat),...g.players[seat].judge]
export const isSlash=(name:string)=>['杀','火杀','雷杀'].includes(name)
export function randomFrom<T>(g:Game,ids:T[]){
  return ids.length?ids[Math.floor(random(g)*ids.length)]:undefined
}
export function viewHand(g:Game,seat:number,to:number,name:string,then:Task){
  const cards=g.players[to].hand.slice()
  ask(g,seat,name+' · '+g.players[to].name+'的手牌 · '+(cards.map(id=>label(g,id)).join('，')||'空'),[
    opt('continue','已查看',then),
  ],{skill:name,revealed:cards})
  g.decision!.privateToActor=true
}
/** Pull cards onto the engine's existing table zone, only their viewer receives the faces. */
export function survey(g:Game,seat:number,count:number,name:string){
  const ids:number[]=[]
  for(let n=0;n<count;n++){
    const id=takeTop(g)
    if(id===undefined)break
    g.table.push(id)
    ids.push(id)
  }
  rememberLook(g,seat,ids,name)
  return ids
}
export function returnTop(g:Game,ids:number[]){
  const remaining=ids.filter(i=>g.table.includes(i))
  for(const id of remaining)remove(g,id)
  g.pile.push(...remaining.reverse())
}
export function arrange(g:Game,seat:number,name:string,ids:number[],top:number[]=[],bottom:number[]=[]){
  if(!ids.length){
    returnTop(g,top)
    for(const id of bottom)remove(g,id)
    g.pile.unshift(...bottom.slice().reverse())
    log(g,g.players[seat].name+' · '+name+'，置顶 '+top.length+' 张，置底 '+bottom.length+' 张。')
    return
  }
  const next={k:'eastArrange',seat,name,ids,top,bottom}
  const options=[opt('keep','剩余依次置顶',{...next,ids:[],top:[...top,...ids]})]
  for(const id of ids)for(const side of ['top','bottom'] as const){
    options.push(opt(side+':'+id,(side==='top'?'置顶 · ':'置底 · ')+label(g,id),
      {...next,ids:ids.filter(i=>i!==id),[side]:[...next[side],id]}))
  }
  ask(g,seat,name+' · 按摸取先后排列牌堆顶和底',options,{skill:name,revealed:ids})
  g.decision!.privateToActor=true
}
export function chooseBatch(g:Game,seat:number,name:string,ids:number[],min:number,max:number,then:Task,picks:number[]=[],optional=true){
  const remaining=ids.filter(i=>!picks.includes(i))
  if(picks.length===max||!remaining.length){
    if(picks.length>=min)push(g,{...then,picks})
    return
  }
  const next={k:'eastBatch',seat,name,ids,min,max,then,optional}
  const options=remaining.map(id=>opt('card:'+id,label(g,id),{...next,picks:[...picks,id]}))
  if(picks.length>=min)options.push(opt('done','确定所选',{...then,picks}))
  if(optional)options.push(opt('pass','放弃'))
  ask(g,seat,name+' · 已选 '+picks.length+' 张，至多 '+max+' 张',options,{skill:name,selectedCards:picks})
  g.decision!.privateToActor=true
}
export function chooseMany(g:Game,seat:number,name:string,ids:number[],min:number,max:number,then:Task,seats:number[]=[],optional=true){
  const rest=ids.filter(i=>g.players[i].alive&&!seats.includes(i))
  if(seats.length===max||!rest.length){
    if(seats.length>=min)push(g,{...then,seats})
    return
  }
  const next={k:'eastMany',seat,name,ids,min,max,then,optional}
  const options=rest.map(i=>opt('target:'+i,g.players[i].name,{...next,seats:[...seats,i]}))
  if(seats.length>=min)options.push(opt('done','确认所选角色',{...then,seats}))
  if(optional)options.push(opt('pass','放弃'))
  ask(g,seat,name+' · 已选 '+seats.length+' 人，至多 '+max+' 人',options,{skill:name,selectedSeats:seats})
}
export function distribute(g:Game,seat:number,name:string,ids:number[]){
  const available=ids.filter(i=>g.table.includes(i))
  if(!available.length)return
  if(!g.players[seat].alive){returnTop(g,available);return}
  ask(g,seat,name+' · 选择要分配的牌',available.map(id=>opt('card:'+id,label(g,id),{
    k:'eastDistributeTo',seat,name,card:id,ids:available.filter(i=>i!==id),
  })),{skill:name,revealed:available})
  g.decision!.privateToActor=true
}
export function usedKind(name:string){
  const t=ruleFor(name)?.type
  return t==='基本'?'基本':t==='锦囊'||t==='延时'?'锦囊':'装备'
}
export function gainMatching(g:Game,seat:number,match:(id:number)=>boolean,withDiscard=false){
  const ids=(withDiscard?[...g.pile,...g.discard]:g.pile).filter(match)
  const id=randomFrom(g,ids)
  if(id!==undefined)moveToHand(g,seat,id)
  return id
}
