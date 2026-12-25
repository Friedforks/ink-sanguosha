import { ask,discard,emit,label,moveToHand,opt,order,push,shuffled } from '../../shared'
import { cardsOf,chooseCard,chooseSeat } from '../choices'
import { setFameFace } from '../limit-fame-support'
import type { Game, Task } from '../../types'
import type { FrontierRules } from './contract'

/** The six instructions and two-card draw are described in the official
 * October bulletin https://www.sanguosha.com/news/20211018_6841_4719. */
const orders=[
  '对发令者指定的一人造成一点伤害',
  '摸一张，交给发令者两张牌',
  '失去一点体力',
  '本回合不能使用或打出手牌，非锁定技失效',
  '翻面，本回合不能回复体力',
  '手牌与装备各留一张，弃置其余牌',
]
export function issueOrder(g:Game,seat:number,to:number,name:string,accepted:Task[],refused:Task[]){
  if(!g.players[seat]?.alive||!g.players[to]?.alive)return
  const choices=shuffled(g,[0,1,2,3,4,5]).slice(0,2)
  ask(g,seat,name+' · 选择一道军令交给'+g.players[to].name,choices.map(index=>
    opt('order:'+(index+1),orders[index],{k:'frontierOrderPick',seat,to,name,index,accepted,refused})),{skill:name})
  g.decision!.privateToActor=true
}
function keep(g:Game,t:Task){
  const p=g.players[t.to]
  if(!p.alive)return
  const zone:number[]=t.equipment?p.equip:p.hand
  if(!t.equipment)push(g,{...t,equipment:true})
  if(zone.length<=1)return
  chooseCard(g,t.to,'军令','保留一张'+(t.equipment?'装备':'手牌'),zone,{...t,k:'frontierOrderStay'},false)
}
export const orderRules:FrontierRules={
  blocked(g,seat,_,costs){return !!g.turn.orderSilent?.[seat]&&costs.some(id=>g.players[seat].hand.includes(id))},
  response(g,t,opts){
    if(!g.turn.orderSilent?.[t.seat])return
    const hand=g.players[t.seat].hand
    for(let i=opts.length-1;i>=0;i--){
      const next=opts[i].next[0]
      if(next?.ids?.some((id:number)=>hand.includes(id))||['spear','fuhun'].includes(opts[i].id))opts.splice(i,1)
    }
  },
  handle(g,t){
    const {seat,to,card,name,index}=t,actor=g.players[to]
    switch(t.k){
      case 'heal':
        if(!g.turn.orderWounded?.[to])return false
        emit(g,{type:'status',to,label:'军令 · 本回合不能回复体力'})
        return true
      case 'frontierOrderPick':
        if(index===0)chooseSeat(g,seat,name,'指定军令伤害目标',order(g,seat),{...t,k:'frontierOrderRecipient',recipient:to},false)
        else push(g,{...t,k:'frontierOrderAsk'})
        return true
      case 'frontierOrderRecipient':
        push(g,{...t,k:'frontierOrderAsk',to:t.recipient,target:to})
        return true
      case 'frontierOrderAsk':{
        if(!actor.alive)return true
        const text=index===0?'对'+g.players[t.target].name+'造成一点伤害':orders[index]
        emit(g,{type:'status',from:seat,to,label:'军令 · '+text})
        ask(g,to,'军令 · '+text,[opt('accept','执行军令',{...t,k:'frontierOrderAct'},...t.accepted),
          opt('refuse','拒绝军令',...t.refused)],{skill:name})
        return true
      }
      case 'frontierOrderAct':
        if(!actor.alive)return true
        switch(index){
          case 0:push(g,{k:'damage',from:to,to:t.target,n:1,name:'军令'});break
          case 1:push(g,{k:'draw',seat:to,n:1},{k:'frontierOrderTribute',seat,to,n:2});break
          case 2:push(g,{k:'loseHp',from:null,to,n:1,name:'军令'});break
          case 3:
            ;(g.turn.orderSilent??={})[to]=true
            if(!actor.kingdom)(g.turn.btSilenced??={})[to]=true
            break
          case 4:
            setFameFace(g,to,!actor.flags.flipped)
            ;(g.turn.orderWounded??={})[to]=true
            break
          case 5:push(g,{k:'frontierOrderKeep',to});break
        }
        return true
      case 'frontierOrderTribute':{
        const ids=cardsOf(g,to)
        if(!t.n||!actor.alive||!g.players[seat].alive)return true
        if(ids.length<=t.n)for(const id of ids)moveToHand(g,seat,id)
        else chooseCard(g,to,'军令','交给'+g.players[seat].name+'一张牌',ids,{...t,k:'frontierOrderGive'},false)
        return true
      }
      case 'frontierOrderGive':
        if(cardsOf(g,to).includes(card)){
          push(g,{...t,k:'frontierOrderTribute',n:t.n-1})
          moveToHand(g,seat,card)
        }
        return true
      case 'frontierOrderKeep':
        keep(g,t)
        return true
      case 'frontierOrderStay':
        for(const id of [...(t.equipment?actor.equip:actor.hand)])if(id!==card)discard(g,id)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    if(g.turn.orderSilent?.[seat])add({id:'order-silent',label:'军令',tone:'negative',detail:'本回合禁用手牌且非锁定技失效。'})
    if(g.turn.orderWounded?.[seat])add({id:'order-wound',label:'军令',tone:'negative',detail:'本回合不能回复体力。'})
  },
}
