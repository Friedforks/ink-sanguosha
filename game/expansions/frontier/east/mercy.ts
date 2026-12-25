import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,moveToHand,opt,order,push,remove,takeTop} from '../../../shared'
import {acquiredGear,playable} from '../../../cards'
import {ruleFor} from '../../../military'
import {reveal} from '../../../reveals'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {disabled} from '../../thunder'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {cardKind,isSlash,mark,precede,randomFrom,selectCards,spend,typeOf,used,usedKind} from './common'

// A public table zone, not the anchoring player's hand. Persists even if seat 0 dies.
// The published guide specifies six slots: /pc/guide-info-162.html.
export const mercyCards=(g:Game):number[]=>g.players[0].flags.eastMercy??[]
export function storeMercy(g:Game,ids:number[]){
  if(!ids.length)return
  const zone:number[]=g.players[0].flags.eastMercy??=[]
  for(const id of ids){
    if(zone.includes(id))continue
    if(remove(g,id)!==false)zone.push(id)
  }
  reveal(g,'show','仁区',ids,{note:'仁区共 '+Math.min(6,zone.length)+' 张'})
  while(zone.length>6)discard(g,zone.shift()!,'move')
}
export function takeMercy(g:Game,ids:number[],seat?:number){
  const zone=mercyCards(g),taken=[...new Set(ids.filter(i=>zone.includes(i)))]
  if(!taken.length)return
  for(const id of taken){
    zone.splice(zone.indexOf(id),1)
    if(seat!=null)moveToHand(g,seat,id)
    else discard(g,id,'move')
  }
  for(const i of order(g,g.active))if(owns(g,i,417,'济世')){
    mark(g,i,'济世')
    draw(g,i,1)
  }
}
const engine=(g:Game,seat:number)=>g.players[seat].equip.some(i=>g.cards[i].name==='霹雳车')
function arm(g:Game,seat:number,card:number){
  if(!g.players[seat].alive||disabled(g,seat,'武器'))return
  moveToHand(g,seat,card)
  const use=acquiredGear(g,seat,card)
  if(use)push(g,use)
}
function acquireEngine(g:Game,seat:number){
  if(disabled(g,seat,'武器'))return
  let id=g.cards.findIndex(c=>c.name==='霹雳车')
  if(id===-1){
    id=g.cards.length
    g.cards.push({id,rank:9,suit:'方块',name:'霹雳车'})
  }else if(!g.pile.includes(id)&&!g.discard.includes(id))return
  mark(g,seat,'破橹')
  arm(g,seat,id)
}
function prep(g:Game,t:Task){
  if(t.eastMercy||!g.players[t.seat].alive)return false
  const {seat}=t,jobs:Task[]=[]
  if(owns(g,seat,306,'破橹'))jobs.push({k:'eastSiege',seat})
  for(const i of targetsOf(g,seat))if(owns(g,i,417,'疗疫'))jobs.push({k:'eastPest',seat:i,to:seat})
  return precede(g,t,'eastMercy',jobs)
}
function drawGate(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(t.eastSong||!p.alive||g.turn.skipDraw||!mercyCards(g).length)return false
  const singer=targetsOf(g,seat).find(i=>g.players[i].hp<p.hp&&g.players[i].hp>0&&owns(g,i,418,'颂蜀'))
  if(singer==null)return false
  const n=Math.min(5,g.players[singer].hp,mercyCards(g).length)
  ask(g,singer,'颂蜀 · 让'+p.name+'改取 '+n+' 张仁牌，本回合只能对自己用牌？',[
    opt('invoke','发动颂蜀',{k:'eastSong',seat:singer,to:seat,n}),opt('pass','正常摸牌',{...t,eastSong:true}),
  ],{skill:'颂蜀'})
  return true
}
function afterHit(g:Game,t:Task){
  if(t.eastEngine)return false
  const {from,to}=t,jobs:Task[]=[]
  if(owns(g,to,306,'筹略')&&t.name&&['基本','锦囊'].includes(ruleFor(t.name)?.type)){
    g.players[to].flags.eastLastHit={name:isSlash(t.name)?'杀':t.name,nature:t.nature}
  }
  if(owns(g,to,306,'破橹')&&!engine(g,to))
    for(let i=0;i<t.n;i++)jobs.push({k:'eastSiegeLoss',seat:to})
  if(from!=null&&from!==to&&g.players[from]?.alive&&engine(g,from)&&g.players[to].alive&&g.players[to].equip.length)
    jobs.push({k:'eastSiegeBreak',seat:from,to})
  return precede(g,t,'eastEngine',jobs)
}

