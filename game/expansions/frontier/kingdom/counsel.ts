import { ask,discard,emit,moveToHand,opt,order,push,red,skill } from '../../../shared'
import { distance,playable } from '../../../cards'
import { targetResult } from '../../../resolution'
import { reveal } from '../../../reveals'
import { qiceTricks } from '../../../derived-card-rules'
import { bindKingdomDeclaration,hiddenKingdomSlot } from '../../../kingdoms'
import { cardsOf,chooseCard,chooseSeat,offer } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import { kingdomAlly } from '../../../kingdoms-cards'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { allyAfterShow,canDeclare } from './field'

const tricks=[...qiceTricks,'远交近攻','以逸待劳','知己知彼']
function countTargets(g:Game,seat:number,name:string){
  if(name==='以逸待劳')return order(g,seat).filter(to=>allyAfterShow(g,seat,'奇策',to)).length
  if(['万箭齐发','南蛮入侵'].includes(name))return order(g,seat).length-1
  if(['桃园结义','五谷丰登'].includes(name))return order(g,seat).length
  return name==='借刀杀人'?2:1
}
function choices(g:Game,seat:number){
  const hand=g.players[seat].hand
  return tricks.filter(name=>countTargets(g,seat,name)<=hand.length&&playable(g,seat,name,hand))
}
const xun:FrontierRules={
  options(g,seat,list){
    if(g.turn.kg24Qice||!g.players[seat].hand.length||!canDeclare(g,seat,'奇策')||!choices(g,seat).length)return
    const slot=hiddenKingdomSlot(g,seat,'奇策')
    const next={k:'kg24Qice',seat}
    list.push(slot?opt('kg:'+slot+':skill:奇策','明置'+(slot==='head'?'主将':'副将')+' · 奇策',{k:'kgShow',seat,slots:[slot]},next):
      opt('skill:奇策','奇策 · 以全部手牌使用锦囊',next))
  },
  use(g,c,_,after){
    if(c.conversion!=='奇策')return
    g.turn.kg24Qice=true
    after.push({k:'kg24Deputies',seat:c.from,skill:'奇策'})
  },
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':delete g.turn.kg24Qice;return false
      case 'kg24Qice':{
        if(!skill(g,seat,'奇策')||g.turn.kg24Qice||!p.hand.length)return true
        const actions=choices(g,seat).map(name=>opt('trick:'+name,name,{k:'cardSelect',from:seat,name,costs:[...p.hand],chosen:[],conversion:'奇策'}))
        ask(g,seat,'奇策 · 选择普通锦囊，至多 '+p.hand.length+' 个目标',[...actions,opt('pass','取消')],{skill:'奇策',selectedCards:[...p.hand]})
        g.decision!.privateToActor=true
        return true
      }
      case 'cardSelect':
        if(t.conversion!=='奇策'||t.name!=='铁索连环'||t.chosen.length<t.costs.length)return false
        push(g,{...t,k:'cardCommit'})
        return true
      case 'afterDamage':
        if(t.kingdomWindow!=='afterDamage'&&canDeclare(g,to,'智愚'))push(g,{k:'kg24Zhiyu',seat:to,from})
        return false
      case 'kg24Zhiyu':
        if(!canDeclare(g,seat,'智愚'))return true
        offer(g,seat,'智愚',[{k:'draw',seat,n:1},{k:'kg24ZhiyuShow',seat,from}])
        bindKingdomDeclaration(g,seat,'智愚')
        return true
      case 'kg24ZhiyuShow':{
        if(!p.alive||!p.hand.length)return true
        reveal(g,'show','智愚',[...p.hand],{seat})
        if(from!=null&&g.players[from]?.alive&&p.hand.every(id=>red(g,id,seat)===red(g,p.hand[0],seat)))
          chooseCard(g,from,'智愚','弃置一张手牌',g.players[from].hand,{k:'discard'},false)
        return true
      }
    }
    return false
  }
}
const canSpend=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
const mostHp=(g:Game,seat:number)=>{
  const seats=order(g,seat)
  const high=Math.max(...seats.map(i=>g.players[i].hp))
  return seats.filter(i=>g.players[i].hp===high)
}
const ma:FrontierRules={
  options(g,seat,list){
    if(!g.turn.kg24Rumor&&canDeclare(g,seat,'散谣')&&canSpend(g,seat).length)
      list.push(opt('skill:散谣','散谣 · 对体力最多者造成伤害',{k:'kg24Rumor',seat}))
  },
  defend(g,t){
    const {from,to}=t
    if(from==null||from===to||t.kg24Restrained||!canDeclare(g,from,'制蛮'))return false
    offer(g,from,'制蛮',[{k:'kg24Confiscate',seat:from,to,playId:t.playId,targetKey:t.targetKey}],[{...t,kg24Restrained:true}])
    bindKingdomDeclaration(g,from,'制蛮')
    return true
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[to]
    switch(t.k){
      case 'playPhase':delete g.turn.kg24Rumor;return false
      case 'kg24Rumor':
        chooseCard(g,seat,'散谣','弃置一张牌',canSpend(g,seat),{k:'kg24RumorTarget',seat})
        if(g.decision)g.decision.privateToActor=true
        return true
      case 'kg24RumorTarget':
        chooseSeat(g,seat,'散谣','选一名体力最多者',mostHp(g,seat),{k:'kg24RumorCost',seat,card})
        bindKingdomDeclaration(g,seat,'散谣')
        return true
      case 'kg24RumorCost':
        if(!skill(g,seat,'散谣')||!canSpend(g,seat).includes(card)||!p.alive)return true
        g.turn.kg24Rumor=true
        emit(g,{type:'skill',from:seat,label:'散谣',to})
        push(g,{k:'damage',from:seat,to,n:1,name:'散谣'})
        discard(g,card)
        return true
      case 'kg24Confiscate':
        targetResult(g,t.playId,t.targetKey,'prevented','制蛮',to)
        if(kingdomAlly(g,seat,to))push(g,{k:'kg24Deputies',seat:to,skill:'制蛮'})
        chooseCard(g,seat,'制蛮','取得一张场上的牌',[...p.equip,...p.judge],{k:'kg24ConfiscateCard',seat,to},false)
        return true
      case 'kg24ConfiscateCard':
        if(!p.equip.includes(card)&&!p.judge.includes(card))return true
        delete p.flags.delayedAs?.[card]
        moveToHand(g,seat,card)
        return true
    }
    return false
  }
}

const wei:FrontierRules={
  beforeHp(g,t,n){
    if(t.from!=null&&canDeclare(g,t.from,'狂骨'))t.kg24Near=distance(g,t.from,t.to)<=1
    return n
  },
  handle(g,t){
    if(t.k==='afterDamage'&&t.kingdomWindow!=='afterDamage'&&t.kg24Near&&t.from!=null)push(g,{k:'kg24Bones',seat:t.from})
    if(t.k!=='kg24Bones')return false
    const seat=t.seat,p=g.players[seat]
    if(!canDeclare(g,seat,'狂骨'))return true
    const event={k:'skillEvent',seat,name:'狂骨'}
    const options=[opt('draw','摸一张',event,{k:'draw',seat,n:1})]
    if(p.hp<p.maxHp)options.push(opt('heal','回复一点',event,{k:'heal',from:seat,to:seat,n:1}))
    ask(g,seat,'狂骨 · 选择一项收益',[...options,opt('pass','放弃')],{skill:'狂骨'})
    bindKingdomDeclaration(g,seat,'狂骨')
    return true
  }
}
export const counsel=[xun,ma,wei]
