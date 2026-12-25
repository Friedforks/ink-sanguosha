import { ask, draw, moveToHand, opt, order, push } from '../../../shared'
import { playable } from '../../../cards'
import { cardsOf, chooseCard, chooseSeat, targetsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce, atPhase, payable, select, spend, spent } from './tools'

const diao:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,506,'离间')&&!spent(g,seat,'离间')&&payable(g,seat).length&&targetsOf(g,seat).length>=2)
      list.push(opt('skill:离间','离间 · 指定决斗席位',{k:'northLijian',seat,chosen:[]}))
  },
  event(g,e){
    if(e.type==='damage'&&e.to!=null)(g.turn.northDamaged??={})[e.to]=true
  },
  handle(g,t){
    const {seat}=t
    switch(t.k){
      case 'endPhase':
        if(!owns(g,seat,506,'闭月'))return false
        return atPhase(g,t,{k:'northBiyue',seat})
      case 'northBiyue':{
        const n=Math.min(4,1+Object.keys(g.turn.northDamaged??{}).length)
        announce(g,seat,'闭月',seat,n)
        draw(g,seat,n)
        return true
      }
      case 'northLijian':{
        const chosen:number[]=t.chosen
        const rest=targetsOf(g,seat).filter(i=>!chosen.includes(i))
        const more=chosen.length<=payable(g,seat).length&&rest.length>0
        const options=more?rest.map(i=>opt('target:'+i,g.players[i].name,{...t,chosen:[...chosen,i]})):[]
        if(chosen.length>=2)options.push(opt('done','确定 '+chosen.length+' 名角色',{k:'northLijianPay',seat,chosen}))
        options.push(opt('cancel','取消离间'))
        ask(g,seat,'离间 · 选择至少两人'+(chosen.length?' （已选 '+chosen.map(i=>g.players[i].name).join('、')+'）':''),options,{skill:'离间'})
        return true
      }
      case 'northLijianPay':{
        const n=t.chosen.length-1
        select(g,seat,'离间',payable(g,seat),n,n,{k:'northLijianGo',seat,chosen:t.chosen})
        return true
      }
      case 'northLijianGo':{
        const chosen=order(g,seat).filter(i=>t.chosen.includes(i))
        spend(g,seat,'离间')
        announce(g,seat,'离间')
        push(g,{k:'discard',cards:t.picked},...chosen.map((from,i)=>({
          k:'northPairedDuel',from,to:chosen[(i+chosen.length-1)%chosen.length]
        })))
        return true
      }
      case 'northPairedDuel':
        if(g.players[t.from].alive&&g.players[t.to].alive)
          push(g,{k:'duel',from:t.from,to:t.to,name:'决斗',physicals:[],startUse:true,conversion:'离间',uncounterable:false})
        return true
    }
    return false
  }
}

const arrowCosts=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>!jileiLocked(g,seat,id))
const yuan:FrontierRules={
  options(g,seat,list){
    if(!owns(g,seat,507,'乱击')||spent(g,seat,'乱击'))return
    const ids=arrowCosts(g,seat)
    if(ids.length>=2&&playable(g,seat,'万箭齐发',ids.slice(0,2)))
      list.push(opt('skill:乱击','乱击 · 两张手牌作万箭齐发',{k:'northArrows',seat}))
  },
  use(g,c,before){
    if(c.respondOnly)return
    const seat=c.from
    if(c.name==='万箭齐发'&&c.playId!=null&&owns(g,seat,507,'乱击')){
      const volleys=g.turn.northVolleys??={}
      volleys[c.playId]=seat
      if(c.conversion==='乱击')spend(g,seat,'乱击')
    }
    if(owns(g,seat,507,'血裔')){
      const past=g.turn.northBlood??={}
      const n=Math.min(2-(past[seat]??0),c.targets.filter(i=>i!==seat&&g.players[i].faction==='群').length)
      if(n>0){
        past[seat]=(past[seat]??0)+n
        before.push({k:'skillEvent',seat,name:'血裔'},{k:'draw',seat,n})
      }
    }
  },
  handle(g,t){
    switch(t.k){
      case 'northArrows':
        select(g,t.seat,'乱击',arrowCosts(g,t.seat),2,2,{k:'northVolley',seat:t.seat},'作为万箭齐发')
        return true
      case 'northVolley':
        if(playable(g,t.seat,'万箭齐发',t.picked))
          push(g,{k:'cardSelect',from:t.seat,name:'万箭齐发',chosen:[],costs:t.picked,conversion:'乱击'})
        return true
      case 'useTargetResult':{
        const seat=g.turn.northVolleys?.[t.playId]
        if(t.result!=='answered'||seat==null||seat===t.to||!owns(g,seat,507,'乱击'))return false
        const past=g.turn.northArrowDraws??={}
        if((past[seat]??0)<3){
          past[seat]=(past[seat]??0)+1
          announce(g,seat,'乱击',t.to)
          draw(g,seat,1)
        }
        return false
      }
      case 'useFinish':
        if(g.turn.northVolleys)delete g.turn.northVolleys[t.playId]
        return false
    }
    return false
  }
}

