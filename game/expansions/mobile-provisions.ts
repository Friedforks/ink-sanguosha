import { ruleFor } from '../military'
import { reveal } from '../reveals'
import { targetResult } from '../resolution'
import { ask, discard, emit, label, moveToHand, opt, order, push, red, remove, skill, takeTop } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf } from './choices'
import { setFameFace } from './limit-fame-support'
import { jileiLocked } from './mobile-council'
import { chooseCards, chooseSeats, others } from './picks'

function category(g:Game,id:number) {
  const type=ruleFor(g.cards[id].name).type
  return type==='基本'?'基本':type==='锦囊'||type==='延时'?'锦囊':'装备'
}

const total=(g:Game,ids:number[])=>ids.reduce((n,id)=>n+g.cards[id].rank,0)

// Bit n means a subset of the remaining hand can make n. A physical card is used at most once.
function reachable(g:Game,ids:number[],goal:number,omit?:number) {
  let sums=1
  for(const id of ids)if(id!==omit)sums|=sums<<g.cards[id].rank
  return goal>=0&&!!(sums&(1<<goal))
}

export function offerProvisions(g:Game,seat:number,options:Option[]) {
  if(g.phase!=='出牌阶段'||g.active!==seat)return
  const hand=g.players[seat].hand
  const add=(name:string,text:string)=>options.push(opt('skill:'+name,name+' · '+text,{k:'mobileProvisionPick',seat,name,picked:[]}))
  if(skill(g,seat,'慎行')&&cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id)).length>=2)add('慎行','弃两张牌，摸一张')
  if(skill(g,seat,'峻刑')&&!g.turn.mobileUsed?.峻刑&&hand.some(id=>!jileiLocked(g,seat,id))&&others(g,seat).length)add('峻刑','弃手牌，令对方弃异类手牌或翻面摸牌')
  if(skill(g,seat,'资援')&&!g.turn.mobileUsed?.资援&&reachable(g,hand,13)&&others(g,seat).length)add('资援','给出合计十三点的手牌，令对方回复一点体力')
}

export function provisionEnd(g:Game,to:number,steps:Task[]) {
  const target=g.players[to]
  if(!target.alive)return
  if(target.hand.length<target.hp)for(const seat of order(g,to)){
    if(g.players[seat].flags.mobileGrain?.length&&skill(g,seat,'输粮'))steps.push({k:'mobileShuliang',seat,to})
  }
  if(skill(g,to,'秉壹'))steps.push({k:'mobileBingyi',seat:to})
  if(steps.length)g.phase='结束阶段'
}

// Only declining replays the incoming damage. Paying never leaves a second damage task on the stack.
export function offerRenxin(g:Game,t:Task) {
  if(g.players[t.to].hp!==1||g.mode==='kingdoms'||g.edition!=='mobile')return false
  for(const seat of order(g,g.active)){
    if(seat===t.to||t.renxinPassed?.includes(seat)||!skill(g,seat,'仁心'))continue
    const ids=cardsOf(g,seat).filter(id=>category(g,id)==='装备'&&!jileiLocked(g,seat,id))
    if(!ids.length)continue
    const options=ids.map(card=>opt('card:'+card,label(g,card),{k:'mobileRenxin',seat,card,to:t.to,playId:t.playId,targetKey:t.targetKey}))
    options.push(opt('pass','放弃发动',{...t,renxinPassed:[...(t.renxinPassed??[]),seat],windPassed:true}))
    ask(g,seat,'仁心 · 翻面并弃一张装备牌，防止'+g.players[t.to].name+'受到伤害？',options,{skill:'仁心',selectedSeats:[t.to]})
    g.decision!.privateToActor=true
    g.decision!.privateResponse=true
    return true
  }
  return false
}

