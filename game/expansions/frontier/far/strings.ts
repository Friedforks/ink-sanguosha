import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, label, opt, order, push, skill } from '../../../shared'
import { playable, targets } from '../../../cards'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, contest, event, pile, selectMany, slash, storeCards, usable } from '../west/core'

import { randomOne, basics, ordinary } from '../west/edict'
import { changeOne } from '../east/contests'
import { spendTurn, usedTurn, batchGain, native } from './common'

import { isProtected } from '../north/siege'
import { contestRank } from '../../mobile-debate'
import { nextSeat } from '../../../shared'

const box=(s:number)=>'箜声·'+(s+1)
function instrument(g:Game,s:number){
  const active=g.active
  if(!owns(g,s,663,'箜声')||!g.players[active].alive)return
  const ids=cardsOf(g,active).filter(id=>!isProtected(g,id))
  if(active===s)selectMany(g,s,'箜声',ids,ids.length,{k:'farStringsStore',seat:s,to:s})
  else if(ids.length){
    const opts=ids.map((_,i)=>opt('count:'+(i+1),'扣置'+(i+1)+'张',{k:'farStringsPick',seat:s,to:active,n:i+1,selected:[]}))
    ask(g,s,'箜声 · 选择扣置的牌数',[...opts,opt('pass','放弃')],{skill:'箜声'})
  }
}
function pickHidden(g:Game,t:Task){
  const {seat,to,n,selected}=t
  const p=g.players[to],opts:Option[]=[]
  // All identities stay private until the group has been chosen.
  const hands=p.hand.filter(id=>!selected.includes(id))
  if(hands.length)opts.push(opt('hand','随机手牌',{...t,k:'farStringsBlind'}))
  for(const id of p.equip.filter(i=>!selected.includes(i)&&!isProtected(g,i)))
    opts.push(opt('card:'+id,label(g,id),{...t,selected:[...selected,id]}))
  if(!opts.length||selected.length===n){push(g,{k:'farStringsStore',seat,to,selected});return}
  ask(g,seat,'箜声 · 还需选择'+(n-selected.length)+'张',opts,{skill:'箜声'})
  g.decision!.privateToActor=true
}
function returnStrings(g:Game,s:number,to:number){
  const ids=[...pile(g,to,box(s))]
  if(!ids.length)return
  push(g,{k:'farStringsReturn',seat:s,to})
  if(!owns(g,s,663,'箜声'))return
  const legal=ids.filter(id=>playable(g,s,g.cards[id].name,[id]))
  chooseCard(g,s,'箜声','使用一张，其余归还',legal,{k:'farStringsUse',seat:s,to})
  if(g.decision)g.decision.privateToActor=true
}
function ending(g:Game,s:number){
  const marks:number[]=g.players[s].flags.farAffinity??[]
  delete g.players[s].flags.farAffinity
  const listed=order(g,s).filter(i=>marks.includes(i)),untouched=order(g,s).filter(i=>!marks.includes(i))
  const opts:Option[]=[]
  if(marks.length===1&&listed.length&&g.players[listed[0]].hp<g.players[listed[0]].maxHp)
    opts.push(opt('heal','回复'+g.players[listed[0]].name+'一点体力',{k:'heal',from:s,to:listed[0],n:1}))
  if(untouched.length===1)opts.push(opt('lose','令'+g.players[untouched[0]].name+'失去一点体力',{k:'loseHp',to:untouched[0],n:1}))
  if(opts.length)ask(g,s,'良姻 · 轮次结束',[...opts,opt('pass','放弃')],{skill:'良姻'})
}
function wager(g:Game,t:Task){
  const {seat,to,first,second}=t
  const jobs:Task[]=[]
  for(const s of order(g,g.active))if(owns(g,s,664,'瞻势')){
    const ids=usable(g,s).filter(i=>i!==first&&i!==second)
    if(ids.length)jobs.push({k:'farBet',seat:s,participants:[seat,to],ids})
  }
  if(!jobs.length)return false
  push(g,...jobs,{...t,farBets:true},{k:'farBetsPay',first,second})
  return true
}
const seal=(a:number,b:number)=>a+','+b
function repeat(g:Game,t:Task){
  const count=g.turn.farEcho?.[t.playId]
  if(!count||!['cardSlashGroup','cardCounter','cardEffect','heal','slash','duel'].includes(t.k))return
  delete g.turn.farEcho[t.playId]
  for(let i=0;i<count;i++)push(g,structuredClone(t))
}
export const strings:FrontierRules={
  event(g,e){
    if(e.type==='heal'&&e.to!=null&&owns(g,e.to,663,'箜声'))push(g,{k:'farStrings',seat:e.to})
  },
  hpLost(g,t){
    if(t.k==='loseHp'&&owns(g,t.to,663,'箜声'))push(g,{k:'farStrings',seat:t.to})
  },
  use(g,c,steps){
    if(c.respondOnly||!c.playId||c.targets.length!==1||c.from===c.targets[0]||(!basics.includes(c.name)&&!ordinary.includes(c.name)))return
    const a=c.from,b=c.targets[0]
    for(const seat of [a,b]){
      const key='负隅'+(seat===a?'出':'入')
      if(owns(g,seat,664,'负隅')&&!usedTurn(g,seat,key))steps.push({k:'farStand',seat,a,b,playId:c.playId,key})
    }
  },
  handle(g,t){
    const {seat,to,card,selected,playId,a,b,first,second}=t,p=g.players[seat]
    if(playId!=null&&g.turn.farEcho)repeat(g,t)
    switch(t.k){
      case 'turnPreparation':
        return owns(g,seat,663,'箜声')&&before(g,t,'farStringsPrepare',{k:'farStrings',seat})
      case 'endPhase':{
        const jobs=g.players.flatMap((_,s)=>pile(g,seat,box(s)).length?[{k:'farStringsEnd',seat:s,to:seat}]:[])
        return !!jobs.length&&before(g,t,'farStringsEnd',...jobs)
      }
      case 'nextTurn':{
        if(t.farAffinityEnd||g.turn.extraTo!=null||g.turn.extraQueue?.length||g.turn.pendingExtras?.length)return false
        const next=order(g,g.turn.returnTo??nextSeat(g,seat))[0]
        if(g.mode==='team3v3'?g.competition!.acted.length<order(g,g.active).length:g.competition?next!==order(g,g.competition.first)[0]:g.players[next]?.role!=='主公')return false
        const jobs=order(g,seat).filter(i=>owns(g,i,663,'良姻')).map(seat=>({k:'farAffinityEnd',seat}))
        return !!jobs.length&&before(g,t,'farAffinityEnd',...jobs)
      }
      case 'farStrings':instrument(g,seat);break
      case 'farStringsPick':pickHidden(g,t);break
      case 'farStringsBlind':
        push(g,{...t,k:'farStringsPick',selected:[...selected,randomOne(g,g.players[to].hand.filter(i=>!selected.includes(i)))]});break
      case 'farStringsStore':
        event(g,seat,'箜声',to);storeCards(g,to,box(seat),selected);break
      case 'farStringsEnd':returnStrings(g,seat,to);break
      case 'farStringsUse':push(g,native(g,seat,card,'箜声'));break
      case 'farStringsReturn':
        if(g.players[to].alive)batchGain(g,to,pile(g,to,box(seat)));break
      case 'farAffinity':
        if(owns(g,seat,663,'良姻'))chooseSeat(g,seat,'良姻',t.gain?'令一人摸一张':'令一人弃一张',order(g,seat).filter(i=>t.gain||usable(g,i).length),{...t,k:'farAffinityDo'})
        break
      case 'farAffinityDo':
        event(g,seat,'良姻',to)
        p.flags.farAffinity=[...new Set([...(p.flags.farAffinity??[]),to])]
        if(t.gain)draw(g,to,1)
        else chooseCard(g,to,'良姻','选择要弃的牌',usable(g,to),{k:'farDiscardOne',seat:to},false)
        break
      case 'farAffinityEnd':ending(g,seat);break
      case 'farStand':
        if(!usedTurn(g,seat,t.key)&&g.players[a].hand.length&&g.players[b].hand.length&&!skill(g,b,'谦节'))
          offer(g,seat,'负隅',[{...t,k:'farStandDo'}])
        break
      case 'farStandDo':
        spendTurn(g,seat,t.key);contest(g,a,b,'负隅',{k:'farStandDone',seat,playId});break
      case 'farStandDone':{
        const win=seat===a?t.won:!t.won&&!t.tied
        if(t.won){const e=g.turn.farEcho??={};e[playId]=(e[playId]??0)+1}
        else changeOne(g,playId,b,'负隅')
        if(p.flags.farLastStand===win)draw(g,seat,2)
        p.flags.farLastStand=win
        break
      }
      case 'fireContestReveal':
        if(!t.farBets&&wager(g,t))return true
        if(g.turn.farBets?.[seal(first,second)]){
          const l=contestRank(g,seat,first),r=contestRank(g,to,second)
          g.turn.farBets[seal(first,second)].winner=l===r?null:l>r?seat:to
        }
        return false
      case 'farBet':
        selectMany(g,seat,'瞻势',t.participants,Math.min(2,t.ids.length),{...t,k:'farBetCost'},{seats:true});break
      case 'farBetCost':
        selectMany(g,seat,'瞻势',t.ids,selected.length,{...t,k:'farBetDo',bet:selected},{min:selected.length});break
      case 'farBetDo':{
        const reveal=g.stack.findLast(x=>x.k==='fireContestReveal'&&x.farBets)
        if(!reveal)break
        const wagers=(g.turn.farBets??={})[seal(reveal.first,reveal.second)]??={bets:[]}
        wagers.bets.push({seat,bet:t.bet});event(g,seat,'瞻势')
        for(const id of selected)discard(g,id)
        break
      }
      case 'farBetsPay':{
        const bets=g.turn.farBets?.[seal(first,second)]
        if(!bets)break
        for(const row of bets.bets)if(row.bet.includes(bets.winner)&&g.players[row.seat].alive)draw(g,row.seat,3)
        delete g.turn.farBets[seal(first,second)]
        break
      }
      default:return false
    }
    return true
  }
}
