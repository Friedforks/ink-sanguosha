import { frontierBonus } from "./expansions/frontier"
import { kingdomAlly } from './kingdoms-cards'
import {contestRank} from './expansions/mobile-debate'
import {reveal} from './reveals'
import {recoverEquipment} from './expansions/thunder-gods';
import {cardMeta} from './catalog'
import {phaseDrawCount} from './expansions/mountain-gods'
import {inAttackRange} from './cards'
import {moveToHand,effectiveSuit,ask,discard,draw,emit,label,log,opt,order, nextSeat,push,red,remove,skill} from './shared'
import type {Game,Option,Task} from './types'

export function inRange(g:Game,from:number,ignored:number[]=[]){
  return order(g,nextSeat(g,from)).filter(to=>to!==from&&inAttackRange(g,from,to,ignored))
}
function strikeTargets(g:Game,seat:number,cost:number[]=[]){
  return inRange(g,seat,cost).filter(i=>!g.turn.struckSeats?.includes(i))
}
function opponents(g:Game,seat:number,name:string){
  const actor=g.players[seat]
  return order(g,nextSeat(g,seat)).filter(i=>i!==seat&&!skill(g,i,'谦节')&&g.players[i].hand.length&&(name!=='驱虎'||g.players[i].hp>actor.hp))
}
function paired(g:Game,seat:number,id:number){
  return g.players[seat].hand.some(other=>other!==id&&g.cards[other].suit===g.cards[id].suit)
}
export function fireOptions(g:Game,seat:number):Option[]{
  const p=g.players[seat],names:string[]=[]
  if(skill(g,seat,'强袭')&&!g.turn['强袭']&&strikeTargets(g,seat).length)names.push('强袭')
  for(const s of ['驱虎','天义']){
    if(skill(g,seat,s)&&!g.turn[s]&&p.hand.length&&opponents(g,seat,s).length)names.push(s)
  }
  if(skill(g,seat,'乱击')&&p.hand.some(id=>paired(g,seat,id)))names.push('乱击')
  return names.map(name=>opt('skill:'+name,name,{k:'fireStart',seat,name}))
}
function targetOptions(g:Game,targets:number[],follow:(to:number)=>Task){
  return targets.map(to=>opt('target:'+to,g.players[to].name+' · '+g.players[to].hero,follow(to)))
}
function announce(g:Game,seat:number,name:string,to?:number){
  emit(g,{type:'skill',from:seat,to,label:name})
  log(g,g.players[seat].name+' 发动'+name+(to===undefined?'':'，目标为'+g.players[to].name)+'。')
}
import { identityLimitBonus } from './expansions/identity-mobile'
import { assaultExempt } from './expansions/limit-fame-warriors'
import { owns } from './expansions/frontier/helpers'
export function fireHandLimit(g:Game,seat:number){
  // 武翊保持四张手牌。弃至更低的通用上限会触发立即补牌，形成无穷弃摸。
  if(g.players[seat].flags.farWuyi?.length>=4&&owns(g,seat,672,'武翊'))return 4
  if(g.mode==='kingdoms'&&g.edition==='mobile'&&g.players[seat].flags.kg24Hengjiang!=null)return 0
  if(g.mode==='kingdoms'&&g.edition==='mobile'&&order(g,seat).some(i=>kingdomAlly(g,i,seat)&&skill(g,i,'约俭')))return g.players[seat].maxHp
  if(g.edition==='mobile'&&g.players[seat].flags.northAnguo!=null)return g.players[seat].maxHp
  if (g.active===seat && g.turn.fameJigong != null) return g.turn.fameJigong as number
  const scars=g.players[seat].flags.westPiles?.['创']
  if(scars?.length&&skill(g,seat,'不屈',true))return scars.length
  const yingzi=!g.players[seat].kingdom&&g.players[seat].hero==='界周瑜'&&skill(g,seat,'英姿')?g.players[seat].maxHp-g.players[seat].hp:0
  const bonus=frontierBonus(g,'limit',seat)+yingzi+identityLimitBonus(g,seat)+(skill(g,seat,'绝境')?2:0)+campLimit(g,seat)+(skill(g,seat,'血裔')?g.players.filter((p,i)=>i!==seat&&p.alive&&p.faction==='群').length*2:0)
  const exempt=g.turn.assaultKeepSlash||g.turn.luoshenCards?g.players[seat].hand.filter(id=>assaultExempt(g,seat,id)).length:0
  return exempt+Math.max(0,(g.turn.yongsiLimit&&g.active===seat?g.players[seat].maxHp-g.players[seat].hp:g.players[seat].hp)+bonus+(g.active===seat?(g.turn.extraHand??0):0)+(g.players[seat].flags.campOwner!=null?1:0)-order(g,seat).filter(i=>i!==seat&&skill(g,i,'止啼')&&g.players[seat].hp<g.players[seat].maxHp&&inAttackRange(g,i,seat)).length)
}
export function handleFire(g:Game,t:Task):boolean{
  const seat:number=t.seat,to:number=t.to,name:string=t.name,p=g.players[seat]
  const cancel=()=>opt('cancel','取消选择')
  switch(t.k){
    case 'fireStart':
      if(name==='强袭'){
        const costs=[...p.hand,...p.equip].filter(id=>cardMeta[g.cards[id].name].type==='武器'&&strikeTargets(g,seat,[id]).length)
        ask(g,seat,'强袭 · 选择代价，再指定攻击范围内的目标',[
          opt('lose',g.mode==='kingdoms'&&g.edition==='mobile'?'对自己造成1点伤害':'失去1点体力',{k:'fireStrikeTarget',seat}),
          ...costs.map(id=>opt('card:'+id,'弃置 '+label(g,id),{k:'fireStrikeTarget',seat,cost:id})),cancel()],{skill:name})
      }else if(name==='乱击'){
        ask(g,seat,'乱击 · 选择第一张手牌，两张牌须同花色',[
          ...p.hand.filter(id=>paired(g,seat,id)).map(id=>opt('card:'+id,label(g,id),{k:'fireArrows',seat,first:id})),cancel()],{skill:name})
      }else{
        ask(g,seat,name+' · 选择拼点对手，点数相同视为未赢',[
          ...targetOptions(g,opponents(g,seat,name),to=>({k:'fireContestStart',seat,to,name})),cancel()],{skill:name})
      }
      break
    case 'fireStrikeTarget':{
      const ids:number[]=t.cost===undefined?[]:[t.cost]
      ask(g,seat,'强袭 · 选择攻击范围内的一名其他角色',[
        ...targetOptions(g,strikeTargets(g,seat,ids),to=>({...t,k:'fireStrike',to})),cancel()],{skill:'强袭',selectedCards:ids})
      break
    }
    case 'fireStrike':
      if(p.hero==='界典韦')(g.turn.struckSeats??=[]).push(to)
      else g.turn['强袭']=true
      announce(g,seat,'强袭',to)
      push(g,{k:'damage',from:seat,to,n:1,name:'强袭'})
      if(t.cost===undefined)push(g,g.mode==='kingdoms'&&g.edition==='mobile'
        ?{k:'damage',from:seat,to:seat,n:1,name:'强袭'}:{k:'loseHp',to:seat,n:1})
      else {log(g,p.name+' 弃置 '+label(g,t.cost)+'。');discard(g,t.cost)}
      break
    case 'fireArrows':{
      const first:number=t.first
      const matches=p.hand.filter(id=>id!==first&&g.cards[id].suit===g.cards[first].suit)
      ask(g,seat,'乱击 · 选择另一张'+g.cards[first].suit+'手牌，合为万箭齐发',[
        ...matches.map(id=>opt('card:'+id,label(g,id),{k:'cardSelect',from:seat,name:'万箭齐发',chosen:[],costs:[first,id],conversion:'乱击'})),cancel()],
        {skill:'乱击',selectedCards:[first]})
      break
    }
    case 'fireContestStart':
      g.turn[name]=true;announce(g,seat,name,to)
      push(g,{...t,k:'fireContestPick',picker:seat})
      break
    case 'fireContestPick':{
      const picker:number=t.picker
      // Keep the first card in hand, privately committed, until both players have chosen.
      // No hand count, event, trigger, skill metadata or public log reveals it early.
      const choices=g.players[picker].hand.map(id=>opt('card:'+id,label(g,id),picker===seat?
        {...t,picker:to,first:id}:{...t,k:'fireContestReveal',second:id}))
      if(skill(g,picker,'天辩')&&(g.pile.length||g.discard.length))choices.push(opt('top','天辩 · 使用牌堆顶牌',{k:'mobileTianbian',seat:picker,next:t}))
      ask(g,picker,name+' · 选择一张手牌拼点，点数较大者胜',choices,{skill:name})
      break
    }
    case 'fireContestReveal':{
      const a:number=t.first,b:number=t.second,left=contestRank(g,seat,a),right=contestRank(g,to,b),won=left>right
      const caption=(i:number,card:number,value:number)=>{
        const who=g.players[i].name
        if(value===g.cards[card].rank)return who
        const why=g.turn.kg24Eagle?.[card]?'鹰扬':skill(g,i,'天辩')&&effectiveSuit(g,i,card)==='红桃'?'天辩':name
        return who+' · '+why+' '+(['A','2','3','4','5','6','7','8','9','10','J','Q','K'][value-1]??value)
      }
      reveal(g,'show',name+' · 拼点',[a,b],{seat,captions:[caption(seat,a,left),caption(to,b,right)],note:left===right?'同点，发起者未赢':(won?p.name:g.players[to].name)+' 获胜'})
      log(g,p.name+' 展示 '+label(g,a)+'，'+g.players[to].name+' 展示 '+label(g,b)+'。'+p.name+(won?'拼点获胜。':'拼点未赢。'))
      emit(g,{type:'status',from:seat,to,label:name+(won?' · 拼点获胜':' · 拼点未赢')})
      if(left!==right)recoverEquipment(g,won?seat:to,won?to:seat);
      if(t.after)push(g,{...t.after,won,tied:left===right,first:a,second:b})
      else if(name==='天义')g.turn.tianyi=won?'won':'lost'
      else if(won)push(g,{k:'fireDrive',seat,to})
      else push(g,{k:'damage',from:to,to:seat,n:1,name:'驱虎'})
      // Both identities become public together; any last-hand triggers resolve after the reveal.
      discard(g,a,'move');discard(g,b,'move')
      break
    }
    case 'fireDrive':{
      const victims=inRange(g,to)
      if(victims.length)ask(g,seat,'驱虎 · 选择由'+g.players[to].name+'造成伤害的角色',
        targetOptions(g,victims,i=>({k:'damage',from:to,to:i,n:1,name:'驱虎'})),{skill:'驱虎',selectedSeats:[to]})
      break
    }
    case 'fireJieming':
      if(p.alive)ask(g,seat,p.hero==='界荀彧'?'节命 · 选择一名角色摸两张牌':'节命 · 选择一名角色补牌至体力上限（至多五张）',[
        ...targetOptions(g,order(g,seat),to=>({k:'fireRestoreHand',seat,to})),opt('pass','放弃发动')],{skill:'节命'})
      bindKingdomDeclaration(g,seat,'节命')
      break
    case 'fireRestoreHand':
      announce(g,seat,'节命',to)
      if(p.hero==='界荀彧'){
        draw(g,to,2)
        if(g.players[to].hand.length<g.players[to].maxHp)draw(g,seat,1)
      }else draw(g,to,Math.max(0,Math.min(5,g.players[to].maxHp)-g.players[to].hand.length))
      break
    case 'fireDoubleDraw':
      ask(g,seat,'双雄 · 可放弃正常摸牌，改为判定并获得判定牌',[
        opt('invoke','发动双雄',{k:'skillEvent',seat,name:'双雄'},{k:'judge',seat,then:{k:'fireDoubleResult',seat}}),
        opt('pass','正常摸两张牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})],{skill:'双雄'})
      break
    case 'fireDoubleResult':
      g.turn.doubleRed=red(g,t.card,seat)
      if(g.table.includes(t.card)){moveToHand(g,seat,t.card)}
      log(g,p.name+' 双雄生效，本回合可将'+(g.turn.doubleRed?'黑':'红')+'色手牌当决斗。')
      break
    default:return false
  }
  return true
}
import {campLimit} from './expansions/shadow-gods'
import {bindKingdomDeclaration} from './kingdoms'