function pick(g:Game,t:Task) {
  const {seat,name}=t
  const picked:number[]=t.card==null?t.picked:[...t.picked,t.card]
  const pool:number[]=name==='慎行'?cardsOf(g,seat):name==='称象'?t.shown:g.players[seat].hand
  const discarding=name==='慎行'||name==='峻刑'
  const rest=pool.filter(id=>!picked.includes(id)&&(!discarding||!jileiLocked(g,seat,id)))
  const left=13-total(g,picked)
  const legal=rest.filter(id=>name==='资援'?reachable(g,rest,left-g.cards[id].rank,id):name!=='称象'||g.cards[id].rank<=left)
  const done={k:'mobileProvisionApply',seat,name,picked,shown:t.shown}
  if(!legal.length||name==='慎行'&&picked.length===2){push(g,done);return}
  const options=legal.map(card=>opt('card:'+card,label(g,card),{...t,picked,card}))
  if(picked.length&&name!=='资援'&&name!=='慎行')options.push(opt('done','完成选择',done))
  if(name==='称象'||name==='屯储'){
    if(!picked.length)options.push(opt('pass',name==='称象'?'全部置入弃牌堆':'不放置粮',done))
  }else options.push(opt('pass','取消发动'))
  const hint=name==='资援'?'还需 '+left+' 点':name==='称象'?'最多再取 '+left+' 点':name==='屯储'?'选择要存为粮的手牌':name==='慎行'?'弃两张牌':'弃任意张手牌'
  ask(g,seat,name+' · '+hint,options,{skill:name,selectedCards:picked,revealed:t.shown})
  if(name!=='称象')g.decision!.privateToActor=true
}

function apply(g:Game,t:Task){
  const {seat,name,picked,shown}=t
  switch(name){
    case '称象':
      for(const id of shown)if(picked.includes(id))moveToHand(g,seat,id);else discard(g,id,'move')
      break
    case '屯储':
      for(const id of picked){remove(g,id);(g.players[seat].flags.mobileGrain??=[]).push(id)}
      break
    case '慎行':
      emit(g,{type:'skill',from:seat,label:name})
      push(g,...picked.map((card:number)=>({k:'discard',card})),{k:'draw',seat,n:1})
      break
    case '资援':case '峻刑':
      chooseSeats(g,seat,name,others(g,seat),{k:'mobileProvisionTarget',seat,name,picked})
      break
  }
}

function answer(g:Game,seat:number,name:string,excluded:number[],fallback:Task) {
  const types=new Set(excluded.map(id=>category(g,id)))
  const legal=g.players[seat]?.alive?g.players[seat].hand.filter(id=>!types.has(category(g,id))&&!jileiLocked(g,seat,id)):[]
  if(!legal.length){push(g,fallback);return}
  const options=legal.map(card=>opt('card:'+card,'弃置 '+label(g,card),{k:'discard',card}))
  const flip=name==='峻刑'
  options.push(opt(flip?'flip':'pass',flip?'翻面并摸'+excluded.length+'张牌':'让对方回复一点体力',fallback))
  ask(g,seat,name+' · 弃一张类别不为'+[...types].join('、')+'的手牌，或接受效果',options,{skill:name})
  g.decision!.privateToActor=true
}

function distribute(g:Game,seat:number,chosen:number[],max:number) {
  const seats=order(g,seat).filter(i=>!chosen.includes(i))
  const finish={k:'mobileBingyiFinish',seat,chosen}
  if(!seats.length||chosen.length>=max){push(g,finish);return}
  const options=seats.map(to=>opt('target:'+to,g.players[to].name,{k:'mobileBingyiChoose',seat,chosen:[...chosen,to],max}))
  options.push(opt('done','完成选择',finish))
  ask(g,seat,'秉壹 · 还可指定'+(max-chosen.length)+'名角色各摸一张',options,{skill:'秉壹',selectedSeats:chosen})
}

