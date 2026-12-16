import { canSlash, playable } from '../cards'
import { cardMeta } from '../catalog'
import { redirectTarget } from '../resolution'
import { ask, discard, emit, moveToHand, opt, order, push, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { jileiLocked } from './mobile-council'
import { chooseCards, chooseSeats, others } from './picks'

const orders = ['破阵','渡江','焚舟']
const records = new Set(['杀','火攻','决斗','南蛮入侵','万箭齐发'])
const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})
const price=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>!jileiLocked(g,seat,id))
const used=(g:Game,name:string)=>g.turn.mobileUsed?.[name]
function spend(g:Game,name:string){(g.turn.mobileUsed??={})[name]=true}

function conversions(g:Game,seat:number,name:string){
  const p=g.players[seat]
  const choices=new Map<string,number[]>()
  for(const id of p.hand){
    const type=cardMeta[g.cards[id].name].type
    const candidates:string[]=name==='借势'
      ? g.cards[id].name==='闪' ? p.flags.inkEcho??[] : []
      : type==='基本'?[]:[type==='锦囊'||type==='延时'?'决斗':'火杀']
    for(const as of candidates)if(!used(g,name+as)&&playable(g,seat,as,[id])){
      if(!choices.has(as))choices.set(as,[])
      choices.get(as)!.push(id)
    }
  }
  return choices
}

export function inkOptions(g:Game,seat:number,options:Option[]){
  if(g.active!==seat||g.phase!=='出牌阶段')return
  const offer=(name:string)=>options.push(opt('skill:'+name,name,{k:'inkMenu',seat,name}))
  if(skill(g,seat,'血契')&&!used(g,'血契')&&others(g,seat).length)offer('血契')
  if(skill(g,seat,'迷弦')&&!used(g,'迷弦')&&price(g,seat).length&&others(g,seat).length)offer('迷弦')
  if(skill(g,seat,'江令')&&!used(g,'江令'))offer('江令')
  for(const name of ['炽锋','借势'])if(skill(g,seat,name)&&conversions(g,seat,name).size)offer(name)
}

// A single-target attack can be redirected before the normal defensive windows.
// Carry the original play ID through every prompt so no second slash is spent.
export function inkSlash(g:Game,t:Task){
  if(t.inkChecked||t.targets.length!==1||t.playId==null)return false
  const from=t.from,to=t.targets[0],steps:Task[]=[]
  for(const seat of order(g,g.active)){
    const f=g.players[seat].flags
    if(f.inkString!==from||!skill(g,seat,'迷弦'))continue
    delete f.inkString
    ;(g.turn.inkStrings??={})[t.playId]=seat
    steps.push({k:'inkRedirect',seat})
    break
  }
  if(g.active===from&&g.phase==='出牌阶段'&&g.turn.inkOrder&&skill(g,from,'江令'))
    steps.push({k:'inkReveal',seat:from})
  if(!steps.length)return false
  const next={...t,inkChecked:true}
  push(g,{...steps[0],from,to,next,guess:steps.length===2})
  return true
}

export function inkDamage(g:Game,t:Task){
  const {from,to}=t
  if(from==null||from===to||t.inkApplied||t.transferred||t.chain||!g.players[to]?.alive)return
  t.inkApplied=true
  if(t.inkPower)t.n=(t.n??1)+1
  for(const [seat,other] of [[from,to],[to,from]]){
    if(g.players[seat]?.flags.inkRival!==other||!skill(g,seat,'血契'))continue
    const key=from+'-'+to
    if(!g.turn.inkHits?.[key]){
      // Only an actual hit consumes the first-hit bonus. A prevention or
      // transfer may still replace this pending damage.
      t.inkHit=key
      t.n=(t.n??1)+1
      emit(g,{type:'skill',from:seat,to:other,label:'血契'})
      break
    }
  }
}

export function inkAfterDamage(g:Game,t:Task,steps:Task[]){
  const source=g.turn.inkStrings?.[t.playId]
  if(source!=null&&!t.chain&&!t.transferred&&t.name==='杀'&&skill(g,source,'回弦'))
    steps.push(event(source,'回弦'),{k:'draw',seat:source,n:2})
  for(const seat of order(g,g.active)){
    if(!skill(g,seat,'照影'))continue
    const f=g.players[seat].flags
    const record=records.has(t.name)&&!f.inkEcho?.includes(t.name)
    if(record)(f.inkEcho??=[]).push(t.name)
    if(record||seat===t.to)steps.push(event(seat,'照影'))
    if(seat===t.to)steps.push({k:'inkFind',seat,name:'闪'})
  }
}
export function inkDeath(g:Game,to:number,steps:Task[]){
  for(const [seat,p] of g.players.entries()){
    if(p.flags.inkRival===to&&skill(g,seat,'血契'))steps.push(event(seat,'血契'),{k:'draw',seat,n:2})
    for(const key of ['inkRival','inkString'])if(p.flags[key]===to||seat===to)delete p.flags[key]
  }
}

