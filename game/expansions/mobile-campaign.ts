import { distance, inAttackRange } from '../cards'
import { cardMeta } from '../catalog'
import { discard, draw, effectiveSuit, emit, moveToHand, opt, order, push, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf, offer } from './choices'
import { jileiLocked } from './mobile-council'
import { chooseCards } from './picks'

export function benxi(g:Game,seat:number){
  return seat===g.active&&skill(g,seat,'奔袭')&&order(g,seat).every(i=>i===seat||distance(g,seat,i)===1)
}
export function limu(g:Game,seat:number,to:number,ignored:number[]){
  return seat!==to&&g.players[seat].judge.length>0&&skill(g,seat,'立牧')&&inAttackRange(g,seat,to,ignored)
}
function diamonds(g:Game,seat:number){
  const p=g.players[seat]
  if(p.judge.some(id=>(p.flags.delayedAs?.[id]??g.cards[id].name)==='乐不思蜀'))return []
  return cardsOf(g,seat).filter(id=>effectiveSuit(g,seat,id)==='方块'&&!jileiLocked(g,seat,id)&&
    (!p.hand.includes(id)||g.turn.btOath?.[seat]===undefined))
}
export function offerLimu(g:Game,seat:number,options:Option[]){
  if(skill(g,seat,'立牧')&&diamonds(g,seat).length)options.push(opt('skill:立牧','立牧 · 方块作乐不思蜀置于自己判定区',{k:'mobileLimu',seat}))
}
export function campaignUse(g:Game,seat:number,name:string,targets:number[],before:Task[]){
  if(g.edition!=='mobile'||g.mode==='kingdoms')return
  if(seat===g.active&&skill(g,seat,'奔袭')){
    g.turn.benxi=(g.turn.benxi??0)+1
    emit(g,{type:'skill',from:seat,label:'奔袭',amount:g.turn.benxi})
  }
  if(targets.length&&skill(g,seat,'图射')&&['基本','锦囊','延时'].includes(cardMeta[name]?.type)){
    const n=name==='借刀杀人'?1:targets.length
    before.push({k:'mobileTushe',seat,n})
  }
}
export function weizhong(g:Game,seat:number){
  if(g.players[seat].maxHp>0&&skill(g,seat,'威重')){
    emit(g,{type:'skill',from:seat,label:'威重'})
    draw(g,seat,1)
  }
}
export function campaignDeath(g:Game,t:Task,steps:Task[]){
  if(g.edition!=='mobile')return
  if(t.from!=null&&t.from!==t.to&&skill(g,t.from,'戚乱')){
    const kills=g.turn.qiluan??={}
    kills[t.from]=(kills[t.from]??0)+1
  }
  for(const seat of order(g,g.active))if(seat!==t.to&&skill(g,seat,'功獒'))steps.push({k:'mobileGongao',seat})
}
export function campaignPrepare(g:Game,seat:number){
  const p=g.players[seat]
  if(!p.flags.juyi&&skill(g,seat,'举义')&&(p.flags.huishiReady==='举义'||p.hp<p.maxHp&&p.maxHp>order(g,seat).length)){
    p.flags.juyi=true
    emit(g,{type:'skill',from:seat,label:'举义'})
    draw(g,seat,Math.max(0,p.maxHp-p.hand.length))
    p.flags.gainedSkills=[...new Set([...(p.flags.gainedSkills??[]),'崩坏','威重'])]
  }
}
export function poisonWindow(g:Game,to:number){
  if(g.edition!=='mobile'||g.mode==='kingdoms')return
  for(const seat of order(g,to).reverse())if(seat!==to&&skill(g,seat,'鸩毒'))push(g,{k:'mobileZhendu',seat,to})
}
function armed(g:Game,seat:number){
  return g.players[seat]?.equip.find(id=>cardMeta[g.cards[id].name].type==='武器')
}
export function handleCampaign(g:Game,t:Task):boolean{
  const {seat,to,card,n}=t
  switch(t.k){
    case 'mobileGongao':
      if(skill(g,seat,'功獒')){
        emit(g,{type:'skill',from:seat,label:'功獒'})
        g.players[seat].maxHp++
        weizhong(g,seat)
        push(g,{k:'heal',from:seat,to:seat,n:1})
      }
      break
    case 'mobileZhendu':{
      if(!skill(g,seat,'鸩毒')||!g.players[to].alive)break
      const ids=g.players[seat].hand.filter(id=>!jileiLocked(g,seat,id))
      if(ids.length)chooseCards(g,seat,'鸩毒',ids,{k:'mobileZhenduPay',seat,to})
      break
    }
    case 'mobileZhenduPay':
      emit(g,{type:'skill',from:seat,to,label:'鸩毒'})
      push(g,{k:'cardCommit',from:to,name:'酒',costs:[],chosen:[]},{k:'damage',from:seat,to,n:1,name:'鸩毒'})
      discard(g,card)
      break
    case 'mobileQiluan':
      if(skill(g,seat,'戚乱')&&n)offer(g,seat,'戚乱',[{k:'draw',seat,n:3*n}])
      break
    case 'mobileDuodao':{
      if(!skill(g,seat,'夺刀')||armed(g,to)==null)break
      const ids=cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
      if(ids.length)chooseCards(g,seat,'夺刀',ids,{k:'mobileDuodaoPay',seat,to})
      break
    }
    case 'mobileDuodaoPay':{
      const id=armed(g,to)
      if(id==null)break
      emit(g,{type:'skill',from:seat,to,label:'夺刀'})
      discard(g,card)
      moveToHand(g,seat,id)
      break
    }
    case 'mobileTushe':
      if(skill(g,seat,'图射')&&!g.players[seat].hand.some(id=>cardMeta[g.cards[id].name].type==='基本'))
        offer(g,seat,'图射',[{k:'draw',seat,n}])
      break
    case 'mobileLimu':
      chooseCards(g,seat,'立牧',diamonds(g,seat),{k:'mobileLimuUse',seat})
      break
    case 'mobileLimuUse':
      if(skill(g,seat,'立牧')&&diamonds(g,seat).includes(card))push(g,
        {k:'cardCommit',from:seat,name:'乐不思蜀',conversion:'立牧',costs:[card],chosen:[seat]},
        {k:'heal',from:seat,to:seat,n:1})
      break
    default:return false
  }
  return true
}
