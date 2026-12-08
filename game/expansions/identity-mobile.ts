import { fameOptions, fameStart, handleFame } from './identity-fame'
import { breakthroughOptions, handleBreakthrough } from './mobile-breakthrough'
export { identityResponse, identityLimitBonus, identityDiscarded, identityEquipLoss } from './identity-fame'
import { distance, playable } from '../cards'
import { ruleFor } from '../military'
import { qiceTricks } from '../derived-card-rules'
import { reveal } from '../reveals'
import { ask, discard, draw, emit, label, moveToHand, opt, order, push, red, remove, skill } from '../shared'
import { chooseCards, chooseSeats, chooseZone } from './picks'
import type { Game, Option, Task } from '../types'

const event = (seat:number, name:string, to?:number):Task => ({k:'skillEvent',seat,to,name})
const cardClass = (g:Game, id:number) => {
  const kind=ruleFor(g.cards[id].name).type
  return kind==='基本'?'基本':kind==='锦囊'||kind==='延时'?'锦囊':'装备'
}
function owned(g:Game, seat:number) { return [...g.players[seat].hand,...g.players[seat].equip] }
function used(g:Game,name:string) {return !!g.turn.mobileUsed?.[name]}
function spend(g:Game,name:string) {(g.turn.mobileUsed??={})[name]=true}
export function identityNewPlayPhase(g:Game) {delete g.turn.mobileUsed}
function legalEquipmentPairs(g:Game, seat:number, first:number) {
  const p=g.players[seat],a=g.players[first]
  return order(g,seat).filter(i=>i!==first && (
    p.hero==='界吴国太'&&(first===seat||i===seat) || Math.abs(a.equip.length-g.players[i].equip.length)<=p.maxHp-p.hp))
}
function songTargets(g:Game, seat:number) {
  return order(g,seat).filter(i=>g.players[i].hand.length!==g.players[i].hp && !g.players[seat].flags.mobileSong?.includes(i))
}
function qiceChoices(g:Game, seat:number) {
  const hand=g.players[seat].hand
  return hand.length?qiceTricks.filter(n=>playable(g,seat,n,hand)):[]
}
export function identityMobileOptions(g:Game,seat:number):Option[] {
  if(g.mode==='kingdoms')return []
  const options:Option[]=[...breakthroughOptions(g,seat),...fameOptions(g,seat)]
  if(skill(g,seat,'甘露')&&!used(g,'甘露')&&order(g,seat).some(i=>legalEquipmentPairs(g,seat,i).length))
    options.push(opt('skill:甘露','甘露 · 交换装备区',{k:'mobileSweetFirst',seat}))
  if(skill(g,seat,'颂词')&&songTargets(g,seat).length)
    options.push(opt('skill:颂词','颂词 · 选择手牌数与体力不同的角色',{k:'mobileSong',seat}))
  if(skill(g,seat,'奇策')&&!used(g,'奇策')&&qiceChoices(g,seat).length)
    options.push(opt('skill:奇策','奇策 · 以所有手牌使用锦囊',{k:'mobileQice',seat}))
  return options
}
export function identityStartTurn(g:Game,seat:number) {
  if(g.mode==='kingdoms')return
  fameStart(g,seat)
  if(g.players[seat].flags.mobileBrush)push(g,{k:'mobileReadBrush',seat})
}
export function identityHandLoss(g:Game,seat:number) {
  if(g.mode==='kingdoms')return
  const p=g.players[seat]
  if(p.hero==='张春华'&&skill(g,seat,'伤逝')&&p.hand.length<p.maxHp-p.hp &&
    !g.stack.some(t=>t.k==='mobileShangshi'&&t.seat===seat))push(g,{k:'mobileShangshi',seat})
}
function optional(g:Game,seat:number,name:string,...tasks:Task[]) {
  ask(g,seat,'是否发动'+name+'？',[opt('invoke','发动'+name,...tasks),opt('pass','放弃发动')],{skill:name})
}
function duringTask(g:Game,t:Task):boolean {
  if(t.mobileChecked===t.k)return false
  const steps:Task[]=[]
  switch(t.k) {
    case 'endPhase':
      if(skill(g,t.seat,'笔伐')&&g.players[t.seat].hand.length&&order(g,t.seat).some(i=>i!==t.seat&&!g.players[i].flags.mobileBrush))
        steps.push({k:'mobileBrushCost',seat:t.seat})
      break
    case 'dying':
      if(!g.players[t.to].alive||g.players[t.to].hp>0)break
      if(g.players[t.to].hand.length)for(const seat of order(g,g.active))
        if(skill(g,seat,'补益'))steps.push({k:'mobileBuyi',seat,to:t.to})
      break
    case 'cardPrepareOne':
      for(const seat of order(g,g.active))if(skill(g,seat,'慷忾')&&(seat===t.strike.to||distance(g,seat,t.strike.to)<=1))
        steps.push({k:'mobileKangkai',seat,to:t.strike.to})
      break
    case 'afterDamage':
      if(skill(g,t.to,'智愚'))steps.push({k:'mobileZhiyu',seat:t.to,from:t.from})
      break
    case 'cardCommit':
      if(t.conversion==='奇策')spend(g,'奇策')
      break
    case 'forestBurial': {
      // A buried target can no longer reach the turn-start window.
      const mark=g.players[t.to].flags.mobileBrush
      if(mark){delete g.players[t.to].flags.mobileBrush;discard(g,mark.card)}
      break
    }
  }
  if(!steps.length)return false
  push(g,...steps,{...t,mobileChecked:t.k})
  return true
}
export function handleIdentityMobile(g:Game,t:Task):boolean {
  if(g.mode==='kingdoms')return false
  if(handleBreakthrough(g,t))return true
  if(handleFame(g,t))return true
  if(!t.k.startsWith('mobile'))return duringTask(g,t)
  const seat:number=t.seat,to:number=t.to,p=g.players[seat]
  switch(t.k){
    case 'mobileShangshi': {
      const deficit=p.maxHp-p.hp-p.hand.length
      if(deficit>0&&skill(g,seat,'伤逝'))optional(g,seat,'伤逝',event(seat,'伤逝'),{k:'draw',seat,n:deficit})
      break
    }
    case 'mobileSweetFirst':
      chooseSeats(g,seat,'甘露',order(g,seat).filter(i=>legalEquipmentPairs(g,seat,i).length),{k:'mobileSweetSecond',seat});break
    case 'mobileSweetSecond':
      chooseSeats(g,seat,'甘露',legalEquipmentPairs(g,seat,to),{k:'mobileSwap',seat,first:to});break
    case 'mobileSwap': {
      const a=g.players[t.first], b=g.players[to]
      const fromA=[...a.equip],fromB=[...b.equip]
      spend(g,'甘露')
      for(const id of [...fromA,...fromB])remove(g,id)
      a.equip.push(...fromB);b.equip.push(...fromA)
      emit(g,{type:'skill',from:seat,to:t.first,targets:[t.first,to],swapCounts:[fromA.length,fromB.length],label:'甘露'})
      if(fromA.length)reveal(g,'show','甘露 · 转入装备区',fromA,{seat:to})
      if(fromB.length)reveal(g,'show','甘露 · 转入装备区',fromB,{seat:t.first})
      break
    }
    case 'mobileBuyi': {
      if(!skill(g,seat,'补益')||g.players[to].hp>0||!g.players[to].hand.length)break
      if(seat===to)chooseCards(g,seat,'补益',p.hand,{k:'mobileBuyiShown',seat,to})
      else chooseZone(g,seat,to,'补益',{k:'mobileBuyiShown',seat,to},'h',true)
      break
    }
    case 'mobileBuyiShown':
      reveal(g,'show','补益',[t.card],{seat:to})
      push(g,event(seat,'补益',to))
      if(cardClass(g,t.card)!=='基本')push(g,{k:'discard',card:t.card},{k:'heal',from:seat,to,n:1})
      break
    case 'mobileSong':chooseSeats(g,seat,'颂词',songTargets(g,seat),{k:'mobileSongResolved',seat});break
    case 'mobileSongResolved':
      (p.flags.mobileSong??=[]).push(to)
      push(g,event(seat,'颂词',to),g.players[to].hand.length<g.players[to].hp?{k:'draw',seat:to,n:2}:{k:'mobileDiscard',seat:to,remaining:2,name:'颂词'})
      break
    case 'mobileDiscard':
      if(t.remaining>0&&owned(g,seat).length)chooseCards(g,seat,t.name,owned(g,seat),{...t,k:'mobileDiscardPay'},false)
      break
    case 'mobileDiscardPay':
      push(g,{...t,k:'mobileDiscard',remaining:t.remaining-1});discard(g,t.card);break
    case 'mobileBrushCost':
      chooseCards(g,seat,'笔伐',p.hand,{k:'mobileBrushSeat',seat});break
    case 'mobileBrushSeat':
      chooseSeats(g,seat,'笔伐',order(g,seat).filter(i=>i!==seat&&!g.players[i].flags.mobileBrush),{k:'mobileBrushPlace',seat,card:t.card});break
    case 'mobileBrushPlace':
      remove(g,t.card)
      g.players[to].flags.mobileBrush={card:t.card,from:seat}
      emit(g,{type:'skill',from:seat,to,label:'笔伐'});break
    case 'mobileReadBrush': {
      const mark=p.flags.mobileBrush
      if(!mark)break
      if(!g.players[mark.from]?.alive){delete p.flags.mobileBrush;discard(g,mark.card);break}
      const options=p.hand.filter(id=>cardClass(g,id)===cardClass(g,mark.card)).map(id=>opt('card:'+id,'交出 '+label(g,id),
        {k:'mobileBrushResolve',seat,card:id}))
      options.push(opt('decline','移去笔伐牌，失去一点体力',{k:'mobileBrushResolve',seat}))
      ask(g,seat,'笔伐 · '+label(g,mark.card),options,{skill:'笔伐',revealed:[mark.card]})
      if(g.decision)g.decision.privateToActor=true
      break
    }
    case 'mobileBrushResolve': {
      const mark=p.flags.mobileBrush
      if(!mark)break
      delete p.flags.mobileBrush
      if(t.card==null){discard(g,mark.card);push(g,{k:'loseHp',to:seat,n:1})}
      else {moveToHand(g,mark.from,t.card);moveToHand(g,seat,mark.card)}
      break
    }
    case 'mobileKangkai':
      if(skill(g,seat,'慷忾')&&g.players[to].alive)optional(g,seat,'慷忾',event(seat,'慷忾',to),{k:'draw',seat,n:1},{k:'mobileKangkaiGift',seat,to});break
    case 'mobileKangkaiGift':
      if(seat!==to)chooseCards(g,seat,'慷忾',owned(g,seat),{k:'mobileGift',seat,to},false)
      break
    case 'mobileGift':
      moveToHand(g,to,t.card)
      reveal(g,'show','慷忾',[t.card],{seat:to})
      if(cardClass(g,t.card)==='装备'&&playable(g,to,g.cards[t.card].name,[t.card]))
        ask(g,to,'慷忾 · 立即使用收到的装备？',[opt('equip','使用 '+label(g,t.card),{k:'cardCommit',name:g.cards[t.card].name,from:to,costs:[t.card],chosen:[]}),opt('pass','留在手中')],{skill:'慷忾',revealed:[t.card]})
      break
    case 'mobileQice':
      ask(g,seat,'奇策 · 选择普通锦囊',[...qiceChoices(g,seat).map(name=>opt('trick:'+name,name,{k:'cardSelect',from:seat,name,costs:[...p.hand],chosen:[],conversion:'奇策'})),opt('pass','取消')],{skill:'奇策',selectedCards:[...p.hand]})
      break
    case 'mobileZhiyu':
      optional(g,seat,'智愚',event(seat,'智愚'),{k:'draw',seat,n:1},{...t,k:'mobileZhiyuShow'});break
    case 'mobileZhiyuShow':
      if(!p.hand.length)break
      reveal(g,'show','智愚',p.hand,{seat})
      if(t.from!=null&&g.players[t.from].alive&&g.players[t.from].hand.length&&p.hand.every(id=>red(g,id,seat)===red(g,p.hand[0],seat)))
        chooseCards(g,t.from,'智愚',g.players[t.from].hand,{k:'discard'},false)
      break
    default:return false
  }
  return true
}

