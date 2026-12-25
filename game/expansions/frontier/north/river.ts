import { ask,discard,draw,moveToHand,opt,order,push,red } from '../../../shared'
import { playable,targets } from '../../../cards'
import { chooseCard,offer,targetsOf } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { grant,selectMany } from '../west/core'
import { addArmor } from '../armor'
import { announce,atPhase,inPlay,payable,select,spend,spent } from './tools'
import { randomOne } from './envoys'

const equips=(g:Game)=>g.players.reduce((n,p)=>n+(p.alive?p.equip.length:0),0)
const quan:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,552,'制衡')&&!spent(g,seat,'制衡')&&payable(g,seat).length)
      list.push(opt('skill:制衡','制衡 · 弃牌后摸牌',{k:'northBalance',seat}))
  },
  use(g,c,before){
    if(c.respondOnly||c.name!=='桃'||g.players[c.from].faction!=='吴')return
    for(const seat of targetsOf(g,c.from))if(owns(g,seat,552,'救援'))
      before.push({k:'skillEvent',seat,name:'救援'},{k:'draw',seat,n:1})
  },
  handle(g,t){
    const {seat,picked}=t,p=g.players[seat]
    switch(t.k){
      case 'northBalance':{
        const ids=payable(g,seat)
        select(g,seat,'制衡',ids,1,ids.length,{k:'northBalancePay',seat})
        return true
      }
      case 'northBalancePay':{
        if(spent(g,seat,'制衡')||!picked.every((id:number)=>payable(g,seat).includes(id)))return true
        spend(g,seat,'制衡')
        const all=p.hand.length>0&&p.hand.every(id=>picked.includes(id)),n=p.flags.northYe??0
        announce(g,seat,'制衡',seat,picked.length)
        for(const id of picked)discard(g,id)
        draw(g,seat,picked.length+(all?n+1:0))
        if(all&&n)p.flags.northYe=n-1
        return true
      }
      case 'endPhase':
        return owns(g,seat,552,'统业')&&atPhase(g,t,{k:'northPredictGear',seat})
      case 'northPredictGear':
        ask(g,seat,'统业 · 场上现有 '+equips(g)+' 件装备，下个准备阶段会变化吗？',[
          opt('change','装备数改变',{k:'northNoteGear',seat,change:true}),
          opt('same','装备数不变',{k:'northNoteGear',seat,change:false})],{skill:'统业'})
        return true
      case 'northNoteGear':
        p.flags.northGear={change:t.change,count:equips(g)}
        announce(g,seat,'统业 · '+(t.change?'变化':'不变'))
        return true
      case 'turnPreparation':{
        const prediction=p.flags.northGear
        if(!prediction)return false
        delete p.flags.northGear
        if(!owns(g,seat,552,'统业'))return false
        const right=(prediction.count!==equips(g))===prediction.change
        p.flags.northYe=Math.min(2,Math.max(0,(p.flags.northYe??0)+(right?1:-1)))
        announce(g,seat,'统业 · '+(right?'猜中':'猜错'),seat,p.flags.northYe)
        return false
      }
    }
    return false
  },
  status(g,seat,_,add){
    const {northGear:pending,northYe:value}=g.players[seat].flags
    if(pending||value)add({id:'north-ye',label:'业',value:value??0,detail:pending?
      '预测下个准备阶段，场上装备数'+(pending.change?'不同于':'仍为')+pending.count+'。':'制衡弃光手牌时每点多摸一张，然后失去一点。'})
  }
}

