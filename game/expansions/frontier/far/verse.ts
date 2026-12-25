import type { Game } from '../../../types'
import { addToHand, ask, discard, draw, effectiveSuit, emit, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { ruleFor } from '../../../military'
import { chooseCard } from '../../choices'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, spent, usable } from '../west/core'

import { gainRandom, cardinal, category, batchGain } from './common'

import { wineForbidden } from '../../limit-fame-warriors'
import { isProtected } from '../north/siege'

const ordinaryTrick=(name:string)=>ruleFor(name)?.type==='锦囊'
const verse=(g:Game,s:number,ids:number[])=>g.turn.farVerse===s&&ids.length>0&&ids.every(id=>effectiveSuit(g,s,id)==='梅花')
const hasPoet=(g:Game)=>g.players.some((p,i)=>p.heroId==='mobile:identity:698'||owns(g,i,698,'维清')||owns(g,i,698,'式微'))
function available(g:Game,id:number){
  if(id==null||isProtected(g,id))return false
  return g.pile.includes(id)||g.discard.includes(id)||g.table.includes(id)||g.players.some(p=>
    p.hand.includes(id)||p.judge.includes(id)||p.equip.includes(id)||p.flags.ren===id||p.flags.fields?.includes(id)||
    p.flags.westPiles&&Object.values(p.flags.westPiles).some(ids=>(ids as number[]).includes(id)))
}
function recorded(g:Game){
  return g.players.flatMap((p,i)=>{
    const card=p.flags.farFirstTrick
    return available(g,card)?[{card,who:i}]:[]
  })
}
function freeze(g:Game,s:number,card:number){
  const f=g.players[s].flags
  ;(f.farCupLocks??={})[card]=true
  event(g,s,'愁醴')
}
function enter(g:Game,s:number,ids:number[]){
  if(!owns(g,s,698,'式微'))return
  const f=g.players[s].flags
  f.farClubs=(f.farClubs??0)+ids.filter(id=>effectiveSuit(g,s,id)==='梅花').length
  if(f.farClubs>=7&&!f.farRealm){
    f.farRealm=true
    event(g,s,'式微')
    emit(g,{type:'status',to:s,label:'进入幽思境'})
  }
}
function cup(g:Game,s:number,card:number){
  const suit=effectiveSuit(g,s,card)
  const opts=[opt('cup','生成同花色愁醴',{k:'farCupDo',seat:s,card,suit})]
  if(g.pile.some(i=>g.cards[i].suit===suit))opts.unshift(opt('find','随机取得该花色两张牌',{k:'farCupDo',seat:s,card,suit,find:true}))
  ask(g,s,'黍离 · '+label(g,card),[...opts,opt('pass','取消')],{skill:'黍离'})
}
function lastTricks(g:Game,s:number){
  if(!owns(g,s,698,'式微')||!g.players[s].flags.farRealm)return
  const ids:number[]=g.discard.filter(i=>g.turn.farRemains?.[i]&&ordinaryTrick(g.cards[i].name))
  if(!ids.length)return
  event(g,s,'式微')
  batchGain(g,s,ids)
  if(ids.some(i=>g.cards[i].suit==='梅花'))gainRandom(g,s,i=>category(g.cards[i].name)==='锦囊')
}
export const verseRules:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,698,'维清')&&!spent(g,'维清')&&recorded(g).length)action(opts,s,'维清','取回一人首次使用的普通锦囊','farVerse')
    if(owns(g,s,698,'黍离')&&!spent(g,'黍离')&&usable(g,s).some(id=>!isProtected(g,id)))action(opts,s,'黍离','弃牌后取同花色牌或生成愁醴','farCup')
  },
  response(g,t,opts){
    if(t.name!=='桃'||t.dyingSeat!==t.seat||t.handLocked||wineForbidden(g,t.seat))return
    const p=g.players[t.seat]
    for(const id of usable(g,t.seat,true))if(g.cards[id].name==='愁醴'&&!p.flags.farCupLocks?.[id])
      opts.push(opt('card:'+id,label(g,id)+' · 用酒自救',{k:'payResponse',req:{...t,name:'酒'},ids:[id],skill:'愁醴'}))
  },
  blocked(g,s,name,ids){return name==='愁醴'||name==='酒'&&ids.some(i=>g.players[s].flags.farCupLocks?.[i])},
  exempt(g,s,id){return g.cards[id].name==='愁醴'},
  limit(g,s){return g.players[s].hand.filter(i=>g.cards[i].name==='愁醴').length},
  freeUse(g,s,_,ids){return verse(g,s,ids)},
  freeRange(g,s,_,__,ids){return verse(g,s,ids)},
  freeSlash(g,s,ids){return verse(g,s,ids)},
  flip(g,s){
    const f=g.players[s].flags
    if(f.farRealm){delete f.farRealm;f.farClubs=0;emit(g,{type:'status',to:s,label:'离开幽思境'})}
    for(const i of order(g,s))if(owns(g,i,698,'维清'))push(g,{k:'skillEvent',seat:i,name:'维清'},{k:'draw',seat:i,n:1})
  },
  gain(g,s,ids){
    if(g.turn.farConsuming)for(const i of ids)delete g.turn.farConsuming[i]
    enter(g,s,ids)
  },
  loss(g,s,id,zone){
    if(zone==='hand'&&g.players[s].flags.farCupLocks?.[id])delete g.players[s].flags.farCupLocks[id]
  },
  inDiscard(g,_,id){
    if(!ordinaryTrick(g.cards[id].name)||!hasPoet(g))return
    if(g.turn.farConsuming?.[id]){
      delete g.turn.farConsuming[id]
      if(g.turn.farRemains)delete g.turn.farRemains[id]
    }else (g.turn.farRemains??={})[id]=true
  },
  use(g,c,pre,after){
    if(c.respondOnly)return
    const {from,name,ids}=c,f=g.players[from].flags
    if(name==='酒'&&ids.length===1&&g.cards[ids[0]].name==='愁醴'&&cardinal(g,from,ids[0]))
      after.push({k:'farCupReturn',seat:from,card:ids[0]})
    if(f.farCupLocks&&category(name)==='锦囊'&&ids.length){
      for(const key of Object.keys(f.farCupLocks))if(ids.every(i=>effectiveSuit(g,from,i)===g.cards[+key].suit))delete f.farCupLocks[key]
    }
    if(!hasPoet(g))return
    for(const id of ids)if(ordinaryTrick(g.cards[id].name))(g.turn.farConsuming??={})[id]=true
    if(f.farFirstTrick!=null||!ordinaryTrick(name)||ids.length!==1||g.cards[ids[0]].name!==name||c.conversion&&c.conversion!=='忠纯'&&c.conversion!=='箜声')return
    f.farFirstTrick=ids[0]
    for(const s of order(g,from))if(owns(g,s,698,'维清'))after.push({k:'skillEvent',seat:s,name:'维清'},{k:'draw',seat:s,n:1})
  },
  status(g,s,priv,add){
    const f=g.players[s].flags
    if(g.turn.farVerse===s)add({id:'farVerse',label:'维清',detail:'本回合使用梅花牌不限距离和次数。'})
    if(owns(g,s,698,'式微'))add({id:'farRealm',label:f.farRealm?'幽思境':'式微',value:f.farClubs??0,detail:f.farRealm?'每回合结束时收取未因使用进入弃牌堆的普通锦囊，翻面后退出。':'已获得梅花牌数，满七张进入幽思境。'})
    const locked=Object.keys(f.farCupLocks??{}).map(Number)
    if(priv&&locked.length)add({id:'farCupLock',label:'愁醴待解',value:locked.length,detail:'使用同花色锦囊后恢复使用。'+locked.map(id=>label(g,id)).join('、')})
  },
  handle(g,t){
    const {seat,card,suit}=t,p=g.players[seat]
    switch(t.k){
      case 'farVerse':{
        const opts=recorded(g).map(({card,who})=>opt('first:'+who,g.players[who].name+' · '+label(g,card),{k:'farVerseTake',seat,card,who}))
        ask(g,seat,'维清 · 获得原牌',[...opts,opt('pass','取消')],{skill:'维清'});break
      }
      case 'farVerseTake':
        if(!available(g,card))break
        pay(g,'维清');event(g,seat,'维清',t.who)
        if(!cardinal(g,seat,card))moveToHand(g,seat,card)
        ask(g,seat,'维清 · 是否翻面并解除梅花牌距离与次数限制？',[opt('flip','翻面',{k:'farVerseFlip',seat}),opt('pass','不翻面')],{skill:'维清'})
        break
      case 'farVerseFlip':g.turn.farVerse=seat;push(g,{k:'windFlip',seat});break
      case 'farCup':
        chooseCard(g,seat,'黍离','选择弃置牌',usable(g,seat).filter(id=>!isProtected(g,id)),{k:'farCupChoice',seat});break
      case 'farCupChoice':cup(g,seat,card);break
      case 'farCupDo':{
        if(!usable(g,seat).includes(card)||isProtected(g,card))break
        pay(g,'黍离');event(g,seat,'黍离');discard(g,card)
        if(t.find)gainRandom(g,seat,i=>g.cards[i].suit===suit,2)
        else{
          // The published profile fixes the suit only. Do not rewrite a physical 酒.
          const id=g.cards.length
          g.cards.push({id,name:'愁醴',suit,rank:0})
          addToHand(g,seat,id)
        }
        break
      }
      case 'farCupReturn':
        if(p.alive&&g.discard.includes(card)){moveToHand(g,seat,card);freeze(g,seat,card)}
        break
      case 'nextTurn':{
        if(t.farLastTricks||!g.turn.farRemains)return false
        const jobs=order(g,seat).filter(i=>g.players[i].flags.farRealm).map(i=>({k:'farLastTricks',seat:i}))
        return !!jobs.length&&before(g,t,'farLastTricks',...jobs)
      }
      case 'farLastTricks':lastTricks(g,seat);break
      default:return false
    }
    return true
  }
}
