import { fireHandLimit } from './fire'
import { soulCost } from './expansions/mountain-gods'
import { effectiveSuit, order, red } from './shared'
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
  suitRule?:'same'|'different'|'sameColor'
  equalGroups?:[string,string]
  rankLimit?:number
  exactRank?:boolean
  cancelId?:string
}

export function cardZone(g:Game, seat:number, id:number):SkillCard['zone'] {
  const p=g.players[seat]
  if(p.hand.includes(id))return '手牌'
  if(g.players.some(other=>other.equip.includes(id)))return '装备'
  if(g.players.some(other=>other.judge.includes(id)))return '判定区'
  if(p.flags.stars?.includes(id))return '星'
  if(p.flags.mobileGrain?.includes(id))return '粮'
  if(p.flags.mobileBooks?.includes(id))return '书'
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
    case 'eastSelect': case 'eastBatch': {
      const picked=t.picks.length-1
      min=Math.max(0,(t.k==='eastSelect'?t.n:t.min)-picked)
      max=Math.min(ids.length,(t.k==='eastSelect'?t.n:t.max)-picked)
      label=t.name+' · 选牌'
      break
    }
    case 'westSelect':
      if(t.seats)return null
      min=Math.max(0,t.min-t.selected.length+1)
      max=t.max-t.selected.length+1
      label=t.name+' · '+(t.prompt??'选择牌')
      break
    case 'northSelect':
      min=Math.max(0,t.min-t.picked.length+1)
      max=t.max-t.picked.length+1
      label=t.name+' · '+t.action
      break
    case 'discardOne': min=max=Math.min(ids.length,p.hand.length-fireHandLimit(g,seat));label='弃置';break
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
        max=t.s==='制衡'&&p.kingdom&&g.edition!=='mobile'?Math.min(ids.length,p.maxHp-t.ids.length+1):ids.length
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
    case 'mobileShamengPick': min=max=t.first===undefined?2:1;label='歃盟 · 弃置';suitRule='sameColor';break
    case 'mobileFuhun': min=max=t.first===undefined?2:1;label='父魂 · 作为杀';break
    case 'mobileLihunReturn': min=max=t.n-t.picked.length;label='离魂 · 交还';break
    case 'mobileWheelCost':min=max=t.n-t.picked.length;label=t.to==null?'巧思 · 弃置':'巧思 · 交给';break
    case 'mobileBenyuCost':case 'mobileStratagemPay':
      min=t.n-t.picked.length+1
      if(min<1)return null
      max=t.name==='黩武'?min:ids.length
      label=(t.name??'贲育')+' · 弃置'
      if(t.name==='焚城')cancelId='fire'
      break
    case 'mobileArchivePick':
      min=1;max=Math.min(t.cap-t.picked.length,ids.length);label=t.name==='断发'?'断发 · 弃置':'匡弼 · 暂存';break
    case 'mobileBookPair': {
      if(t.give.length!==t.take.length)return null
      const books:number[]=(p.flags.mobileBooks??[]).filter((id:number)=>!t.take.includes(id))
      const available=ids.length
      ids=[...ids,...books];min=2;max=2*Math.min(available,books.length)
      label='通博 · 交换';kind='books';break
    }
    case 'mobileProvisionPick':
      if(t.name==='慎行'){min=max=2-t.picked.length;label='慎行 · 弃置'}
      else {
        min=1;max=ids.length
        label=t.name==='称象'?'称象 · 获得':t.name==='资援'?'资援 · 交给':t.name==='屯储'?'屯储 · 存为粮':'峻刑 · 弃置'
        if(t.name==='称象'||t.name==='资援'){
          const rankLimit=13-t.picked.reduce((sum:number,id:number)=>sum+g.cards[id].rank,0)
          return {kind,task:t,ui:{label,min,max,rankLimit,exactRank:t.name==='资援',cancelId,
            cards:ids.map(id=>({...g.cards[id],zone:cardZone(g,seat,id)}))}}
        }
      }
      break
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
    return {...g.cards[id],zone,...(kind==='books'?{group:zone==='书'?'书':'手牌或装备'}:{}),...(suitRule?{effectiveSuit:t.k==='mountSoul'?effectiveSuit(g,seat,id):g.cards[id].suit}:{}),
      ...(suitRule==='sameColor'?{group:red(g,id,seat)?'红色':'黑色'}:equalGroups?{group:zone}:{})}
  })
  if(suitRule==='different'&&new Set(cards.map(c=>c.effectiveSuit)).size<min)return null
  if(kind==='books')equalGroups=['手牌或装备','书']
  return {task:t,kind,ui:{label,min,max,cards,...(suitRule?{suitRule}:{}),...(equalGroups?{equalGroups}:{}),...(cancelId?{cancelId}:{})}}
}

export function validBatch(ui:MultiCards,ids:unknown):ids is number[] {
  if(!Array.isArray(ids)||ids.length<ui.min||ids.length>ui.max||new Set(ids).size!==ids.length)return false
  const cards=ids.map(id=>Number.isInteger(id)?ui.cards.find(c=>c.id===id):undefined)
  if(cards.some(c=>!c))return false
  if(ui.rankLimit!==undefined){
    const sum=cards.reduce((n,c)=>n+c!.rank,0)
    if(ui.exactRank?sum!==ui.rankLimit:sum>ui.rankLimit)return false
  }
  const suits=new Set(cards.map(c=>c!.effectiveSuit??c!.suit))
  if(ui.suitRule==='sameColor'&&new Set(cards.map(c=>c!.group)).size>1)return false
  if(ui.suitRule==='same'&&suits.size>1||ui.suitRule==='different'&&suits.size!==ids.length)return false
  if(ui.equalGroups&&cards.filter(c=>c!.group===ui.equalGroups![0]).length*2!==ids.length)return false
  return true
}
