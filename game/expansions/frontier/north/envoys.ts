import { canSlash, inAttackRange } from '../../../cards'
import { ruleFor } from '../../../military'
import { ask,discard,draw,label,moveToHand,opt,order,push,random,red,remove } from '../../../shared'
import type { Game, Task } from '../../../types'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,inPlay,payable,select,spend,spent } from './tools'

export const category=(name:string)=>{
  const t=ruleFor(name)?.type
  return t==='基本'?'基本':t==='锦囊'||t==='延时'?'锦囊':'装备'
}
export const kindOf=(g:Game,id:number)=>category(g.cards[id].name)
export function randomOne(g:Game,ids:number[]){
  return ids.length?ids[Math.floor(random(g)*ids.length)]:undefined
}
const requirement=(g:Game,seat:number)=>g.players[seat].flags.northReq
const charge:FrontierRules={
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active).reverse())if(owns(g,seat,559,'征建'))push(g,{k:'northLaw',seat})
        return false
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northComplied
        return false
      case 'northLaw':{
        if(!owns(g,seat,559,'征建'))return true
        const opts=['使用非基本牌','获得牌'].map((name,i)=>opt('law:'+i,name,{k:'northProclaim',seat,law:name}))
        if(t.change)opts.push(opt('pass','维持要求'))
        ask(g,seat,'征建 · 选择出牌阶段的要求',opts,{skill:'征建'})
        return true
      }
      case 'northProclaim':
        p.flags.northReq=t.law
        announce(g,seat,'征建')
        return true
      case 'northLevy':{
        if(!owns(g,seat,559,'征建')||!g.players[to].alive)return true
        if(p.flags.northDissent)ask(g,seat,'征建 · 是否对'+g.players[to].name+'造成一点伤害？',[
          opt('invoke','造成伤害',{k:'skillEvent',seat,name:'征建',to},{k:'damage',from:seat,to,n:1,name:'征建'},{k:'northLaw',seat,change:true}),
          opt('pass','放弃')],{skill:'征建'})
        else chooseCard(g,to,'征建','交给'+p.name+'一张牌',cardsOf(g,to),{k:'northTribute',seat,to},false)
        return true
      }
      case 'northTribute':{
        if(!cardsOf(g,to).includes(card)||!p.alive)return true
        announce(g,seat,'征建',to)
        moveToHand(g,seat,card)
        const paid:number[]=p.flags.northTributes??=[]
        if(!paid.includes(to))paid.push(to)
        push(g,{k:'northLaw',seat,change:true})
        if(!p.flags.northDissent&&paid.length>=Math.ceil(g.players.length/2)&&owns(g,seat,559,'众斥')){
          p.flags.northDissent=true
          announce(g,seat,'众斥')
          push(g,{k:'heal',from:seat,to:seat,n:2})
        }
        return true
      }
    }
    return false
  },
  use(g,c){
    if(!c.respondOnly&&inPlay(g,c.from)&&category(c.name)!=='基本')(g.turn.northComplied??={})['使用非基本牌']=true
  },
  gain(g,seat){
    if(inPlay(g,seat))(g.turn.northComplied??={})['获得牌']=true
  },
  endPlay(g,to,steps){
    for(const seat of targetsOf(g,to))if(owns(g,seat,559,'征建')&&requirement(g,seat)&&!g.turn.northComplied?.[requirement(g,seat)])
      steps.push({k:'northLevy',seat,to})
  },
  status(g,seat,_,add){
    const p=g.players[seat]
    if(requirement(g,seat))add({id:'north-law',label:'征建',value:p.flags.northTributes?.length??0,tone:'neutral',detail:'要求其他人在出牌阶段'+requirement(g,seat)+'。'})
    if(p.flags.northDissent)add({id:'north-dissent',label:'众斥',tone:'negative',detail:'征建已升级。受到杀的伤害加一点。'})
  },
}