export const mercyRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,417,'病论')&&!used(g,'病论')&&mercyCards(g).length)
      out.push(opt('skill:病论','病论 · 弃一张仁牌，令一人选摸牌或回合末回血',{k:'eastPrescription',seat}))
  },
  use(g,c,_before,after){
    if(c.respondOnly)return
    if(c.from===g.active&&owns(g,c.from,412,'渊清'))(g.turn.eastPure??={})[usedKind(c.name)]=true
    if(c.ids.length&&owns(g,c.from,417,'济世'))
      after.push({k:'eastSaveCards',seat:c.from,ids:c.ids,id:c.playId})
  },
  event(g,e){
    if(e.type==='damage'&&e.playId!=null&&e.from!=null&&owns(g,e.from,417,'济世'))
      (g.turn.eastMercyHarm??={})[e.playId]=true
    if(e.type==='heal')for(const seat of order(g,g.active))if(owns(g,seat,418,'戈帛'))push(g,{k:'eastSilk',seat})
  },
  endPlay(g,seat,jobs){
    if(owns(g,seat,412,'渊清'))jobs.push({k:'eastPure',seat})
  },
  prohibit:(g,from,to)=>g.active===from&&from!==to&&!!g.turn.eastSong,
  status(g,seat,_,add){
    if(mercyCards(g).length&&[412,417,418,568].some(id=>g.players[seat].heroId==='mobile:identity:'+id))
      add({id:'eastMercy',label:'仁',value:mercyCards(g).length,detail:'公共仁区 · '+mercyCards(g).map(id=>label(g,id)).join('，')})
    if(g.players[seat].flags.eastRx)add({id:'eastRx',label:'病论',value:g.players[seat].flags.eastRx,detail:'回合结束后回复相应点数。'})
    if(seat===g.active&&g.turn.eastSong)add({id:'eastSong',label:'颂蜀',detail:'本回合用牌不能选择其他人。',tone:'negative'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':return prep(g,t)
      case 'drawPhase':return drawGate(g,t)
      case 'afterDamage':return afterHit(g,t)
      case 'play':{
        const hit=p.flags.eastLastHit
        if(!owns(g,seat,306,'筹略')||used(g,'筹略时机'))return false
        spend(g,'筹略时机')
        if(!hit||!playable(g,seat,hit.name,[]))return false
        return precede(g,t,'eastSiege',[{k:'eastStrategyRequest',seat,hit}])
      }
      case 'dying':{
        if(t.eastRescueAll||g.players[to].hp>0||!g.players[to].alive||mercyCards(g).length<4)return false
        const healer=order(g,g.active).find(i=>owns(g,i,412,'疏陈'))
        return healer!=null&&precede(g,t,'eastRescueAll',[{k:'eastRescueAll',seat:healer,to}])
      }
      case 'nextTurn':{
        if(!p.alive||!p.flags.eastRx)return false
        const n=p.flags.eastRx
        delete p.flags.eastRx
        return precede(g,t,'eastRx',[{k:'heal',from:seat,to:seat,n}])
      }
      case 'eastSiege':acquireEngine(g,seat);break
      case 'eastSiegeLoss':
        if(p.alive&&!engine(g,seat)){
          mark(g,seat,'破橹')
          push(g,{k:'draw',seat,n:1},{k:'eastSiegeArm',seat})
        }
        break
      case 'eastSiegeArm':{
        const id=randomFrom(g,g.pile.filter(i=>typeOf(g,i)==='武器'))
        if(id!=null)arm(g,seat,id)
        break
      }
      case 'eastSiegeBreak':
        if(p.alive&&engine(g,seat)&&g.players[to].equip.length)
          ask(g,seat,'霹雳车 · 弃置'+g.players[to].name+'的全部装备？',[
            opt('invoke','弃置全部装备',{k:'cardEquipment',from:seat,to,name:'霹雳车'},{k:'discard',cards:g.players[to].equip.slice()}),
            opt('pass','保留'),
          ],{skill:'霹雳车'})
        break
      case 'eastStrategyRequest':
        chooseSeat(g,seat,'筹略','请一人赠牌，视为使用'+t.hit.name,targetsOf(g,seat).filter(i=>cardsOf(g,i).length),{...t,k:'eastStrategyAnswer'})
        break
      case 'eastStrategyAnswer':
        chooseCard(g,to,'筹略','可交给'+p.name+'一张牌',cardsOf(g,to),{...t,k:'eastStrategyCommit'})
        break
      case 'eastStrategyCommit':
        mark(g,seat,'筹略',to)
        push(g,{k:'cardSelect',from:seat,costs:[],chosen:[],name:t.hit.name,nature:t.hit.nature,conversion:'筹略'})
        moveToHand(g,seat,card)
        break
      case 'eastPure':{
        const ids:number[]=[]
        for(const k of Object.keys(g.turn.eastPure??{})){
          const id=randomFrom(g,g.discard.filter(i=>cardKind(g,i)===k))
          if(id!=null)ids.push(id)
        }
        if(ids.length){mark(g,seat,'渊清');storeMercy(g,ids)}
        break
      }
      case 'eastRescueAll':
        if(p.alive&&mercyCards(g).length>=4){
          mark(g,seat,'疏陈',to)
          takeMercy(g,mercyCards(g),seat)
          push(g,{k:'heal',from:seat,to,n:1})
        }
        break
      case 'eastSilk':{
        if(!p.alive)break
        const id=takeTop(g)
        if(id!=null){mark(g,seat,'戈帛');storeMercy(g,[id])}
        break
      }
      case 'eastSong':
        mark(g,seat,'颂蜀',to)
        g.turn.mobileOnlySelf=true
        g.turn.eastSong=true
        selectCards(g,seat,'颂蜀',mercyCards(g),t.n,{k:'eastMercyTake',to},[],false)
        break
      case 'eastSaveCards':{
        if(!p.alive||t.id!=null&&g.turn.eastMercyHarm?.[t.id])break
        const ids=[...new Set<number>(t.ids)].filter(i=>g.discard.includes(i))
        if(ids.length){mark(g,seat,'济世');storeMercy(g,ids)}
        break
      }
      case 'eastPest':{
        const v=g.players[to],n=Math.min(4,Math.abs(v.hand.length-v.hp)),give=v.hand.length<v.hp
        if(!n||!v.alive||!p.alive||give&&mercyCards(g).length<n)break
        offer(g,seat,'疗疫',[{k:'eastPestResolve',seat,to,n,give}])
        break
      }
      case 'eastPestResolve':
        if(t.give)selectCards(g,seat,'疗疫',mercyCards(g),t.n,{k:'eastMercyTake',to},[],false)
        else selectCards(g,to,'疗疫',cardsOf(g,to),t.n,{k:'eastMercyPlace'},[],false)
        break
      case 'eastMercyPlace':storeMercy(g,t.picks);break
      case 'eastMercyTake':takeMercy(g,t.picks,to);break
      case 'eastPrescription':
        chooseCard(g,seat,'病论','弃置一张公共仁牌',mercyCards(g),{k:'eastPrescriptionWho',seat})
        break
      case 'eastPrescriptionWho':
        chooseSeat(g,seat,'病论','指定一人',order(g,seat),{k:'eastPrescriptionGive',seat,card})
        break
      case 'eastPrescriptionGive':
        if(!mercyCards(g).includes(card))break
        mark(g,seat,'病论',to)
        spend(g,'病论')
        takeMercy(g,[card])
        ask(g,to,'病论 · 选择收益',[
          opt('draw','立即摸一张',{k:'draw',seat:to,n:1}),
          opt('heal','自己回合结束后回复一点',{k:'eastRx',seat:to}),
        ],{skill:'病论'})
        break
      case 'eastRx':p.flags.eastRx=(p.flags.eastRx??0)+1;break
      default:return false
    }
    return true
  },
}
