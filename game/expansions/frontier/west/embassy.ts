import type { Game, Task } from '../../../types'
import { addToHand, ask, discard, draw, label, log, moveToHand, opt, order, push, remove, skill } from '../../../shared'
import { canSlash, playable, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { markRound, oncePerRound, action, before, event, grant, pay, pile, selectMany, slash, spent, storeCards, usable } from './core'

const unequal=(g:Game,s:number)=>order(g,s).filter(i=>g.players[i].hand.length!==g.players[i].hp)
const otherHands=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].hand.length)
function changeFeast(g:Game,t:Task,ids:number[]){
  if(t.westFeastChanged||ruleFor(t.name).type!=='锦囊'||t.name==='借刀杀人')return false
  const seat=ids.find(i=>owns(g,i,242,'舍宴'))
  if(seat==null)return false
  const add=t.name==='无中生有'?order(g,t.from):targets(g,t.from,t.name,t.costs,true)
  const next={...t,westFeastChanged:true}
  const choices=[
    ...add.filter(i=>!ids.includes(i)).map(to=>opt('add:'+to,'增加 '+g.players[to].name,{k:'westHost',seat,to,ids,next,add:true})),
    ...(ids.length>1?ids.map(to=>opt('remove:'+to,'移除 '+g.players[to].name,{k:'westHost',seat,to,ids,next})):[])
  ]
  if(!choices.length)return false
  ask(g,seat,'舍宴 · 增减一个锦囊目标',[...choices,opt('pass','放弃',next)],{skill:'舍宴',selectedSeats:ids})
  return true
}
function paths(g:Game,s:number){
  const steps:Task[]=[],f=g.players[s].flags
  if(owns(g,s,243,'威虏')&&f.westDreadReady?.length)steps.push({k:'westDread',seat:s})
  if(owns(g,s,246,'清忠'))steps.push({k:'westUpright',seat:s})
  return steps
}
function swap(g:Game,s:number,to:number){
  const a=[...g.players[s].hand],b=[...g.players[to].hand]
  for(const id of [...a,...b])remove(g,id)
  addToHand(g,s,...b);addToHand(g,to,...a)
}
function resolveGuess(g:Game,t:Task){
  const {seat,guesses}=t
  const present=g.players[seat].hand.some(id=>slash(g.cards[id].name))
  const wrong=order(g,seat).filter(i=>guesses[i]!=null&&guesses[i]!==present)
  for(const [who,value] of Object.entries(guesses))
    log(g,g.players[Number(who)].name+' 猜测'+(value?'有':'无')+'杀，'+(value===present?'猜中':'猜错')+'。')
  if(!wrong.length){g.turn.westGuessEnd=true;return}
  if(present)g.turn.westGuessVictims=wrong
  push(g,...(!present?wrong.map(to=>({k:'westEmptyStrip',seat,to})):[]),{k:'draw',seat,n:wrong.length})
}
export const embassy:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,244,'过论')&&!spent(g,'过论')&&otherHands(g,s).length)
      action(opts,s,'过论','展示其他人一张手牌并决定是否交换','westDiscuss')
    if(owns(g,s,245,'击虚')&&!spent(g,'击虚')&&others(g,s).length)
      action(opts,s,'击虚','令体力相同的其他人猜测手中有没有杀','westGuess')
    if(owns(g,s,246,'卫境')&&!oncePerRound(g,s,'卫境')&&playable(g,s,'杀',[]))
      opts.push(opt('skill:卫境','卫境 · 视为使用杀',{k:'cardSelect',from:s,name:'杀',conversion:'卫境',chosen:[],costs:[]}))
  },
  response(g,t,opts){
    if(!owns(g,t.seat,246,'卫境')||oncePerRound(g,t.seat,'卫境')||t.respondOnly||t.assist)return
    if(t.name==='闪'||t.name==='杀'&&t.useSlashTo!=null&&canSlash(g,t.seat,t.useSlashTo,[],!!t.ignoreSlashDistance))
      opts.push(opt('skill:卫境','卫境 · 视为使用'+t.name,{k:'payResponse',req:t,ids:[],skill:'卫境'}))
  },
  use(g,c){
    if(c.conversion==='卫境')markRound(g,c.from,'卫境')
  },
  event(g,e){
    if(e.type==='draw'&&e.to===g.active&&g.phase==='出牌阶段'&&!g.turn.westLongRide&&skill(g,e.to,'展骥'))
      push(g,{k:'westLongRide',seat:e.to})
  },
  death(g,dead){
    for(const s of others(g,dead).reverse())if(owns(g,s,244,'送丧')&&!g.players[s].flags.westMourning)
      push(g,{k:'westMourn',seat:s})
  },
  endPlay(g,s,steps){
    if(owns(g,s,242,'秉正'))steps.push({k:'westBalanceHands',seat:s})
    if(g.turn.westSwapHands)steps.push({k:'westSwapMin',seat:s})
  },
  changeTargets(g,t,ids){
    if(g.active===t.from&&t.name==='杀'&&g.phase==='出牌阶段'&&g.turn.westGuessVictims?.length){
      const extra=others(g,t.from).filter(i=>g.turn.westGuessVictims.includes(i)&&!ids.includes(i)&&canSlash(g,t.from,i,t.costs,true))
      if(extra.length){ids.push(...extra);t.frontierTargets=ids}
    }
    return changeFeast(g,t,ids)
  },
  handle(g,t){
    const {seat,to,from,card,selected,next}=t,p=g.players[seat]
    switch(t.k){
      case 'westBalanceHands':
        chooseSeat(g,seat,'秉正','调节手牌数',unequal(g,seat),{k:'westBalanceSet',seat});break
      case 'westBalanceSet':{
        const end={k:'westBalanceCheck',seat,to}
        ask(g,seat,'秉正 · 选择摸牌或弃牌',[
          opt('draw','令其摸一张',{k:'skillEvent',seat,name:'秉正',to},{k:'draw',seat:to,n:1},end),
          ...(usable(g,to,true).length?[opt('discard','令其弃一张手牌',{k:'skillEvent',seat,name:'秉正',to},{k:'packDiscard',seat:to,n:1,name:'秉正',handOnly:true},end)]:[]),
          opt('pass','放弃')
        ],{skill:'秉正'})
        break
      }
      case 'westBalanceCheck':
        if(g.players[to].hand.length===g.players[to].hp)
          push(g,{k:'draw',seat,n:1},...(seat===to?[]:[{k:'westBalanceGive',seat,to}]))
        break
      case 'westBalanceGive':
        chooseCard(g,seat,'秉正','可再给一张牌',cardsOf(g,seat),{k:'moveHand',to});break
      case 'westHost':{
        event(g,seat,'舍宴',to)
        const ids=t.add?[...t.ids,to]:t.ids.filter((i:number)=>i!==to)
        push(g,{...next,frontierTargets:order(g,g.active).filter(i=>ids.includes(i))})
        break
      }
      case 'afterDamage':
        if(from!=null&&from!==to&&owns(g,to,243,'威虏')){
          const f=g.players[to].flags
          if(!f.westDread?.includes(from))(f.westDread??=[]).push(from)
        }
        return false
      case 'startTurn':
        if(p.flags.westDread?.length){
          if(!p.flags.flipped)p.flags.westDreadReady=p.flags.westDread
          delete p.flags.westDread
        }
        return false
      case 'playPhase':{
        if(t.westEmbassy||g.turn.skipPlay)return false
        delete g.turn.westGuessEnd;delete g.turn.westGuessVictims
        const tasks=paths(g,seat)
        return tasks.length>0&&before(g,t,'westEmbassy',...tasks)
      }
      case 'westDread':{
        const list=p.flags.westDreadReady??[]
        delete p.flags.westDreadReady
        for(const i of order(g,seat).reverse())if(list.includes(i)&&g.players[i].hp>1){
          const n=g.players[i].hp-1
          ;(g.turn.westDreadHeal??=[]).push({to:i,n})
          event(g,seat,'威虏',i);push(g,{k:'loseHp',to:i,n,name:'威虏'})
        }
        break
      }
      case 'nextTurn':
        delete p.flags.westDreadReady
        if(!g.turn.westDreadHeal?.length)return false
        return before(g,t,'westDreadReturn',...g.turn.westDreadHeal.map((x:{to:number;n:number})=>({k:'heal',from:seat,...x})))
      case 'endPhase':
        if(!owns(g,seat,243,'赠刀')||p.flags.westGiftSword||!p.equip.length)return false
        return before(g,t,'westSwordOffer',{k:'westSwordOffer',seat})
      case 'westSwordOffer':
        selectMany(g,seat,'赠刀',p.equip.slice(),p.equip.length,{k:'westSwordTarget',seat});break
      case 'westSwordTarget':
        chooseSeat(g,seat,'赠刀','把装备放到另一名角色旁',others(g,seat),{k:'westSwordGift',seat,selected});break
      case 'westSwordGift':
        event(g,seat,'赠刀',to);p.flags.westGiftSword=true;storeCards(g,to,'赠刀',selected);break
      case 'damage':{
        if(from==null||t.westGiftBlade)return false
        const [id]=pile(g,from,'赠刀')
        if(id==null)return false
        event(g,from,'赠刀',to)
        push(g,{...t,n:(t.n??1)+1,westGiftBlade:true});discard(g,id,'move')
        break
      }
      case 'westDiscuss':
        chooseSeat(g,seat,'过论','选择另一名有手牌的角色',otherHands(g,seat),{k:'westDiscussSelect',seat});break
      case 'westDiscussSelect':
        chooseZone(g,seat,to,'过论',{k:'westDiscussShow',seat,to},'h');break
      case 'westDiscussShow':
        event(g,seat,'过论',to);pay(g,'过论');reveal(g,'show','过论',[card],{seat:to})
        chooseCard(g,seat,'过论','可与展示牌交换',cardsOf(g,seat),{k:'westDiscussSwap',seat,to,other:card});break
      case 'westDiscussSwap':{
        const diff=g.cards[card].rank-g.cards[t.other].rank
        if(diff!==0)push(g,{k:'draw',seat:diff<0?seat:to,n:1})
        moveToHand(g,to,card);moveToHand(g,seat,t.other);break
      }
      case 'westMourn':
        if(!p.flags.westMourning)offer(g,seat,'送丧',[{k:'westMournGain',seat}]);break
      case 'westMournGain':
        p.flags.westMourning=true;grant(g,seat,'展骥')
        if(p.hp<p.maxHp)push(g,{k:'heal',from:seat,to:seat,n:1})
        else p.maxHp++
        break
      case 'westLongRide':
        if(p.alive){
          g.turn.westLongRide=true;event(g,seat,'展骥')
          draw(g,seat,1);delete g.turn.westLongRide
        }
        break
      case 'westGuess':
        chooseSeat(g,seat,'击虚','选择第一名猜牌者',others(g,seat),{k:'westGuessMore',seat,list:[]});break
      case 'westGuessMore':{
        const list=[...t.list,to]
        const extra=others(g,seat).filter(i=>!list.includes(i)&&g.players[i].hp===g.players[to].hp)
        const done={k:'westGuessStart',seat,list}
        if(!extra.length){push(g,done);break}
        ask(g,seat,'击虚 · 可继续指定相同体力的人',[
          ...extra.map(i=>opt('target:'+i,g.players[i].name,{...t,to:i,list})),opt('done','完成',done),opt('pass','取消')
        ],{skill:'击虚',selectedSeats:list})
        break
      }
      case 'westGuessStart':
        event(g,seat,'击虚');pay(g,'击虚')
        push(g,{k:'westGuessAsk',seat,list:order(g,seat).filter(i=>t.list.includes(i)),guesses:{}});break
      case 'westGuessAsk':{
        const [who,...list]=t.list
        if(who==null){resolveGuess(g,t);break}
        ask(g,who,'击虚 · '+p.name+'手中是否有杀？',[true,false].map(yes=>opt(yes?'yes':'no',yes?'有杀':'没有杀',{...t,list,guesses:{...t.guesses,[who]:yes}})),{skill:'击虚'})
        g.decision!.privateToActor=true;break
      }
      case 'westEmptyStrip':
        chooseZone(g,seat,to,'击虚',{k:'discard'},'he');break
      case 'play':
        if(!g.turn.westGuessEnd)return false
        delete g.turn.westGuessEnd;break
      case 'westUpright':
        offer(g,seat,'清忠',[{k:'westUprightDraw',seat}]);break
      case 'westUprightDraw':
        g.turn.westSwapHands=true;draw(g,seat,2);break
      case 'westSwapMin':{
        delete g.turn.westSwapHands
        const list=others(g,seat),n=Math.min(...list.map(i=>g.players[i].hand.length))
        chooseSeat(g,seat,'清忠','与手牌最少的一人交换全部手牌',list.filter(i=>g.players[i].hand.length===n),{k:'westSwapHands',seat},false)
        break
      }
      case 'westSwapHands':
        swap(g,seat,to);break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westDread?.length||f.westDreadReady?.length)add({id:'westDread',label:'威虏',detail:'下次出牌阶段开始结算。',value:(f.westDreadReady??f.westDread).length})
    if(g.active===s&&g.turn.westSwapHands)add({id:'westSwapHands',label:'清忠',detail:'出牌阶段结束后交换手牌。'})
  }
}