export function handleInk(g:Game,t:Task){
  const {seat,name,card,to,from,next}=t
  const p=g.players[seat]
  switch(t.k){
    case 'inkMenu':{
      if(name==='血契')chooseSeats(g,seat,name,others(g,seat),{k:'inkMark',name,seat})
      else if(name==='迷弦')chooseCards(g,seat,name,price(g,seat),{k:'inkStringTarget',name,seat})
      else if(name==='江令'){
        ask(g,seat,'江令 · 暗选军令',[
          ...orders.map((command,i)=>opt('order:'+i,[command+' · 伤害加一',command+' · 不能出闪',command+' · 无视防具'][i],{k:'inkOrder',seat,command})),
          opt('pass','取消')],{skill:name})
        g.decision!.privateToActor=true
      }else{
        ask(g,seat,name+' · 选择转化牌名',[
          ...[...conversions(g,seat,name)].map(([as,ids])=>opt('as:'+as,as,{k:'inkConvert',seat,name,as,ids})),
          opt('pass','取消')],{skill:name})
      }
      break
    }
    case 'inkConvert':
      chooseCards(g,seat,name,t.ids,{k:'inkPay',seat,name,as:t.as})
      g.decision!.privateToActor=true
      break
    case 'inkPay':
      push(g,{k:'cardSelect',from:seat,name:t.as,conversion:name,costs:[card],chosen:[]})
      break
    case 'inkStringTarget':
      chooseSeats(g,seat,name,others(g,seat),{k:'inkMark',seat,name,card})
      break
    case 'inkMark':
      spend(g,name)
      emit(g,{type:'skill',from:seat,to,label:name})
      if(name==='血契')p.flags.inkRival=to
      else{
        p.flags.inkString=to
        push(g,{k:'inkFind',seat:to,name:'杀'})
        discard(g,card)
      }
      break
    case 'inkFind':{
      const id=g.pile.findLast(i=>name==='杀'?['杀','雷杀','火杀'].includes(g.cards[i].name):g.cards[i].name===name)
      if(id!=null&&p.alive)moveToHand(g,seat,id)
      break
    }
    case 'inkRedirect':{
      const legal=order(g,from).filter(i=>i!==to&&canSlash(g,from,i,[],true))
      const finish={k:'inkRedirectDone',seat,from,next,guess:t.guess}
      ask(g,seat,'迷弦 · 更换杀的目标',[
        ...legal.map(i=>opt('target:'+i,g.players[i].name,{...finish,to:i})),
        opt('pass','保留原目标',finish)],{skill:'迷弦',selectedSeats:[to]})
      break
    }
    case 'inkRedirectDone':
      if(to!=null){
        emit(g,{type:'skill',from:seat,to,label:'迷弦'})
        redirectTarget(g,next.playId,next.targets[0],to)
        next.targets=[to]
        if(g.lastPlay&&g.lastPlay.playId===next.playId)g.lastPlay.targets=[to]
      }
      push(g,t.guess?{k:'inkReveal',seat:from,from,to:next.targets[0],next}:next)
      break
    case 'inkOrder':
      spend(g,'江令')
      g.turn.inkOrder=t.command
      emit(g,{type:'skill',from:seat,label:'江令'})
      break
    case 'inkReveal':{
      const command=g.turn.inkOrder
      delete g.turn.inkOrder
      const resolve={k:'inkResolve',seat,command,to,next}
      if(skill(g,seat,'合流')&&g.players[to].alive)
        ask(g,to,'合流 · 猜测军令',orders.map((choice,i)=>opt('guess:'+i,choice,{...resolve,choice})),{skill:'合流'})
      else push(g,resolve)
      break
    }
    case 'inkResolve':{
      const command=t.command
      ;(g.turn.inkCommands??={})[next.playId]=command
      emit(g,{type:'skill',from:seat,to,label:'江令 · '+command})
      if(t.choice)push(g,event(seat,'合流',to),{k:'draw',seat,n:t.choice===command?1:2},
        ...(t.choice===command?[{k:'draw',seat:to,n:1}]:[]),next)
      else push(g,next)
      break
    }
    default:return false
  }
  return true
}
