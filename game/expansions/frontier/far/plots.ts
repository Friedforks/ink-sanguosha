import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, shuffled, skill } from '../../../shared'
import { distance, inAttackRange, playable, targets } from '../../../cards'
import { cardsOf, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, slash, usable } from '../west/core'

import { asCard, randomOne } from '../west/edict'
import { zones, gainRandom, spendTurn, usedTurn, cardinal, selectTargets } from './common'

import { movableCards } from '../east/common'
import { movable } from '../../mountain'

const steps=['judgmentPhase','drawPhase','playPhase','discardPhase']
const phases=['判定','摸牌','出牌','弃牌']
function pickCosts(g:Game,s:number,selected:number[]){
  const p=g.players[s],free=usable(g,s),own=[p.hand.filter(i=>free.includes(i)),p.equip.filter(i=>free.includes(i)),p.judge]
  const opts=own.flatMap((ids,idx)=>ids.some(i=>selected.includes(i))?[]:ids.map(i=>
    opt('card:'+i,['手牌','装备','判定'][idx]+' · '+label(g,i),{k:'farPlotCost',seat:s,selected:[...selected,i]})))
  const task={k:'farPlotPhases',seat:s,selected,skip:[]}
  if(selected.length&&!opts.length){push(g,task);return}
  if(selected.length)opts.push(opt('done','选择跳过的阶段',task))
  if(opts.length)ask(g,s,'巧变 · 每种区域至多一张',[...opts,opt('pass','放弃')],{skill:'巧变',selectedCards:selected})
}
function skip(g:Game,t:Task){
  const {seat,selected,skip}=t
  if(selected.length>skip.length){
    const opts=steps.flatMap((phase,i)=>skip.includes(phase)?[]:[opt('skip:'+phase,phases[i],{...t,skip:[...skip,phase]})])
    ask(g,seat,'巧变 · 还需跳过'+(selected.length-skip.length)+'个阶段',[...opts,opt('pass','取消')],{skill:'巧变'})
    return
  }
  event(g,seat,'巧变')
  g.turn.farSkipped=skip
  for(const id of selected)discard(g,id)
}
function mark(g:Game,s:number,id:number){
  ;(g.players[s].flags.farPlotCards??=[]).push(id)
}
function move(g:Game,seat:number,name:string,owner?:number,mandatory=false){
  const opts=movableCards(g).filter(v=>owner==null||owner===v.owner).map(({owner,card})=>opt('move:'+card,
    g.players[owner].name+' · '+label(g,card),{k:'farShift',seat,owner,card,name}))
  if(!opts.length)return
  if(!mandatory)opts.push(opt('pass','取消'))
  ask(g,seat,name+' · 移动一张牌',opts,{skill:name})
}
function assault(g:Game,s:number,to:number){
  const q=g.players[to]
  if(!q.alive||usedTurn(g,s,'震袭')||!owns(g,s,656,'震袭'))return
  const n=Math.min(q.hand.length,distance(g,s,to)),targets=movableCards(g).some(c=>c.owner===to)
  const opts=[]
  if(n)opts.push(opt('discard','弃其至多'+n+'张手牌',{k:'farAmbushCost',seat:s,to,n}))
  if(targets)opts.push(opt('move','移动场上的牌',{k:'farAmbushMove',seat:s,to}))
  if(n&&targets&&(q.hp>g.players[s].hp||order(g,s).every(i=>g.players[i].hp<=q.hp)))
    opts.push(opt('both','背水 · 两项都执行',{k:'farAmbushCost',seat:s,to,n,both:true}))
  if(opts.length)ask(g,s,'震袭 · 选择效果',[...opts,opt('pass','放弃')],{skill:'震袭'})
}
function forecast(g:Game,s:number){
  return !usedTurn(g,s,'料势')&&owns(g,s,654,'料势')?usable(g,s).filter(i=>g.players[s].flags.farPlotCards?.includes(i)):[]
}
export const plots:FrontierRules={
  options(g,s,opts){
    for(const id of forecast(g,s))if(playable(g,s,'杀',[id]))opts.push(opt('liaoshi:'+id,'料势 · '+label(g,id)+'作杀',asCard(s,id,'杀','料势')))
  },
  response(g,t,opts){
    if(t.name!=='杀'&&t.name!=='闪')return
    for(const id of forecast(g,t.seat))if(!t.handLocked||!cardinal(g,t.seat,id))
      opts.push(opt('liaoshi:'+id,'料势 · '+label(g,id)+'作'+t.name,{k:'payResponse',req:t,ids:[id],skill:'料势',asNormal:true}))
  },
  loss(g,s,id){
    const f=g.players[s].flags
    if(f.farPlotCards)f.farPlotCards=f.farPlotCards.filter((i:number)=>i!==id)
  },
  use(g,c,steps){
    if(c.conversion==='料势')spendTurn(g,c.from,'料势')
    if(c.name==='杀'&&!c.respondOnly&&owns(g,c.from,656,'震袭')&&!usedTurn(g,c.from,'震袭'))
      for(const to of c.targets)steps.push({k:'farAmbush',seat:c.from,to})
  },
  range(g,s){return g.players[s].flags.farTraining??0},
  status(g,s,priv,add){
    const f=g.players[s].flags
    if(f.farTraining)add({id:'farTraining',label:'扬师',value:'+'+f.farTraining,detail:'攻击范围增加。'})
    if(priv&&f.farPlotCards?.length)add({id:'farPlotCards',label:'料势',value:f.farPlotCards.length,detail:f.farPlotCards.map((i:number)=>label(g,i)).join('、')})
    if(s===g.active&&g.turn.farSkipped?.length)add({id:'farPlot',label:'巧变',detail:'将跳过'+g.turn.farSkipped.map((k:string)=>phases[steps.indexOf(k)]).join('、')+'阶段。'})
  },
  handle(g,t){
    const {seat,from,to,card,owner,selected}=t,p=g.players[seat]
    if(g.turn.farSkipped?.includes(t.k)&&g.active===seat&&steps.includes(t.k)){
      g.turn.farSkipped=g.turn.farSkipped.filter((k:string)=>k!==t.k)
      if(!p.alive)return true
      if(t.k==='drawPhase')push(g,{k:'farPlotTake',seat})
      if(t.k==='playPhase')move(g,seat,'巧变')
      if(t.k==='discardPhase'){
        g.turn.farExtraPlay=true
        const [id]=draw(g,seat,1)
        if(id!=null)mark(g,seat,id)
      }
      return true
    }
    switch(t.k){
      case 'turnPreparation':
        if(!owns(g,seat,654,'巧变')||!zones(g,seat).length)return false
        return before(g,t,'farPlotPrepared',{k:'farPlotCost',seat,selected:[]})
      case 'farPlotCost':pickCosts(g,seat,selected);break
      case 'farPlotPhases':skip(g,t);break
      case 'farPlotTake':
        selectTargets(g,seat,'巧变',others(g,seat).filter(i=>g.players[i].hand.length),2,{k:'farPlotRob',seat});break
      case 'farPlotRob':
        for(const i of selected){
          const id=randomOne(g,g.players[i].hand)
          if(id!=null){moveToHand(g,seat,id);mark(g,seat,id)}
        }
        break
      case 'farShift':
        chooseSeat(g,seat,t.name,'移往哪名角色？',movable(g,owner,card),{...t,k:'farShiftDo'},false);break
      case 'farShiftDo':
        push(g,{k:'mountMoveCommit',seat,to,owner,card},{...t,k:'farShiftAfter',n:cardsOf(g,seat).length})
        break
      case 'farShiftAfter':
        if(t.name!=='巧变')break
        if(to===seat&&p.equip.includes(card))mark(g,seat,card)
        if(cardsOf(g,seat).length<=t.n&&g.players[to].alive&&zones(g,to).includes(card))
          offer(g,seat,'巧变',[{k:'draw',seat:to,n:2}])
        break
      case 'endPhase':
        if(!g.turn.farExtraPlay||p.hand.length<order(g,seat).length||!p.alive)return false
        delete g.turn.farExtraPlay
        // Resolve end-phase prompts first. Insert the extra play before this turn's cleanup.
        g.stack.splice(Math.max(0,g.stack.findLastIndex(q=>q.k==='nextTurn'&&q.seat===seat)+1),0,{k:'farPlotExtra',seat})
        return false
      case 'farPlotExtra':
        if(p.alive){
          g.turn.slashes=0;delete g.turn.skipPlay;delete g.turn.wineUsed
          push(g,{k:'playPhase',seat})
        }
        break
      case 'afterDamage':
        if(!owns(g,to,656,'扬师'))return false
        return before(g,t,'farTrainingSeen',{k:'farTraining',seat:to})
      case 'farTraining':
        event(g,seat,'扬师')
        if(others(g,seat).every(i=>inAttackRange(g,seat,i)))gainRandom(g,seat,i=>slash(g.cards[i].name))
        else p.flags.farTraining=(p.flags.farTraining??0)+1
        break
      case 'farAmbush':assault(g,seat,to);break
      case 'farAmbushCost':
        ask(g,seat,'震袭 · 弃置手牌数',Array.from({length:t.n},(_,i)=>opt('count:'+(i+1),'弃'+(i+1)+'张',{...t,k:'farAmbushPay',n:i+1})),{skill:'震袭'})
        break
      case 'farAmbushPay':
        event(g,seat,'震袭',to);spendTurn(g,seat,'震袭')
        for(const id of shuffled(g,g.players[to].hand).slice(0,t.n))discard(g,id)
        if(t.both)move(g,seat,'震袭',to,true)
        break
      case 'farAmbushMove':
        event(g,seat,'震袭',to);spendTurn(g,seat,'震袭');move(g,seat,'震袭',to,true);break
      default:return false
    }
    return true
  }
}

