import { addToEquip } from '../shared'
import {benxi} from './mobile-campaign'
import { ruleFor } from '../military'
import { ask, emit, label, log, opt, push, random, remove, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseCards, chooseSeats, others } from './picks'
import { disabled } from './thunder'

export function isFameWarrior(g:Game,seat:number,hero:string) {
  return g.mode!=='kingdoms'&&g.players[seat]?.hero===hero
}

export function wineForbidden(g:Game,seat:number) {
  return seat!==g.active&&isFameWarrior(g,g.active,'界高顺')&&skill(g,g.active,'禁酒')
}

export function assaultSlash(g:Game,seat:number,id:number) {
  const name=g.cards[id]?.name
  return ['杀','火杀','雷杀'].includes(name)||name==='酒'&&skill(g,seat,'禁酒')
}

export function assaultExempt(g:Game,seat:number,id:number) {
  return g.active===seat&&(!!g.turn.luoshenCards?.includes(id)||!!g.turn.assaultKeepSlash&&assaultSlash(g,seat,id))
}

export function assaultIgnoresArmor(g:Game,from:number|null|undefined,to:number) {
  if(from!=null&&to!==from&&benxi(g,from))return true
  return from===g.active&&isFameWarrior(g,from,'界高顺')&&g.turn.mobileDuelTarget===to&&g.phase==='出牌阶段'
}

// Hand selections are counts only. Sampling happens at payment, after the entire selection.
function raid(g:Game,t:Task) {
  const {seat,to}=t,p=g.players[to],equip:number[]=t.equip??[],hand:number=t.hand??0
  if(!p.alive||!g.players[seat].alive)return
  const count=equip.length+hand
  const commit={...t,k:'fameFinishRaid',equip,hand}
  if(t.k==='fameFinishRaid'){
    const cards=equip.filter(id=>p.equip.includes(id))
    const pool=p.hand.slice()
    for(let i=0;i<hand&&pool.length;i++)cards.push(...pool.splice(Math.floor(random(g)*pool.length),1))
    const held=cards.filter(card=>remove(g,card)!==false)
    if(held.length){
      ;(p.flags.mobileArmy??=[]).push(...held)
      emit(g,{type:'skill',from:seat,to,label:'破军',amount:held.length})
      log(g,g.players[seat].name+' 发动破军，扣置了'+p.name+'的'+held.length+'张牌。')
    }
    return
  }
  if(count>=t.remaining||count>=p.hand.length+p.equip.length){if(count)push(g,commit);return}
  const options:Option[]=[]
  if(hand<p.hand.length)options.push(opt('hand','扣一张随机手牌',{...t,equip,hand:hand+1}))
  for(const id of p.equip)if(!equip.includes(id))
    options.push(opt('card:'+id,'扣置 '+label(g,id),{...t,equip:[...equip,id],hand}))
  options.push(count?opt('done','扣置这'+count+'张牌',commit):opt('pass','放弃发动'))
  ask(g,seat,'破军 · '+p.name+'（已选'+count+'张，最多'+t.remaining+'张）',options,{skill:'破军',selectedSeats:[to]})
}

function destinations(g:Game,seat:number,owner:number,id:number){
  const slot=ruleFor(g.cards[id].name).type
  return others(g,seat).filter(i=>i!==owner&&!disabled(g,i,slot)&&!g.players[i].equip.some(c=>ruleFor(g.cards[c].name).type===slot))
}

function movable(g:Game,seat:number,owner:number){
  return g.players[owner].equip.filter(id=>destinations(g,seat,owner,id).length)
}

export function handleFameWarriors(g:Game,t:Task):boolean {
  const seat:number=t.seat,to:number=t.to
  switch(t.k){
    case 'fameRaid':case 'fameFinishRaid':
      if(!isFameWarrior(g,seat,'界徐盛'))return false
      raid(g,t);return true
    case 'fameWhirlwind': {
      if(!isFameWarrior(g,seat,'界凌统')||t.remaining!==undefined)return false
      if(!skill(g,seat,'旋风'))return true
      const owners=others(g,seat).filter(i=>movable(g,seat,i).length)
      const strip=others(g,seat).some(i=>g.players[i].equip.length||g.players[i].hand.length)
      if(!strip)return true
      const options=[opt('strip','弃置其他角色共两张牌',{...t,remaining:2})]
      if(owners.length)options.push(opt('move','移动其他角色的一件装备',{k:'fameWhirlOwner',seat}))
      ask(g,seat,'旋风 · 选择效果',[...options,opt('pass','放弃发动')],{skill:'旋风'})
      return true
    }
    case 'fameWhirlOwner':
      chooseSeats(g,seat,'旋风',others(g,seat).filter(i=>movable(g,seat,i).length),{k:'fameWhirlEquip',seat},false);return true
    case 'fameWhirlEquip':
      chooseCards(g,seat,'旋风',movable(g,seat,to),{k:'fameWhirlDest',seat,owner:to},false);return true
    case 'fameWhirlDest':
      chooseSeats(g,seat,'旋风',destinations(g,seat,t.owner,t.card),{k:'fameWhirlMove',seat,owner:t.owner,card:t.card},false);return true
    case 'fameWhirlMove':
      if(g.players[t.owner].equip.includes(t.card)&&destinations(g,seat,t.owner,t.card).includes(to)){
        remove(g,t.card);addToEquip(g,to,t.card)
        emit(g,{type:'skill',from:seat,to,label:'旋风'})
        emit(g,{type:'equip',from:t.owner,to,label:g.cards[t.card].name})
        log(g,g.players[seat].name+' 发动旋风，将'+g.players[t.owner].name+'的'+label(g,t.card)+'移给'+g.players[to].name+'。')
      }
      return true
    default:return false
  }
}
