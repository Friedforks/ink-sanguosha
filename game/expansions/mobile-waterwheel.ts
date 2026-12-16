import { ruleFor } from '../military'
import { reveal } from '../reveals'
import { ask, discard, emit, label, moveToHand, opt, push, random, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf } from './choices'
import { jileiLocked } from './mobile-council'
import { chooseCards, others } from './picks'

const upgrades:Record<string,string>={
  诸葛连弩:'元戎精械弩', 八卦阵:'先天八卦阵', 仁王盾:'仁王金刚盾', 白银狮子:'照月狮子盔', 藤甲:'桐油百韧甲',
}
// Room-local adaptation. Each branch accumulates water independently over three turns of the wheel.
const troughs=[
  {key:'basic',name:'基本',cost:1},
  {key:'trick',name:'锦囊',cost:2},
  {key:'equip',name:'装备',cost:3},
]
function channel(g:Game,id:number){
  const type=ruleFor(g.cards[id].name).type
  return type==='基本'?0:type==='锦囊'||type==='延时'?1:2
}
const candidates=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>Object.hasOwn(upgrades,g.cards[id].name))
const discards=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))

export function waterwheelOptions(g:Game,seat:number,options:Option[]){
  if(skill(g,seat,'精械')&&candidates(g,seat).length)
    options.push(opt('skill:精械','精械 · 展示并升级一张装备',{k:'mobileJingxie',seat}))
  if(skill(g,seat,'巧思')&&!g.turn.mobileUsed?.巧思&&g.pile.length)
    options.push(opt('skill:巧思','巧思 · 水转百戏图（三次注水）',{k:'mobileWheelStart',seat}))
}

export function jingxieRescue(g:Game,seat:number){
  if(!skill(g,seat,'精械')||g.players[seat].hp>0)return
  const ids=cardsOf(g,seat).filter(id=>ruleFor(g.cards[id].name).type==='防具')
  if(!ids.length)return
  chooseCards(g,seat,'精械',ids,{k:'mobileJingxieSave',seat})
  g.decision!.prompt='精械 · 重铸一张防具并回复至一点体力？'
  g.decision!.privateToActor=true
}

function wheel(g:Game,seat:number,water:number[],left:number,won:number[]){
  const pools=troughs.map((_,i)=>g.pile.filter(id=>channel(g,id)===i&&!won.includes(id)))
  const choices=troughs.flatMap(({key,name,cost},i)=>{
    if(!pools[i].length||water[i]+left<cost)return []
    return [opt('water:'+key,name+'池 '+water[i]+'/'+cost+(water[i]+1===cost?' · 可得一张':''),{k:'mobileWheelTurn',seat,water,left,won,i})]
  })
  if(choices.length){
    ask(g,seat,'巧思 · 墨阵水转图 · 剩余 '+left+' 次注水，已赢 '+won.length+' 张。注满一池得一张，未满不计。',choices,{skill:'巧思'})
    return
  }
  if(!won.length)return
  for(const id of won)moveToHand(g,seat,id)
  push(g,{k:'mobileWheelPayment',seat,n:won.length})
}

function wheelCost(g:Game,t:Task){
  const {seat,to,n}=t
  const picked:number[]=t.card==null?t.picked:[...t.picked,t.card]
  if(picked.length===n){
    if(to==null)push(g,{k:'discard',cards:picked})
    else push(g,{k:'skillEvent',seat,name:'巧思',to},{k:'moveHand',to,cards:picked})
    return
  }
  const pool=to==null?discards(g,seat):cardsOf(g,seat)
  const options=pool.filter(id=>!picked.includes(id)).map(card=>opt('card:'+card,label(g,card),{...t,card,picked}))
  ask(g,seat,'巧思 · '+(to==null?'弃置':'交给'+g.players[to].name)+' '+n+' 张牌',options,
    {skill:'巧思',selectedCards:picked,selectedSeats:to==null?[]:[to]})
  g.decision!.privateToActor=true
}

export function handleWaterwheel(g:Game,t:Task):boolean {
  const {seat,card}=t
  const p=g.players[seat]
  switch(t.k){
    case 'mobileJingxie':
      chooseCards(g,seat,'精械',candidates(g,seat),{k:'mobileJingxieForge',seat})
      g.decision!.privateToActor=true
      break
    case 'mobileJingxieForge':{
      const original=g.cards[card],name=upgrades[original.name]
      reveal(g,'show','精械 · 展示',[card],{seat})
      g.cards[card]={...original,name}
      emit(g,{type:'skill',from:seat,label:'精械'})
      reveal(g,'replace','精械 · '+name,[card],{seat})
      break
    }
    case 'mobileJingxieRescue':jingxieRescue(g,seat);break
    case 'mobileJingxieSave':
      emit(g,{type:'skill',from:seat,label:'精械'})
      reveal(g,'show','精械 · 重铸',[card],{seat})
      push(g,{k:'draw',seat,n:1},{k:'mobileJingxieHeal',seat})
      discard(g,card,'move')
      break
    case 'mobileJingxieHeal':
      if(p.alive&&p.hp<1)push(g,{k:'heal',from:seat,to:seat,n:1-p.hp})
      break
    case 'mobileWheelStart':
      (g.turn.mobileUsed??={}).巧思=true
      emit(g,{type:'skill',from:seat,label:'巧思'})
      wheel(g,seat,[0,0,0],3,[])
      break
    case 'mobileWheelTurn':{
      const {water,left,won,i}=t
      if(++water[i]===troughs[i].cost){
        water[i]=0
        const pool=g.pile.filter(id=>channel(g,id)===i&&!won.includes(id))
        won.push(pool[Math.floor(random(g)*pool.length)])
      }
      wheel(g,seat,water,left-1,won)
      break
    }
    case 'mobileWheelPayment':{
      const n=Math.min(t.n,cardsOf(g,seat).length)
      if(!p.alive||!n)break
      const cost={k:'mobileWheelCost',seat,n,picked:[]}
      const choices=others(g,seat).map(to=>opt('target:'+to,'交给'+g.players[to].name,{...cost,to}))
      if(discards(g,seat).length>=n)choices.unshift(opt('discard','弃置'+n+'张牌',cost))
      if(choices.length)ask(g,seat,'巧思 · 交给一人或弃置 '+n+' 张牌',choices,{skill:'巧思'})
      break
    }
    case 'mobileWheelCost':wheelCost(g,t);break
    default:return false
  }
  return true
}
