import { addToEquip } from '../shared'
import { cardMeta } from '../catalog'
import { canSlash, distance } from '../cards'
import { slashNature } from '../military-deck'
import { ask, discard, emit, label, moveToHand, opt, order, push, remove, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf } from './choices'
import { wineForbidden } from './limit-fame-warriors'
import { setFameFace } from './limit-fame-support'
import { chooseCards, chooseSeats, chooseZone, others } from './picks'
import { disabled } from './thunder'

const isSlash=(name:string)=>name==='杀'||!!slashNature(name)
const men=(g:Game,seat:number)=>others(g,seat).filter(i=>g.players[i].gender==='男')
const gifts=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>isSlash(g.cards[id].name))
const recipients=(g:Game,seat:number)=>others(g,seat).filter(i=>!g.turn.mobileUsed?.['抚蛮:'+i])
const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})

export function offerMobileAid(g:Game,seat:number,options:Option[]) {
  if(g.phase!=='出牌阶段'||g.active!==seat)return
  if(skill(g,seat,'离魂')&&!g.turn.mobileUsed?.离魂&&cardsOf(g,seat).length&&men(g,seat).length)
    options.push(opt('skill:离魂','离魂 · 弃一张牌并翻面，取走男性角色的手牌',{k:'mobileLihun',seat}))
  if(skill(g,seat,'抚蛮')&&gifts(g,seat).length&&recipients(g,seat).length)
    options.push(opt('skill:抚蛮','抚蛮 · 交给其他角色一张杀',{k:'mobileFuman',seat}))
}

// Capture the recipient's own card before payment removes it from the hand.
export function mobileAidCard(g:Game,seat:number,name:string,ids:number[],used=true):Task[] {
  if(g.edition!=='mobile'||g.mode==='kingdoms')return []
  if(cardMeta[name]?.type==='基本'&&skill(g,seat,'执义')){
    const records=g.turn.zhiyiBasics??={}
    const list:string[]=records[seat]??=[]
    if(!list.includes(name))list.push(name)
  }
  const marks=g.players[seat].flags.fumanCards
  const steps:Task[]=[]
  if(used&&marks)for(const id of ids){
    const source=marks[id]
    if(source!=null&&skill(g,source,'抚蛮'))steps.push(event(source,'抚蛮',seat),{k:'draw',seat:source,n:1})
  }
  return steps
}

export function mobileAidEnd(g:Game,seat:number) {
  const steps:Task[]=[]
  if(skill(g,seat,'援护'))steps.push({k:'mobileYuanhu',seat})
  if(g.players[seat].flags.ranshang&&skill(g,seat,'燃殇'))
    steps.push(event(seat,'燃殇'),{k:'loseHp',to:seat,n:g.players[seat].flags.ranshang})
  if(g.turn.zhiyiBasics)for(const i of order(g,seat))
    if(g.turn.zhiyiBasics[i]?.length&&skill(g,i,'执义'))steps.push({k:'mobileZhiyi',seat:i})
  if(steps.length)push(g,...steps)
}

function equipmentTargets(g:Game,seat:number,id:number) {
  const type=cardMeta[g.cards[id].name].type
  if(['基本','锦囊','延时'].includes(type))return []
  return order(g,seat).filter(i=>!disabled(g,i,type)&&!g.players[i].equip.some(e=>cardMeta[g.cards[e].name].type===type))
}

function returnCards(g:Game,seat:number,to:number,n:number,picked:number[]) {
  const cards=cardsOf(g,seat)
  if(!g.players[seat].alive||!g.players[to]?.alive||n<=0)return
  if(cards.length<=n||picked.length===n){
    for(const id of cards.length<=n?cards:picked)moveToHand(g,to,id)
    return
  }
  const choices=cards.filter(id=>!picked.includes(id)).map(card=>opt('card:'+card,label(g,card),
    {k:'mobileLihunReturn',seat,to,card,n,picked}))
  ask(g,seat,'离魂 · 向'+g.players[to].name+'交还'+n+'张牌',choices,{skill:'离魂',selectedCards:picked,selectedSeats:[to]})
}

function zhiyi(g:Game,seat:number){
  if(!skill(g,seat,'执义'))return
  const choices=[opt('draw','摸一张牌',event(seat,'执义'),{k:'draw',seat,n:1})]
  const names:string[]=g.turn.zhiyiBasics?.[seat]??[]
  for(const name of names){
    if(isSlash(name)&&others(g,seat).some(i=>canSlash(g,seat,i)))
      choices.push(opt('use:'+name,'视为使用'+name,{k:'mobileZhiyiTarget',seat,name}))
    else if(name==='桃'&&g.players[seat].hp<g.players[seat].maxHp||
      name==='酒'&&!wineForbidden(g,seat)&&!(g.active===seat&&g.turn.wineUsed))
      choices.push(opt('use:'+name,'视为使用'+name,{k:'cardCommit',from:seat,chosen:[],costs:[],name,conversion:'执义'}))
  }
  ask(g,seat,'执义 · 选择本回合的基本牌或摸牌',choices,{skill:'执义'})
}

