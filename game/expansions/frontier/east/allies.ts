import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,moveToHand,opt,order,push,red,swapSeats} from '../../../shared'
import {inAttackRange,targets} from '../../../cards'
import {targetResult} from '../../../resolution'
import {rememberLook} from '../../../match-memory'
import {reveal} from '../../../reveals'
import {ruleFor} from '../../../military'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {movable} from '../../mountain'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {blackStrike} from '../west/campaign'
import {changeOne} from './contests'
import {canDiscard,cardKind,chooseMany,event,mark,ownPhase,precede,randomFrom,selectCards,spend,typeOf,used,viewHand} from './common'

const handOwners=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length)
function intercept(g:Game,t:Task){
  const {seat,to,from,playId}=t,p=g.players[seat]
  if(!p.alive||!g.players[to].alive||g.turn.eastCourtGuard?.[seat]||g.turn.eastChanges?.[playId]?.[to])return
  const discardable=g.players[from].hand.length>0
  const next={...t,k:'eastGuardWall'}
  const options=[opt('draw','摸一张',next)]
  if(discardable){
    options.push(opt('discard','弃使用者一张手牌',{...next,discard:true}))
    if(!p.flags.eastGuardChanged&&seat!==to&&!t.targets.includes(seat))
      options.push(opt('both','背水 · 兼选两项，代为承担',{...next,both:true,discard:true}))
  }
  ask(g,seat,'镇庭 · '+g.players[to].name+'成为了目标',[...options,opt('pass','放弃')],{skill:'镇庭',selectedSeats:[to]})
}
function takeFromHand(g:Game,seat:number,to:number,name:string,ids:number[]){
  const pool=ids.filter(i=>g.players[to].hand.includes(i))
  if(!pool.length||!g.players[seat].alive)return
  rememberLook(g,seat,pool,name+' · '+g.players[to].name)
  ask(g,seat,name+' · 选择获得的一张手牌',pool.map(i=>opt('card:'+i,label(g,i),{k:'moveHand',to:seat,card:i})),
    {skill:name,revealed:pool})
  g.decision!.privateToActor=true
}
function turnEnd(g:Game,t:Task){
  if(t.eastAlliesEnd)return false
  const steps:Task[]=[]
  for(const seat of targetsOf(g,t.seat)){
    if(owns(g,seat,430,'俭衣')&&g.turn.eastCoats?.length)steps.push({k:'eastCoats',seat})
    if(owns(g,seat,433,'窃听')&&!g.turn.eastHurtOther)steps.push({k:'eastListen',seat,to:t.seat})
  }
  return precede(g,t,'eastAlliesEnd',steps)
}
function endAllies(g:Game,t:Task){
  if(t.eastAlliesFinish||!g.players[t.seat].alive)return false
  const steps:Task[]=[]
  for(const seat of order(g,t.seat)){
    if(seat===t.seat&&owns(g,seat,432,'秉壹')&&g.players[seat].hand.length)
      steps.push({k:'eastUniform',seat})
    if(g.turn.eastYanpuPlans?.[seat]===t.seat)steps.push({k:'eastYanpuPlanChoice',seat,to:t.seat})
  }
  return precede(g,t,'eastAlliesFinish',steps)
}
function postpone(g:Game,t:Task){
  if(t.eastPostponed||g.turn.skipDraw||!g.players[t.seat].alive)return false
  const steps=targetsOf(g,t.seat)
    .filter(i=>owns(g,i,431,'缓图')&&g.players[i].flags.eastYanpuPlanRound!==g.round&&inAttackRange(g,i,t.seat)&&cardsOf(g,i).length)
    .map(seat=>({k:'eastYanpuPlan',seat,to:t.seat}))
  return precede(g,t,'eastPostponed',steps)
}
function listen(g:Game,seat:number,to:number){
  const p=g.players[to],options=[opt('draw','摸一张',event(seat,'窃听'),{k:'draw',seat,n:1})]
  if(p.alive&&p.hand.length)options.push(opt('look','观看至多两张手牌并获得一张',event(seat,'窃听',to),{k:'eastListenPick',seat,to}))
  if(p.alive)for(const card of p.equip)if(movable(g,to,card).includes(seat))
    options.push(opt('card:'+card,'移入装备区 · '+label(g,card),{k:'westListenGear',seat,to,card}))
  ask(g,seat,'窃听 · 选择一项',[...options,opt('pass','放弃')],{skill:'窃听'})
}
export const alliesRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,429,'尽瘁')&&!p.flags.eastExhaust)
      out.push(opt('skill:尽瘁','尽瘁 · 与一人交换座次',{k:'eastExhaust',seat}))
    if(owns(g,seat,430,'尚义')&&!used(g,'尚义')&&canDiscard(g,seat).length&&handOwners(g,seat).length)
      out.push(opt('skill:尚义','尚义 · 弃一张牌并互看手牌',{k:'eastNoble',seat}))
    if(owns(g,seat,432,'慎行')&&(g.turn.eastCare??0)<p.hp&&canDiscard(g,seat).length>=2)
      out.push(opt('skill:慎行','慎行 · 弃两张牌后按颜色摸牌',{k:'eastCare',seat}))
    if(owns(g,seat,433,'献州')&&!p.flags.westProvince&&p.equip.length)
      out.push(opt('skill:献州','献州 · 交出全部装备',{k:'westProvince',seat}))
  },
  endPlay(g,_,steps){if(g.turn.eastCare)steps.push({k:'eastCareEnd'})},
  discarded(g,_,id){if(typeOf(g,id)==='防具')(g.turn.eastCoats??=[]).push(id)},
  event(g,e){
    if(e.type==='damage'&&e.from===g.active&&e.to!==e.from)g.turn.eastHurtOther=true
    if(e.type!=='heal'||e.to==null||g.players[e.to].hp<1||g.players[e.to].hp>(e.amount??0))return
    const steps=order(g,g.active).filter(i=>owns(g,i,431,'避祸')&&!g.players[i].flags.eastYanpuShelter)
      .map(seat=>({k:'eastYanpuShelter',seat,to:e.to}))
    push(g,...steps)
  },
  distance(g,from,to){
    const f=g.players[to].flags
    return from!==to&&f.eastYanpuShelterRound===g.round?f.eastYanpuShelterBonus:0
  },
  use(g,c,before){
    if(c.respondOnly||c.playId==null||c.name!=='杀'&&ruleFor(c.name)?.type!=='延时')return
    for(const seat of order(g,g.active)){
      if(seat===c.from||!owns(g,seat,429,'镇庭')||g.turn.eastCourtGuard?.[seat])continue
      for(const to of c.targets)if(seat===to||inAttackRange(g,seat,to))
        before.push({k:'eastWatch',seat,to,from:c.from,playId:c.playId,targets:c.targets})
    }
  },
  changeTargets(g,t,current){
    const {from,name,costs}=t
    if(t.eastSlander||!ownPhase(g,from)||!owns(g,from,434,'谮毁')||used(g,'谮毁')||
      current.length!==1||!blackStrike(g,from,name,costs))return false
    const others=targets(g,from,name,costs).filter(i=>i!==from&&i!==current[0])
    if(!others.length)return false
    const next={...t,eastSlander:true}
    ask(g,from,'谮毁 · 选另一名合法目标',[
      ...others.map(to=>opt('target:'+to,g.players[to].name,{k:'eastSlander',seat:from,to,next,current})),
      opt('pass','放弃',next),
    ],{skill:'谮毁',selectedSeats:current})
    return true
  },
  defend(g,t){
    const {from,to}=t
    if(t.eastPride||from==null||g.players[from].gender!=='男'||!owns(g,to,434,'骄矜'))return false
    const costs=canDiscard(g,to).filter(i=>cardKind(g,i)==='装备')
    if(!costs.length)return false
    ask(g,to,'骄矜 · 弃置一张装备牌防止伤害',[
      ...costs.map(card=>opt('card:'+card,label(g,card),{k:'eastPride',seat:to,card,next:t})),
      opt('pass','不发动',{...t,eastPride:true}),
    ],{skill:'骄矜'})
    return true
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.eastGuardCount||f.eastGuardChanged)add({id:'eastGuardCount',label:'镇庭',value:f.eastGuardCount??0,detail:f.eastGuardChanged?'已失去背水选项。':'本局发动次数，影响尽瘁。'})
    if(f.eastYanpuShelterRound===g.round)add({id:'eastYanpuShelterBonus',label:'避祸',value:'+'+f.eastYanpuShelterBonus,detail:'本轮其他角色计算到你的距离增加。'})
    if(g.turn.eastYanpuPlans?.[seat]!=null)add({id:'eastYanpuPlans',label:'缓图',value:g.players[g.turn.eastYanpuPlans[seat]].name,detail:'结束阶段提供后续支援。'})
  },
  handle(g,t){
    const {seat,to,card,next}=t,p=g.players[seat]
    switch(t.k){
      case 'nextTurn':return turnEnd(g,t)
      case 'drawPhase':return postpone(g,t)
      case 'endPhase':return endAllies(g,t)
      case 'eastWatch':intercept(g,t);break
      case 'eastGuardWall':{
        mark(g,seat,'镇庭',to)
        ;(g.turn.eastCourtGuard??={})[seat]=true
        p.flags.eastGuardCount=(p.flags.eastGuardCount??0)+1
        if(t.both)changeOne(g,t.playId,to,'镇庭',seat)
        if(!t.discard||t.both)push(g,{k:'draw',seat,n:1})
        if(t.discard){
          const id=randomFrom(g,g.players[t.from].hand)
          if(id!=null)discard(g,id)
        }
        break
      }
      case 'eastExhaust':
        chooseSeat(g,seat,'尽瘁','交换座位并结算体力',targetsOf(g,seat),{k:'eastExhausted',seat})
        break
      case 'eastExhausted':{
        if(!swapSeats(g,seat,to))break
        p.flags.eastExhaust=true
        mark(g,seat,'尽瘁',to)
        const lost=p.hp-(p.flags.eastGuardCount??0)
        if(lost>0)push(g,{k:'loseHp',to:seat,n:lost,name:'尽瘁'})
        else{
          p.maxHp++
          p.flags.eastGuardChanged=true
        }
        break
      }
      case 'eastCoats':{
        const ids=[...new Set<number>(g.turn.eastCoats)].filter(i=>g.discard.includes(i))
        chooseCard(g,seat,'俭衣','获得一张弃置的防具',ids,{k:'eastCoatsTake',seat},false)
        break
      }
      case 'eastCoatsTake':
        mark(g,seat,'俭衣')
        moveToHand(g,seat,card)
        break
      case 'eastNoble':
        chooseCard(g,seat,'尚义','弃一张牌',canDiscard(g,seat),{k:'eastNobleWho',seat})
        break
      case 'eastNobleWho':
        chooseSeat(g,seat,'尚义','选择有手牌的角色',handOwners(g,seat),{k:'eastNobleCost',seat,card})
        break
      case 'eastNobleCost':
        mark(g,seat,'尚义',to)
        spend(g,'尚义')
        push(g,{k:'eastNobleShow',seat,to})
        discard(g,card)
        break
      case 'eastNobleShow':
        if(p.alive&&g.players[to].alive){
          rememberLook(g,to,p.hand,'尚义 · '+p.name)
          viewHand(g,to,seat,'尚义',{k:'eastNobleView',seat,to})
        }
        break
      case 'eastNobleView':takeFromHand(g,seat,to,'尚义',g.players[to].hand);break
case 'eastYanpuPlan':
        if(!g.turn.skipDraw)chooseCard(g,seat,'缓图','交给'+g.players[to].name+'一张牌，令其跳过摸牌',cardsOf(g,seat),{k:'eastYanpuPlanBegin',seat,to})
        break
      case 'eastYanpuPlanBegin':
        mark(g,seat,'缓图',to)
        p.flags.eastYanpuPlanRound=g.round
        ;(g.turn.eastYanpuPlans??={})[seat]=to
        g.turn.skipDraw=true
        moveToHand(g,to,card)
        break
      case 'eastYanpuPlanChoice':
        delete g.turn.eastYanpuPlans[seat]
        if(p.alive&&g.players[to].alive)ask(g,seat,'缓图 · 完成支援',[
          opt('heal','令其回复一点并摸两张',{k:'heal',to,from:seat,n:1},{k:'draw',seat:to,n:2}),
          opt('give','摸三张，交给其两张手牌',{k:'draw',seat,n:3},{k:'eastYanpuPlanGive',seat,to}),
        ],{skill:'缓图'})
        break
      case 'eastYanpuPlanGive':
        selectCards(g,seat,'缓图',p.hand.slice(),Math.min(2,p.hand.length),{k:'eastYanpuPlanFinish',seat,to},[],false)
        break
      case 'eastYanpuPlanFinish':
        for(const id of t.picks)moveToHand(g,to,id)
        break
      case 'eastYanpuShelter':
        if(!p.flags.eastYanpuShelter&&g.players[to].alive)offer(g,seat,'避祸',[{k:'eastYanpuShelterGive',seat,to}])
        break
      case 'eastYanpuShelterGive':
        p.flags.eastYanpuShelter=true
        g.players[to].flags.eastYanpuShelterRound=g.round
        g.players[to].flags.eastYanpuShelterBonus=order(g,to).length
        draw(g,to,3)
        break
      case 'eastCareEnd':delete g.turn.eastCare;break
      case 'eastCare':
        selectCards(g,seat,'慎行',canDiscard(g,seat),2,{k:'eastCareDiscard',seat})
        break
      case 'eastCareDiscard':{
        const [a,b]=t.picks
        mark(g,seat,'慎行')
        g.turn.eastCare=(g.turn.eastCare??0)+1
        push(g,{k:'draw',seat,n:red(g,a,seat)===red(g,b,seat)?1:2})
        discard(g,a);discard(g,b)
        break
      }
      case 'eastUniform':offer(g,seat,'秉壹',[{k:'eastUniformShow',seat}]);break
      case 'eastUniformShow':{
        if(!p.hand.length)break
        reveal(g,'show','秉壹',p.hand.slice(),{seat})
        const first=p.hand[0]
        if(p.hand.every(i=>red(g,i,seat)===red(g,first,seat))||p.hand.every(i=>cardKind(g,i)===cardKind(g,first)))
          chooseMany(g,seat,'秉壹',order(g,seat),1,p.hand.length,{k:'eastUniformDraw',seat})
        break
      }
      case 'eastUniformDraw':
        push(g,...order(g,seat).filter(i=>t.seats.includes(i)).map(seat=>({k:'draw',seat,n:1})))
        break
      case 'eastListen':listen(g,seat,to);break
      case 'eastListenPick':{
        const pool=[...g.players[to].hand],ids:number[]=[]
        while(pool.length&&ids.length<2){
          const id=randomFrom(g,pool)!
          ids.push(id);pool.splice(pool.indexOf(id),1)
        }
        takeFromHand(g,seat,to,'窃听',ids)
        break
      }
      case 'eastSlander':{
        const extra=order(g,g.active).filter(i=>t.current.includes(i)||i===to)
        const options=[opt('join','一同成为目标',{k:'eastSlanderAdd',seat,to,next:{...next,frontierTargets:extra}})]
        if(cardsOf(g,to).length)options.push(opt('take','获得一张牌，由其代为使用',{k:'eastSlanderPick',seat,to,next}))
        ask(g,seat,'谮毁 · 选择效果',options,{skill:'谮毁'})
        break
      }
      case 'eastSlanderPick':
        chooseZone(g,seat,to,'谮毁',{k:'eastSlanderAdd',seat,next:{...next,from:to}},'he')
        break
      case 'eastSlanderAdd':
        mark(g,seat,'谮毁',to)
        spend(g,'谮毁')
        push(g,next)
        if(card!=null)moveToHand(g,seat,card)
        break
      case 'eastPride':
        mark(g,seat,'骄矜')
        targetResult(g,next.playId,next.targetKey,'prevented','骄矜防止伤害',seat)
        discard(g,card)
        break
      default:return false
    }
    return true
  },
}
