import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, opt, order, push, skill } from '../../../shared'
import { attackRange, targets } from '../../../cards'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, slash, spent, usable } from '../west/core'
import { kind } from '../west/campaign'

import { basics, skillNames } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { spendTurn, usedTurn, selectTargets } from './common'

const formula=['体力值','已损失体力','存活人数']
function measure(g:Game,s:number,mode:string|undefined,init:number){
  const p=g.players[s]
  return mode===formula[0]?p.hp:mode===formula[1]?p.maxHp-p.hp:mode===formula[2]?order(g,s).length:init
}
function sizeOf(g:Game,s:number){const p=g.players[s];return Math.min(3,Math.max(1,p.maxHp-p.hp))}
function fierce(g:Game,s:number){
  const p=g.players[s]
  p.flags.farAttackRange=measure(g,s,p.flags.farSecond,attackRange(g,s))
}
function collect(g:Game,s:number,id:number){
  const p=g.players[s]
  if(p.flags.farAttackRange==null)fierce(g,s)
  if(usedTurn(g,s,'战烈')>=p.flags.farAttackRange)return
  spendTurn(g,s,'战烈')
  push(g,{k:'farCollect',seat:s,card:id,movementTrigger:true})
}
function crown(g:Game,s:number,id:number){
  const p=g.players[s],suits=p.flags.farCrown??=[],suit=g.cards[id].suit
  if(!suits.includes(suit))suits.push(suit)
  if(suits.length===4&&p.maxHp<8){
    p.flags.farCrown=[];p.maxHp++;event(g,s,'镇边')
  }
}
function outburst(g:Game,s:number,id:number){
  let job=g.stack.at(-1)
  if(job?.k!=='farBurst'||job.seat!==s){
    job={k:'farBurst',seat:s,basics:0,other:0,movementTrigger:true}
    push(g,job)
  }
  if(kind(g,id)==='基本')job.basics++
  else job.other++
}
function mounts(g:Game,s:number){
  return targets(g,s,'杀',[])
}
const modes=['额外目标','增伤','响应须弃牌','摸两张']
function pickBonuses(g:Game,t:Task){
  const {seat,chosen,max}=t
  const opts=modes.flatMap((title,i)=>chosen.includes(i)||i===0&&mounts(g,seat).length<2?[]:
    [opt('mode:'+i,title,{...t,chosen:[...chosen,i]})])
  const next={...t,k:'farBlazeTargets'}
  if(chosen.length>=max||!opts.length){push(g,next);return}
  ask(g,seat,'战烈 · 选择至多'+max+'项强化',[...opts,opt('done','选择目标',next),opt('pass','取消')],{skill:'战烈'})
}
function stage(g:Game,t:Task){
  const own=t.seat===t.to,key=own?'雄进自':'雄进他'
  if(owns(g,t.seat,601,'雄进')&&!oncePerRound(g,t.seat,key))
    offer(g,t.seat,'雄进',[{...t,k:'farAdvance',key,own}])
}
export const valour:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,600,'酣战')&&!spent(g,'酣战')&&targets(g,s,'决斗',[]).length)action(opts,s,'酣战','双方补手牌后决斗','farChallenge')
    if(owns(g,s,600,'振锋')&&!g.players[s].flags.farVow)action(opts,s,'振锋','限定技 · 回复体力或重定技能基准','farVow')
  },
  limit(g,s){return owns(g,s,601,'镇边')?g.players[s].maxHp-g.players[s].hp:0},
  inDiscard(g,source,id){
    const use=g.turn.farUsedCards?.[id],isSlash=slash(g.cards[id].name)
    if(use)delete g.turn.farUsedCards[id]
    for(let s=0;s<g.players.length;s++){
      if(isSlash&&owns(g,s,600,'战烈'))collect(g,s,id)
      if(!use&&owns(g,s,601,'镇边'))crown(g,s,id)
      if(owns(g,s,601,'暴袭'))outburst(g,s,id)
    }
  },
  use(g,c,_,after){
    if(!c.respondOnly&&c.ids.length&&g.players.some((_,i)=>owns(g,i,601,'镇边')))
      for(const id of c.ids)(g.turn.farUsedCards??={})[id]=true
    if(c.conversion==='战烈'){
      if(g.turn.farBlaze?.includes(2))(g.turn.farTax??={})[c.playId!]=true
      if(g.turn.farBlaze?.includes(3))after.push({k:'draw',seat:c.from,n:2})
    }
  },
  response(g,t,options){
    if(!g.turn.farTax?.[t.playId]||t.farTaxPaid||!options.length)return
    const ids=usable(g,t.seat)
    if(!ids.length){options.splice(0);return}
    options.splice(0,options.length,opt('tax','战烈 · 弃一张牌以响应',{k:'farBlazeTax',seat:t.seat,req:t,ids}))
  },
  endPlay(g,s,steps){
    if(owns(g,s,600,'战烈')&&g.players[s].flags.farBlaze>0&&mounts(g,s).length)
      steps.push({k:'farBlazeOffer',seat:s})
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(f.farBlaze)add({id:'farBlaze',label:'烈',value:f.farBlaze,detail:'战烈可用强化 '+Math.floor(f.farBlaze/3)+' 项。'})
    if(f.farVow)add({id:'farVow',label:'振锋',detail:f.farFirst||f.farSecond?'酣战按'+(f.farFirst??'原值')+'，战烈按'+(f.farSecond??'原值')+'。':'限定技已用。'})
    if(f.farCrown?.length)add({id:'farCrown',label:'镇边',value:f.farCrown.length,detail:f.farCrown.join('、')})
    if(g.active===s&&g.turn.farDiscardKind)add({id:'farDiscardKind',label:'雄进',detail:'弃牌阶段开始弃尽'+g.turn.farDiscardKind+'。'})
  },
  handle(g,t){
    const {seat,to,selected,card,code}=t,p=g.players[seat]
    switch(t.k){
      case 'startTurn':
        for(const i of order(g,seat))if(owns(g,i,600,'战烈'))fierce(g,i)
        return false
      case 'farCollect':
        if(g.discard.includes(card)&&owns(g,seat,600,'战烈')&&(p.flags.farBlaze??0)<6){
          p.flags.farBlaze=(p.flags.farBlaze??0)+1;event(g,seat,'战烈')
        }
        break
      case 'farChallenge':
        chooseSeat(g,seat,'酣战','与一人补牌后决斗',targets(g,seat,'决斗',[]),{k:'farChallengeDo',seat});break
      case 'farChallengeDo':{
        pay(g,'酣战');event(g,seat,'酣战',to)
        const jobs=[seat,to].map(s=>({k:'draw',seat:s,n:Math.min(3,Math.max(0,measure(g,s,p.flags.farFirst,g.players[s].maxHp)-g.players[s].hand.length))}))
        push(g,...jobs,{k:'duel',from:seat,to,name:'决斗',conversion:'酣战',startUse:true,uncounterable:false})
        break
      }
      case 'farVow':{
        const opts=[]
        if(p.hp<p.maxHp)opts.push(opt('heal','回复两点体力',{k:'farVowDone',seat,heal:true}))
        if(owns(g,seat,600,'酣战')||owns(g,seat,600,'战烈'))opts.push(opt('change','修改酣战与战烈',{k:'farVowSelect',seat}))
        ask(g,seat,'振锋 · 限定技',[...opts,opt('pass','取消')],{skill:'振锋'})
        break
      }
      case 'farVowSelect':
        if(owns(g,seat,600,'酣战'))skillNames(g,seat,'酣战',formula,{k:'farVowSecond',seat})
        else push(g,{k:'farVowSecond',seat})
        break
      case 'farVowSecond':
        if(owns(g,seat,600,'战烈'))skillNames(g,seat,'战烈',formula,{k:'farVowDone',seat,first:code})
        else push(g,{k:'farVowDone',seat,first:code})
        break
      case 'farVowDone':
        p.flags.farVow=true;event(g,seat,'振锋')
        if(t.heal)push(g,{k:'heal',to:seat,from:seat,n:2})
        else {p.flags.farFirst=t.first;p.flags.farSecond=code}
        break
      case 'farBlazeOffer':
        offer(g,seat,'战烈',[{k:'farBlazeBonus',seat,chosen:[],max:Math.floor(p.flags.farBlaze/3)}]);break
      case 'farBlazeBonus':pickBonuses(g,t);break
      case 'farBlazeTargets':
        selectTargets(g,seat,'战烈',mounts(g,seat),t.chosen.includes(0)?2:1,{...t,k:'farBlazeStrike'});break
      case 'farBlazeStrike':
        p.flags.farBlaze=0;g.turn.farBlaze=t.chosen
        push(g,{k:'cardCommit',from:seat,chosen:selected,costs:[],name:'杀',conversion:'战烈',freeSlash:true,soulBonus:t.chosen.includes(1)?1:0})
        break
      case 'farBlazeTax':
        ask(g,seat,'战烈 · 额外弃一张牌后响应',[
          ...t.ids.map((id:number)=>opt('card:'+id,label(g,id),{k:'farDiscardOne',seat,card:id},{...t.req,farTaxPaid:true})),
          opt('pass','不响应',...t.req.failure)],{skill:'战烈'})
        break
      case 'playPhase':{
        if(!p.alive||g.turn.skipPlay||t.farAdvance)return false
        const jobs=order(g,seat).filter(i=>owns(g,i,601,'雄进')&&!oncePerRound(g,i,i===seat?'雄进自':'雄进他')).map(i=>({k:'farAdvanceOffer',seat:i,to:seat}))
        return jobs.length?before(g,t,'farAdvance',...jobs):false
      }
      case 'farAdvanceOffer':stage(g,t);break
      case 'farAdvance':
        markRound(g,seat,t.key);draw(g,to,sizeOf(g,seat))
        g.turn.farDiscardKind=t.own?'非基本牌':'基本牌'
        break
      case 'discardPhase':
        if(!g.turn.farDiscardKind||t.farDiscardPaid||g.turn.skipDiscard)return false
        return before(g,t,'farDiscardPaid',{k:'farAdvancePay',seat})
      case 'farAdvancePay':
        for(const id of usable(g,seat))if((kind(g,id)==='基本')===(g.turn.farDiscardKind==='基本牌'))discard(g,id)
        delete g.turn.farDiscardKind;break
      case 'farBurst':{
        if(!owns(g,seat,601,'暴袭')||p.maxHp<2||!usable(g,seat,true).length)break
        const jobs=[]
        if(t.basics>=2&&!oncePerRound(g,seat,'暴袭决斗'))jobs.push({k:'farBurstPick',seat,name:'决斗'})
        if(t.other>=2&&!oncePerRound(g,seat,'暴袭杀'))jobs.push({k:'farBurstPick',seat,name:'杀'})
        push(g,...jobs);break
      }
      case 'farBurstPick':
        if(p.maxHp>1&&p.alive)chooseCard(g,seat,'暴袭','减一点体力上限，把一张手牌当'+t.name,usable(g,seat,true).filter(i=>targets(g,seat,t.name,[i]).length),{...t,k:'farBurstAim'})
        break
      case 'farBurstAim':chooseSeat(g,seat,'暴袭','指定'+t.name+'目标',targets(g,seat,t.name,[card]),{...t,k:'farBurstUse'});break
      case 'farBurstUse':
        p.maxHp--;p.hp=Math.min(p.maxHp,p.hp);markRound(g,seat,'暴袭'+t.name)
        push(g,{k:'cardCommit',from:seat,costs:[card],chosen:[to],name:t.name,freeSlash:true,conversion:'暴袭'})
        break
      default:return false
    }
    return true
  }
}