const advice:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,566,'苦谏')&&!spent(g,seat,'苦谏')&&g.players[seat].hand.length&&targetsOf(g,seat).length)
      opts.push(opt('skill:苦谏','苦谏',{k:'northAdvise',seat}))
  },
  use(g,c,before){
    const cards=g.players[c.from].flags.northAdvice
    if(!cards)return
    for(const id of c.ids){
      const owner=cards[id]
      if(owner==null)continue
      delete cards[id]
      if(owns(g,owner,566,'苦谏'))before.push({k:'northThanks',seat:c.from,owner,id,used:true})
    }
  },
  loss(g,seat,id,zone){
    const marks=g.players[seat].flags.northAdvice
    if(zone!=='hand'||marks?.[id]==null)return
    const owner=marks[id]
    delete marks[id]
    if(owns(g,owner,566,'苦谏')){
      // A follow-up attack pays its cards in the response window, then announces the Slash.
      const used=g.stack.some(t=>(t.k==='cardFollowSlash'||t.k==='lordSlash')&&t.responseSeat===seat&&t.paid?.includes(id))
      push(g,{k:'northThanks',owner,seat,id,used,movementTrigger:true})
    }
  },
  discarded(g,seat,id){
    if(seat!==g.active)return
    const types:string[]=g.turn.northCast??=[]
    if(!types.includes(kindOf(g,id)))types.push(kindOf(g,id))
  },
  death(g,seat){
    // A recipient may hold advice from different owners after skill transfers.
    // Cancel only links involving the dead seat; never reveal which hand cards.
    for(const [holder,{flags}] of g.players.entries()){
      if(holder===seat||flags.northCollection===seat)delete flags.northCollection
      if(!flags.northAdvice)continue
      for(const id of Object.keys(flags.northAdvice))
        if(holder===seat||flags.northAdvice[id]===seat)delete flags.northAdvice[id]
      if(!Object.keys(flags.northAdvice).length)delete flags.northAdvice
    }
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':case 'nextTurn':{
        if(!p?.alive)return false
        const owner=order(g,g.active).find(i=>owns(g,i,566,'睿敛')&&g.players[i].flags.northCollectionRound!==g.round)
        if(owner!=null){
          g.players[owner].flags.northCollectionRound=g.round
          push(g,{k:'northWatch',seat:owner},t)
          return true
        }
        if(t.k==='nextTurn'){
          const owner=order(g,g.active).find(i=>g.players[i].flags.northCollection===seat)
          if(owner!=null){
            delete g.players[owner].flags.northCollection
            if(owns(g,owner,566,'睿敛')&&g.turn.northCast?.length){
              push(g,{k:'northCollect',seat:owner,to:seat},t)
              return true
            }
          }
        }
        return false
      }
      case 'northAdvise':
        select(g,seat,'苦谏',p.hand,1,2,{k:'northOfferAdvice',seat},'交给他人')
        return true
      case 'northOfferAdvice':
        chooseSeat(g,seat,'苦谏','将谏交给谁？',targetsOf(g,seat),{...t,k:'northTransferAdvice'})
        return true
      case 'northTransferAdvice':{
        const holder=g.players[to]
        if(!holder.alive||!t.picked.every((id:number)=>p.hand.includes(id)))return true
        spend(g,seat,'苦谏')
        announce(g,seat,'苦谏',to)
        for(const id of t.picked){
          moveToHand(g,to,id)
          ;(holder.flags.northAdvice??={})[id]=seat
        }
        return true
      }
      case 'northThanks':{
        const {owner}=t
        if(!owns(g,owner,566,'苦谏')||owner===seat)return true
        announce(g,owner,'苦谏',seat)
        push(g,...[owner,seat].filter(i=>g.players[i].alive).map(i=>t.used?{k:'draw',seat:i,n:2}:{k:'packDiscard',seat:i,name:'苦谏',n:1}))
        return true
      }
      case 'northWatch':
        chooseSeat(g,seat,'睿敛','留意一人下个回合弃置的牌',order(g,seat),{k:'northWatchTarget',seat})
        return true
      case 'northWatchTarget':
        announce(g,seat,'睿敛',to)
        p.flags.northCollection=to
        return true
      case 'northCollect':
        ask(g,seat,'睿敛 · 选择一种弃置过的牌的类别',[
          ...g.turn.northCast.map((group:string)=>opt('kind:'+group,group,{k:'northReuse',seat,to,group})),
          opt('pass','放弃')],{skill:'睿敛'})
        return true
      case 'northReuse':{
        announce(g,seat,'睿敛',to)
        for(const i of [seat,to]){
          const id=randomOne(g,g.discard.filter(id=>kindOf(g,id)===t.group))
          if(id!=null&&g.players[i].alive)moveToHand(g,i,id)
        }
        return true
      }
    }
    return false
  },
  status(g,seat,privateView,add){
    const marks=g.players[seat].flags.northAdvice
    const active=marks?Object.keys(marks).filter(id=>owns(g,marks[id],566,'苦谏')):[]
    if(active.length)add({id:'north-advice',label:'谏',tone:'positive',value:active.length,
      detail:'使用或打出时双方各摸两张，经其他方式失去则各弃一张。'+(privateView?active.map(id=>label(g,+id)).join('、'):'')})
    const owner=g.players.findIndex((p,i)=>p.flags.northCollection===seat&&owns(g,i,566,'睿敛'))
    if(owner>=0)add({id:'north-collection',label:'睿敛',sourceSeat:owner,tone:'positive',detail:'回合结束时，双方有机会收取本回合弃置过的同类别牌。'})
  }
}