export function handleProvisions(g:Game,t:Task):boolean {
  const {seat,to,name,card,picked}=t
  const p=g.players[seat]
  switch(t.k){
    case 'mobileProvisionPick':pick(g,t);break
    case 'mobileProvisionApply':apply(g,t);break
    case 'mobileProvisionTarget':
      (g.turn.mobileUsed??={})[name]=true
      emit(g,{type:'skill',from:seat,to,label:name,amount:picked.length})
      if(name==='资援'){
        for(const id of picked)moveToHand(g,to,id)
        push(g,{k:'heal',from:seat,to,n:1})
      }else push(g,...picked.map((card:number)=>({k:'discard',card})),{k:'mobileJunxingAsk',seat,to,picked})
      break
    case 'mobileJunxingAsk':
      if(g.players[to].alive)answer(g,to,'峻刑',picked,{k:'mobileJunxingFlip',seat:to,n:picked.length})
      break
    case 'mobileJunxingFlip':
      setFameFace(g,seat,!p.flags.flipped)
      push(g,{k:'draw',seat,n:t.n})
      break
    case 'mobileYuce':
      if(skill(g,seat,'御策')&&p.hand.length){
        chooseCards(g,seat,'御策',p.hand,{k:'mobileYuceShow',seat,from:t.from})
        g.decision!.privateToActor=true
      }
      break
    case 'mobileYuceShow':
      emit(g,{type:'skill',from:seat,label:'御策',to:t.from??undefined})
      reveal(g,'show','御策',[card],{seat})
      answer(g,t.from,'御策',[card],{k:'heal',from:seat,to:seat,n:1})
      break
    case 'mobileRenxin':
      emit(g,{type:'skill',from:seat,label:'仁心',to})
      setFameFace(g,seat,!p.flags.flipped)
      discard(g,card)
      targetResult(g,t.playId,t.targetKey,'prevented','仁心防止伤害',to)
      break
    case 'mobileChengxiang':
      if(skill(g,seat,'称象'))ask(g,seat,'称象 · 是否亮出牌堆顶四张牌？',[
        opt('yes','发动称象',{k:'mobileChengxiangShow',seat}),opt('pass','放弃发动')],{skill:'称象'})
      break
    case 'mobileChengxiangShow':{
      const shown:number[]=[]
      for(let i=0;i<4;i++){
        const id=takeTop(g)
        if(id==null)break
        shown.push(id);g.table.push(id)
      }
      emit(g,{type:'skill',from:seat,label:'称象'})
      reveal(g,'show','称象',shown,{seat})
      push(g,{k:'mobileProvisionPick',seat,name:'称象',picked:[],shown})
      break
    }
    case 'mobileShuliang':
      if(skill(g,seat,'输粮')&&p.flags.mobileGrain?.length&&g.players[to].alive&&g.players[to].hand.length<g.players[to].hp){
        const choices=p.flags.mobileGrain.map((id:number)=>opt('card:'+id,label(g,id),{k:'mobileShuliangSpend',seat,to,card:id}))
        ask(g,seat,'输粮 · 移去一张粮让'+g.players[to].name+'摸两张牌？',[...choices,opt('pass','放弃发动')],{skill:'输粮',selectedSeats:[to]})
        g.decision!.privateToActor=true
      }
      break
    case 'mobileShuliangSpend':
      emit(g,{type:'skill',from:seat,label:'输粮',to})
      p.flags.mobileGrain.splice(p.flags.mobileGrain.indexOf(card),1)
      discard(g,card,'move')
      push(g,{k:'draw',seat:to,n:2})
      break
    case 'mobileBingyi':
      if(skill(g,seat,'秉壹')&&p.hand.length)ask(g,seat,'秉壹 · 是否亮出全部手牌？',[
        opt('yes','发动秉壹',{k:'mobileBingyiShow',seat}),opt('pass','放弃发动')],{skill:'秉壹'})
      break
    case 'mobileBingyiShow':
      emit(g,{type:'skill',from:seat,label:'秉壹'})
      reveal(g,'show','秉壹',p.hand,{seat})
      if(p.hand.every(id=>red(g,id,seat)===red(g,p.hand[0],seat)))distribute(g,seat,[],p.hand.length)
      break
    case 'mobileBingyiChoose':distribute(g,seat,t.chosen,t.max);break
    case 'mobileBingyiFinish':
      push(g,...order(g,seat).filter(i=>t.chosen.includes(i)).map(i=>({k:'draw',seat:i,n:1})))
      break
    default:return false
  }
  return true
}
