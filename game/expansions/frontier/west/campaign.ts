import type { Game, Task } from '../../../types'
import { addToEquip, ask, discard, draw, label, moveToHand, opt, order, push, red, remove, takeTop } from '../../../shared'
import { canSlash, inAttackRange, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { disabled } from '../../thunder'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, spent, storeCards, usable } from './core'

export function kind(g:Game,id:number){
  const type=ruleFor(g.cards[id].name)?.type
  return type==='基本'?'基本':type==='延时'||type==='锦囊'?'锦囊':'装备'
}
export function blackStrike(g:Game,seat:number,name:string,ids:number[]){
  return name==='杀'||ruleFor(name).type==='锦囊'&&ids.length>0&&ids.every(id=>!red(g,id,seat))
}
function skip(g:Game,t:Task){
  const s=t.seat,p=g.players[s]
  if(t.westVigor||!owns(g,s,181,'奋励'))return false
  const draw=t.k==='drawPhase',play=t.k==='playPhase'
  if(draw&&g.turn.skipDraw||play&&g.turn.skipPlay||!draw&&!play&&!p.equip.length)return false
  const field=(i:number)=>draw?g.players[i].hand.length:play?g.players[i].hp:g.players[i].equip.length
  if(order(g,s).some(i=>field(i)>field(s)))return false
  const phase=draw?'摸牌':play?'出牌':'弃牌'
  ask(g,s,'奋励 · 是否跳过'+phase+'阶段？',[
    opt('invoke','跳过'+phase,{k:'westVigor',seat:s,phase}),
    opt('pass','正常执行',{...t,westVigor:true})
  ],{skill:'奋励'})
  return true
}
function borrow(g:Game,s:number,to:number){
  const p=g.players[s]
  return g.players[to].equip.filter(id=>{
    const type=ruleFor(g.cards[id].name).type
    return !disabled(g,s,type)&&!p.equip.some(i=>ruleFor(g.cards[i].name).type===type)
  })
}
function playStart(g:Game,s:number){
  const tasks:Task[]=[]
  for(const i of order(g,s)){
    if(i!==s&&owns(g,i,174,'司敌')&&pile(g,i,'钤').length)tasks.push({k:'westBlock',seat:i,to:s})
    if(i!==s&&owns(g,i,179,'献图'))tasks.push({k:'westMap',seat:i,to:s})
    if(i===s&&owns(g,i,179,'强识'))tasks.push({k:'westKnow',seat:s})
  }
  return tasks
}
function finish(g:Game,seat:number){
  const steps:Task[]=[]
  if(owns(g,seat,181,'平寇')){
    const n=(g.turn.westSkipped??0)+Number(!!g.turn.skipPlay)+Number(!!g.turn.skipDraw)
    if(n)steps.push({k:'westPacify',seat,n})
  }
  if(!g.turn.westOtherTarget)for(const i of others(g,seat))
    if(owns(g,i,184,'窃听'))steps.push({k:'westListen',seat:i,to:seat})
  return steps
}
export const campaign:FrontierRules={
  options(g,seat,opts){
    const p=g.players[seat]
    if(owns(g,seat,184,'献州')&&!p.flags.westProvince&&p.equip.length&&others(g,seat).length)
      action(opts,seat,'献州','交出全部装备，接受治疗或令其攻击','westProvince')
  },
  slashBonus(g,seat){return g.active===seat&&g.phase==='出牌阶段'?-(g.turn.westBlock??0):0},
  freeRange(g,from,_to,name,costs){
    return name==='兵粮寸断'&&costs.length===1&&g.discard.includes(costs[0])&&owns(g,from,175,'慎断')
  },
  changeTargets(g,t,current){
    const {from,name,costs}=t
    if(t.westSlander||g.phase!=='出牌阶段'||from!==g.active||!owns(g,from,180,'谮毁')||
      spent(g,'谮毁')||current.length!==1||!blackStrike(g,from,name,costs))return false
    const candidates=targets(g,from,name,costs).filter(i=>i!==current[0])
    if(!candidates.length)return false
    const next={...t,westSlander:true}
    ask(g,from,'谮毁 · 令另一名角色交牌代你用牌或成为目标',[
      ...candidates.map(to=>opt('target:'+to,g.players[to].name,{k:'westSlander',seat:from,to,next,current})),opt('pass','放弃',next)
    ],{skill:'谮毁',selectedSeats:current})
    return true
  },
  use(g,c,before){
    if(c.respondOnly)return
    if(c.name==='闪')for(const i of new Set([c.from,g.active]))if(owns(g,i,174,'司敌'))
      before.push({k:'westBell',seat:i})
    if(c.from===g.active){
      if(c.targets.some(i=>i!==c.from))g.turn.westOtherTarget=true
      if(g.turn.westKnow){
        const type=ruleFor(c.name).type
        if(g.turn.westKnow===(type==='基本'?'基本':['锦囊','延时'].includes(type)?'锦囊':'装备'))
          before.push({k:'westKnown',seat:c.from})
      }
    }
  },
  discarded(g,seat,id){
    if(seat!=null&&owns(g,seat,175,'慎断')&&kind(g,id)==='基本'&&!red(g,id,seat))
      push(g,{k:'westShortage',seat,card:id,movementTrigger:true})
  },
  death(g,_seat,killer){
    if(killer===g.active&&g.phase==='出牌阶段')g.turn.westKilled=true
  },
  event(g,e){
    if(e.type==='damage'&&e.from!=null&&e.from===g.turn.westBrave?.seat&&e.to===g.turn.westBrave?.to)g.turn.westBrave.hit=true
  },
  endPlay(g,seat,steps){
    if(g.turn.westMap?.length)steps.push({k:'westMapEnd',seat})
  },
  handle(g,t){
    const {seat,card,to,from,next,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':return skip(g,t)
      case 'discardPhase':
        if(g.turn.westMap?.length)return before(g,t,'westMapEnd',{k:'westMapEnd',seat})
        return skip(g,t)
      case 'playPhase':{
        if(t.westCampaign||g.turn.skipPlay||!p.alive)return false
        if(skip(g,t))return true
        delete g.turn.westBlock;delete g.turn.westKilled
        const steps=playStart(g,seat)
        return steps.length>0&&before(g,t,'westCampaign',...steps)
      }
      case 'westBell':
        offer(g,seat,'司敌',[{k:'westBellTake',seat}]);break
      case 'westBellTake':{
        const id=takeTop(g)
        if(id!=null){storeCards(g,seat,'钤',[id]);reveal(g,'show','司敌 · 钤',[id],{seat})}
        break
      }
      case 'westBlock':
        chooseCard(g,seat,'司敌','移去钤令本阶段出杀次数减一',pile(g,seat,'钤'),{k:'westBlockPay',seat,to})
        break
      case 'westBlockPay':
        event(g,seat,'司敌',to);discard(g,card,'move')
        g.turn.westBlock=(g.turn.westBlock??0)+1
        break
      case 'westShortage':
        if(g.discard.includes(card)&&p.alive)
          chooseSeat(g,seat,'慎断','将'+label(g,card)+'当兵粮寸断使用',targets(g,seat,'兵粮寸断',[card]),{k:'westShortageUse',seat,card})
        break
      case 'westShortageUse':
        push(g,{k:'cardCommit',from:seat,name:'兵粮寸断',conversion:'慎断',chosen:[to],costs:[card]})
        break
      case 'judgmentPhase':{
        if(t.westBrave||!p.alive||!p.judge.length)return false
        const seats=others(g,seat).filter(i=>owns(g,i,175,'勇略')&&inAttackRange(g,i,seat))
        return !!seats.length&&before(g,t,'westBrave',...seats.map(i=>({k:'westBrave',seat:i,to:seat})))
      }
      case 'westBrave':
        chooseCard(g,seat,'勇略','弃置对方一张判定牌并使用杀',g.players[to].judge,{k:'westBravePay',seat,to})
        break
      case 'westBravePay':
        event(g,seat,'勇略',to);g.turn.westBrave={seat,to}
        push(g,...(canSlash(g,seat,to,[],true)?[{k:'slash',from:seat,to,name:'杀',conversion:'勇略'}]:[]),{k:'westBraveEnd',seat})
        discard(g,card)
        break
      case 'westBraveEnd':
        if(!g.turn.westBrave?.hit&&p.alive)draw(g,seat,1)
        delete g.turn.westBrave
        break
      case 'westKnow':
        chooseSeat(g,seat,'强识','展示其他角色的一张手牌',others(g,seat).filter(i=>g.players[i].hand.length),{k:'westKnowLook',seat})
        break
      case 'westKnowLook':
        chooseZone(g,seat,to,'强识',{k:'westKnowShow',seat,to},'h')
        break
      case 'westKnowShow':
        event(g,seat,'强识',to);reveal(g,'show','强识',[card],{seat:to})
        g.turn.westKnow=kind(g,card)
        break
      case 'westKnown':
        offer(g,seat,'强识',[{k:'draw',seat,n:1}])
        break
      case 'westMap':
        offer(g,seat,'献图',[{k:'draw',seat,n:2},{k:'westMapSelect',seat,to}])
        break
      case 'westMapSelect':
        selectMany(g,seat,'献图',cardsOf(g,seat),2,{k:'westMapGive',seat,to},{mandatory:true,min:2})
        break
      case 'westMapGive':
        ;(g.turn.westMap??=[]).push(seat)
        for(const id of selected)moveToHand(g,to,id)
        break
      case 'westMapEnd':{
        const list:number[]=g.turn.westMap??[]
        delete g.turn.westMap
        if(!g.turn.westKilled)push(g,...list.map(to=>({k:'loseHp',to,n:1,name:'献图'})))
        break
      }
      case 'westSlander':{
        event(g,seat,'谮毁',to);pay(g,'谮毁')
        const extra=order(g,g.active).filter(i=>t.current.includes(i)||i===to)
        ask(g,to,'谮毁 · 给一张牌并代为使用，或成为目标',[
          ...cardsOf(g,to).map(id=>opt('card:'+id,label(g,id),{k:'moveHand',to:seat,card:id},{...next,from:to})),
          opt('join','成为额外目标',{...next,frontierTargets:extra})
        ],{skill:'谮毁'})
        break
      }
      case 'damage':{
        if(t.westArrogance||from==null||g.players[from]?.gender!=='男'||!owns(g,to,180,'骄矜'))return false
        const ids=usable(g,to).filter(i=>kind(g,i)==='装备')
        if(!ids.length)return false
        const resume={...t,westArrogance:true}
        ask(g,to,'骄矜 · 弃置装备牌减少一点伤害',[
          ...ids.map(id=>opt('card:'+id,label(g,id),{k:'westArrogance',seat:to,card:id,next:resume})),opt('pass','放弃',resume)
        ],{skill:'骄矜'})
        break
      }
      case 'westArrogance':
        event(g,seat,'骄矜')
        if((next.n??1)>1)push(g,{...next,n:next.n-1})
        else targetResult(g,next.playId,next.targetKey,'prevented','骄矜防止伤害',seat)
        discard(g,card)
        break
      case 'westVigor':
        event(g,seat,'奋励');g.turn.westSkipped=(g.turn.westSkipped??0)+1
        break
      case 'nextTurn':{
        if(t.westFinish)return false
        const steps=finish(g,seat)
        return steps.length>0&&before(g,t,'westFinish',...steps)
      }
      case 'westPacify':
        selectMany(g,seat,'平寇',others(g,seat),t.n,{k:'westPacifyHit',seat},{seats:true})
        break
      case 'westPacifyHit':
        event(g,seat,'平寇')
        push(g,...order(g,seat).filter(i=>selected.includes(i)).map(to=>({k:'damage',from:seat,to,n:1,name:'平寇'})))
        break
      case 'westListen':
        ask(g,seat,'窃听 · 选择获得的收益',[
          opt('draw','摸一张',{k:'skillEvent',seat,name:'窃听'},{k:'draw',seat,n:1}),
          ...borrow(g,seat,to).map(id=>opt('card:'+id,'移入装备区 · '+label(g,id),{k:'westListenGear',seat,to,card:id})),
          opt('pass','放弃')
        ],{skill:'窃听'})
        break
      case 'westListenGear':
        event(g,seat,'窃听',to);remove(g,card);addToEquip(g,seat,card)
        break
      case 'westProvince':
        chooseSeat(g,seat,'献州','交出全部装备',others(g,seat),{k:'westProvinceGive',seat})
        break
      case 'westProvinceGive':{
        p.flags.westProvince=true;event(g,seat,'献州',to)
        const ids=[...p.equip]
        push(g,{k:'westProvinceChoose',seat:to,to:seat,n:ids.length})
        for(const id of ids)moveToHand(g,to,id)
        break
      }
      case 'westProvinceChoose':{
        const targets=others(g,seat).filter(i=>inAttackRange(g,seat,i))
        ask(g,seat,'献州 · 选择如何回报',[
          opt('heal','令其回复'+t.n+'点体力',{k:'heal',from:seat,to,n:t.n}),
          ...(targets.length?[opt('hit','攻击至多'+t.n+'人',{k:'westProvinceAttack',seat,n:t.n,targets})]:[])
        ],{skill:'献州'})
        break
      }
      case 'westProvinceAttack':
        selectMany(g,seat,'献州',t.targets,t.n,{k:'westProvinceHit',seat},{seats:true,mandatory:true})
        break
      case 'westProvinceHit':
        push(g,...order(g,seat).filter(i=>selected.includes(i)).map(to=>({k:'damage',from:seat,to,n:1,name:'献州'})))
        break
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    if(seat!==g.active)return
    if(g.turn.westKnow)add({id:'westKnow',label:'强识',value:g.turn.westKnow,detail:'使用同类别的牌可摸一张。'})
    if(g.turn.westBlock&&g.phase==='出牌阶段')add({id:'westBlock',label:'司敌',value:-g.turn.westBlock,detail:'本阶段杀的次数减少。'})
  }
}
