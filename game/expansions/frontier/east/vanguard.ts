import type {Game,Task} from '../../../types'
import {ask,discard,draw,log,moveToHand,opt,push} from '../../../shared'
import {acquiredGear,distance} from '../../../cards'
import {targetsOf,chooseCard,chooseSeat} from '../../choices'
import {disabled} from '../../thunder'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {askMove,canDiscard,cardKind,event,mark,movableCards,ownPhase,selectCards,slashTargets,spend,typeOf,used} from './common'

const loot=(g:Game,seat:number,to:number)=>g.players[to].equip.filter(card=>!disabled(g,seat,typeOf(g,card)))
const playMark=(g:Game,seat:number,name:string)=>ownPhase(g,seat)&&used(g,name)
const discardGear=(g:Game,seat:number)=>canDiscard(g,seat).filter(id=>cardKind(g,id)!=='基本')
const canReach=(g:Game,seat:number,to:number,costs:number[])=>costs.length===1&&
  owns(g,seat,307,'烈弓')&&distance(g,seat,to,costs)<=g.cards[costs[0]].rank

function liegong(g:Game,t:Task){
  const {from,to}=t.strike
  if(t.eastBow||!owns(g,from,307,'烈弓'))return false
  const a=g.players[from],b=g.players[to],noDodge=a.hand.length>=b.hand.length,bonus=a.hp<=b.hp
  if(!noDodge&&!bonus)return false
  const next={...t,eastBow:true}
  const strike={...t.strike,...(noDodge?{unavoidable:true}:{}),...(bonus?{soulBonus:(t.strike.soulBonus??0)+1}:{})}
  const effect=[noDodge?'不能闪避':'',bonus?'伤害加一':''].filter(Boolean).join('、')
  ask(g,from,'烈弓 · '+b.name+' · '+effect,[opt('invoke','发动烈弓',event(from,'烈弓',to),{...next,strike}),opt('pass','保留',next)],{skill:'烈弓'})
  return true
}

function tide(g:Game,t:Task){
  const {seat,answers}=t
  const seats=targetsOf(g,seat)
  if(answers.length<seats.length){
    const who=seats[answers.length]
    ask(g,who,'浮海 · 暗选潮起或潮落，所有人选完后一同揭晓',['潮起','潮落'].map((v,i)=>
      opt('tide:'+i,v,{...t,answers:[...answers,i]})),{skill:'浮海'})
    g.decision!.privateToActor=true
    return
  }
  let total=0
  while(total<answers.length&&answers[total]===answers[0])total++
  log(g,'浮海 · '+seats.map((s,i)=>g.players[s].name+' '+(answers[i]?'潮落':'潮起')).join('，'))
  if(total>=2)draw(g,seat,total)
}

