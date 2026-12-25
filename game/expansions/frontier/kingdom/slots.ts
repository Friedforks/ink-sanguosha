import { ask,emit,label,moveToHand,opt,order,push,red,skill } from '../../../shared'
import { bindKingdomDeclaration,hiddenKingdomSlot } from '../../../kingdoms'
import { reveal } from '../../../reveals'
import { chooseCard,offer } from '../../choices'
import type { FrontierRules } from '../contract'
import type { Game } from '../../../types'
import { allyAfterShow,canDeclare } from './field'

/** Visible 屯田 and use of a field as a trick share the physical-card path in mountain.ts.
 * The private offer below postpones showing the slot until the player accepts. */
const grain:FrontierRules={
  loss(g,seat,_id,zone){
    if(zone==='judge'||seat===g.active||!hiddenKingdomSlot(g,seat,'屯田'))return
    const pending=g.stack.slice(g.stack.findLastIndex(t=>!t.movementTrigger)+1)
    if(!pending.some(t=>t.k==='kg24Farm'&&t.seat===seat))push(g,{k:'kg24Farm',seat,movementTrigger:true})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'kg24Farm':
        if(!canDeclare(g,seat,'屯田'))return true
        offer(g,seat,'屯田',[{k:'judge',seat,then:{k:'mountField',seat}}])
        bindKingdomDeclaration(g,seat,'屯田')
        return true
      case 'afterDamage':
        if(t.kingdomWindow==='afterDamage'||!g.players[to].alive)return false
        for(const owner of order(g,g.active).reverse()){
          if(g.players[owner].flags.fields?.length&&allyAfterShow(g,owner,'资粮',to))
            push(g,{k:'kg24Ziliang',seat:owner,to})
        }
        return false
      case 'kg24Ziliang':
        if(!p.flags.fields?.length||!g.players[to].alive||!allyAfterShow(g,seat,'资粮',to))return true
        chooseCard(g,seat,'资粮','选择交给'+g.players[to].name+'的一张田',p.flags.fields,{k:'kg24Deliver',seat,to})
        bindKingdomDeclaration(g,seat,'资粮')
        return true
      case 'kg24Deliver':
        if(p.flags.fields?.includes(card)&&g.players[to].alive&&allyAfterShow(g,seat,'资粮',to)){
          emit(g,{type:'skill',from:seat,to,label:'资粮'})
          moveToHand(g,to,card)
        }
        return true
    }
    return false
  }
}

function soul(g:Game,seat:number){
  return g.active===seat&&skill(g,seat,'英姿')
}
const conqueror:FrontierRules={
  use(g,c,before){
    if(c.respondOnly||c.name!=='决斗'&&!(c.name==='杀'&&c.ids.length&&c.ids.every(id=>red(g,id,c.from))))return
    for(const seat of new Set([c.from,...c.targets])){
      if(hiddenKingdomSlot(g,seat,'激昂'))before.push({k:'kg24Passion',seat})
    }
  },
  limit(g,seat){return soul(g,seat)?g.players[seat].maxHp-g.players[seat].hp:0},
  contestBonus(g,_seat,id){return g.turn.kg24Eagle?.[id]??0},
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'kg24Passion':
        if(!canDeclare(g,seat,'激昂'))return true
        offer(g,seat,'激昂',[{k:'draw',seat,n:1}])
        bindKingdomDeclaration(g,seat,'激昂')
        return true
      case 'fireContestReveal':{
        if(t.kg24Eagle)return false
        const cards=[t.first,t.second]
        const actors=[seat,to].flatMap((who,index)=>canDeclare(g,who,'鹰扬')?
          [{k:'kg24ChooseEagle',seat:who,card:cards[index],cards}]:[])
        if(!actors.length)return false
        reveal(g,'show',t.name+' · 拼点亮牌',cards,{seat,captions:[p.name,g.players[to].name]})
        push(g,...actors,{...t,kg24Eagle:true},{k:'kg24ClearEagle',cards})
        return true
      }
      case 'kg24ChooseEagle':{
        if(!canDeclare(g,seat,'鹰扬'))return true
        const n=g.cards[card].rank
        ask(g,seat,'鹰扬 · '+label(g,card)+'，调整本次拼点点数？',[
          opt('plus','加三，按 '+Math.min(13,n+3)+' 点计算',{k:'kg24SetEagle',seat,card,n:3}),
          opt('minus','减三，按 '+Math.max(1,n-3)+' 点计算',{k:'kg24SetEagle',seat,card,n:-3}),
          opt('pass','保持原点数')],{skill:'鹰扬',revealed:t.cards})
        bindKingdomDeclaration(g,seat,'鹰扬')
        return true
      }
      case 'kg24SetEagle':
        ;(g.turn.kg24Eagle??={})[card]=t.n
        emit(g,{type:'skill',from:seat,label:'鹰扬',amount:t.n})
        return true
      case 'kg24ClearEagle':
        for(const id of t.cards)delete g.turn.kg24Eagle?.[id]
        return true
      case 'turnPreparation':
        if(p.hp>1||!canDeclare(g,seat,'魂殇')||t.kg24SoulChecked)return false
        push(g,{k:'kgTriggerWindow',seat,skills:['魂殇']},{k:'kg24Soul',seat},{...t,kg24SoulChecked:true})
        return true
      case 'kg24Soul':
        if(!skill(g,seat,'魂殇')||p.hp>1)return true
        g.turn.kg24Soul=seat
        g.turn.granted=[...new Set([...(g.turn.granted??[]),'英姿','英魂'])]
        emit(g,{type:'skill',from:seat,label:'魂殇'})
        return true
    }
    return false
  }
}
export const slotSkills=[grain,conqueror]
