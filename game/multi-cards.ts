import { fireHandLimit } from './fire'
import { soulCost } from './expansions/mountain-gods'
import { effectiveSuit, order } from './shared'
import type { SkillCard } from './skill-ui'
import type { Game, Option, Task } from './types'

export type MultiCards = {
  label:string
  min:number
  max:number
  cards:(Omit<SkillCard,'suit'|'zone'> & {
    suit:SkillCard['suit']|'未知'
    zone:SkillCard['zone']|'暗手牌'
    effectiveSuit?:string
    group?:string
    blind?:boolean
  })[]
  suitRule?:'same'|'different'
  equalGroups?:[string,string]
  cancelId?:string
}

export function cardZone(g:Game, seat:number, id:number):SkillCard['zone'] {
  const p=g.players[seat]
  if(p.hand.includes(id))return '手牌'
  if(g.players.some(other=>other.equip.includes(id)))return '装备'
  if(g.players.some(other=>other.judge.includes(id)))return '判定区'
  if(p.flags.stars?.includes(id))return '星'
  if(p.flags.fields?.includes(id))return '田'
  if(p.flags.rong?.includes(id))return '荣'
  if(p.flags.kong?.includes(id))return '箜'
  if(p.flags.ren===id)return '任'
  if(p.flags.windWounds?.includes(id))return '创'
  if(g.players.some(other=>other.hand.includes(id)))return '所见手牌'
  return '明牌'
}

function physical(option:Option) {
  const match=/^(?:card|add|axe|spear|visible):(\d+)$/.exec(option.id)
  return match?Number(match[1]):undefined
}
export function batchOption(g:Game,id:number) {
  return g.decision?.options.find(o=>physical(o)===id)
}

