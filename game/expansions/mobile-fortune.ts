import { rememberLook } from '../match-memory'
import { ruleFor } from '../military'
import { ask, emit, opt, order, push, random, red, shuffled, skill } from '../shared'
import type { Game, Task } from '../types'
import { chooseSeats, chooseZone, others } from './picks'

const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})
const pass=()=>opt('pass','放弃发动')

export function stratagemHeal(g:Game,to:number,n:number,visited:number[]=[]){
  if(n<=0||g.edition!=='mobile'||g.mode==='kingdoms')return
  const steps:Task[]=[]
  for(const seat of order(g,g.active)){
    if(g.active===to&&g.phase==='出牌阶段'&&skill(g,seat,'良助'))steps.push({k:'mobileLiangzhu',seat,to})
    if(g.players[seat].flags.xianfu===to&&!visited.includes(seat)&&skill(g,seat,'先辅'))
      steps.push(event(seat,'先辅',to),{k:'heal',from:seat,to:seat,n,xianfuVisited:[...visited,to]})
  }
  push(g,...steps)
}

export function stratagemDamage(g:Game,t:Task,steps:Task[]){
  const {to,n}=t,p=g.players[to]
  if(!p.alive)return
  if(skill(g,to,'筹策'))for(let i=0;i<n;i++)steps.push({k:'mobileChouce',seat:to})
  for(const seat of order(g,g.active))if(g.players[seat].flags.xianfu===to&&skill(g,seat,'先辅')&&!t.xianfuVisited?.includes(seat))
    steps.push(event(seat,'先辅',to),{k:'damage',from:null,to:seat,n,name:'先辅',xianfuVisited:[...(t.xianfuVisited??[]),to]})
}

export function stratagemPrepare(g:Game,seat:number,steps:Task[]){
  const p=g.players[seat]
  if(!p.flags.fanxiang&&skill(g,seat,'返乡')&&(p.flags.huishiReady==='返乡'||p.flags.liangzhuTargets?.some((i:number)=>{
    const v=g.players[i]
    return v.alive&&v.hp<v.maxHp
  }))){
    p.flags.fanxiang=true
    p.maxHp++
    steps.push(event(seat,'返乡'),{k:'heal',from:seat,to:seat,n:1},{k:'mobileFanxiang',seat})
  }
}

export function lingrenWindow(g:Game,seat:number,name:string,targets:number[],playId:number,steps:Task[]){
  if(g.edition!=='mobile'||g.mode==='kingdoms'||seat!==g.active||g.phase!=='出牌阶段'||g.turn.mobileUsed?.凌人||
    !targets.length||!['杀','决斗','火攻','南蛮入侵','万箭齐发'].includes(name)||!skill(g,seat,'凌人'))return
  steps.push({k:'mobileLingren',seat,targets,playId})
}
function category(g:Game,id:number){
  const type=ruleFor(g.cards[id].name).type
  return type==='基本'?1:type==='锦囊'||type==='延时'?2:4
}

