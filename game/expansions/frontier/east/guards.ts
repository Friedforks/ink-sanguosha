import type {Game,Task} from '../../../types'
import {ask,discard,label,moveToHand,opt,push} from '../../../shared'
import {distance,inAttackRange} from '../../../cards'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {disabled} from '../../thunder'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {askMove,canDiscard,cardKind,event,mark,movableCards,precede,spend,typeOf,used} from './common'

const horse=(g:Game,id:number)=>typeOf(g,id).endsWith('马')
const weaponOf=(g:Game,i:number)=>g.players[i]?.equip.find(id=>typeOf(g,id)==='武器')
const bowCosts=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>cardKind(g,i)!=='基本')
const reliefSources=(g:Game,seat:number,receiver:number)=>targetsOf(g,seat).filter(i=>i!==receiver&&cardsOf(g,i).length)
function darkArrow(g:Game,t:Task){
  const {from,to}=t.strike
  if(t.eastArrow||!owns(g,from,393,'暗箭')||inAttackRange(g,to,from))return false
  const next={...t,eastArrow:true}
  const s=t.strike
  ask(g,from,'暗箭 · '+g.players[to].name+'的攻击范围未覆盖你',[
    opt('deny','令其不能响应',event(from,'暗箭',to),{...next,strike:{...s,unavoidable:true}}),
    opt('bonus','伤害加一',event(from,'暗箭',to),{...next,strike:{...s,soulBonus:(s.soulBonus??0)+1}}),
  ],{skill:'暗箭'})
  return true
}
function afterHit(g:Game,t:Task){
  const {from,to}=t,jobs:Task[]=[]
  if(owns(g,to,393,'夺刀')&&from!=null&&from!==to&&weaponOf(g,from)!==undefined)
    jobs.push({k:'eastBlade',seat:to,to:from})
  if(from!=null&&t.name==='杀'&&t.black&&!t.chain&&owns(g,from,381,'趫猛')&&g.players[to].alive)
    jobs.push({k:'eastPursuit',seat:from,to})
  return jobs
}
function bones(g:Game,seat:number){
  const p=g.players[seat]
  if(!owns(g,seat,308,'狂骨'))return
  const options=[opt('draw','摸一张',event(seat,'狂骨'),{k:'draw',seat,n:1})]
  if(p.hp<p.maxHp)options.push(opt('heal','回复一点',event(seat,'狂骨'),{k:'heal',from:seat,to:seat,n:1}))
  ask(g,seat,'狂骨 · 此次伤害的一点收益',[...options,opt('pass','放弃')],{skill:'狂骨'})
}

