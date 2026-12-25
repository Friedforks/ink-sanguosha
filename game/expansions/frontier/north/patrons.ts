import { ruleFor } from '../../../military'
import { ask,discard,draw,effectiveSuit,opt,order,push } from '../../../shared'
import { rememberLook } from '../../../match-memory'
import type { Game } from '../../../types'
import { cardsOf,chooseCard,chooseSeat } from '../../choices'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,inPlay,payable,spend,spent } from './tools'
import { kindOf } from './envoys'

const charge=(g:Game,seat:number)=>g.players[seat].flags.shiCharge??(owns(g,seat,671,'奇制')?1:0)
function noteCharge(g:Game,seat:number){
  if(g.active===seat)g.turn.northHigh=Math.max(g.turn.northHigh??0,charge(g,seat))
}
function chargeTargets(g:Game,seat:number){
  return order(g,seat).filter(i=>!g.turn.northChargeTargets?.includes(i))
}
function standard(name:string){
  const type=ruleFor(name)?.type
  return type==='基本'||type==='锦囊'
}
const energy:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,671,'奇制')&&charge(g,seat)>0&&chargeTargets(g,seat).length)
      opts.push(opt('skill:奇制','奇制 · 消耗一点蓄力',{k:'northChargeWho',seat}))
  },
  use(g,c,before,after){
    if(c.from!==g.active||c.respondOnly||!standard(c.name))return
    const seat=c.from
    if(inPlay(g,seat)&&c.targets.length&&owns(g,seat,671,'奇制')){
      for(const to of g.turn.northChargeTargets??[])before.push({k:'northChargeDiscard',seat,to})
    }
    if(owns(g,seat,671,'进趋')){
      noteCharge(g,seat)
      g.turn.northProgress=(g.turn.northProgress??0)+1
      if(g.turn.northProgress%2===0)after.push({k:'northPower',seat})
    }
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,671,'奇制')){
          g.players[i].flags.shiCap=2
          g.players[i].flags.shiCharge=1
        }
        return false
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northChargeTargets
        return false
      case 'turnPreparation':
        if(owns(g,seat,671,'进趋'))noteCharge(g,seat)
        return false
      case 'northChargeWho':
        chooseSeat(g,seat,'奇制','选择本阶段未选过的一人',chargeTargets(g,seat),{k:'northReceiveCharge',seat})
        return true
      case 'northReceiveCharge':
        noteCharge(g,seat)
        p.flags.shiCharge=charge(g,seat)-1
        p.flags.shiCap??=2
        ;(g.turn.northChargeTargets??=[]).push(to)
        announce(g,seat,'奇制',to)
        draw(g,to,2)
        return true
      case 'northChargeDiscard':{
        const other=g.players[to]
        if(!p.alive||!other.alive||!cardsOf(g,to).length)return true
        rememberLook(g,seat,other.hand,'奇制 · '+other.name)
        chooseCard(g,seat,'奇制','观看'+other.name+'手牌并弃置其一张牌',cardsOf(g,to),{k:'discard'},false)
        if(g.decision)g.decision.privateToActor=true
        return true
      }
      case 'northPower':
        if(p.alive)chooseSeat(g,seat,'进趋','令一名角色获得一点蓄力',order(g,seat),{k:'northPowerGrant',seat},false)
        return true
      case 'northPowerGrant':{
        const dest=g.players[to]
        dest.flags.shiCharge=Math.min(dest.flags.shiCap??(owns(g,to,671,'奇制')?2:0),charge(g,to)+1)
        noteCharge(g,to)
        announce(g,seat,'进趋',to)
        return true
      }
      case 'endPhase':
        if(!owns(g,seat,671,'进趋'))return false
        noteCharge(g,seat)
        return atPhase(g,t,{k:'northHigh',seat})
      case 'northHigh':
        announce(g,seat,'进趋',seat,g.turn.northHigh)
        draw(g,seat,g.turn.northHigh)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    if(owns(g,seat,671,'奇制'))add({id:'north-charge',label:'蓄力',value:charge(g,seat)+'/2',tone:'positive',detail:'奇制消耗一点，进趋可增加一点。'})
  }
}

