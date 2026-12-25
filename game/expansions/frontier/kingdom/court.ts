import { canSwapEquipment,swapEquipment,ask,discard,emit,moveToHand,opt,order,push,skill } from '../../../shared'
import { reveal } from '../../../reveals'
import { bindKingdomDeclaration } from '../../../kingdoms'
import { knownSide } from '../../../kingdoms-cards'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { Game, Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { issueOrder,orderRules } from '../orders'
import { allyAfterShow,canDeclare } from './field'

export function canExchange(g:Game,seat:number,first:number){
  const n=g.players[first].equip.length
  const gap=g.players[seat].maxHp-g.players[seat].hp
  return targetsOf(g,first).filter(i=>canSwapEquipment(g,first,i)&&Math.abs(n-g.players[i].equip.length)<=gap)
}
const matriarch:FrontierRules={
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        delete g.turn.kg24Sweet
        return false
      case 'kg24Sweet':
        chooseSeat(g,seat,'甘露','选择第一人',order(g,seat).filter(i=>canExchange(g,seat,i).length),{k:'kg24SweetPair',seat})
        return true
      case 'kg24SweetPair':
        chooseSeat(g,seat,'甘露','选择与其交换装备的一人',canExchange(g,seat,to),{k:'kg24SweetExchange',seat,first:to})
        return true
      case 'kg24SweetExchange':{
        const first=t.first
        if(g.turn.kg24Sweet||!skill(g,seat,'甘露')||!canExchange(g,seat,first).includes(to))return true
        const result=swapEquipment(g,first,to)
        if(!result)return true
        const {fromA:a,fromB:b}=result
        g.turn.kg24Sweet=true
        emit(g,{type:'skill',from:seat,to:first,targets:[first,to],swapCounts:[a.length,b.length],label:'甘露'})
        if(a.length)reveal(g,'show','甘露 · 转入装备区',a,{seat:to})
        if(b.length)reveal(g,'show','甘露 · 转入装备区',b,{seat:first})
        return true
      }
      case 'kgDyingStart':
        if(t.damage&&from!=null&&g.players[to]?.alive&&g.players[to].hp<=0)
          for(const seat of order(g,g.active).reverse())if(canDeclare(g,seat,'补益')&&!g.turn.kg24Buyi?.[seat])
            push(g,{k:'kg24Saved',seat,to,from})
        return false
      case 'kg24Saved':
        if(g.players[to].alive&&g.players[to].hp>0&&g.players[from]?.alive&&allyAfterShow(g,seat,'补益',to)&&!g.turn.kg24Buyi?.[seat]){
          ask(g,seat,'补益 · 向伤害来源'+g.players[from].name+'下达一道军令？',[
            opt('invoke','下令',{...t,k:'kg24Order'}),opt('pass','放弃')],{skill:'补益'})
          bindKingdomDeclaration(g,seat,'补益')
        }
        return true
      case 'kg24Order':
        if(!p.alive||!g.players[from].alive)return true
        ;(g.turn.kg24Buyi??={})[seat]=true
        emit(g,{type:'skill',from:seat,to:from,label:'补益'})
        issueOrder(g,seat,from,'补益',[],[{k:'heal',from:seat,to,n:1}])
        return true
    }
    return false
  }
}
function protect(g:Game,from:number,to:number,next:Task){
  if(from===to||!g.players[to]?.alive||!canDeclare(g,to,'挽危'))return false
  const choices=cardsOf(g,to)
  if(choices.length<2)return false
  ask(g,to,'挽危 · 改由你指定失去的牌？',[
    opt('invoke','自己选择',{k:'kg24Protect',seat:to,from,next}),
    opt('pass','按原方式结算',next)
  ],{skill:'挽危'})
  bindKingdomDeclaration(g,to,'挽危')
  return true
}
const empress:FrontierRules={
  use(g,c){
    if(c.respondOnly||c.from!==g.active)return
    const side=knownSide(g,c.from)
    if(c.targets.some(to=>!!knownSide(g,to)&&knownSide(g,to)!==side))g.turn.kg24Foreign=true
  },
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat]
    switch(t.k){
      case 'cardExtract':{
        if(t.kg24Protected||!g.players[to].alive||!g.players[from].alive||t.zone==='visible'&&g.players[to].judge.includes(t.picked))return false
        return protect(g,from,to,{...t,kg24Protected:true})
      }
      case 'raidOne':
        return !t.kg24Protected&&!!g.players[to].hand.length&&protect(g,seat,to,{...t,kg24Protected:true})
      case 'discard':
        return t.bowFrom!=null&&!t.kg24Protected&&protect(g,t.bowFrom,t.bowTarget,{...t,kg24Protected:true})
      case 'kg24Protect':
        chooseCard(g,seat,'挽危','选择失去的一张牌',cardsOf(g,seat),{...t,k:'kg24ProtectPick'},false)
        return true
      case 'kg24ProtectPick':{
        const next=t.next
        emit(g,{type:'skill',from:seat,to:from,label:'挽危'})
        if(!cardsOf(g,seat).includes(t.card)){push(g,next);return true}
        if(next.k==='cardExtract')push(g,{...next,zone:'visible',picked:t.card})
        else if(next.k==='raidOne')moveToHand(g,from,t.card)
        else discard(g,t.card)
        return true
      }
      case 'discardPhase':{
        if(!p.alive||t.kg24Frugal||p.hp===p.maxHp)return false
        const owners=order(g,seat).filter(i=>!skill(g,i,'约俭')&&allyAfterShow(g,i,'约俭',seat))
        if(!owners.length)return false
        push(g,...owners.map(seat=>({k:'kgTriggerWindow',seat,skills:['约俭']})),{...t,kg24Frugal:true})
        return true
      }
      case 'nextTurn':
        if(!p.alive||p.hp>=p.maxHp||t.kg24Frugal||g.turn.kg24Foreign||!canDeclare(g,seat,'约俭'))return false
        push(g,{k:'kgTriggerWindow',seat,skills:['约俭']},{k:'kg24Frugal',seat},{...t,kg24Frugal:true})
        return true
      case 'kg24Frugal':
        if(skill(g,seat,'约俭'))push(g,{k:'skillEvent',seat,name:'约俭'},{k:'heal',from:seat,to:seat,n:1})
        return true
    }
    return false
  }
}
export const court=[orderRules,matriarch,empress]
