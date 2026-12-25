import { cardMeta } from './catalog'
import { attackRange, distance } from './cards'
import { hiddenKingdomSlot } from './kingdoms'
import { order, push } from './shared'
import type { Game, Task } from './types'

/** Use the same eligibility check before revealing a hidden general and at resolution. */
export function kingdomJizhi(g:Game,t:Task) {
  const response=t.k==='payResponse'
  const name=response?t.req.name:t.name
  if(response ? name!=='无懈可击'||t.skill : t.conversion)return false
  const type=cardMeta[name]?.type
  if(g.edition!=='mobile')return type==='锦囊'
  const ids=response?t.ids:t.costs
  if(ids?.length!==1)return false
  const physical=g.cards[ids[0]]?.name
  return (type==='锦囊'||type==='延时') && (physical===name || response&&physical==='无懈可击·国')
}

/** A hidden skill is offered only to its owner, before the matching native event is evaluated. */
export function kingdomTiming(g: Game, t: Task) {
  const key = t.k==='cardPrepareStrikes' ? t.k+t.ready.length : t.k
  if (t.kingdomWindow===key) return false
  const windows = new Map<number, Set<string>>()
  function offer(seat:number|undefined, ...names:string[]) {
    if(seat==null)return
    const hidden=names.filter(n=>hiddenKingdomSlot(g,seat,n))
    if(hidden.length)windows.set(seat,new Set([...(windows.get(seat)??[]),...hidden]))
  }
  const p=g.players[t.seat]
  switch(t.k) {
    case 'judgmentPhase': case 'drawPhase': case 'playPhase': case 'discardPhase':
      if(!p?.alive||t.mountainChecked||t.k==='playPhase'&&g.turn.skipPlay||t.k==='drawPhase'&&g.turn.skipDraw)break
      if(t.k==='playPhase')offer(t.seat,'放权')
      if(t.k==='drawPhase'&&g.edition==='mobile')offer(t.seat,'英姿')
      if(t.k==='discardPhase'&&!g.turn.usedSlashDuringPlay&&p.hand.length>p.hp)offer(t.seat,'克己')
      break
    case 'endPhase':offer(t.seat,'闭月','据守');break
    case 'packAfterDiscard':
      if(g.turn.phaseDiscards?.length)for(const i of order(g,g.active))if(i!==t.seat)offer(i,'固政')
      break
    case 'cardPrepareStrikes':{
      const to=t.targets[t.ready.length]
      if(to==null)break
      offer(t.from,'无双','铁骑')
      if(t.from===g.active&&g.phase==='出牌阶段'&&(g.players[to].hand.length>=g.players[t.from].hp||g.players[to].hand.length<=attackRange(g,t.from)))offer(t.from,'烈弓')
      break
    }
    case 'cardSlashGroup':
      for(const i of t.targets){
        if(!g.players[i].hand.length)offer(i,'空城')
        if(!t.redirected&&[...g.players[i].hand,...g.players[i].equip].length&&order(g,i).some(j=>j!==i&&j!==t.from&&distance(g,i,j)<=attackRange(g,i)))offer(i,'流离')
      }
      break
    case 'cardSlashDefend':if(!t.joyPaid)offer(t.to,'享乐');break
    case 'cardDodged':if(g.players[t.to].hand.length+g.players[t.to].equip.length)offer(t.from,'猛进');break
    case 'duel':offer(t.from,'无双');break
    case 'damage':{
      if(g.edition!=='mobile'&&t.from!=null&&g.players[t.from].hp<g.players[t.from].maxHp&&distance(g,t.from,t.to)<=1)offer(t.from,'狂骨')
      break
    }
    case 'afterDamage':
      if(t.name==='杀')for(const i of order(g,g.active))if(g.players[i].hand.length+g.players[i].equip.length)offer(i,'悲歌')
      break
    case 'forestSourceDamage':
      if(t.name==='杀'&&t.from!=null&&g.players[t.from].hand.length&&g.players[t.to].hand.length&&g.players[t.to].alive)offer(t.from,'烈刃')
      break
    case 'cardCommit':{
      if(!g.turn.kg24Used?.[t.from]&&order(g,t.from).length>=4)offer(t.from,'锋矢')
      if(kingdomJizhi(g,t))offer(t.from,'集智')
      if(t.name==='南蛮入侵')for(const i of order(g,g.active))if(i!==t.from)offer(i,'祸首','巨象')
      break
    }
    case 'payResponse':
      if(t.req.name==='闪')offer(t.req.seat,'雷击')
      if(kingdomJizhi(g,t))offer(t.req.seat,'集智')
      break
    case 'judged':offer(t.seat,'天妒');if(g.cards[t.card]?.suit==='黑桃')offer(t.seat,'红颜');break
    default:return false
  }
  if(!windows.size)return false
  push(g,...[...windows].map(([seat,skills])=>({k:'kgTriggerWindow',seat,skills:[...skills]})),{...t,kingdomWindow:key})
  return true
}
