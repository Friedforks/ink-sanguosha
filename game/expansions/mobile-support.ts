import { ask, discard, emit, label, moveToHand, opt, order, push, random, red, skill } from '../shared'
import type { Game, Task } from '../types'

export function longyinSteps(g:Game,from:number,ids:number[],playId:number,counted:boolean,restoreTianyi=false):Task[] {
  if(g.edition!=='mobile' || g.mode==='kingdoms' || g.active!==from || g.phase!=='出牌阶段')return []
  const isRed=ids.length>0 && ids.every(id=>red(g,id,from))
  return order(g,from).filter(seat=>skill(g,seat,'龙吟')).map(seat=>({
    k:'mobileLongyin',seat,from,isRed,playId,counted,restoreTianyi,
  }))
}

export function chongzhenSteps(g:Game,seat:number,targets:number[]):Task[] {
  if(!skill(g,seat,'冲阵'))return []
  const eligible=targets.filter(to=>to!==seat && g.players[to]?.alive && g.players[to].hand.length)
  return eligible.length?[{k:'mobileChongzhen',seat,targets:eligible}]:[]
}

export function handleMobileSupport(g:Game,t:Task):boolean {
  const {seat,from,to,card}=t
  switch(t.k){
    case 'mobileLongyin': {
      if(!skill(g,seat,'龙吟')||!g.players[from].alive)break
      const p=g.players[seat], cards=[...p.hand,...p.equip]
      if(!cards.length)break
      ask(g,seat,'龙吟 · 弃一张牌令'+g.players[from].name+'的杀不计次数'+(t.isRed?'，并摸一张牌':'')+'？',[
        ...cards.map(id=>opt('card:'+id,label(g,id),{...t,k:'mobileLongyinPay',card:id})),
        opt('pass','放弃发动'),
      ],{skill:'龙吟'})
      break
    }
    case 'mobileLongyinPay': {
      const p=g.players[seat]
      if(!skill(g,seat,'龙吟')||(!p.hand.includes(card)&&!p.equip.includes(card)))break
      emit(g,{type:'skill',from:seat,to:from,label:'龙吟'})
      if(t.counted&&!g.turn.longyinRefunds?.[t.playId]){
        ;(g.turn.longyinRefunds??={})[t.playId]=seat+1
        g.turn.slashes=Math.max(0,g.turn.slashes-1)
        if(t.restoreTianyi)delete g.turn.tianyiBonusUsed
      }
      if(t.isRed)push(g,{k:'draw',seat,n:1})
      discard(g,card)
      break
    }
    case 'mobileChongzhen': {
      const targets:number[]=t.targets.filter((i:number)=>g.players[i].alive&&g.players[i].hand.length)
      if(!skill(g,seat,'冲阵')||!targets.length)break
      ask(g,seat,'冲阵 · 是否随机获得对方一张手牌？',[
        ...targets.map(i=>opt(targets.length===1?'invoke':'target:'+i,'获得'+g.players[i].name+'的一张手牌',{k:'mobileChongzhenTake',seat,to:i})),
        opt('pass','放弃发动'),
      ],{skill:'冲阵'})
      break
    }
    case 'mobileChongzhenTake': {
      const hand=g.players[to].hand
      if(!skill(g,seat,'冲阵')||!g.players[to].alive||!hand.length)break
      emit(g,{type:'skill',from:seat,to,label:'冲阵'})
      moveToHand(g,seat,hand[Math.floor(random(g)*hand.length)])
      break
    }
    case 'mobileHengjiang':
      if(skill(g,seat,'横江') && g.players[g.active].alive)
        ask(g,seat,'横江 · 是否令'+g.players[g.active].name+'本回合手牌上限减一？',[
          opt('invoke','发动横江',{k:'mobileHengjiangUse',seat}),opt('pass','放弃发动'),
        ],{skill:'横江'})
      break
    case 'mobileHengjiangUse': {
      const counts=g.turn.hengjiang??={}
      counts[seat]=(counts[seat]??0)+1
      g.turn.extraHand=(g.turn.extraHand??0)-1
      emit(g,{type:'skill',from:seat,to:g.active,label:'横江'})
      break
    }
    default:return false
  }
  return true
}