export function handleMobileAid(g:Game,t:Task):boolean {
  const {seat,to,card}=t
  switch(t.k){
    case 'mobileZhiyi':zhiyi(g,seat);break
    case 'mobileZhiyiTarget': {
      const choices=others(g,seat).filter(i=>canSlash(g,seat,i)).map(i=>
        opt('seat:'+i,g.players[i].name,event(seat,'执义',i),{k:'slash',from:seat,to:i,name:'杀',nature:slashNature(t.name)}))
      ask(g,seat,'执义 · 选择'+t.name+'的目标',[...choices,opt('cancel','重新选择',{k:'mobileZhiyi',seat})],{skill:'执义'})
      break
    }
    case 'mobileFuman':
      chooseCards(g,seat,'抚蛮',gifts(g,seat),{k:'mobileFumanWho',seat});break
    case 'mobileFumanWho':
      chooseSeats(g,seat,'抚蛮',recipients(g,seat),{k:'mobileFumanGive',seat,card});break
    case 'mobileFumanGive':
      if(!skill(g,seat,'抚蛮')||!recipients(g,seat).includes(to)||!gifts(g,seat).includes(card))break
      ;(g.turn.mobileUsed??={})['抚蛮:'+to]=true
      moveToHand(g,to,card)
      ;(g.players[to].flags.fumanCards??={})[card]=seat
      emit(g,{type:'skill',from:seat,to,label:'抚蛮'})
      break
    case 'mobileLihun':
      chooseCards(g,seat,'离魂',cardsOf(g,seat),{k:'mobileLihunWho',seat});break
    case 'mobileLihunWho':
      chooseSeats(g,seat,'离魂',men(g,seat),{k:'mobileLihunTake',seat,card});break
    case 'mobileLihunTake':
      if(!skill(g,seat,'离魂')||g.turn.mobileUsed?.离魂||!men(g,seat).includes(to)||!cardsOf(g,seat).includes(card))break
      ;(g.turn.mobileUsed??={}).离魂=true
      g.turn.lihunTarget=to
      emit(g,{type:'skill',from:seat,to,label:'离魂'})
      discard(g,card)
      setFameFace(g,seat,!g.players[seat].flags.flipped)
      for(const id of [...g.players[to].hand])moveToHand(g,seat,id)
      break
    case 'mobileLihunEnd': {
      const target=g.turn.lihunTarget
      delete g.turn.lihunTarget
      if(target!=null)returnCards(g,seat,target,g.players[target].hp,[])
      break
    }
    case 'mobileLihunReturn':
      returnCards(g,seat,to,t.n,[...t.picked,card]);break
    case 'mobileYuanhu': {
      const ids=cardsOf(g,seat).filter(id=>equipmentTargets(g,seat,id).length)
      if(ids.length&&skill(g,seat,'援护'))chooseCards(g,seat,'援护',ids,{k:'mobileYuanhuWho',seat})
      break
    }
    case 'mobileYuanhuWho':
      chooseSeats(g,seat,'援护',equipmentTargets(g,seat,card),{k:'mobileYuanhuInstall',seat,card});break
    case 'mobileYuanhuInstall': {
      if(!equipmentTargets(g,seat,card).includes(to)||!cardsOf(g,seat).includes(card))break
      emit(g,{type:'skill',from:seat,to,label:'援护'})
      push(g,{k:'mobileYuanhuEffect',seat,to,card})
      remove(g,card)
      addToEquip(g,to,card)
      emit(g,{type:'equip',from:seat,to,label:g.cards[card].name})
      break
    }
    case 'mobileYuanhuEffect': {
      const type=cardMeta[g.cards[card].name].type
      if(type==='防具')push(g,{k:'draw',seat:to,n:1})
      if(type.endsWith('马'))push(g,{k:'heal',from:seat,to,n:1})
      if(type==='武器'){
        const valid=others(g,to).filter(i=>distance(g,to,i)===1&&(cardsOf(g,i).length||g.players[i].judge.length))
        if(valid.length)chooseSeats(g,seat,'援护',valid,{k:'mobileYuanhuZone',seat},false)
      }
      break
    }
    case 'mobileYuanhuZone':
      if(to===seat)chooseCards(g,seat,'援护',[...cardsOf(g,seat),...g.players[seat].judge],{k:'discard'},false)
      else chooseZone(g,seat,to,'援护',{k:'discard'})
      break
    case 'mobileHanyong':
      ask(g,seat,'悍勇 · 是否使这张'+t.name+'造成的伤害增加一点？',[
        opt('invoke','发动悍勇',{k:'mobileHanyongBoost',seat,playId:t.playId}),opt('pass','放弃发动'),
      ],{skill:'悍勇'})
      break
    case 'mobileHanyongBoost':
      ;(g.turn.hanyong??={})[t.playId]=true
      emit(g,{type:'skill',from:seat,label:'悍勇'})
      break
    default:return false
  }
  return true
}
