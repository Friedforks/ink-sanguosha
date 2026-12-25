import { ask,draw,effectiveSuit,label,moveToHand,opt,order,push,red } from '../../../shared'
import { playable } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { Game,Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { pile,selectMany,storeCards } from '../west/core'
import { distribute,returnTop,survey } from '../east/common'
import { announce,atPhase,inPlay,select } from './tools'
import { kindOf } from './envoys'

const names=(g:Game,seat:number):string[]=>g.players[seat].flags.northNames??[]
function record(g:Game,seat:number,name:string,task:Task){
  if(!owns(g,seat,590,'谦逊')||names(g,seat).includes(name))return false
  const list=g.players[seat].flags.northNames??=[]
  list.push(name)
  announce(g,seat,'谦逊 · '+name)
  const ids=cardsOf(g,seat)
  if(!ids.length)return false
  push(g,task)
  select(g,seat,'谦逊',ids,1,Math.min(list.length,5),{k:'northHide',seat},'暂时扣置')
  return true
}
const lu:FrontierRules={
  loss(g,seat,_,zone){
    if(zone==='judge'||g.active===seat||!owns(g,seat,590,'连营'))return
    const counts=g.turn.northCamp??={}
    counts[seat]=Math.min(5,(counts[seat]??0)+1)
  },
  handle(g,t){
    const {seat,to,from,name}=t
    switch(t.k){
      case 'cardEffect':
        return from!==to&&record(g,to,name,t)
      case 'judge':
        if(t.then?.k!=='cardDelayedResult'||t.then.placer===seat)return false
        return record(g,seat,t.then.name,t)
      case 'northHide':
        storeCards(g,seat,'谦逊',t.picked)
        return true
      case 'nextTurn':{
        if(t.northCampResolved)return false
        const steps:Task[]=[]
        for(const i of order(g,seat)){
          if(pile(g,i,'谦逊').length)steps.push({k:'northUnhide',seat:i})
          if(i!==seat&&g.turn.northCamp?.[i]&&owns(g,i,590,'连营'))steps.push({k:'northCamp',seat:i,n:g.turn.northCamp[i]})
        }
        if(!steps.length)return false
        push(g,...steps,{...t,northCampResolved:true})
        return true
      }
      case 'northUnhide':
        for(const id of [...pile(g,seat,'谦逊')])moveToHand(g,seat,id)
        return true
      case 'northCamp':
        offer(g,seat,'连营',[{k:'northCampShare',seat,n:t.n}])
        return true
      case 'northCampShare':distribute(g,seat,'连营',survey(g,seat,t.n,'连营'));return true
      case 'playPhase':
        return names(g,seat).length>0&&owns(g,seat,590,'谦逊')&&atPhase(g,t,{k:'northMemory',seat})
      case 'northMemory':
        ask(g,seat,'谦逊 · 可移除一个牌名',[
          ...names(g,seat).map(name=>opt('memory:'+name,name,{k:'northMemoryUse',seat,name})),opt('pass','保留')],{skill:'谦逊'})
        return true
      case 'northMemoryUse':
        g.players[seat].flags.northNames=names(g,seat).filter(n=>n!==name)
        if(ruleFor(name)?.type==='锦囊'&&playable(g,seat,name,[]))
          ask(g,seat,'谦逊 · 是否使用'+name+'？',[opt('invoke','使用'+name,{k:'cardSelect',from:seat,name,costs:[],chosen:[],conversion:'谦逊'}),opt('pass','不使用')],{skill:'谦逊'})
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const list=names(g,seat)
    if(list.length)add({id:'north-memory',label:'谦逊记录',value:list.length,detail:list.join('、')+'。出牌阶段开始可以移除一项记录。'})
  }
}
type RecordPlay={n:number,suits:string[],ids:number[]}
const recordOf=(g:Game):RecordPlay=>g.turn.northBo??={n:0,suits:[],ids:[]}
const zhen:FrontierRules={
  use(g,c){
    if(c.respondOnly||!inPlay(g,c.from)||!owns(g,c.from,595,'博鉴'))return
    const data=recordOf(g)
    data.n++
    if(c.ids.length===1){
      const suit=effectiveSuit(g,c.from,c.ids[0])
      if(!data.suits.includes(suit))data.suits.push(suit)
    }
    for(const id of c.ids)if(!data.ids.includes(id))data.ids.push(id)
  },
  endPlay(g,seat,steps){
    if(owns(g,seat,595,'博鉴'))steps.push({k:'northHistory',seat})
  },
  loss(g,_,_id,zone){if(zone!=='judge')g.turn.northAnyLoss=true},
  event(g,e){if(e.type==='damage')g.turn.northAnyDamage=true},
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':if(!t.northEntered)delete g.turn.northBo;return false
      case 'northHistory':{
        const data=recordOf(g),prev=p.flags.northHistory??{n:0,suits:0}
        p.flags.northHistory={n:data.n,suits:data.suits.length}
        if(data.n!==prev.n&&data.suits.length!==prev.suits){announce(g,seat,'博鉴');draw(g,seat,1)}
        else chooseCard(g,seat,'博鉴','从本阶段使用过的牌中选一张',data.ids.filter(id=>g.discard.includes(id)),{k:'northHistoryOffer',seat},false)
        return true
      }
      case 'northHistoryOffer':
        chooseSeat(g,seat,'博鉴','分配'+label(g,card),order(g,seat),{k:'northHistoryGive',seat,card},false)
        return true
      case 'northHistoryGive':
        if(g.discard.includes(card)){announce(g,seat,'博鉴',to);moveToHand(g,to,card)}
        return true
      case 'nextTurn':{
        if(t.northDanger)return false
        const n=Number(!!g.turn.northAnyLoss)+Number(g.mode==='team2v2'&&!!g.turn.northAnyDamage)
        if(!n)return false
        const seats=targetsOf(g,seat).filter(i=>owns(g,i,595,'济危'))
        if(!seats.length)return false
        push(g,...seats.flatMap(seat=>[{k:'skillEvent',seat,name:'济危'},{k:'draw',seat,n}]),{...t,northDanger:true})
        return true
      }
      case 'turnPreparation':{
        if(!owns(g,seat,595,'济危'))return false
        const n=order(g,seat).length
        const applicable=g.mode==='team2v2'?n===g.players.length&&p.hand.length>=5:p.hand.length>=Math.max(p.hp,n)
        return applicable&&atPhase(g,t,{k:'northDangerColor',seat})
      }
      case 'northDangerColor':{
        const reds=p.hand.filter(id=>red(g,id,seat)),blacks=p.hand.filter(id=>!red(g,id,seat))
        const next={k:'northDangerSplit',seat}
        announce(g,seat,'济危')
        if(reds.length!==blacks.length)push(g,{...next,ids:reds.length>blacks.length?reds:blacks})
        else ask(g,seat,'济危 · 等量，选择分配的颜色',[
          opt('red','所有红色手牌',{...next,ids:reds}),opt('black','所有黑色手牌',{...next,ids:blacks})],{skill:'济危'})
        return true
      }
      case 'northDangerSplit':{
        const ids=t.ids.filter((id:number)=>p.hand.includes(id))
        if(ids.length&&p.alive)select(g,seat,'济危',ids,1,ids.length,{k:'northDangerSeat',seat,ids},'分配给同一人',false)
        return true
      }
      case 'northDangerSeat':
        chooseSeat(g,seat,'济危','指定一名其他人',targetsOf(g,seat),{...t,k:'northDangerGive'},false)
        return true
      case 'northDangerGive':
        push(g,{k:'northDangerSplit',seat,ids:t.ids.filter((id:number)=>!t.picked.includes(id))})
        for(const id of t.picked)moveToHand(g,to,id)
        return true
    }
    return false
  }
}