export const vanguardRules: FrontierRules = {
  options(g,seat,out){
    const p=g.players[seat],others=targetsOf(g,seat)
    if(owns(g,seat,303,'缮甲')&&!used(g,'缮甲'))out.push(opt('skill:缮甲','缮甲 · 摸三张后弃'+Math.max(0,3-(p.flags.eastGear??0))+'张牌',{k:'eastShanjia',seat}))
    if(owns(g,seat,353,'浮海')&&!used(g,'浮海')&&others.length)
      out.push(opt('skill:浮海','浮海 · 让其余角色同时暗选潮汐',{k:'eastTideStart',seat}))
    if(owns(g,seat,377,'治严')){
      if(!used(g,'治严补牌')&&p.hand.length<p.maxHp)out.push(opt('skill:治严','治严 · 补至体力上限，此阶段只能对自己用牌',{k:'eastRefill',seat}))
      if(!used(g,'治严移交')&&p.hand.length>p.hp&&others.length)
        out.push(opt('skill:治严:give','治严 · 交给一人 '+(p.hand.length-p.hp)+' 张手牌',{k:'eastGift',seat}))
    }
    if(owns(g,seat,378,'知略')&&!used(g,'知略'))
      out.push(opt('skill:知略','知略 · 失去一点体力，提高手牌上限后选择效果',{k:'eastZhilu',seat}))
    if(owns(g,seat,390,'盗戟')&&!used(g,'盗戟')&&discardGear(g,seat).length&&others.some(i=>loot(g,seat,i).length))
      out.push(opt('skill:盗戟','盗戟 · 弃非基本牌并夺取装备',{k:'eastDaoji',seat}))
  },
  loss(g,seat,id,zone){
    if(zone==='equip'&&owns(g,seat,303,'缮甲')){
      const f=g.players[seat].flags
      f.eastGear=Math.min(3,(f.eastGear??0)+1)
    }
  },
  freeRange(g,from,to,name,costs){
    return playMark(g,from,'缮甲远行')||name==='杀'&&(playMark(g,from,'将驰远行')||canReach(g,from,to,costs))
  },
  prohibit:(g,from,to)=>from!==to&&playMark(g,from,'治严补牌'),
  blocked:(g,seat,name)=>playMark(g,seat,'治严补牌')&&['南蛮入侵','万箭齐发','五谷丰登','桃园结义'].includes(name),
  slashBonus:(g,seat)=>Number(playMark(g,seat,'将驰远行')),
  limit:(g,seat)=>Number(g.active===seat&&!!g.turn.eastZhilu),
  status(g,seat,_,add){
    if(owns(g,seat,303,'缮甲'))add({id:'eastGear',label:'缮甲',value:g.players[seat].flags.eastGear??0,detail:'本局失去的装备抵扣缮甲弃牌费用，最多三张。'})
    if(playMark(g,seat,'将驰远行'))add({id:'eastRide',label:'将驰',value:'+1',detail:'此阶段杀无距离限制且可多用一次。',tone:'positive'})
    if(playMark(g,seat,'将驰禁杀'))add({id:'eastRideDraw',label:'将驰',detail:'本出牌阶段不能使用杀。',tone:'negative'})
    if(playMark(g,seat,'治严补牌'))add({id:'eastOwn',label:'治严',detail:'本阶段不可对其他角色用牌。',tone:'negative'})
    if(playMark(g,seat,'缮甲远行'))add({id:'eastLong',label:'缮甲',detail:'此阶段用牌无距离限制。',tone:'positive'})
    if(g.active===seat&&g.turn.eastZhilu)add({id:'eastZhilu',label:'知略',value:'+1',detail:'本回合手牌上限加一。',tone:'positive'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'cardPrepareOne':return liegong(g,t)
      case 'play':{
        if(!p.alive||!owns(g,seat,369,'将驰')||used(g,'将驰时机')||g.turn.poxiEnd||g.turn.kingdomEndPlay)return false
        spend(g,'将驰时机')
        const options=[opt('draw','摸一张，本阶段禁用杀',{k:'eastRideDraw',seat})]
        if(canDiscard(g,seat).length)options.push(opt('ride','弃一张，杀不限距离且可多用一张',{k:'eastRidePay',seat}))
        ask(g,seat,'将驰 · 选择出牌方式',[...options,opt('pass','正常出牌')],{skill:'将驰'})
        push(g,t)
        break
      }
      case 'eastRideDraw':
        spend(g,'将驰禁杀')
        g.turn.mobileUseNoSlash=true
        mark(g,seat,'将驰')
        draw(g,seat,1)
        break
      case 'eastRidePay':
        chooseCard(g,seat,'将驰','弃置一张牌',canDiscard(g,seat),{k:'eastRide',seat})
        break
      case 'eastRide':
        if(!canDiscard(g,seat).includes(card))break
        spend(g,'将驰远行')
        mark(g,seat,'将驰')
        discard(g,card)
        break
      case 'discardPhase':{
        if(used(g,'将驰禁杀'))delete g.turn.mobileUseNoSlash
        if(!p.alive||t.eastPassed||!owns(g,seat,309,'神速'))return false
        const valid=slashTargets(g,seat,true)
        if(!valid.length)return false
        ask(g,seat,'神速 · 翻面并跳过弃牌，视为使用杀？',[
          ...valid.map(i=>opt('target:'+i,g.players[i].name,event(seat,'神速',i),{k:'windFlip',seat},{k:'eastStrike',seat,to:i,name:'神速',long:true})),
          opt('pass','正常弃牌',{...t,eastPassed:true}),
        ],{skill:'神速'})
        break
      }
      case 'eastShanjia':
        spend(g,'缮甲')
        mark(g,seat,'缮甲')
        push(g,{k:'draw',seat,n:3},{k:'eastGearPick',seat})
        break
      case 'eastGearPick':{
        if(!p.alive)break
        const cards=canDiscard(g,seat),n=Math.min(cards.length,Math.max(0,3-(p.flags.eastGear??0)))
        selectCards(g,seat,'缮甲',cards,n,{k:'eastGearPay',seat},[],false)
        break
      }
      case 'eastGearPay':{
        const picks:number[]=t.picks
        if(!picks.every(i=>canDiscard(g,seat).includes(i)))break
        for(const id of picks)discard(g,id)
        if(!picks.some(i=>cardKind(g,i)==='锦囊'))spend(g,'缮甲远行')
        if(!picks.some(i=>cardKind(g,i)==='基本'))
          chooseSeat(g,seat,'缮甲','可选择一名角色视为使用杀',slashTargets(g,seat),{k:'eastStrike',seat,name:'缮甲'})
        break
      }
      case 'eastTideStart':
        spend(g,'浮海')
        mark(g,seat,'浮海')
        push(g,{k:'eastTide',seat,answers:[]})
        break
      case 'eastTide':tide(g,t);break
      case 'eastRefill':
        spend(g,'治严补牌')
        mark(g,seat,'治严')
        draw(g,seat,p.maxHp-p.hand.length)
        break
      case 'eastGift':
        chooseSeat(g,seat,'治严','请选择受赠者',targetsOf(g,seat),{k:'eastGiftPick',seat})
        break
      case 'eastGiftPick':
        selectCards(g,seat,'治严',p.hand,p.hand.length-p.hp,{k:'eastGive',seat,to})
        break
      case 'eastGive':
        if(!g.players[to]?.alive||!t.picks.every((i:number)=>p.hand.includes(i)))break
        spend(g,'治严移交')
        mark(g,seat,'治严',to)
        for(const i of t.picks)moveToHand(g,to,i)
        break
      case 'eastZhilu':{
        const options=[opt('draw','摸一张后视为使用杀',{k:'eastPlan',seat,draw:true})]
        if(movableCards(g).length)options.push(opt('move','移动一张场上牌',{k:'eastPlan',seat}))
        ask(g,seat,'知略 · 失去一点体力，本回合手牌上限加一',[...options,opt('pass','取消')],{skill:'知略'})
        break
      }
      case 'eastPlan':
        spend(g,'知略')
        mark(g,seat,'知略')
        g.turn.eastZhilu=true
        push(g,{k:'loseHp',to:seat,n:1},...(t.draw?[{k:'draw',seat,n:1}]:[]),{...t,k:'eastPlanResolve'})
        break
      case 'eastPlanResolve':
        if(!p.alive)break
        if(t.draw)chooseSeat(g,seat,'知略','选择杀的目标',slashTargets(g,seat,true),{k:'eastStrike',seat,name:'知略',long:true},false)
        else askMove(g,seat,'知略')
        break
      case 'eastDaoji':
        chooseCard(g,seat,'盗戟','选择非基本牌',discardGear(g,seat),{k:'eastDaojiTo',seat})
        break
      case 'eastDaojiTo':
        chooseSeat(g,seat,'盗戟','选择装备的原主',targetsOf(g,seat).filter(i=>loot(g,seat,i).length),{k:'eastGear',seat,cost:card})
        break
      case 'eastGear':
        chooseCard(g,seat,'盗戟','取得并使用哪件装备',loot(g,seat,to),{k:'eastEquip',seat,to,cost:t.cost})
        break
      case 'eastEquip':{
        if(!g.players[to]?.alive||!discardGear(g,seat).includes(t.cost)||!loot(g,seat,to).includes(card))break
        spend(g,'盗戟')
        mark(g,seat,'盗戟',to)
        discard(g,t.cost)
        moveToHand(g,seat,card)
        const use=acquiredGear(g,seat,card)
        if(use)push(g,use,{k:'eastDaojiDamage',seat,to,card})
        break
      }
      case 'eastDaojiDamage':
        if(typeOf(g,card)==='武器'&&p.equip.includes(card)&&g.players[to]?.alive)
          push(g,{k:'damage',from:seat,to,name:'盗戟',n:1})
        break
      default:return false
    }
    return true
  },
}
