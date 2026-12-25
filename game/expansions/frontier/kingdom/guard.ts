import { ask,discard,draw,effectiveSuit,emit,label,moveToHand,opt,order,push,skill,takeTop } from '../../../shared'
import { bindKingdomDeclaration,hiddenKingdomSlot,kingdomSkills } from '../../../kingdoms'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { offer,targetsOf } from '../../choices'
import type { Game, Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { pile,storeCards } from '../west/core'
import { canDeclare } from './field'

const guard:FrontierRules={
  handle(g,t){
    const {seat,to}=t
    switch(t.k){
      case 'dying':
        // The national-war rescue order gives earlier seats a chance to pay
        // first. A duplicate wound continues at this saver, never from seat 0.
        if(!t.kingdomDying||t.kg24Wound||t.savers[0]!==to||g.players[to].hp>0||!canDeclare(g,to,'不屈'))return false
        push(g,{k:'kgTriggerWindow',seat:to,skills:['不屈']},{k:'kg24Wound',seat:to},{...t,kg24Wound:true})
        return true
      case 'kg24Wound':{
        const p=g.players[seat]
        if(!p.alive||p.hp>0||!skill(g,seat,'不屈'))return true
        const card=takeTop(g)
        if(card==null)return true
        const duplicate=pile(g,seat,'创').some(id=>g.cards[id].rank===g.cards[card].rank)
        emit(g,{type:'skill',from:seat,label:'不屈'})
        reveal(g,'show','不屈',[card],{seat,note:duplicate?'点数重复，继续求救':'获得创并回复至一点体力'})
        if(duplicate)discard(g,card,'move')
        else{
          storeCards(g,seat,'创',[card])
          push(g,{k:'heal',to:seat,from:seat,n:1-p.hp})
        }
        return true
      }
      case 'nextTurn':{
        if(t.kg24Rouse||!g.players[seat].alive||g.players[seat].hand.length)return false
        const actors=order(g,seat).filter(i=>canDeclare(g,i,'奋激'))
        if(!actors.length)return false
        push(g,...actors.map(i=>({k:'kg24Rouse',seat:i,to:seat})),{...t,kg24Rouse:true})
        return true
      }
      case 'kg24Rouse':
        if(!canDeclare(g,seat,'奋激')||!g.players[to].alive||g.players[to].hand.length)return true
        offer(g,seat,'奋激',[{k:'draw',seat:to,n:2},{k:'loseHp',to:seat,n:1}])
        bindKingdomDeclaration(g,seat,'奋激')
        return true
    }
    return false
  },
  afterDeath(g,seat){
    for(const card of [...pile(g,seat,'创')])discard(g,card,'move')
  },
  status(g,seat,_,add){
    const scars=pile(g,seat,'创')
    if(scars.length)add({id:'kg24-scars',label:'创',value:scars.length,tone:'neutral',
      detail:'不屈的创牌为'+scars.map(id=>label(g,id)).join('、')+'。点数重复时不能因此脱离濒死。'})
  }
}

function changeSuit(g:Game,t:Task){
  if(t.judgeSuit||t.kg24Rouge||effectiveSuit(g,t.seat,t.card)!=='红桃')return false
  const owner=order(g,g.active).find(i=>canDeclare(g,i,'红颜')&&
    kingdomSkills(g.players[i],false).some(s=>s.skillId==='mobile:kingdoms:311:红颜'))
  if(owner==null)return false
  const options=['红桃','方块','黑桃','梅花'].map(judgeSuit=>opt('suit:'+judgeSuit,judgeSuit,
    {k:'skillEvent',seat:owner,name:'红颜',to:t.seat},{...t,judgeSuit}))
  if(hiddenKingdomSlot(g,owner,'红颜'))options.push(opt('pass','保持暗置',{...t,kg24Rouge:true}))
  ask(g,owner,'红颜 · 指定'+g.players[t.seat].name+'的判定花色',options,{skill:'红颜',revealed:[t.card]})
  bindKingdomDeclaration(g,owner,'红颜')
  return true
}
const perfume:FrontierRules={
  defend(g,t){
    const seat=t.to
    if(t.kg24Perfume||!canDeclare(g,seat,'天香'))return false
    const hidden=hiddenKingdomSlot(g,seat,'天香')
    const hearts=g.players[seat].hand.filter(id=>effectiveSuit(g,seat,id)==='红桃'||hidden&&g.cards[id].suit==='黑桃')
    if(!hearts.length||!targetsOf(g,seat).length)return false
    const next={...t,kg24Perfume:true}
    ask(g,seat,'天香 · 可弃一张红桃手牌防止本次伤害',[
      ...hearts.map(card=>opt('card:'+card,label(g,card),{k:'kg24PerfumeAim',seat,card,next})),
      opt('pass','承受伤害',next)],{skill:'天香'})
    if(hidden)g.decision!.privateToActor=true
    return true
  },
  handle(g,t){
    const {seat,to,card,next}=t
    switch(t.k){
      case 'judged':return changeSuit(g,t)
      case 'kg24PerfumeAim':{
        const options=targetsOf(g,seat).flatMap(to=>[
          opt('damage:'+to,g.players[to].name+' · 一点伤害后补牌',{k:'kg24Perfume',seat,to,card,next}),
          opt('loss:'+to,g.players[to].name+' · 失去一点体力并获得弃牌',{k:'kg24Perfume',seat,to,card,next,loss:true}),
        ])
        ask(g,seat,'天香 · 指定一名其他角色',[...options,opt('pass','取消并承受伤害',next)],{skill:'天香',selectedCards:[card]})
        bindKingdomDeclaration(g,seat,'天香')
        return true
      }
      case 'kg24Perfume':
        if(!skill(g,seat,'天香')||!g.players[to].alive||!g.players[seat].hand.includes(card)||effectiveSuit(g,seat,card)!=='红桃'){
          push(g,next);return true
        }
        emit(g,{type:'skill',from:seat,to,label:'天香'})
        targetResult(g,next.playId,next.targetKey,'prevented','天香防止伤害',seat)
        push(g,t.loss?{k:'loseHp',to,n:1}:{k:'damage',to,from:next.from,n:1,name:'天香',transferred:true},
          {k:'kg24PerfumeGain',seat:to,loss:t.loss,card})
        discard(g,card)
        return true
      case 'kg24PerfumeGain':{
        const p=g.players[seat]
        if(!p.alive)return true
        if(t.loss){if(g.discard.includes(card))moveToHand(g,seat,card)}
        else draw(g,seat,Math.max(0,Math.min(5,p.maxHp-p.hp)))
        return true
      }
    }
    return false
  }
}

export const guards=[guard,perfume]