export function handleFortune(g:Game,t:Task):boolean{
  const {seat,to,card}=t,p=g.players[seat]
  switch(t.k){
    case 'mobileLiangzhu':
      if(skill(g,seat,'良助')&&g.players[to].alive)ask(g,seat,'良助 · 选择摸牌者',[
        opt('self','自己摸一张',event(seat,'良助',seat),{k:'draw',seat,n:1}),
        opt('other',g.players[to].name+'摸两张',event(seat,'良助',to),{k:'mobileLiangzhuMark',seat,to}),pass(),
      ],{skill:'良助',selectedSeats:[to]})
      break
    case 'mobileLiangzhuMark':
      p.flags.liangzhuTargets=[...new Set([...(p.flags.liangzhuTargets??[]),to])]
      push(g,{k:'draw',seat:to,n:2})
      break
    case 'mobileFanxiang':
      p.flags.gainedSkills=[...new Set([...(p.flags.gainedSkills??[]),'枭姬'])]
      break
    case 'mobileXianfu':
      if(skill(g,seat,'先辅')&&p.flags.xianfu==null)chooseSeats(g,seat,'先辅',others(g,seat),{k:'mobileBindXianfu',seat},false)
      break
    case 'mobileBindXianfu':
      p.flags.xianfu=to
      emit(g,{type:'skill',from:seat,to,label:'先辅'})
      break
    case 'mobileChouce':
      if(skill(g,seat,'筹策'))ask(g,seat,'筹策 · 是否判定？',[
        opt('yes','发动筹策',event(seat,'筹策'),{k:'judge',seat,then:{k:'mobileChouceResult',seat,judgeName:'筹策'}}),pass(),
      ],{skill:'筹策'})
      break
    case 'mobileChouceResult':{
      const isRed=red(g,card,seat)
      const candidates=order(g,seat).filter(i=>{
        const v=g.players[i]
        return isRed||v.hand.length+v.equip.length+v.judge.length>0
      })
      if(candidates.length)chooseSeats(g,seat,'筹策',candidates,{k:'mobileChouceTarget',seat,isRed},false)
      break
    }
    case 'mobileChouceTarget':
      emit(g,{type:'skill',from:seat,to,label:'筹策'})
      if(t.isRed)push(g,{k:'draw',seat:to,n:to===p.flags.xianfu?2:1})
      else if(seat===to){
        const options=[...p.hand,...p.equip,...p.judge].map(id=>opt('card:'+id,g.cards[id].name,{k:'discard',card:id}))
        ask(g,seat,'筹策 · 弃置自己区域内的一张牌',options,{skill:'筹策'})
        g.decision!.privateToActor=true
      }else chooseZone(g,seat,to,'筹策',{k:'discard'})
      break
    case 'mobileLingren':
      if(skill(g,seat,'凌人')&&!g.turn.mobileUsed?.凌人)chooseSeats(g,seat,'凌人',t.targets.filter((i:number)=>g.players[i].alive),{k:'mobileLingrenGuess',seat,playId:t.playId})
      break
    case 'mobileLingrenGuess':{
      (g.turn.mobileUsed??={}).凌人=true
      const options=Array.from({length:8},(_,mask)=>{
        const types=['基本','锦囊','装备'].filter((_,i)=>mask&(1<<i))
        return opt('guess:'+mask,types.join('、')||'均无',{k:'mobileLingrenCheck',seat,to,playId:t.playId,mask})
      })
      ask(g,seat,'凌人 · 猜测对方手牌含哪些类别，未选类别将视为没有',options,{skill:'凌人',selectedSeats:[to]})
      break
    }
    case 'mobileLingrenCheck':{
      const actual=g.players[to].hand.reduce((mask,id)=>mask|category(g,id),0)
      const score=[1,2,4].filter(bit=>!((actual^t.mask)&bit)).length
      emit(g,{type:'skill',from:seat,to,label:'凌人',amount:score})
      if(score>=1)(g.turn.lingrenTargets??={})[t.playId]=to
      if(score>=2)push(g,{k:'draw',seat,n:2})
      if(score===3)p.flags.lingrenGrant=true
      break
    }
    case 'mobileFujian':{
      const seats=others(g,seat)
      const n=Math.min(...order(g,seat).map(i=>g.players[i].hand.length))
      if(!skill(g,seat,'伏间')||!seats.length||!n)break
      const target=seats[Math.floor(random(g)*seats.length)]
      const ids=shuffled(g,g.players[target].hand).slice(0,n)
      emit(g,{type:'skill',from:seat,label:'伏间'})
      rememberLook(g,seat,ids,'伏间 · '+g.players[target].name)
      ask(g,seat,'伏间 · 查看'+g.players[target].name+'的'+n+'张手牌',[opt('done','查看完毕')],{skill:'伏间',revealed:ids,selectedSeats:[target]})
      g.decision!.privateToActor=true
      break
    }
    default:return false
  }
  return true
}