function renCosts(g:Game,seat:number){
  const id=g.players[seat].flags.ren
  return id==null?[]:payable(g,seat).filter(card=>red(g,card,seat)===red(g,id,seat))
}
const renAmount=(g:Game,a:number,b:number)=>Math.max(1,Math.abs(g.players[a].hp-g.players[b].hp))
function renTargets(g:Game,seat:number){
  const n=renCosts(g,seat).length
  return targetsOf(g,seat).filter(i=>n>=renAmount(g,seat,i)&&inAttackRange(g,seat,i))
}
const virtue:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,569,'贞良')&&!spent(g,seat,'贞良')&&!g.players[seat].flags.贞良&&renTargets(g,seat).length)
      opts.push(opt('skill:贞良','贞良 · 阳',{k:'northVirtue',seat}))
  },
  use(g,c,_,after){
    for(const seat of targetsOf(g,g.active)){
      const f=g.players[seat].flags
      if(f.贞良&&f.ren!=null&&owns(g,seat,569,'贞良')&&category(c.name)===kindOf(g,f.ren))after.push({k:'northCharity',seat})
    }
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active).reverse())if(owns(g,seat,569,'明任'))
          push(g,{k:'draw',seat,n:2},{k:'northRen',seat})
        return false
      case 'endPhase':return owns(g,seat,569,'明任')&&!!p.hand.length&&atPhase(g,t,{k:'northRen',seat,optional:true})
      case 'northRen':
        chooseCard(g,seat,'明任',t.optional?'用手牌替换任':'将手牌扣置为任',p.hand,{k:'northPlaceRen',seat},!!t.optional)
        if(g.decision)g.decision.privateToActor=true
        return true
      case 'northPlaceRen':{
        if(!p.hand.includes(card))return true
        const old=p.flags.ren
        remove(g,card)
        if(old!=null)moveToHand(g,seat,old)
        p.flags.ren=card
        p.flags.renFaceDown=true
        announce(g,seat,'明任')
        return true
      }
      case 'northVirtue':
        chooseSeat(g,seat,'贞良','指定攻击范围内一人',renTargets(g,seat),{k:'northVirtueCards',seat})
        return true
      case 'northVirtueCards':{
        const n=renAmount(g,seat,to)
        select(g,seat,'贞良',renCosts(g,seat),n,n,{k:'northVirtuePay',seat,to})
        return true
      }
      case 'northVirtuePay':
        if(!t.picked.every((id:number)=>renCosts(g,seat).includes(id)))return true
        spend(g,seat,'贞良')
        p.flags.贞良=true
        announce(g,seat,'贞良',to)
        push(g,{k:'damage',from:seat,to,n:1,name:'贞良'})
        for(const id of t.picked)discard(g,id)
        return true
      case 'northCharity':
        if(p.flags.贞良&&owns(g,seat,569,'贞良'))chooseSeat(g,seat,'贞良','阴 · 令一人摸两张',order(g,seat),{k:'northCharityDraw',seat})
        return true
      case 'northCharityDraw':
        p.flags.贞良=false
        announce(g,seat,'贞良',to)
        draw(g,to,2)
        return true
    }
    return false
  }
}
export const envoys=[charge,advice,virtue]
