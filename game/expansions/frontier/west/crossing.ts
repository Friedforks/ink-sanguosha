import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, opt, order, push, remove, skill } from '../../../shared'
import { canSlash, playable } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import { blockedResponse } from '../index'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, spent, usable } from './core'
import { kind } from './campaign'
import { addToEquip } from '../../../shared'
import { attackRange } from '../../../cards'
import { disabled } from '../../thunder'
import { asCard, basics, skillNames } from './edict'

const capable=(g:Game,s:number)=>usable(g,s)
const males=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].gender==='男'&&(usable(g,s,true).length||marriage(g,s,i).length))
function marriage(g:Game,s:number,to:number){
  const q=g.players[to]
  return cardsOf(g,s).filter(id=>{
    const type=ruleFor(g.cards[id].name).type
    return kind(g,id)==='装备'&&!disabled(g,to,type)&&!q.equip.some(i=>ruleFor(g.cards[i].name).type===type)
  })
}
function sponsor(g:Game,s:number,req?:Task){
  const n=g.players[s].flags.westDragon?1:2
  const ids=capable(g,s).filter(id=>!req?.handLocked||!g.players[s].hand.includes(id))
  const eligible=ids.filter(id=>kind(g,id)==='基本')
  return {n,ids:n===1?eligible:ids,legal:ids.length>=n&&eligible.length>0}
}
function compatible(g:Game,s:number,ids:number[],req?:Task){
  if(!ids.some(id=>kind(g,id)==='基本'))return false
  if(req)return !blockedResponse(g,s,req.name,ids)&&(req.useSlashTo==null||canSlash(g,s,req.useSlashTo,ids,!!req.ignoreSlashDistance))
  return basics.some(n=>playable(g,s,n,ids))
}
function firstFees(g:Game,s:number,req?:Task){
  const {n,ids}=sponsor(g,s,req)
  return ids.filter(i=>n===1?compatible(g,s,[i],req):ids.some(j=>j!==i&&compatible(g,s,[i,j],req)))
}
function enquire(g:Game,s:number,req?:Task){
  const cancel=req
  const ids=firstFees(g,s,req)
  if(!ids.length){if(req)push(g,req);return}
  const n=sponsor(g,s,req).n
  const opts=ids.map(card=>opt('card:'+card,label(g,card),{k:n===1?'westSupportUse':'westSupportSecond',seat:s,req,costs:[card]}))
  ask(g,s,'翊赞 · 选择'+n+'张牌，至少一张为基本牌',[...opts,opt('pass','返回',...(cancel?[cancel]:[]))],{skill:'翊赞'})
}
function gainStage(g:Game,s:number){
  g.turn.slashes=0;delete g.turn.usedSlashDuringPlay;delete g.turn.wineUsed
  g.turn.used={};delete g.turn.kingdomEndPlay;delete g.turn.poxiEnd
  push(g,{k:'playPhase',seat:s})
}
export const crossing:FrontierRules={
  limit(g,s){return g.turn.westScholar?.[s]??0},
  options(g,s,opts){
    if(owns(g,s,236,'结姻')&&!spent(g,'结姻')&&males(g,s).length)
      action(opts,s,'结姻','弃牌或替一名男性安置装备','westWedding')
    if(owns(g,s,241,'翊赞')&&sponsor(g,s).legal&&firstFees(g,s).length)
      action(opts,s,'翊赞',g.players[s].flags.westDragon?'基本牌转化':'两张牌转化为基本牌','westSupport')
  },
  response(g,t,opts){
    const s=t.seat
    if(owns(g,s,241,'翊赞')&&basics.includes(t.name)&&sponsor(g,s,t).legal&&firstFees(g,s,t).length)
      opts.push(opt('skill:翊赞','翊赞 · 作为'+t.name,{k:'westSupport',seat:s,req:t}))
  },
  use(g,c,before){
    if(c.conversion==='翊赞'){
      const f=g.players[c.from].flags;f.westSupport=(f.westSupport??0)+1
    }
    if(c.respondOnly)return
    if(c.from===g.active){
      const suits=new Set(c.ids.map(id=>effectiveSuit(g,c.from,id)))
      const suit=suits.size===1?[...suits][0]:null
      g.turn.westSeenCards=(g.turn.westSeenCards??0)+1
      if(!suit||g.turn.westFirstSuit&&suit!==g.turn.westFirstSuit)g.turn.westMixed=true
      else g.turn.westFirstSuit=suit
    }
    if(owns(g,c.from,233,'集智')&&ruleFor(c.name)?.type==='锦囊')before.push({k:'westScholar',seat:c.from})
  },
  beforeHp(g,t,n){
    if(t.from==null||!owns(g,t.to,240,'公清'))return n
    const reach=attackRange(g,t.from)
    if(reach>3||reach<3&&n>1)event(g,t.to,'公清')
    return reach>3?n+1:reach<3?1:n
  },
  endPlay(g,s,steps){
    if(g.turn.westMixed||!g.turn.westFirstSuit||g.turn.westSeenCards<=1)return
    for(const i of order(g,s))if(!g.turn.westObserve?.includes(i)&&owns(g,i,240,'观微')&&usable(g,i).length)
      steps.push({k:'westObserve',seat:i,to:s})
  },
  handle(g,t){
    const {seat,to,from,card,req,costs}=t,p=g.players[seat]
    switch(t.k){
      case 'westScholar':
        offer(g,seat,'集智',[{k:'westScholarDraw',seat}]);break
      case 'westScholarDraw':{
        const [id]=draw(g,seat,1)
        if(id!=null&&kind(g,id)==='基本')push(g,{k:'westScholarChoice',seat,card:id})
        break
      }
      case 'westScholarChoice':
        if(usable(g,seat,true).includes(card))chooseCard(g,seat,'集智','弃掉刚摸到的基本牌以增加上限',[card],{k:'westScholarPay',seat})
        break
      case 'westScholarPay':
        ;(g.turn.westScholar??={})[seat]=(g.turn.westScholar[seat]??0)+1
        discard(g,card);break
      case 'westWedding':
        chooseSeat(g,seat,'结姻','选择一名男性',males(g,seat),{k:'westWeddingChoices',seat});break
      case 'westWeddingChoices':
        ask(g,seat,'结姻 · 弃一张手牌，或为对方安装装备',[
          ...usable(g,seat,true).map(id=>opt('card:'+id,'弃置'+label(g,id),{k:'westWeddingPay',seat,to,card:id})),
          ...marriage(g,seat,to).map(id=>opt('put:'+id,'安置'+label(g,id),{k:'westWeddingPay',seat,to,card:id,equip:true})),
          opt('pass','放弃')
        ],{skill:'结姻',selectedSeats:[to]})
        break
      case 'westWeddingPay':
        pay(g,'结姻');event(g,seat,'结姻',to)
        push(g,{k:'westWeddingResolve',seat,to})
        if(t.equip){remove(g,card);addToEquip(g,to,card)}
        else discard(g,card)
        break
      case 'westWeddingResolve':{
        const q=g.players[to]
        if(!p.alive||!q.alive||p.hp===q.hp)break
        push(g,{k:'draw',seat:p.hp>q.hp?seat:to,n:1},{k:'heal',from:seat,to:p.hp>q.hp?to:seat,n:1})
        break
      }
      case 'westObserve':
        if(p.alive&&g.players[to].alive&&!g.turn.westObserve?.includes(seat))
          chooseCard(g,seat,'观微','弃一张令行动者摸二并额外出牌',usable(g,seat),{k:'westObservePay',seat,to})
        break
      case 'westObservePay':
        event(g,seat,'观微',to);(g.turn.westObserve??=[]).push(seat)
        push(g,{k:'draw',seat:to,n:2},{k:'westObserveStage',seat:to})
        discard(g,card);break
      case 'westObserveStage':
        if(p.alive)gainStage(g,seat);break
      case 'westSupport':
        enquire(g,seat,req);break
      case 'westSupportSecond':{
        const valid=sponsor(g,seat,req).ids.filter(i=>!costs.includes(i)&&compatible(g,seat,[...costs,i],req))
        ask(g,seat,'翊赞 · 选择第二张牌',[
          ...valid.map(id=>opt('card:'+id,label(g,id),{k:'westSupportUse',seat,req,costs:[...costs,id]})),
          opt('pass','返回',...(req?[req]:[]))
        ],{skill:'翊赞',selectedCards:costs})
        break
      }
      case 'westSupportUse':
        if(req)push(g,{k:'payResponse',req,ids:costs,skill:'翊赞'})
        else skillNames(g,seat,'翊赞',basics.filter(n=>playable(g,seat,n,costs)),{k:'westSupportCommit',seat,costs})
        break
      case 'westSupportCommit':
        push(g,asCard(seat,costs,t.code,'翊赞'));break
      case 'turnPreparation':
        if(!p.flags.westDragon&&p.flags.westSupport>=3&&owns(g,seat,241,'龙渊')){
          p.flags.westDragon=true;event(g,seat,'龙渊')
        }
        return false
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westSupport)add({id:'westSupport',label:'翊赞',value:f.westSupport,detail:f.westDragon?'已觉醒，只需一张基本牌。':'使用三次后在准备阶段觉醒。'})
    if(g.turn.westScholar?.[s])add({id:'westScholar',label:'集智',value:'+'+g.turn.westScholar[s],detail:'本回合增加的手牌上限。'})
  }
}