const charge=(g:Game,seat:number)=>g.players[seat].flags.shiCharge??1
const power=(g:Game,seat:number)=>owns(g,seat,598,'弘援')&&charge(g,seat)>0
const movement=(g:Game,seat:number,kind:string,id:number)=>{
  const seq=g.stack.slice(g.stack.findLastIndex(s=>!s.movementTrigger)+1)
  const frame=seq.find(s=>s.k==='northScholarMove'&&s.seat===seat&&s.kind===kind)
  if(frame)frame.ids.push(id)
  else push(g,{k:'northScholarMove',seat,kind,ids:[id],movementTrigger:true})
}
const jin:FrontierRules={
  gain(g,seat,ids){
    if(g.phase==='发牌阶段'||g.phase==='选将'||!power(g,seat))return
    for(const id of ids)movement(g,seat,'gain',id)
  },
  loss(g,seat,id,zone){
    if(zone==='judge'||!g.players.some((p,i)=>p.heroId==='mobile:identity:598'||p.flags.frSources?.弘援||owns(g,i,598,'明哲')))return
    movement(g,seat,'loss',id)
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,598,'弘援'))Object.assign(g.players[i].flags,{shiCharge:1,shiCap:3})
        return false
      case 'rejudge':{
        const actor=t.judges?.[0]
        if(actor==null||!owns(g,actor,598,'缓释'))return false
        const resume={...t,judges:t.judges.slice(1)}
        offer(g,actor,'缓释',[{k:'northJudgeTop',seat:actor,resume}],[resume])
        return true
      }
      case 'northJudgeTop':{
        const shown=survey(g,seat,1,'缓释'),next=t.resume
        returnTop(g,shown)
        const options=[...shown,...p.hand.filter(id=>!jileiLocked(g,seat,id))].map(id=>opt('card:'+id,
          (shown.includes(id)?'牌堆顶 · ':'手牌 · ')+label(g,id),
          {k:'replaceJudge',seat,card:id,prev:next.card,huanshi:true,next:{...next,card:id}}))
        ask(g,seat,'缓释 · 可用牌堆顶或手牌改判',[...options,opt('pass','保留原判定',next)],{skill:'缓释',revealed:[next.card,...shown]})
        g.decision!.privateToActor=true
        return true
      }
      case 'northScholarMove':{
        if(!p.alive)return true
        if(t.kind==='gain'){
          if(t.ids.length>=2&&power(g,seat))selectMany(g,seat,'弘援',order(g,seat),2,{k:'northAuraDraw',seat},{seats:true,prompt:'消耗一点蓄力，令至多两人各摸一张'})
          return true
        }
        const tasks:Task[]=[]
        if(t.ids.length>=2)for(const i of targetsOf(g,seat))if(power(g,i))tasks.push({k:'northAuraAid',seat:i,to:seat})
        if(g.active!==seat&&owns(g,seat,598,'明哲'))tasks.push({k:'northBright',seat,bonus:t.ids.some((id:number)=>kindOf(g,id)!=='基本')})
        push(g,...tasks)
        return true
      }
      case 'northAuraAid':
        if(power(g,seat)&&g.players[to].alive)offer(g,seat,'弘援',[{k:'northAuraDraw',seat,selected:[to],aid:true}])
        return true
      case 'northAuraDraw':
        if(!power(g,seat))return true
        p.flags.shiCharge=charge(g,seat)-1;p.flags.shiCap??=3
        announce(g,seat,'弘援')
        for(const i of t.selected)if(g.players[i].alive)draw(g,i,t.aid&&g.mode==='team2v2'?2:1)
        return true
      case 'northBright':{
        if(p.flags.northBrightRound!==g.round){p.flags.northBrightRound=g.round;p.flags.northBrightCount=0}
        if(p.flags.northBrightCount>=2||!p.alive)return true
        p.flags.northBrightCount++
        chooseSeat(g,seat,'明哲','指定一人'+(t.bonus?'摸牌并补充蓄力':'补充蓄力'),order(g,seat),{k:'northBrightAid',seat,bonus:t.bonus},false)
        return true
      }
      case 'northBrightAid':{
        const f=g.players[to].flags
        if(f.shiCap)f.shiCharge=Math.min(f.shiCap,(f.shiCharge??0)+1)
        else if(owns(g,to,598,'弘援')){f.shiCap=3;f.shiCharge=Math.min(3,charge(g,to)+1)}
        announce(g,seat,'明哲',to)
        if(t.bonus)draw(g,to,1)
        return true
      }
    }
    return false
  },
  status(g,seat,_,add){
    if(owns(g,seat,598,'弘援'))add({id:'north-aura',label:'蓄力',value:charge(g,seat)+'/'+(g.players[seat].flags.shiCap??3),detail:'弘援消耗一点，明哲指定蓄力角色可补充一点。'})
  }
}
export const letters=[lu,zhen,jin]