/** Derive from authoritative continuations. Older saved decisions carry the same options. */
export function cardBatch(g:Game):{ui:MultiCards;task:Task;kind:string}|null {
  const d=g.decision
  if(!d)return null
  const options=d.options.filter(o=>physical(o)!==undefined)
  const first=options[0]??d.options.find(o=>o.id==='hand'),t=first?.next[0]
  if(!t||!first)return null
  const seat=d.seat,p=g.players[seat]
  let ids=options.map(o=>physical(o)!)
  let kind=t.k,min:number,max:number,label:string='',suitRule:MultiCards['suitRule'],equalGroups:MultiCards['equalGroups']
  let cancelId=d.options.find(o=>['cancel','pass','keep'].includes(o.id))?.id
  switch(t.k) {
    case 'discardOne': min=max=p.hand.length-fireHandLimit(g,seat);label='弃置';break
    case 'packDiscardOne': min=max=t.n;label='弃置';break
    case 'packAdjust': min=max=p.hand.length-t.n;label='弃置';break
    case 'cardExtract':
      if(t.name!=='寒冰剑')return null
      if(d.options.some(o=>o.id==='hand')){
        // These slots express an instruction to sample a live hand. They never identify a real card.
        const count=Math.min(t.more,g.players[t.to].hand.length)
        ids.push(...Array.from({length:count},(_,i)=>-1-i))
      }
      min=max=Math.min(t.more,ids.length);label='弃置';break
    case 'discard':
      if(first.next[1]?.k!=='windRecoverWound')return null
      min=max=first.next[1].n+1;label='移去创';break
    case 'genBuild':
      if(first.id.startsWith('add:'))return null // recipient selection after paying the cost
      if(t.s==='结姻'){min=max=3-t.ids.length;label='弃置'}
      else if(t.s==='仁德'||t.s==='制衡'){
        min=d.options.some(o=>o.id==='done')?0:1
        max=t.s==='制衡'&&p.kingdom?Math.min(ids.length,p.maxHp-t.ids.length+1):ids.length
        label=t.s==='仁德'?'交给':'弃置'
      }
      else return null
      break
    case 'forestPickCards':
      min=max=Math.min(t.n-(t.ids.length-1),ids.length);label=t.name==='好施'?'交给':'弃置';break
    case 'shadowAdd': min=max=Math.min(t.n-t.ids.length,ids.length);label='弃置';break
    case 'cardAxe': min=max=3-t.selected.length;label='弃置';break
    case 'cardSpear': case 'spearPayment':
      min=max=3-(t.costs??t.ids).length;label='作为杀';break
    case 'gangliePay': min=max=3-t.ids.length;label='弃置';break
    case 'fireArrows': min=max=2;label='作为万箭齐发';suitRule='same';break
    case 'cardSelect':
      if(t.conversion!=='乱击'&&!first.id.startsWith('spear:'))return null
      min=max=1;label=t.conversion==='乱击'?'作为万箭齐发':'作为杀';break
    case 'mountSoul': {
      const cost=soulCost(g,seat),already=t.ids.length-1
      min=Math.max(0,cost.min-already);max=Math.min(ids.length,cost.max-already)
      label=t.name==='杀'?'作为火杀':'作为'+t.name;suitRule='same';break
    }
    case 'godsInfernoCosts': min=max=5-t.ids.length;label='弃置';suitRule='different';break
    case 'windHuntPick':
      min=max=new Set(ids.map(id=>g.cards[id].suit)).size;label='获得';suitRule='different';break
    case 'tgPickSuit':
      min=max=5-t.picked.length;label='弃置';suitRule='different';cancelId='done';break
    case 'tStored': min=d.options.some(o=>o.id==='done')?0:1;max=ids.length;label='置为箜';break
    case 'yijiWho': min=1;max=ids.length;label='交给';break
    case 'godsWeather':
      if(t.name!=='大雾'||t.paying!==false)return null
      min=1;max=Math.min(ids.length,order(g,seat).length-(t.chosen?.length??0));label='消耗星';break
    case 'godsStarSwap': case 'tSwapIn': {
      const stars=t.k==='godsStarSwap'
      // A legacy player can reconnect midway through a pair and complete it with its ordinary option.
      if(stars&&t.give.length!==t.take.length+1)return null
      const other=stars?'星':'荣'
      const hand=stars ? ids : p.hand.filter(id=>!t.used.includes(id))
      const reserve:number[]=stars ? (p.flags.stars??[]).filter((id:number)=>!t.take.includes(id)) : ids
      min=stars&&d.options.some(o=>o.id==='done')?0:2;max=2*Math.min(hand.length,reserve.length);ids=[...hand,...reserve]
      equalGroups=['手牌',other];label='交换';kind=stars?'stars':'rong';break
    }
    default:return null
  }
  if(min<0||max<1||max<min||max>ids.length)return null
  const cards:MultiCards['cards']=ids.map(id=>{
    if(id<0)return {id,name:'随机手牌',suit:'未知',rank:0,zone:'暗手牌',blind:true}
    const zone=cardZone(g,seat,id)
    return {...g.cards[id],zone,...(suitRule?{effectiveSuit:t.k==='mountSoul'?effectiveSuit(g,seat,id):g.cards[id].suit}:{}),
      ...(equalGroups?{group:zone}:{})}
  })
  if(suitRule==='different'&&new Set(cards.map(c=>c.effectiveSuit)).size<min)return null
  return {task:t,kind,ui:{label,min,max,cards,...(suitRule?{suitRule}:{}),...(equalGroups?{equalGroups}:{}),...(cancelId?{cancelId}:{})}}
}

export function validBatch(ui:MultiCards,ids:unknown):ids is number[] {
  if(!Array.isArray(ids)||ids.length<ui.min||ids.length>ui.max||new Set(ids).size!==ids.length)return false
  const cards=ids.map(id=>Number.isInteger(id)?ui.cards.find(c=>c.id===id):undefined)
  if(cards.some(c=>!c))return false
  const suits=new Set(cards.map(c=>c!.effectiveSuit??c!.suit))
  if(ui.suitRule==='same'&&suits.size>1||ui.suitRule==='different'&&suits.size!==ids.length)return false
  if(ui.equalGroups&&cards.filter(c=>c!.group===ui.equalGroups![0]).length*2!==ids.length)return false
  return true
}
