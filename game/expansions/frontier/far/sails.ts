import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { canSlash, playable, targets } from '../../../cards'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, selectMany, slash, spent } from '../west/core'

import { asCard, randomOne, watch, face, basics } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { cardinal, batchGain, native } from './common'

import { adjustHand } from '../../picks'
const marked=(g:Game,s:number)=>g.players[s].hand.filter(id=>g.turn.farReady?.includes(id))
function ready(g:Game,ids:number[]){
  if(ids.length)g.turn.farReady=[...new Set([...(g.turn.farReady??[]),...ids])]
}
function readyDraw(g:Game,s:number){ready(g,draw(g,s,2))}
const duelTargets=(g:Game,s:number,id:number)=>targets(g,s,'决斗',[id]).filter(i=>!spent(g,'闪袭'+i))
const known=(g:Game,s:number):number=>g.players[s].flags.farWuyi?.length??0
const level=(g:Game,s:number,n:number)=>known(g,s)>=n&&owns(g,s,672,'武翊')
const virtual=(g:Game,s:number)=>level(g,s,1)&&!oncePerRound(g,s,'武翊')
function balance(g:Game,s:number){
  if(!level(g,s,4)||g.players[s].hand.length===4||g.stack.some(t=>t.k==='farBalance'&&t.seat===s))return
  push(g,{k:'farBalance',seat:s,movementTrigger:true})
}
function canCrush(g:Game,s:number){
  return s!==g.active&&g.players[g.active].alive&&owns(g,s,672,'摧锋')&&!oncePerRound(g,s,'摧锋2')&&targets(g,s,'决斗',[]).includes(g.active)
}
function reinforce(g:Game,s:number,to:number){
  const ids=g.players[s].hand.filter(id=>!g.players[to].hand.some(i=>g.cards[id].name===g.cards[i].name))
  selectMany(g,s,'裨阙',ids,ids.length,{k:'farAssistGive',seat:s,to},{prompt:'选择他没有同名牌的手牌'})
}
export const sails:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,670,'闪袭')&&marked(g,s).some(id=>playable(g,s,'决斗',[id])&&duelTargets(g,s,id).length))
      action(opts,s,'闪袭','使用应机牌决斗','farRaid')
    if(virtual(g,s)&&playable(g,s,'杀',[]))action(opts,s,'武翊','视为使用杀','farWuyi')
    if(owns(g,s,674,'裨阙')&&!spent(g,'裨阙')&&others(g,s).some(i=>g.players[i].hand.length))
      action(opts,s,'裨阙','私看手牌并补给','farAssist')
  },
  response(g,t,opts){
    if(!virtual(g,t.seat)||!['杀','闪'].includes(t.name)||t.useSlashTo!=null&&!canSlash(g,t.seat,t.useSlashTo,[],!!t.ignoreSlashDistance))return
    opts.push(opt('skill:武翊','武翊 · 视为'+t.name,{k:'payResponse',req:t,ids:[],skill:'武翊'}))
  },
  freeUse(g,s,name){return basics.includes(name)&&level(g,s,2)},
  freeRange(g,s,_,name){return basics.includes(name)&&level(g,s,3)},
  gain(g,s){balance(g,s)},
  loss(g,s,_,zone){if(zone==='hand')balance(g,s)},
  discarded(g,s,id){
    if(s===g.active&&g.players.some((_,i)=>owns(g,i,674,'忠纯')))(g.turn.farReturned??=[]).push(id)
  },
  equip(g,s){if(owns(g,s,670,'绮胄'))push(g,{k:'farArmReady',seat:s})},
  use(g,c){
    const s=c.from
    if(c.conversion==='武翊')markRound(g,s,'武翊')
    if(c.conversion==='闪袭')for(const to of c.targets)pay(g,'闪袭'+to)
    if(c.respondOnly&&c.name==='杀')g.turn.farAnsweredSlashes=(g.turn.farAnsweredSlashes??0)+1
    if(c.conversion==='摧锋'&&c.playId!=null)(g.turn.farCrush??={})[c.playId]=g.turn.farAnsweredSlashes??0
    if(!owns(g,s,672,'武翊')||!basics.includes(c.name)||!c.ids.length||!c.ids.every(id=>cardinal(g,s,id)))return
    const f=g.players[s].flags
    f.farWuyi=[...new Set([...(f.farWuyi??[]),face(c)])]
  },
  status(g,s,priv,add){
    const ids=marked(g,s)
    if(ids.length)add({id:'farReady',label:'应机',value:ids.length,detail:'回合结束时置入弃牌堆。'+(priv?ids.map(id=>label(g,id)).join('、'):'')})
    if(level(g,s,1))add({id:'farWuyi',label:'武翊',value:known(g,s),detail:'已记录 '+g.players[s].flags.farWuyi.join('、')})
  },
  handle(g,t){
    const {seat,to,card,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':
        if(!g.turn.skipDraw&&owns(g,seat,670,'绮胄')){
          g.phase='摸牌阶段'
          return before(g,t,'farReadyDraw',{k:'farReadyDraw',seat})
        }
        return false
      case 'farReadyDraw':event(g,seat,'绮胄');readyDraw(g,seat);break
      case 'farArmReady':
        if(owns(g,seat,670,'绮胄'))chooseSeat(g,seat,'绮胄','选择一人标记应机',order(g,seat).filter(i=>g.players[i].hand.length),{k:'farArmTarget',seat})
        break
      case 'farArmTarget':
        if(seat===to)chooseCard(g,seat,'绮胄','标记一张应机',p.hand,{k:'farArmMark',seat,to},false)
        else push(g,{k:'farArmMark',seat,to,card:randomOne(g,g.players[to].hand)})
        break
      case 'farArmMark':
        if(card==null||!cardinal(g,to,card))break
        event(g,seat,'绮胄',to);ready(g,[card])
        if(p.flags.farArmed)readyDraw(g,seat)
        p.flags.farArmed=slash(g.cards[card].name)
        break
      case 'farRaid':
        chooseCard(g,seat,'闪袭','选择应机牌',marked(g,seat).filter(id=>playable(g,seat,'决斗',[id])&&duelTargets(g,seat,id).length),{k:'farRaidTo',seat});break
      case 'farRaidTo':
        chooseSeat(g,seat,'闪袭','视为对其使用决斗',duelTargets(g,seat,card),{k:'farRaidDo',seat,card});break
      case 'farRaidDo':
        push(g,{k:'cardCommit',from:seat,costs:[card],chosen:[to],name:'决斗',conversion:'闪袭'});break
      case 'farWuyi':push(g,asCard(seat,[],'杀','武翊'));break
      case 'farBalance':
        if(level(g,seat,4)){
          const n=p.hand.length-4
          if(n<0)draw(g,seat,-n)
          else if(n>0)selectMany(g,seat,'武翊',p.hand,n,{k:'westDiscard',seat},{min:n,mandatory:true})
        }
        break
      case 'nextTurn':{
        if(t.farSailsEnd)return false
        const jobs:Task[]=order(g,seat).filter(i=>canCrush(g,i)).map(s=>({k:'farCrush',seat:s,to:seat}))
        if(g.turn.farReady?.length)jobs.push({k:'farReadyEnd'})
        return !!jobs.length&&before(g,t,'farSailsEnd',...jobs)
      }
      case 'farReadyEnd':{
        const ids=g.players.flatMap((_,i)=>marked(g,i))
        delete g.turn.farReady
        for(const id of ids)discard(g,id,'move')
        break
      }
      case 'farCrush':
        if(canCrush(g,seat))offer(g,seat,'摧锋',[{k:'farCrushDo',seat,to}]);break
      case 'farCrushDo':
        markRound(g,seat,oncePerRound(g,seat,'摧锋1')?'摧锋2':'摧锋1')
        push(g,{k:'duel',name:'决斗',from:seat,to,startUse:true,uncounterable:false,conversion:'摧锋'});break
      case 'damage':
        if(!t.farCrushed&&g.turn.farCrush?.[t.playId]){
          t.farCrushed=true;t.n=(t.n??1)+g.turn.farCrush[t.playId]
        }
        return false
      case 'farAssist':
        chooseSeat(g,seat,'裨阙','观看一人手牌',others(g,seat).filter(i=>g.players[i].hand.length),{k:'farAssistSee',seat});break
      case 'farAssistSee':
        pay(g,'裨阙');event(g,seat,'裨阙',to)
        watch(g,seat,'裨阙',[...g.players[to].hand],[{k:'farAssistChoose',seat,to}]);break
      case 'farAssistChoose':reinforce(g,seat,to);break
      case 'farAssistGive':{
        const ids=batchGain(g,to,selected),n=new Set(ids.map(id=>g.cards[id].name)).size
        if(p.hand.length!==n)ask(g,seat,'裨阙 · 将手牌调整为'+n+'张？',[opt('invoke','调整手牌',{k:'farAssistAdjust',seat,n}),opt('pass','不调整')],{skill:'裨阙'})
        break
      }
      case 'farAssistAdjust':adjustHand(g,seat,t.n,'裨阙');break
      case 'endPhase':{
        if(!g.turn.farReturned||t.farLoyal)return false
        const jobs=order(g,seat).filter(i=>owns(g,i,674,'忠纯')).map(s=>({k:'farLoyal',seat:s,to:seat}))
        return !!jobs.length&&before(g,t,'farLoyal',...jobs)
      }
      case 'farLoyal':
        if(g.players[to].alive)chooseCard(g,seat,'忠纯','交还一张弃牌',g.turn.farReturned.filter((id:number)=>g.discard.includes(id)),{k:'farLoyalDo',seat,to})
        break
      case 'farLoyalDo':
        event(g,seat,'忠纯',to);moveToHand(g,to,card)
        if(cardinal(g,to,card)&&playable(g,to,g.cards[card].name,[card]))offer(g,to,'忠纯',[native(g,to,card,'忠纯')])
        break
      default:return false
    }
    return true
  }
}
