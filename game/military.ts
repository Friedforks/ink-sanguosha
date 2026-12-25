import {offerFaen,jileiLocked} from './expansions/mobile-council'
import {reveal} from './reveals'
import {setFameFace} from './expansions/limit-fame-support'
import {cardMeta} from './catalog'
import {ask,discard,draw,effectiveSuit,emit,label,log,opt,order,push,red,skill} from './shared'
import type {Game,Task} from './types'

import {militaryRules} from './derived-card-rules'
export {militaryRules} from './derived-card-rules'
export function ruleFor(name:string){return cardMeta[name]??militaryRules[name]}
export function trickEligible(g:Game,to:number,name:string,costs:number[]){
  const type=ruleFor(name)?.type
  return !!g.players[to].kingdom||!(skill(g,to,'帷幕')&&(type==='锦囊'||type==='延时')&&costs.length>0&&costs.every(id=>!red(g,id)))
}
export function toggleChain(g:Game,to:number){
  if(!g.players[to].flags.chained&&!g.turn.noArmor?.includes(to)&&g.players[to].equip.some(id=>g.cards[id].name==='桐油百韧甲')){
    emit(g,{type:'equip',from:to,label:'桐油百韧甲'});return
  }
  const p=g.players[to];if(skill(g,to,'谦节')||p.flags.chained&&skill(g,to,'结营'))return;p.flags.chained=!p.flags.chained
  if(p.flags.chained)offerFaen(g,to)
  emit(g,{type:'status',to,label:p.flags.chained?'连环':'解除连环'})
  log(g,p.name+(p.flags.chained?' 已横置。':' 已解除横置。'))
}
export function handleMilitary(g:Game,t:Task):boolean{
  const {seat,from,to}=t
  switch(t.k){
    case 'militaryRecast':
      emit(g,{type:t.skill?'skill':'status',from:seat,label:t.skill??'铁索重铸'})
      log(g,g.players[seat].name+' 重铸 '+label(g,t.card)+'。')
      reveal(g,'discard','铁索连环',[t.card],{seat,note:'重铸，摸一张牌'})
      push(g,{k:'draw',seat,n:1});discard(g,t.card,'move')
      break
    case 'militaryReveal':{
      const hand=g.players[to].hand
      if(hand.length)ask(g,to,'火攻 · 展示一张手牌',hand.map(id=>opt('card:'+id,label(g,id),{...t,k:'militaryMatch',shown:id})),{skill:'火攻'})
      break
    }
    case 'militaryMatch':{
      const shown=t.shown,suit=effectiveSuit(g,to,shown)
      reveal(g,'show','火攻',[shown],{seat:to,note:'展示手牌，有效花色为'+suit})
      log(g,g.players[to].name+' 为火攻展示 '+label(g,shown)+'。')
      emit(g,{type:'status',from:to,label:'火攻展示 · '+label(g,shown)})
      const matching=g.players[from].hand.filter(id=>effectiveSuit(g,from,id)===suit&&!jileiLocked(g,from,id))
      if(g.players[from].alive&&matching.length)ask(g,from,'火攻 · 可弃置一张'+suit+'手牌造成火焰伤害',[
        ...matching.map(id=>opt('card:'+id,label(g,id),{k:'discard',card:id},{...t,k:'damage',nature:'fire',name:'火攻',n:1})),
        opt('pass','放弃弃牌')],{skill:'火攻',revealed:[shown]})
      break
    }
    case 'militaryChainHit':
      if(g.players[to].alive&&g.players[to].flags.chained)push(g,{...t,k:'damage',chain:true})
      break
    case 'militaryNirvana':{
      const p=g.players[seat]
      p.flags.nirvanaUsed=true
      emit(g,{type:'skill',from:seat,label:'涅槃'})
      for(const id of [...p.hand,...p.equip,...p.judge])discard(g,id)
      setFameFace(g,seat,false)
      if(p.flags.chained)toggleChain(g,seat)
      draw(g,seat,3);push(g,{k:'heal',from:seat,to:seat,n:Math.max(0,Math.min(3,p.maxHp)-p.hp)})
      break
    }
    default:return false
  }
  return true
}
export function spreadElement(g:Game,t:Task,n:number){
  if(!t.nature||!g.players[t.to].flags.chained)return
  toggleChain(g,t.to)
  if(t.chain)return
  const next=order(g,g.active).filter(i=>i!==t.to&&g.players[i].flags.chained)
  push(g,...next.map(to=>({...t,k:'militaryChainHit',to,n:t.farSpread?n+t.farSpread:n,farSpread:undefined,farTideChecked:undefined,farTideReset:undefined,farFengChecked:undefined,farFengMax:undefined,mouChecked:false,mouReduce:false,yinzhan:undefined,northPan:undefined,chainOrigin:t.to,windAmount:undefined,windPassed:false,kingdomWindow:undefined,mingshiChecked:false,ignoreArmor:false,playId:undefined,targetKey:undefined})))
}
