import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, red, skill } from '../../../shared'
import { canSlash, inAttackRange, playable } from '../../../cards'
import { ruleFor } from '../../../military'
import { currentPlay, redirectTarget, targetResult } from '../../../resolution'
import { chooseCard } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, slash, spent, storeCards, usable } from './core'

const category=(name:string)=>ruleFor(name)?.type
const normal=(g:Game,seat:number)=>usable(g,seat,true).filter(id=>category(g.cards[id].name)==='基本')
const trick=(name:string)=>['锦囊','延时'].includes(category(name))
const gear=(g:Game)=>order(g,g.active).flatMap(i=>g.players[i].equip)
const combat=(g:Game,seat:number)=>g.active===seat&&g.phase==='出牌阶段'?g.turn.westCombat:undefined
function allies(g:Game,s:number):number[]{
  return others(g,s).filter(i=>owns(g,i,96,'魅步')&&inAttackRange(g,s,i)&&usable(g,i).length)
}
function guard(g:Game,t:Task):boolean{
  const effect=t.k==='cardCounter'?t.yes?.[0]:t
  if(!effect||t.westDefended||t.negated)return false
  const to=t.k==='cardSlashGroup'?t.targets[0]:t.to
  const state=currentPlay(g,t.playId)
  if(!state||state.targets.length!==1||to==null||!g.players[to].alive)return false
  const ids:number[]=effect.physicals??[]
  if(t.k!=='cardSlashGroup'&&(!trick(t.name)||!ids.length||!ids.every(i=>!red(g,i,effect.from))))return false
  const seats=order(g,g.active).filter(i=>i!==to&&g.players[i].hp>g.players[to].hp&&owns(g,i,97,'镇卫')&&usable(g,i).length)
  if(!seats.length)return false
  push(g,{k:'westShield',seats,to,from:effect.from,ids,next:{...t,westDefended:true}})
  return true
}
export const warfare:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,95,'战意')&&!spent(g,'战意')&&usable(g,seat).length)
      action(opts,seat,'战意','弃一牌并失去一点体力','westCombat')
    if(combat(g,seat)==='基本'&&normal(g,seat).length)action(opts,seat,'化用','战意 · 基本牌相互转化','westCombatBasic')
  },
  response(g,t,opts){
    const {seat,name}=t
    if(combat(g,seat)==='基本'&&!t.handLocked&&!t.respondOnly&&category(name)==='基本'){
      for(const id of normal(g,seat))if(g.cards[id].name!==name&&
        (t.useSlashTo==null||canSlash(g,seat,t.useSlashTo,[id])))
        opts.push(opt('zhanyi:'+id,'战意 · '+label(g,id)+'作'+name,{k:'payResponse',req:t,ids:[id],skill:'战意'}))
    }
    if(g.active===seat&&g.turn.westNoSlash&&name==='杀')opts.splice(0)
  },
  use(g,c){
    if(c.respondOnly||c.from!==g.active||g.phase!=='出牌阶段')return
    if(combat(g,c.from)==='基本'&&!g.turn.westFirstBasic&&category(c.name)==='基本'){
      g.turn.westFirstBasic=true
      if(c.playId!=null)g.turn.westBoost=c.playId
      if(c.name==='酒')g.turn.westWine=true
    }else if(c.name==='杀'&&g.turn.westWine){
      delete g.turn.westWine
      if(c.playId!=null)g.turn.westBoost=c.playId
    }
    if(skill(g,c.from,'止息')){
      g.turn.westBreath=(g.turn.westBreath??0)+1
      if(trick(c.name))g.turn.westStopped=true
    }
  },
  distance(g,from,to){return from===g.active&&g.turn.westDanceTo?.includes(to)?-Infinity:0},
  blocked(g,seat,name){return g.active===seat&&!!g.turn.westNoSlash&&slash(name)},
  handle(g,t){
    const {seat,to,from,card,selected,next}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':{
        if(t.westMarch||g.turn.skipPlay||!p.alive)return false
        delete g.turn.westCombat;delete g.turn.westFirstBasic;delete g.turn.westBoost
        delete g.turn.westBreath;delete g.turn.westStopped
        const steps:Task[]=allies(g,seat).map(i=>({k:'westMeibu',seat:i,to:seat}))
        if(owns(g,seat,96,'穆穆')&&gear(g).length)steps.push({k:'westMumu',seat})
        return !!steps.length&&before(g,t,'westMarch',...steps)
      }
      case 'play':
        if(!skill(g,seat,'止息')||!g.turn.westStopped&&(g.turn.westBreath??0)<p.hp)return false
        event(g,seat,'止息')
        break
      case 'westMumu':{
        const opts=gear(g).flatMap(id=>{
          const text=label(g,id)
          const discardOpt=opt('card:'+id,'弃置'+text,{k:'westMumuResolve',seat,card:id})
          if(category(g.cards[id].name)!=='防具')return [discardOpt]
          return [discardOpt,opt('keep:'+id,'获得'+text+'，本回合不可用杀',{k:'westMumuResolve',seat,card:id,keep:true})]
        })
        ask(g,seat,'穆穆 · 处理场上的一件装备',[...opts,opt('pass','放弃')],{skill:'穆穆'})
        break
      }
      case 'westMumuResolve':
        event(g,seat,'穆穆',g.players.findIndex(q=>q.equip.includes(card)))
        if(t.keep){g.turn.westNoSlash=true;moveToHand(g,seat,card)}
        else discard(g,card)
        break
      case 'westMeibu':
        chooseCard(g,seat,'魅步','弃一张牌令'+g.players[to].name+'获得止息',usable(g,seat),{k:'westMeibuLock',seat,to})
        break
      case 'westMeibuLock':{
        event(g,seat,'魅步',to)
        const name=g.cards[card].name
        if(!slash(name)&&!(trick(name)&&!red(g,card,seat)))(g.turn.westDanceTo??=[]).push(seat)
        if(!skill(g,to,'止息'))(g.turn.granted??=[]).push('止息')
        discard(g,card)
        break
      }
      case 'westCombat':
        chooseCard(g,seat,'战意','弃置牌并失去一点体力',usable(g,seat),{k:'westCombatPay',seat})
        break
      case 'westCombatPay':{
        pay(g,'战意');event(g,seat,'战意')
        const name=g.cards[card].name
        const kind=category(name)==='基本'?'基本':trick(name)?'锦囊':'装备'
        push(g,{k:'loseHp',to:seat,n:1,name:'战意'},{k:'westCombatResult',seat,kind})
        discard(g,card)
        break
      }
      case 'westCombatResult':
        if(!p.alive)break
        g.turn.westCombat=t.kind
        if(t.kind==='锦囊')draw(g,seat,3)
        break
      case 'westCombatBasic':{
        const opts=normal(g,seat).filter(id=>['杀','火杀','雷杀','酒','桃'].some(n=>playable(g,seat,n,[id])))
        chooseCard(g,seat,'战意','选择一张基本牌',opts,{k:'westCombatAs',seat})
        break
      }
      case 'westCombatAs':{
        const opts=['杀','火杀','雷杀','酒','桃'].filter(n=>g.cards.some(c=>c.name===n)&&playable(g,seat,n,[card]))
        ask(g,seat,'战意 · 将基本牌当作',[
          ...opts.map(name=>opt('name:'+name,name,{k:'cardSelect',from:seat,name,costs:[card],chosen:[],conversion:'战意'})),opt('pass','取消')
        ],{skill:'战意',selectedCards:[card]})
        break
      }
      case 'damage':case 'heal':
        if(!t.westBonus&&t.playId!=null&&t.playId===g.turn.westBoost&&!t.chain){t.westBonus=true;t.n=(t.n??1)+1}
        return false
      case 'cardPrepareOne':
        return combat(g,t.strike.from)==='装备'&&before(g,t,'westRaid',{k:'westRaid',seat:t.strike.from,to:t.strike.to})
      case 'westRaid':{
        const ids=usable(g,to),x=Math.min(2,ids.length)
        selectMany(g,to,'战意',ids,x,{k:'westRaidDiscard',seat,to},{min:x,mandatory:true,prompt:'选择要弃置的牌'})
        break
      }
      case 'westRaidDiscard':
        push(g,{k:'westRaidGain',seat,selected})
        for(const id of selected)discard(g,id)
        break
      case 'westRaidGain':
        if(p.alive)chooseCard(g,seat,'战意','获得其中一张牌',selected.filter((id:number)=>g.discard.includes(id)),{k:'moveHand',to:seat},false)
        break
      case 'cardCounter':{
        const source=currentPlay(g,t.playId)?.source
        if(source!=null&&combat(g,source)==='锦囊')t.queue=[]
        return guard(g,t)
      }
      case 'cardInstallDelayed':case 'cardSlashGroup':return guard(g,t)
      case 'westShield':{
        const [who,...rest]=t.seats
        if(who==null){push(g,next);break}
        const opts=usable(g,who).map(card=>opt('card:'+card,label(g,card),{...t,k:'westShieldHow',seat:who,card}))
        ask(g,who,'镇卫 · 弃一张牌保护'+g.players[to].name,[...opts,opt('pass','不发动',{...t,seats:rest})],{skill:'镇卫',selectedSeats:[to]})
        break
      }
      case 'westShieldHow':
        ask(g,seat,'镇卫 · 由你承担或使此牌无效',[
          opt('take','摸一张并成为新目标',{...t,k:'westShieldAct',take:true}),
          opt('return','令牌无效，回合结束还给使用者',{...t,k:'westShieldAct'})
        ],{skill:'镇卫',selectedCards:[card],selectedSeats:[to]})
        break
      case 'westShieldAct':{
        event(g,seat,'镇卫',to)
        if(t.take){
          redirectTarget(g,next.playId,to,seat,'镇卫')
          if(g.lastPlay&&g.lastPlay.playId===next.playId)g.lastPlay.targets=[seat]
          if(next.k==='cardSlashGroup')next.targets=[seat]
          else {
            next.to=seat
            if(next.yes)next.yes=next.yes.map((a:Task)=>a.to===to?{...a,to:seat}:a)
          }
          push(g,{k:'draw',seat,n:1},next)
        }else{
          targetResult(g,next.playId,next.targetKey??0,'prevented','镇卫令此牌无效',to)
          const ids=t.ids.filter((id:number)=>g.table.includes(id))
          if(ids.length&&g.players[from]?.alive)storeCards(g,from,'镇卫',ids)
        }
        discard(g,card)
        break
      }
      case 'nextTurn':
        for(const i of order(g,seat))for(const id of [...pile(g,i,'镇卫')])moveToHand(g,i,id)
        return false
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    if(g.turn.westDanceTo?.includes(seat))add({id:'westDance',label:'魅步',sourceSeat:g.active,detail:'本回合行动者计算与你的距离为一。'})
    if(seat!==g.active)return
    if(combat(g,seat))add({id:'westCombat',label:'战意',value:g.turn.westCombat,detail:'当前出牌阶段获得该类牌对应的战意效果。'})
    if(g.turn.westNoSlash)add({id:'westNoSlash',label:'穆穆',detail:'本回合不能使用或打出杀。',tone:'negative'})
    if(skill(g,seat,'止息'))add({id:'westBreath',label:'止息',value:g.turn.westBreath??0,detail:'出牌数量不能超过当前体力，使用锦囊即结束本阶段。',tone:'negative'})
  }
}