const chen:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,512,'明策')&&!spent(g,seat,'明策')&&cardsOf(g,seat).length&&targetsOf(g,seat).length)
      list.push(opt('skill:明策','明策 · 赠牌问策',{k:'northMingce',seat}))
  },
  event(g,e){
    if(e.type==='damage'&&e.to!=null&&owns(g,e.to,512,'智迟')){
      (g.turn.northSafe??={})[e.to]=true
      announce(g,e.to,'智迟')
    }
  },
  beforeHp(g,t,n){
    if(!g.turn.northSafe?.[t.to])return n
    announce(g,t.to,'智迟')
    return 0
  },
  status(g,seat,_private,add){
    const n=g.players[seat].flags.northPlans
    if(n)add({id:'north-plans',label:'策',value:n,tone:'positive',detail:'出牌阶段开始时可以移去全部策，对另一人造成等量伤害。'})
    if(g.turn.northSafe?.[seat])add({id:'north-safe',label:'智迟',tone:'positive',detail:'本回合后续伤害均被防止。'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!p.flags.northPlans||!owns(g,seat,512,'明策'))return false
        return atPhase(g,t,{k:'northPlanAsk',seat})
      case 'northPlanAsk':
        chooseSeat(g,seat,'明策','移去全部策并造成 '+p.flags.northPlans+' 点伤害',targetsOf(g,seat),{k:'northPlanHit',seat})
        return true
      case 'northPlanHit':{
        const n=p.flags.northPlans
        delete p.flags.northPlans
        announce(g,seat,'明策',to,n)
        push(g,{k:'damage',from:seat,to,n,name:'明策'})
        return true
      }
      case 'northMingce':
        chooseCard(g,seat,'明策','选择交给他人的一张牌',cardsOf(g,seat),{k:'northPlanGift',seat})
        return true
      case 'northPlanGift':
        chooseSeat(g,seat,'明策','交给谁？',targetsOf(g,seat),{k:'northPlanChoose',seat,card})
        return true
      case 'northPlanChoose':
        if(!cardsOf(g,seat).includes(card)||!g.players[to].alive)return true
        spend(g,seat,'明策')
        announce(g,seat,'明策',to)
        push(g,{k:'moveHand',to,card},{k:'northPlanReply',seat,to})
        return true
      case 'northPlanReply':
        if(p.alive&&g.players[to].alive)ask(g,to,'明策 · 选择一项',[
          opt('draw','你摸一张牌',{k:'draw',seat:to,n:1}),
          opt('lose','失去一点体力，令赠牌者摸两张并得一策',{k:'loseHp',from:null,to,n:1},{k:'northAddPlan',seat})
        ],{skill:'明策'})
        return true
      case 'northAddPlan':
        if(p.alive){p.flags.northPlans=(p.flags.northPlans??0)+1;draw(g,seat,2)}
        return true
    }
    return false
  }
}
export const counsel=[diao,yuan,chen]