export const guardsRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,308,'奇谋')&&!p.flags.eastPlot&&p.hp>0)
      out.push(opt('skill:奇谋','奇谋 · 失去体力以增加出杀次数与缩短距离',{k:'eastPlot',seat}))
    if(owns(g,seat,366,'弓骑')&&!used(g,'弓骑')&&bowCosts(g,seat).length&&targetsOf(g,seat).some(i=>cardsOf(g,i).length))
      out.push(opt('skill:弓骑','弓骑 · 弃置一张非基本牌和他人一张牌',{k:'eastBow',seat}))
    if(owns(g,seat,371,'安恤')&&!used(g,'安恤')&&targetsOf(g,seat).some(i=>reliefSources(g,seat,i).length))
      out.push(opt('skill:安恤','安恤 · 让一人取走另一人的牌',{k:'eastAid',seat}))
  },
  response(g,req,out){
    const seat=req.seat
    if(req.name!=='无懈可击'||!owns(g,seat,310,'解围'))return
    for(const id of g.players[seat].equip)
      out.push(opt('jiewei:'+id,'解围 · '+label(g,id)+' 当无懈可击',{k:'payResponse',req,ids:[id],skill:'解围'}))
  },
  endPlay(g,seat,steps){
    if(owns(g,seat,368,'权计'))steps.push({k:'eastPowerEnd',seat})
  },
  flip(g,seat,flipped){
    if(!flipped&&owns(g,seat,310,'解围'))push(g,{k:'eastDefuse',seat})
  },
  death(g,seat,killer){
    if(owns(g,seat,371,'追忆'))push(g,{k:'fameMemory',seat,killer})
  },
  distance(g,from,to){
    let d=g.active===from?-(g.turn.eastPlot??0):0
    if(owns(g,from,381,'义从'))d-=g.players[from].hp-1
    if(owns(g,to,381,'义从'))d+=g.players[to].maxHp-g.players[to].hp-1
    return d
  },
  range(g,seat,ignored){
    return owns(g,seat,366,'弓骑')&&g.players[seat].equip.some(id=>!ignored.includes(id)&&horse(g,id))?Infinity:0
  },
  slashBonus:(g,seat)=>g.active===seat?g.turn.eastPlot??0:0,
  beforeHp(g,t,n){
    // 传导任务沿用原伤害的字段，但来源可能在上一次濒死结算中阵亡。
    if(t.eastBones)delete t.eastBones
    if(t.from!=null&&owns(g,t.from,308,'狂骨')&&distance(g,t.from,t.to)<=1)t.eastBones=true
    return n
  },
  status(g,seat,_,add){
    if(g.active===seat&&g.turn.eastPlot)add({id:'eastPlot',label:'奇谋',value:'+'+g.turn.eastPlot,tone:'positive',detail:'本回合至其他人的距离减少，出杀次数增加同样的数值。'})
    if(owns(g,seat,366,'弓骑')&&g.players[seat].equip.some(i=>horse(g,i)))
      add({id:'eastMount',label:'弓骑',detail:'已装备坐骑，攻击范围无限。',tone:'positive'})
  },
  handle(g,t){
    const {seat,from,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'cardPrepareOne':return darkArrow(g,t)
      case 'forestSourceDamage':
        if(!t.eastBones||t.eastBonesDone||from==null||!owns(g,from,308,'狂骨'))return false
        return precede(g,t,'eastBonesDone',Array.from({length:t.n},()=>({k:'eastBone',seat:from})))
      case 'afterDamage':
        return t.eastGuards?false:precede(g,t,'eastGuards',afterHit(g,t))
      case 'endPhase':
        if(!p.alive||!owns(g,seat,310,'据守'))return false
        return precede(g,t,'eastGuardOffer',[{k:'eastGuard',seat}])
      case 'eastGuard':
        offer(g,seat,'据守',[{k:'windFlip',seat},{k:'draw',seat,n:4},{k:'eastGuardPay',seat}])
        break
      case 'eastGuardPay':{
        if(!p.alive)break
        const valid=canDiscard(g,seat).filter(i=>p.hand.includes(i)&&(cardKind(g,i)!=='装备'||!disabled(g,seat,typeOf(g,i))))
        chooseCard(g,seat,'据守','使用装备或弃置一张其他手牌',valid,{k:'eastGuardCard',seat},false)
        break
      }
      case 'eastGuardCard':
        if(!p.hand.includes(card))break
        if(cardKind(g,card)==='装备')push(g,{k:'cardCommit',from:seat,costs:[card],chosen:[],name:g.cards[card].name})
        else discard(g,card)
        break
      case 'eastDefuse':
        if(p.alive&&movableCards(g).length)
          chooseCard(g,seat,'解围','弃一张手牌以移动场上的一张牌',canDiscard(g,seat).filter(i=>p.hand.includes(i)),{k:'eastDefusePay',seat})
        break
      case 'eastDefusePay':
        if(!p.hand.includes(card))break
        mark(g,seat,'解围')
        push(g,{k:'eastDefuseMove',seat})
        discard(g,card)
        break
      case 'eastDefuseMove':
        if(p.alive)askMove(g,seat,'解围')
        break
      case 'eastPowerEnd':
        if(p.alive&&p.hand.length>p.hp)push(g,{k:'famePower',seat})
        break
      case 'eastPlot':{
        const options=Array.from({length:p.hp},(_,i)=>opt('hp:'+(i+1),'失去 '+(i+1)+' 点体力',{k:'eastPlotPay',seat,n:i+1}))
        ask(g,seat,'奇谋 · 选择要失去的体力值',[...options,opt('pass','取消')],{skill:'奇谋'})
        break
      }
      case 'eastPlotPay':
        if(p.flags.eastPlot||p.hp<t.n)break
        p.flags.eastPlot=true
        mark(g,seat,'奇谋',undefined,t.n)
        push(g,{k:'loseHp',to:seat,n:t.n},{k:'eastPlotGain',seat,n:t.n})
        break
      case 'eastPlotGain':
        if(p.alive)g.turn.eastPlot=t.n
        break
      case 'eastBone':bones(g,seat);break
      case 'eastBlade':{
        const id=weaponOf(g,to)
        if(p.alive&&id!=null)offer(g,seat,'夺刀',[{k:'moveHand',to:seat,card:id}])
        break
      }
      case 'eastPursuit':
        chooseCard(g,seat,'趫猛','弃置受伤者一件装备，若为坐骑则获得',g.players[to].equip,{k:'eastPursuitPay',seat,to})
        break
      case 'eastPursuitPay':
        if(!g.players[to].equip.includes(card))break
        mark(g,seat,'趫猛',to)
        if(horse(g,card))push(g,{k:'eastPursuitGet',seat,card})
        discard(g,card)
        break
      case 'eastPursuitGet':
        if(p.alive&&g.discard.includes(card))moveToHand(g,seat,card)
        break
      case 'eastBow':
        chooseCard(g,seat,'弓骑','选择一张非基本牌',bowCosts(g,seat),{k:'eastBowWho',seat})
        break
      case 'eastBowWho':
        chooseSeat(g,seat,'弓骑','弃置谁的一张牌',targetsOf(g,seat).filter(i=>cardsOf(g,i).length),{k:'eastBowRegion',seat,cost:card})
        break
      case 'eastBowRegion':
        chooseZone(g,seat,to,'弓骑',{k:'eastBowPay',seat,cost:t.cost},'he',true)
        break
      case 'eastBowPay':
        if(!bowCosts(g,seat).includes(t.cost)||!cardsOf(g,to).includes(card))break
        spend(g,'弓骑')
        mark(g,seat,'弓骑',to)
        push(g,{k:'discard',card:t.cost},{k:'discard',card})
        break
      case 'eastAid':
        chooseSeat(g,seat,'安恤','谁将获得牌',targetsOf(g,seat).filter(i=>reliefSources(g,seat,i).length),{k:'eastAidFrom',seat})
        break
      case 'eastAidFrom':
        chooseSeat(g,seat,'安恤','从谁处获得牌',reliefSources(g,seat,to),{k:'eastAidTake',seat,receiver:to})
        break
      case 'eastAidTake':
        spend(g,'安恤')
        mark(g,seat,'安恤',t.receiver)
        chooseZone(g,t.receiver,to,'安恤',{k:'eastAidGain',seat,receiver:t.receiver},'he')
        break
      case 'eastAidGain':{
        const receiver=t.receiver,hand=g.players[to].hand.includes(card)
        if(!cardsOf(g,to).includes(card))break
        push(g,...(hand?[{k:'draw',seat,n:1}]:[]),{k:'eastAidBonus',seat,receiver,to})
        moveToHand(g,receiver,card)
        break
      }
      case 'eastAidBonus':{
        const other=g.players[to],receiver=g.players[t.receiver]
        if(!p.alive||!other.alive||!receiver.alive||other.hand.length===receiver.hand.length)break
        const less=other.hand.length<receiver.hand.length?to:t.receiver
        ask(g,seat,'安恤 · 可令'+g.players[less].name+'再摸一张',[
          opt('draw','令其摸一张',{k:'draw',seat:less,n:1}),opt('pass','放弃'),
        ],{skill:'安恤',selectedSeats:[less]})
        break
      }
      default:return false
    }
    return true
  },
}
