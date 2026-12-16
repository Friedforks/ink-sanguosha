import { currentPlay } from '../resolution'
import { ask, discard, emit, moveToHand, opt, push, random, red, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseCards, chooseSeats, others } from './picks'

function available(g:Game, seat:number, name:string) {
  return g.active===seat && g.phase==='出牌阶段' && !g.turn.mobileUsed?.[name] && skill(g,seat,name)
}

function matchingHand(g:Game, seat:number, first?:number) {
  const hand=g.players[seat].hand
  if(first!==undefined)return hand.filter(id=>id!==first&&red(g,id,seat)===red(g,first,seat))
  const reds=hand.filter(id=>red(g,id,seat)).length
  return hand.filter(id=>(red(g,id,seat)?reds:hand.length-reds)>=2)
}

export function offerShameng(g:Game, seat:number, options:Option[]) {
  if(available(g,seat,'歃盟') && matchingHand(g,seat).length && others(g,seat).length)
    options.push(opt('skill:歃盟','歃盟 · 弃两张同色手牌，与一名其他角色摸牌',{k:'mobileShamengPick',seat}))
}

export function handleMobileAlliance(g:Game,t:Task):boolean {
  const seat:number=t.seat
  switch(t.k){
    case 'mobileShamengPick': {
      if(!available(g,seat,'歃盟'))break
      if(t.first!==undefined) {
        chooseSeats(g,seat,'歃盟',others(g,seat),{k:'mobileShamengPay',seat,first:t.first,second:t.card})
      } else {
        chooseCards(g,seat,'歃盟',matchingHand(g,seat,t.card),{k:'mobileShamengPick',seat,first:t.card})
      }
      break
    }
    case 'mobileShamengPay': {
      if(!available(g,seat,'歃盟') || !others(g,seat).includes(t.to) ||
        !g.players[seat].hand.includes(t.first) || !matchingHand(g,seat,t.first).includes(t.second))break
      ;(g.turn.mobileUsed??={}).歃盟=true
      emit(g,{type:'skill',from:seat,to:t.to,label:'歃盟'})
      push(g,{k:'draw',seat:t.to,n:2},{k:'draw',seat,n:3})
      discard(g,t.first)
      discard(g,t.second)
      break
    }
    case 'useFinish': {
      // Let the ordinary handler finish and remove this play before asking.
      if(!available(g,g.active,'兴乱'))return false
      const play=currentPlay(g,t.playId)
      if(play?.source===g.active && (play.targets.length===1 || play.name==='借刀杀人'))
        push(g,{k:'mobileXingluanOffer',seat:g.active})
      return false
    }
    case 'mobileXingluanOffer':
      if(available(g,seat,'兴乱'))ask(g,seat,'兴乱 · 是否从牌堆取得一张点数为六的牌？',[
        opt('invoke','发动兴乱',{k:'mobileXingluanTake',seat}),opt('pass','放弃发动'),
      ],{skill:'兴乱'})
      break
    case 'mobileXingluanTake': {
      if(!available(g,seat,'兴乱'))break
      ;(g.turn.mobileUsed??={}).兴乱=true
      emit(g,{type:'skill',from:seat,label:'兴乱'})
      const sixes=g.pile.filter(id=>g.cards[id].rank===6)
      if(sixes.length)moveToHand(g,seat,sixes[Math.floor(random(g)*sixes.length)])
      break
    }
    default:return false
  }
  return true
}
