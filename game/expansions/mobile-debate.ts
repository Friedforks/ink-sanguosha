import { frontier } from './frontier'
import { inAttackRange } from '../cards'
import { currentPlay, redirectTarget, targetResult } from '../resolution'
import { ask, effectiveSuit, emit, label, opt, order, push, remove, skill, takeTop } from '../shared'
import type { Game, Task } from '../types'

export function contestRank(g:Game,seat:number,id:number){
  let rank=skill(g,seat,'天辩')&&effectiveSuit(g,seat,id)==='红桃'?13:g.cards[id].rank
  for(const rule of frontier(g,'contestBonus'))rank+=rule.contestBonus?.(g,seat,id)??0
  return Math.max(1,Math.min(13,rank))
}
export function debateSlash(g:Game,t:Task):boolean{
  if(g.edition!=='mobile'||g.mode==='kingdoms'||t.debateChecked)return false
  const seat=order(g,g.active).find(i=>i!==t.from&&!t.targets.includes(i)&&skill(g,i,'谏征')&&
    g.players[i].hand.length&&inAttackRange(g,t.from,i))
  if(seat==null)return false
  const next={...t,debateChecked:true}
  ask(g,seat,'谏征 · 将一张手牌置于牌堆顶，'+(t.black?'取消所有目标':'改由自己承受此杀'),[
    ...g.players[seat].hand.map(card=>opt('card:'+card,label(g,card),{k:'mobileJianzheng',seat,next,card})),
    opt('pass','放弃发动',next)
  ],{skill:'谏征',selectedSeats:t.targets})
  return true
}
export function debateStrike(g:Game,t:Task):boolean{
  if(g.edition!=='mobile'||g.mode==='kingdoms'||t.debateChecked)return false
  const {from,to}=t.strike
  if(!g.players[from].hand.length||!g.players[to].hand.length)return false
  const attack=skill(g,from,'专对')&&!skill(g,to,'谦节')
  const defend=skill(g,to,'专对')&&!skill(g,from,'谦节')
  if(!attack&&!defend)return false
  const seat=attack?from:to,enemy=attack?to:from
  const next={...t,debateChecked:true}
  ask(g,seat,'专对 · 与'+g.players[enemy].name+'拼点，赢则'+(attack?'此杀不可响应':'此杀对你无效'),[
    opt('invoke','发动专对',{k:'skillEvent',seat,to:enemy,name:'专对'},
      {k:'fireContestPick',name:'专对',seat,to:enemy,picker:seat,after:{k:'mobileZhuanduiResult',attack,next}}),
    opt('pass','放弃发动',next)
  ],{skill:'专对',selectedSeats:[enemy]})
  return true
}
export function handleDebate(g:Game,t:Task):boolean{
  const {seat,card,next}=t
  switch(t.k){
    case 'mobileJianzheng':{
      emit(g,{type:'skill',from:seat,to:next.from,label:'谏征'})
      remove(g,card);g.pile.push(card)
      const play=currentPlay(g,next.playId)
      for(const target of play?.targets??[]){
        if(!next.black&&target.seat===next.targets[0])continue
        targetResult(g,next.playId,target.key,'prevented','谏征取消目标')
      }
      if(!next.black){
        redirectTarget(g,next.playId,next.targets[0],seat)
        if(g.lastPlay?.playId===next.playId&&g.lastPlay)g.lastPlay.targets=[seat]
        push(g,{...next,targets:[seat]})
      }
      break
    }
    case 'mobileZhuanduiResult':
      if(t.won){
        if(t.attack)next.strike.unavoidable=true
        else next.strike.zhuanduiCanceled=true
      }
      push(g,next)
      break
    case 'mobileTianbian':{
      const id=takeTop(g)
      if(id==null){push(g,next);break}
      g.table.push(id)
      emit(g,{type:'skill',from:seat,label:'天辩'})
      push(g,seat===next.seat?{...next,picker:next.to,first:id}:{...next,k:'fireContestReveal',second:id})
      break
    }
    default:return false
  }
  return true
}
