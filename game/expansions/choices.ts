import {jileiLocked} from './mobile-council'
import {moveToHand, ask, discard, label, opt, order, push, remove } from '../shared'
import type { Game, Task } from '../types'

export const cardsOf = (g: Game, seat: number) => [...g.players[seat].hand,...g.players[seat].equip]
/** For the owner deliberately offering their own card, never for external
 * theft or forced removal. Those actions can still wear a siege engine. */
export const offeredCards = (g:Game, seat:number) => cardsOf(g,seat).filter(id=>g.cards[id].suit!=='无花色')
export const targetsOf = (g: Game, seat: number) => order(g,seat).filter(i=>i!==seat)
export function chooseSeat(g: Game, seat: number, name: string, prompt: string, seats: number[], next: Task, optional=true) {
  if(!seats.length)return
  const opts=seats.map(to=>opt('target:'+to,g.players[to].name+' · '+g.players[to].hero,{...next,to}))
  if(optional)opts.push(opt('pass','放弃'))
  ask(g,seat,name+' · '+prompt,opts,{skill:name})
}
export function chooseCard(g: Game, seat: number, name: string, prompt: string, ids: number[], next: Task, optional=true) {
  if(!ids.length)return
  const opts=[...new Set(ids)].map(card=>opt('card:'+card,label(g,card),{...next,card}))
  if(optional)opts.push(opt('pass','放弃'))
  ask(g,seat,name+' · '+prompt,opts,{skill:name})
}
export function offer(g: Game, seat: number, name: string, next: Task[], pass: Task[]=[]) {
  if(g.players[seat].alive)ask(g,seat,'是否发动'+name+'？',[opt('invoke','发动'+name,{k:'skillEvent',seat,name},...next),opt('pass','放弃',...pass)],{skill:name})
  else push(g,...pass)
}
export function giveCard(g: Game, id: number, to:number) { moveToHand(g,to,id) }
export function discardChosen(g:Game,t:Task) {
  const {seat,name}=t
  const options=(t.handOnly?g.players[seat].hand:cardsOf(g,seat)).filter(id=>!jileiLocked(g,seat,id))
  if(!options.length||!t.n)return
  if(options.length<=t.n){for(const id of options.slice())discard(g,id);return}
  if(t.batchRest?.length&&options.includes(t.batchRest[0])){
    push(g,{...t,k:'packDiscardOne',card:t.batchRest[0],batchRest:t.batchRest.slice(1)});return
  }
  chooseCard(g,seat,name,'选择弃置的牌（还需 '+t.n+' 张）',options,{...t,k:'packDiscardOne'},false)
}