const orderStep=(seat:number,draw:boolean)=>draw?{k:'draw',seat,n:1}:{k:'packDiscard',seat,n:1,name:'法恩'}
const decrees:FrontierRules={
  loss(g,seat,_,zone){
    if(zone==='judge')return
    const counts=g.turn.northLosses??={}
    counts[seat]=(counts[seat]??0)+1
  },
  use(g,c,before){
    if(c.respondOnly)return
    const pending=g.turn.northCommands
    if(pending){
      for(const next of pending)before.push(orderStep(c.from,next))
      delete g.turn.northCommands
    }
    for(const seat of order(g,g.active)){
      if(!owns(g,seat,673,'法恩'))continue
      const flags=g.players[seat].flags
      if(flags.northPrev&&(g.turn.northOrders?.[seat]??0)<2)before.push({k:'northOrder',seat,to:c.from})
      flags.northPrev=seat===c.from
    }
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'nextTurn':{
        const losses=g.turn.northLosses
        if(!losses)return false
        const owner=order(g,seat).find(i=>!t.northRewards?.includes(i)&&g.players[i].flags.northReward!==g.round&&owns(g,i,673,'定品'))
        if(owner==null)return false
        const most=Math.max(...order(g,seat).map(i=>losses[i]??0))
        if(most<=0)return false
        push(g,{...t,northRewards:[...(t.northRewards??[]),owner]})
        chooseSeat(g,owner,'定品','令本回合失牌最多的一人摸两张',order(g,seat).filter(i=>losses[i]===most),{k:'northReward',seat:owner})
        return true
      }
      case 'northReward':
        p.flags.northReward=g.round
        announce(g,seat,'定品',to)
        draw(g,to,2)
        return true
      case 'northOrder':{
        if(!p.alive||!g.players[to].alive)return true
        const opts=[opt('draw','摸一张牌',{k:'northEnact',seat,to,draw:true})]
        if(payable(g,to).length)opts.push(opt('discard','弃一张牌',{k:'northEnact',seat,to,draw:false}))
        ask(g,seat,'法恩 · 令'+g.players[to].name+'执行一项，下位用牌者执行另一项',[...opts,opt('pass','放弃')],{skill:'法恩'})
        return true
      }
      case 'northEnact':{
        const counts=g.turn.northOrders??={}
        counts[seat]=(counts[seat]??0)+1
        ;(g.turn.northCommands??=[]).push(!t.draw)
        announce(g,seat,'法恩',to)
        push(g,orderStep(to,t.draw))
        return true
      }
    }
    return false
  }
}

const remaining=(g:Game)=>['黑桃','梅花','方块','红桃'].filter(suit=>!g.turn.northSuitUsed?.includes(suit))
const temperance:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,675,'秉德')&&!spent(g,seat,'秉德')&&remaining(g).length&&payable(g,seat).length)
      opts.push(opt('skill:秉德','秉德',{k:'northVirtuous',seat}))
  },
  use(g,c){
    if(c.respondOnly||!inPlay(g,c.from)||c.ids.length!==1||!owns(g,c.from,675,'秉德'))return
    const suit=effectiveSuit(g,c.from,c.ids[0]),map=g.turn.northSuitCounts??={}
    map[suit]=(map[suit]??0)+1
  },
  handle(g,t){
    const {seat,card}=t
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered){delete g.turn.northSuitUsed;delete g.turn.northSuitCounts}
        return false
      case 'northVirtuous':
        chooseCard(g,seat,'秉德','选择代价',payable(g,seat),{k:'northChooseSuit',seat})
        return true
      case 'northChooseSuit':
        ask(g,seat,'秉德 · 选花色，若与代价同花色可再发动',[
          ...remaining(g).map(suit=>opt('suit:'+suit,suit+' · 摸'+(g.turn.northSuitCounts?.[suit]??0)+'张',{k:'northBingde',seat,card,suit})),
          opt('pass','放弃')],{skill:'秉德',selectedCards:[card]})
        return true
      case 'northBingde':
        if(!payable(g,seat).includes(card))return true
        if(t.suit!==effectiveSuit(g,seat,card))spend(g,seat,'秉德')
        ;(g.turn.northSuitUsed??=[]).push(t.suit)
        announce(g,seat,'秉德')
        discard(g,card)
        draw(g,seat,g.turn.northSuitCounts?.[t.suit]??0)
        return true
      case 'drawPhase':
        if(!g.turn.skipDraw&&owns(g,seat,675,'清滔'))push(g,{k:'northRecast',seat})
        return false
      case 'endPhase':
        return !g.turn.northRecast&&owns(g,seat,675,'清滔')&&atPhase(g,t,{k:'northRecast',seat})
      case 'northRecast':
        if(!g.turn.northRecast&&owns(g,seat,675,'清滔'))
          chooseCard(g,seat,'清滔','重铸一张牌',cardsOf(g,seat),{k:'northRecycle',seat})
        return true
      case 'northRecycle':
        if(!cardsOf(g,seat).includes(card))return true
        g.turn.northRecast=true
        announce(g,seat,'清滔')
        discard(g,card,'move')
        draw(g,seat,g.cards[card].name==='酒'||kindOf(g,card)!=='基本'?2:1)
        return true
    }
    return false
  }
}
export const patrons=[energy,decrees,temperance]
