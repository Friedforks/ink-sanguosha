import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, red, skill } from '../../../shared'
import { inAttackRange } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseCard, offer } from '../../choices'
import { chooseZone } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, spent, storeCards } from './core'
import { kind } from './campaign'
import { canDiscardZone } from '../../../cards'
const watchPile=(g:Game,s:number)=>pile(g,s,'望')
const colors=(g:Game,s:number)=>new Set(g.players[s].equip.map(id=>red(g,id,s))).size
const category=(name:string)=>['锦囊','延时'].includes(ruleFor(name)?.type)?'锦囊':ruleFor(name)?.type==='基本'?'基本':'装备'
const vast=(g:Game,s:number,name:string)=>s===g.active&&g.turn.westBroad===category(name)
function drawEnd(g:Game,t:Task){
  const {seat}=t
  if(t.westDrawEnd||g.turn.skipDraw||g.phase!=='摸牌阶段')return false
  const list=order(g,seat).filter(i=>owns(g,i,265,'昭心')&&watchPile(g,i).length&&(i===seat||inAttackRange(g,i,seat)))
  return list.length>0&&before(g,t,'westDrawEnd',...list.map(owner=>({k:'westHopeGive',seat,owner})))
}
function attack(g:Game,t:Task){
  const {from,to}=t.strike
  if(t.westSnatch||!owns(g,from,267,'鞬出')||!cardsOf(g,to).some(id=>canDiscardZone(g,from,to,id)))return false
  const next={...t,westSnatch:true}
  ask(g,from,'鞬出 · 可弃置'+g.players[to].name+'的一张牌',[
    opt('invoke','发动鞬出',{k:'westSnatch',seat:from,to,next}),opt('pass','放弃',next)
  ],{skill:'鞬出',selectedSeats:[to]})
  return true
}
export const beacons:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,265,'昭心')&&watchPile(g,s).length<3&&!spent(g,'昭心')&&cardsOf(g,s).length)
      action(opts,s,'昭心','存牌为望并补充手牌','westHope')
  },
  freeRange(g,from,_to,name){return vast(g,from,name)},
  freeUse(g,s,name){return vast(g,s,name)},
  loss(g,s,_id,zone){
    if(zone!=='judge'&&owns(g,s,266,'尚俭'))(g.turn.westFrugal??={})[s]=(g.turn.westFrugal[s]??0)+1
  },
  defend(g,t){
    const {to,from}=t
    if(t.westHesitate||from==null||!owns(g,to,265,'怠攻')||g.turn.westDelay?.includes(to)||!g.players[to].hand.length)return false
    const next={...t,westHesitate:true}
    offer(g,to,'怠攻',[{k:'westDelay',seat:to,to:from,next}],[next])
    return true
  },
  handle(g,t){
    const {seat,card,to,selected,next,owner}=t,p=g.players[seat]
    switch(t.k){
      case 'westDelay':{
        ;(g.turn.westDelay??=[]).push(seat)
        const suits=new Set(p.hand.map(id=>effectiveSuit(g,seat,id)))
        reveal(g,'show','怠攻',p.hand.slice(),{seat})
        const ids=cardsOf(g,to).filter(id=>!suits.has(effectiveSuit(g,to,id)))
        ask(g,to,'怠攻 · 交给对方一张缺少的花色，或防止伤害',[
          ...ids.map(id=>opt('card:'+id,label(g,id),{k:'moveHand',to:seat,card:id},next)),
          opt('pass','防止伤害',{k:'westDelayCancel',seat,next})
        ],{skill:'怠攻',revealed:p.hand.slice()})
        break
      }
      case 'westDelayCancel':
        targetResult(g,next.playId,next.targetKey,'prevented','怠攻防止伤害',seat);break
      case 'westHope':
        selectMany(g,seat,'昭心',cardsOf(g,seat),3-watchPile(g,seat).length,{k:'westHopeStart',seat});break
      case 'westHopeStart':
        pay(g,'昭心');event(g,seat,'昭心')
        push(g,{k:'draw',seat,n:selected.length});storeCards(g,seat,'望',selected)
        reveal(g,'show','昭心 · 望',selected,{seat});break
      case 'playPhase':
        if(drawEnd(g,t))return true
        if(t.westBroad||g.turn.skipPlay||!owns(g,seat,266,'谦冲')||colors(g,seat)===1)return false
        ask(g,seat,'谦冲 · 选择无次数和距离限制的类别',['基本','锦囊','装备'].map(type=>opt('type:'+type,type,{k:'westBroad',seat,type})),{skill:'谦冲'})
        push(g,{...t,westBroad:true});break
      case 'westHopeGive':
        chooseCard(g,seat,'昭心','可获得一张望',watchPile(g,owner),{k:'westHopeReceive',seat,owner});break
      case 'westHopeReceive':
        push(g,{k:'westHopeHit',seat:owner,to:seat});moveToHand(g,seat,card);break
      case 'westHopeHit':
        offer(g,seat,'昭心',[{k:'damage',from:seat,to,n:1,name:'昭心'}]);break
      case 'westBroad':
        g.turn.westBroad=t.type;event(g,seat,'谦冲');break
      case 'endPhase':{
        if(t.westFrugal||!g.turn.westFrugal)return false
        const list=order(g,seat).filter(i=>owns(g,i,266,'尚俭')&&g.turn.westFrugal[i]>0&&g.turn.westFrugal[i]<=g.players[i].hp)
        return list.length>0&&before(g,t,'westFrugal',...list.map(seat=>({k:'westFrugal',seat,n:g.turn.westFrugal[seat]})))
      }
      case 'westFrugal':
        event(g,seat,'尚俭');draw(g,seat,t.n);break
      case 'cardPrepareOne':return attack(g,t)
      case 'westSnatch':
        chooseZone(g,seat,to,'鞬出',{k:'westSnatchPay',seat,to,next},'he')
        break
      case 'westSnatchPay':{
        event(g,seat,'鞬出',to)
        const equip=kind(g,card)==='装备'
        if(equip)next.strike={...next.strike,unavoidable:true}
        push(g,...(!equip?[{k:'westSnatchGive',seat:to,ids:next.strike.physicals??[]}]:[]),next)
        discard(g,card);break
      }
      case 'westSnatchGive':
        for(const id of t.ids)if(g.table.includes(id))moveToHand(g,seat,id)
        break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    if(g.active===s&&g.turn.westBroad)add({id:'westBroad',label:'谦冲',value:g.turn.westBroad,detail:'本回合此类牌不受次数与距离限制。'})
    if(g.turn.westFrugal?.[s])add({id:'westFrugal',label:'尚俭',value:g.turn.westFrugal[s],detail:'本回合已失去的牌数。'})
  }
}
