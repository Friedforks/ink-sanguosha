import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, red } from '../../../shared'
import { canSlash, playable } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { others } from '../../picks'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { action, before, event, grant, markRound, oncePerRound, pay, pile, revoke, selectMany, slash, spent, storeCards, usable } from './core'

function snow(g:Game,seat:number,id:number){
  return g.players[seat].flags.westSnow?.includes(id)===true
}
function snowStrike(g:Game,seat:number,costs:number[]){
  return costs.length===1&&snow(g,seat,costs[0])
}
function phaseBoosted(g:Game,seat:number){
  return g.players[seat].flags.westPermanent||g.active===seat&&g.turn.westUpgrade
}
function tigerTargets(g:Game,seat:number){
  return order(g,seat).filter(i=>g.players[i].hp>=g.players[seat].hp)
}
function clean(g:Game,seat:number,opts:Option[]){
  const ids:number[]=g.players[seat].flags.westSnow??[]
  if(!ids.length)return
  for(let i=opts.length-1;i>=0;i--){
    const step=opts[i].next[0]
    if((step?.costs??step?.ids)?.some((id:number)=>ids.includes(id)))opts.splice(i,1)
  }
}
function memory(g:Game,seat:number,index:number){
  const name=g.turn.westMemo?.[index]
  if(!name||!g.players[seat].alive)return
  g.turn.westImitating=true
  const ids=usable(g,seat,true).filter(id=>playable(g,seat,name,[id]))
  delete g.turn.westImitating
  if(ids.length)chooseCard(g,seat,'默识','将一张手牌当'+name+'使用',ids,{k:'westMemoUse',seat,index,name})
}
function companions(g:Game,seat:number,to:number){
  return others(g,seat).filter(i=>i!==to)
}
function formation(g:Game,seat:number){
  return cardsOf(g,seat).filter(i=>ruleFor(g.cards[i].name)?.type!=='基本')
}
export const gifts:FrontierRules={
  options(g,seat,opts){
    const p=g.players[seat]
    if(owns(g,seat,77,'虎啸')&&!spent(g,'虎啸'))action(opts,seat,'虎啸','火伤或解除距离限制','westTiger')
    if(owns(g,seat,77,'武继')&&!p.flags.westHeir)action(opts,seat,'武继','本阶段升级雪恨','westHeir')
    if(p.flags.westSnow?.length){
      clean(g,seat,opts)
      for(const id of p.hand)if(snow(g,seat,id)&&playable(g,seat,'杀',[id]))
        opts.push(opt('card:'+id,'雪恨 · '+label(g,id)+'作杀',{k:'cardSelect',from:seat,chosen:[],name:'杀',costs:[id],conversion:'雪恨'}))
    }
  },
  response(g,t,opts){
    const seat=t.seat
    if(!g.players[seat].flags.westSnow?.length)return
    clean(g,seat,opts)
    if(t.name==='杀'&&!t.handLocked)for(const id of usable(g,seat,true))
      if(snow(g,seat,id)&&(t.useSlashTo==null||canSlash(g,seat,t.useSlashTo,[id])))
        opts.push(opt('card:'+id,'雪恨 · '+label(g,id)+'作杀',{k:'payResponse',req:t,ids:[id],skill:'雪恨'}))
  },
  blocked(g,seat,name,ids){return ids.some(id=>snow(g,seat,id))&&!(name==='杀'&&ids.length===1)},
  freeUse(g,seat,name,ids){return !!g.turn.westImitating||name==='杀'&&snowStrike(g,seat,ids)},
  freeSlash:snowStrike,
  freeRange(g,from){return from===g.active&&!!g.turn.westRoar},
  loss(g,seat,id){
    const f=g.players[seat].flags
    if(f.westSnow?.includes(id))f.westSnow=f.westSnow.filter((i:number)=>i!==id)
  },
  use(g,c,_before,after){
    if(c.respondOnly)return
    if(g.active===c.from&&g.phase==='出牌阶段'&&owns(g,c.from,74,'默识')&&
      (g.turn.westMemo?.length??0)<2&&['基本','锦囊'].includes(ruleFor(c.name).type)){
      (g.turn.westMemo??=[]).push(c.name==='杀'&&c.nature?(c.nature==='fire'?'火杀':'雷杀'):c.name)
    }
    if(c.name==='杀'&&(c.conversion==='雪恨'||snowStrike(g,c.from,c.ids))){
      if(c.playId!=null)(g.turn.westSnowPlays??={})[c.playId]=c.from
      if(phaseBoosted(g,c.from))after.push({k:'westSnowDraw',seat:c.from})
    }
  },
  event(g,e){
    if(e.type!=='damage'||e.from==null||e.playId==null)return
    if(g.turn.westSnowPlays?.[e.playId]===e.from)delete g.players[e.from].flags.westSnow
  },
  endPlay(g,seat,steps){
    if(g.active===seat&&g.turn.westUpgrade)steps.push({k:'westHeirEnd'})
  },
  handle(g,t){
    const {k,seat,to,from,card,selected,name}=t,p=g.players[seat]
    switch(k){
      case 'dying':{
        if(t.westCrisisAsked||g.players[to].hp>0||!g.players[to].alive)return false
        const steps=order(g,g.active).filter(i=>owns(g,i,74,'陈情')&&!oncePerRound(g,i,'陈情')).map(seat=>({k:'westAppeal',seat,to}))
        return !!steps.length&&before(g,t,'westCrisisAsked',...steps)
      }
      case 'westAppeal':
        if(g.players[to].hp<=0&&p.alive)
          chooseSeat(g,seat,'陈情','令一人摸四弃四，四花色可救援',companions(g,seat,to),{k:'westAppealDraw',seat,victim:to})
        break
      case 'westAppealDraw':
        markRound(g,seat,'陈情');event(g,seat,'陈情',to);draw(g,to,4)
        push(g,{k:'westAppealPay',seat:to,to:t.victim})
        break
      case 'westAppealPay':{
        const ids=usable(g,seat),n=Math.min(ids.length,4)
        selectMany(g,seat,'陈情',ids,n,{k:'westAppealCheck',seat,to},{min:n,mandatory:true,prompt:'选择要弃置的牌'})
        break
      }
      case 'westAppealCheck':
        if(new Set(selected.map((i:number)=>effectiveSuit(g,seat,i))).size===4) {
          push(g,{k:'westAppealSave',seat,to})
        }
        for(const i of selected)discard(g,i)
        break
      case 'westAppealSave':
        if(g.players[to].hp<=0&&g.players[to].alive&&p.alive) {
          event(g,seat,'陈情 · 桃',to)
          push(g,{k:'heal',to,from:seat,n:1})
        }
        break
      case 'endPhase':{
        if(t.westGifts)return false
        const steps:Task[]=[]
        if(owns(g,seat,74,'默识')&&g.turn.westMemo?.length)steps.push({k:'westMemo',seat,index:0})
        if(owns(g,seat,86,'引兵')&&formation(g,seat).length)steps.push({k:'westFormation',seat})
        if(!steps.length)return false
        g.phase='结束阶段'
        return before(g,t,'westGifts',...steps)
      }
      case 'westMemo':
        memory(g,seat,t.index)
        break
      case 'westMemoUse':
        push(g,{k:'cardSelect',from:seat,costs:[card],chosen:[],name,conversion:'默识'},
          ...(t.index===0?[{k:'westMemoSecond',seat,card}]:[]))
        break
      case 'westMemoSecond':
        if(!p.hand.includes(card))memory(g,seat,1)
        break
      case 'afterDamage':{
        if(t.westInjured)return false
        const steps:Task[]=[]
        if(owns(g,to,86,'引兵')&&pile(g,to,'引兵').length&&(slash(name)||name==='决斗'))
          steps.push({k:'westLoseTroops',seat:to})
        for(const i of new Set([from,to]))if(i!=null&&owns(g,i,77,'雪恨')&&!g.turn.westInjured?.[i]){
          (g.turn.westInjured??={})[i]=true;steps.push({k:'westSnow',seat:i})
        }
        return !!steps.length&&before(g,t,'westInjured',...steps)
      }
      case 'westSnow':
        selectMany(g,seat,'雪恨',p.hand.filter(i=>!snow(g,seat,i)),p.maxHp-p.hp,{k:'westSnowShow',seat})
        break
      case 'westSnowShow':
        event(g,seat,'雪恨')
        p.flags.westSnow=[...(p.flags.westSnow??[]),...selected]
        reveal(g,'show','雪恨',selected,{seat,note:'这些手牌只能作为不计次数的杀使用或打出。'})
        break
      case 'westSnowDraw':
        if(p.alive&&draw(g,seat,1).length&&g.turn.westUpgrade){
          g.turn.westHeirCards=(g.turn.westHeirCards??0)+1
          if(g.turn.westHeirCards>=2)p.flags.westPermanent=true
        }
        break
      case 'westHeir':
        p.flags.westHeir=true;g.turn.westUpgrade=true;event(g,seat,'武继')
        break
      case 'westHeirEnd':
        delete g.turn.westUpgrade
        break
      case 'westTiger':{
        const options=[
          opt('fire','造成一点火焰伤害',{k:'westRoarTo',seat}),
          opt('range','本回合无距离限制',{k:'westRoar',seat}),
        ]
        if(usable(g,seat).some(i=>red(g,i,seat)))options.push(opt('both','背水 · 弃红牌同时执行两项',{k:'westTigerPay',seat}))
        ask(g,seat,'虎啸 · 选择效果',[...options,opt('pass','取消')],{skill:'虎啸'})
        break
      }
      case 'westTigerPay':
        chooseCard(g,seat,'虎啸','选择红色牌',usable(g,seat).filter(i=>red(g,i,seat)),{k:'westRoarTo',seat})
        break
      case 'westRoarTo':
        chooseSeat(g,seat,'虎啸','指定体力不低于你的角色',tigerTargets(g,seat),{k:'westRoar',seat,card})
        break
      case 'westRoar':
        pay(g,'虎啸');event(g,seat,'虎啸',to)
        if(to==null||card!=null)g.turn.westRoar=true
        if(to!=null)push(g,{k:'damage',from:seat,to,name:'虎啸',n:1,nature:'fire'})
        if(card!=null)discard(g,card)
        break
      case 'discardPhase':
        if(t.westDance||g.turn.skipDiscard||!owns(g,seat,79,'星舞')||!p.hand.length)return false
        g.phase='弃牌阶段'
        return before(g,t,'westDance',{k:'westDance',seat})
      case 'westDance':
        chooseCard(g,seat,'星舞','将一张手牌置于武将牌上',p.hand,{k:'westDancePlace',seat})
        break
      case 'westDancePlace':{
        event(g,seat,'星舞');storeCards(g,seat,'星舞',[card]);reveal(g,'show','星舞',[card],{seat})
        const dance=pile(g,seat,'星舞')
        if(owns(g,seat,79,'落雁'))grant(g,seat,'天香','流离')
        const suits=[...new Set(dance.map(i=>effectiveSuit(g,seat,i)))]
        if(suits.length>=3)push(g,{k:'westDanceSuit',seat,suits,selected:[]})
        break
      }
      case 'westDanceSuit':{
        if(!t.suits.length){
          for(const i of selected)discard(g,i,'move')
          if(!pile(g,seat,'星舞').length)revoke(g,seat,'天香','流离')
          chooseSeat(g,seat,'星舞','弃置该角色的全部装备并造成伤害',others(g,seat),{k:'westDanceHit',seat},false)
          break
        }
        const ids=pile(g,seat,'星舞').filter(id=>effectiveSuit(g,seat,id)===t.suits[0])
        const next={...t,suits:t.suits.slice(1)}
        if(ids.length===1)push(g,{...next,selected:[...selected,ids[0]]})
        else ask(g,seat,'星舞 · 选择移去的一张'+t.suits[0]+'牌',ids.map(id=>opt('card:'+id,label(g,id),{...next,selected:[...selected,id]})),{skill:'星舞',revealed:ids})
        break
      }
      case 'westDanceHit':
        event(g,seat,'星舞',to)
        push(g,{k:'damage',from:seat,to,name:'星舞',n:g.players[to].gender==='女'?1:2})
        for(const i of [...g.players[to].equip])discard(g,i)
        break
      case 'westFormation':{
        const ids=formation(g,seat)
        selectMany(g,seat,'引兵',ids,ids.length,{k:'westForm',seat})
        break
      }
      case 'westForm':
        event(g,seat,'引兵');storeCards(g,seat,'引兵',selected);reveal(g,'show','引兵',selected,{seat})
        break
      case 'westLoseTroops':{
        const ids=pile(g,seat,'引兵')
        if(ids.length===1)discard(g,ids[0],'move')
        else chooseCard(g,seat,'引兵','移去一张引兵牌',ids,{k:'westTroopDiscard',seat},false)
        break
      }
      case 'westTroopDiscard':
        discard(g,card,'move')
        break
      case 'turnPreparation':
        return owns(g,seat,86,'绝地')&&pile(g,seat,'引兵').length>0&&before(g,t,'westLastStand',{k:'westStand',seat})
      case 'westStand':
        event(g,seat,'绝地')
        ask(g,seat,'绝地 · 移去全部引兵并补牌，或交给另一名角色',[
          opt('self','补手牌至体力上限',{k:'westRetire',seat}),
          ...others(g,seat).filter(i=>g.players[i].hp<=p.hp).map(to=>opt('target:'+to,'交给'+g.players[to].name,{k:'westRetire',seat,to}))
        ],{skill:'绝地'})
        break
      case 'westRetire':{
        const ids=[...pile(g,seat,'引兵')]
        if(to==null){
          for(const i of ids)discard(g,i,'move')
          draw(g,seat,Math.max(0,p.maxHp-p.hand.length))
        }else{
          push(g,{k:'heal',from:seat,to,n:1},{k:'draw',seat:to,n:ids.length})
          for(const i of ids)moveToHand(g,to,i)
        }
        break
      }
      default:return false
    }
    return true
  },
  status(g,seat,privateView,add){
    const p=g.players[seat]
    if(p.flags.westSnow?.length)add({id:'westSnow',label:'雪恨',value:p.flags.westSnow.length,
      detail:privateView?p.flags.westSnow.map((id:number)=>label(g,id)).join('、'):'展示的牌仅可作杀。'})
    if(phaseBoosted(g,seat))add({id:'westHeir',label:'武继',detail:p.flags.westPermanent?'雪恨已永久升级。':'本出牌阶段升级雪恨。'})
    if(g.active===seat&&g.turn.westRoar)add({id:'westRoar',label:'虎啸',detail:'本回合用牌无距离限制。'})
  }
}