const meng:FrontierRules={
  blocked(g,seat,name){return name==='南蛮入侵'&&inPlay(g,seat)&&spent(g,seat,'祸首')&&owns(g,seat,557,'祸首')},
  use(g,c){
    if(c.name==='南蛮入侵'&&inPlay(g,c.from)&&owns(g,c.from,557,'祸首'))spend(g,c.from,'祸首')
  },
  event(g,e){
    if(e.type!=='damage'||e.from==null||g.turn.northSavage?.[e.from]||!owns(g,e.from,557,'再起'))return
    ;(g.turn.northSavage??={})[e.from]=true
    const f=g.players[e.from].flags
    f.shiCharge=Math.min(f.shiCap??7,(f.shiCharge??0)+1)
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,557,'再起'))Object.assign(g.players[i].flags,{shiCap:7,shiCharge:0})
        return false
      case 'playPhase':
        return owns(g,seat,557,'祸首')&&atPhase(g,t,{k:'northCollectSavage',seat})
      case 'northCollectSavage':{
        const id=randomOne(g,g.discard.filter(id=>g.cards[id].name==='南蛮入侵'))
        if(id!=null){announce(g,seat,'祸首');moveToHand(g,seat,id)}
        return true
      }
      case 'packAfterDiscard':
        return p.flags.shiCharge>0&&owns(g,seat,557,'再起')&&atPhase(g,t,{k:'northRegroup',seat})
      case 'northRegroup':
        selectMany(g,seat,'再起',order(g,seat),p.flags.shiCharge,{k:'northRegroupCall',seat},{seats:true})
        return true
      case 'northRegroupCall':
        p.flags.shiCharge-=t.selected.length
        announce(g,seat,'再起')
        push(g,...order(g,seat).filter(i=>t.selected.includes(i)).map(to=>({k:'northRegroupAid',seat,to})))
        return true
      case 'northRegroupAid':{
        if(!p.alive||!g.players[to].alive)return true
        const options=[opt('draw','令其摸一张',{k:'draw',seat,n:1})]
        if(payable(g,to).length)options.push(opt('discard','弃一张令其回复一点',{k:'northRegroupPay',seat,to}))
        ask(g,to,'再起 · 帮助'+p.name,options,{skill:'再起'})
        return true
      }
      case 'northRegroupPay':
        chooseCard(g,to,'再起','弃一张牌令其回复体力',payable(g,to),{k:'northRegroupHeal',seat,to},false)
        return true
      case 'northRegroupHeal':
        if(payable(g,to).includes(card)){discard(g,card);push(g,{k:'heal',to:seat,from:seat,n:1})}
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(owns(g,seat,557,'再起'))add({id:'north-zaiqi',label:'蓄力',value:(f.shiCharge??0)+'/'+(f.shiCap??7),detail:'再起在弃牌阶段结束可消耗蓄力。每回合首次造成伤害回复一点。'})
  }
}
const wu=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].faction==='吴')
const ce:FrontierRules={
  options(g,seat,list){
    const p=g.players[seat]
    if(!owns(g,seat,561,'激昂')||!p.hand.length||!playable(g,seat,'决斗',p.hand))return
    const limit=p.flags.northDominion?wu(g,seat).length+Number(p.faction==='吴'):1
    if((g.turn.northFervor??0)<limit)list.push(opt('skill:激昂','激昂 · 所有手牌作为决斗',
      {k:'cardSelect',from:seat,name:'决斗',chosen:[],costs:[...p.hand],conversion:'激昂'}))
  },
  changeTargets(g,t,current){
    if(t.name!=='决斗'||t.northDuelAsked||!owns(g,t.from,561,'激昂'))return false
    const more=targets(g,t.from,'决斗',t.costs).filter(to=>!current.includes(to))
    if(!more.length)return false
    const resume={...t,northDuelAsked:true}
    ask(g,t.from,'激昂 · 可失去一点体力，追加一个目标',[
      ...more.map(to=>opt('target:'+to,g.players[to].name,{...resume,frontierTargets:[...current,to],northDuelPay:true})),
      opt('pass','保留原目标',resume)],{skill:'激昂',selectedSeats:current})
    return true
  },
  use(g,c,before){
    if(c.respondOnly||c.name!=='决斗'&&!(c.name==='杀'&&c.ids.length&&c.ids.every(id=>red(g,id,c.from))))return
    if(owns(g,c.from,561,'激昂')){
      if(c.conversion==='激昂')g.turn.northFervor=(g.turn.northFervor??0)+1
      if(g.turn.northDuelPay&&c.name==='决斗'){
        delete g.turn.northDuelPay
        before.push({k:'loseHp',from:null,to:c.from,n:1})
      }
      for(const to of c.targets)before.push({k:'skillEvent',seat:c.from,name:'激昂',to},{k:'draw',seat:c.from,n:1})
    }
    for(const seat of c.targets)if(owns(g,seat,561,'激昂'))before.push({k:'skillEvent',seat,name:'激昂'},{k:'draw',seat,n:1})
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northFervor
        return false
      case 'cardCommit':
        if(t.northDuelPay)g.turn.northDuelPay=true
        return false
      case 'dying':{
        const q=g.players[to]
        if(!q?.alive)return false
        if(q.hp>0){
          if(!q.flags.魂姿&&owns(g,to,561,'魂姿')){
            q.flags.魂姿=true
            q.flags.westHeroism=true
            announce(g,to,'魂姿')
            q.hp=Math.min(q.hp,--q.maxHp)
            if(q.maxHp<=0)push(g,{k:'forestDeath',from:null,to})
            else{addArmor(g,to,1);draw(g,to,3);grant(g,to,'英姿','英魂')}
          }
          return false
        }
        if(t.northOffered||q.flags.northDominion||!owns(g,to,561,'制霸')||!wu(g,to).length)return false
        push(g,{...t,northOffered:true})
        offer(g,to,'制霸',[{k:'northDominion',seat:to}])
        return true
      }
      case 'northDominion':{
        p.flags.northDominion=true
        const allies=wu(g,seat)
        push(g,{k:'heal',to:seat,from:seat,n:allies.length},...allies.map(to=>({k:'northSacrifice',seat,to})))
        return true
      }
      case 'northSacrifice':
        if(g.players[to].alive)push(g,{k:'damage',from:null,to,n:1,name:'制霸'},{k:'northAfterSacrifice',seat,to})
        return true
      case 'northAfterSacrifice':
        if(!g.players[to].alive&&p.alive)draw(g,seat,3)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.northDominion)add({id:'north-dominion',label:'激昂Ⅱ',detail:'制霸已发动。每个出牌阶段的转化次数等于存活吴势力人数。'})
  }
}
export const river=[quan,meng,ce]
