import type {Game,Option,Task} from '../../../types'
import {ask,discard,log,moveToHand,opt,order,push,red} from '../../../shared'
import {canSlash,cardOptions,targets} from '../../../cards'
import {slashNature} from '../../../military-deck'
import {chooseCard,chooseSeat,cardsOf,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {jileiLocked} from '../../mobile-council'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {areas,isSlash,mark,precede,randomFrom,spend,used,viewHand} from './common'

const lots=['上上','上','中','下','下下']
const lotNotes=['防止受到的伤害。','每次至多受一点伤害，受伤后摸一张。','伤害改为火焰伤害且至多一点。','受到伤害加一。','受到伤害加一且不能使用桃和酒。']
function clearLots(g:Game,source:number){
  for(const p of g.players)if(p.flags.eastLot?.source===source)delete p.flags.eastLot
}
function drawLots(g:Game,seat:number){
  const options=lots.map((name,extra)=>opt('lot:'+extra,'暗中加一枚'+name+'签',{k:'eastLot',seat,extra}))
  ask(g,seat,'天算 · 是否增加一枚签？仅你能看到此操作',[
    opt('fair','直接抽取',{k:'eastLot',seat}),...options,opt('pass','取消'),
  ],{skill:'天算'})
  g.decision!.privateToActor=true
}
function giveLot(g:Game,t:Task){
  const {seat,to,lot}=t
  g.players[to].flags.eastLot={source:seat,lot}
  mark(g,seat,'天算',to)
  log(g,g.players[to].name+' 获得'+lots[lot]+'签，'+lotNotes[lot])
  if(lot===0){
    const ids=areas(g,to)
    if(!ids.length)return
    chooseCard(g,seat,'天算','上上签 · 查看手牌并获得区域内一张牌',ids,{k:'eastLotTake',seat,to},false)
    g.decision!.privateToActor=true
    g.decision!.skillContext!.revealed=g.players[to].hand.slice()
  }else if(lot===1){
    if(to===seat)chooseCard(g,seat,'天算','获得自己的一张牌',cardsOf(g,to),{k:'eastLotTake',seat,to},false)
    else chooseZone(g,seat,to,'天算',{k:'eastLotTake',seat},'he')
  }
}

/** Ask the normal card generator for legal hand conversions with only distance and quota waived. */
function followups(g:Game,seat:number,to:number):Option[]{
  if(!g.players[seat].alive||!g.players[to].alive||seat===to)return []
  const preview={...g,turn:{...g.turn,slashes:0,eastFollowPreview:seat}}
  return cardOptions(preview,seat).flatMap(o=>{
    const c=o.next[0]
    if(c?.k!=='cardSelect'||!c.costs.length||!c.costs.every((id:number)=>g.players[seat].hand.includes(id)))return []
    const name=isSlash(c.name)?'杀':c.name
    if(!['杀','决斗'].includes(name)||!targets(preview,seat,name,c.costs).includes(to))return []
    return [opt(o.id,o.label,{k:'eastFollowUse',seat,to,costs:c.costs,name,nature:c.nature??slashNature(c.name),conversion:c.conversion})]
  })
}
function followUse(g:Game,t:Task){
  const {seat,to,costs,name,nature,conversion}=t
  if(!g.players[to].alive||!g.players[seat].alive||!costs.every((id:number)=>g.players[seat].hand.includes(id)))return
  const support=t.k==='eastFollowUse'
  if(support)mark(g,seat,'合击',to)
  const printed=support&&!conversion,previous=g.turn.eastForced
  g.turn.eastForced={from:seat,to,card:costs[0],support,printed}
  push(g,{k:'cardCommit',from:seat,name,nature,costs,chosen:[to],conversion},{k:'eastForcedFinish',card:costs[0],previous})
}
function forceSlashes(g:Game,t:Task){
  const {seat,to,ids}=t
  const id=ids[0]
  if(id===undefined||!g.players[seat].alive||!g.players[to].alive)return
  push(g,{...t,ids:ids.slice(1)})
  if(!g.players[to].hand.includes(id)||!canSlash(g,to,seat,[id],true)||jileiLocked(g,to,id)||g.turn.btOath?.[to]!==undefined)return
  followUse(g,{k:'eastReprisalUse',seat:to,to:seat,costs:[id],name:'杀',nature:slashNature(g.cards[id].name)})
}
function honorSteps(g:Game,t:Task,n:number){
  const jobs:Task[]=[]
  for(const seat of order(g,g.active)){
    const partner=g.players[seat].flags.eastHonor
    if(partner==null||!g.players[partner]?.alive||!owns(g,seat,407,'殉义'))continue
    for(const [a,b] of [[seat,partner],[partner,seat]]){
      if(t.from===a&&t.to!==b)jobs.push({k:'eastHonorConsequence',seat,to:b,n,gain:true})
      if(t.to===a&&t.from!==b)jobs.push({k:'eastHonorConsequence',seat,to:b,n})
    }
  }
  if(jobs.length)t.eastOaths=jobs
}
export const oathsRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,382,'备诛')&&!used(g,'备诛')&&targetsOf(g,seat).some(i=>g.players[i].hand.length))
      out.push(opt('skill:备诛','备诛 · 查看一名其他角色的手牌',{k:'eastReprisal',seat}))
    if(owns(g,seat,409,'天算')&&g.players[seat].flags.eastLotRound!==g.round)
      out.push(opt('skill:天算','天算 · 抽取命运签',{k:'eastLots',seat}))
  },
  blocked:(g,seat,name)=>g.players[seat].flags.eastLot?.lot===4&&['酒','桃'].includes(name),
  response(g,req,options){
    if(!['桃','酒'].includes(req.name)||g.players[req.seat].flags.eastLot?.lot!==4)return
    for(let i=options.length-1;i>=0;i--){
      if(!options[i].next.some(t=>['militaryNirvana','mobileNiepan'].includes(t.k)))options.splice(i,1)
    }
  },
  freeRange:(g,seat,_to,name)=>g.turn.eastFollowPreview===seat&&name==='杀',
  freeSlash(g,seat,costs){
    const f=g.turn.eastForced
    return f?.from===seat&&costs[0]===f.card
  },
  use(g,c,before,after){
    const f=g.turn.eastForced
    if(f&&f.from===c.from&&f.card===c.ids[0]&&f.playId===undefined){
      f.playId=c.playId
      if(f.printed)before.push({k:'eastRedGift',seat:c.from})
    }
    if(c.targets.length!==1||c.targets[0]===c.from||c.respondOnly)return
    if(c.name==='决斗'||c.name==='杀'&&c.ids.length&&c.ids.every(id=>red(g,id,c.from))){
      for(const seat of order(g,g.active))if(seat!==c.targets[0]&&owns(g,seat,404,'合击'))
        after.push({k:'eastFollow',seat,to:c.targets[0]})
    }
  },
  beforeHp(g,t,n){
    const lot=g.players[t.to].flags.eastLot?.lot
    if(lot===0)return 0
    if(lot===1||lot===2)n=Math.min(1,n)
    if(lot===1)t.eastLotDraw=true
    const f=g.turn.eastForced
    if(f&&!f.support&&f.to===t.to&&f.playId!=null&&f.playId===t.playId)t.eastReprisal=true
    honorSteps(g,t,n)
    return n
  },
  death(g,seat){
    clearLots(g,seat)
    for(const i of order(g,g.active)){
      const f=g.players[i].flags
      if(f.eastHonor===seat){
        delete f.eastHonor
        if(owns(g,i,407,'殉义'))push(g,{k:'eastHonor',seat:i,optional:true})
      }
    }
    delete g.players[seat].flags.eastHonor
    delete g.players[seat].flags.eastLot
  },
  status(g,seat,_,add){
    const lot=g.players[seat].flags.eastLot
    if(lot)add({id:'eastLot',label:'天算',value:lots[lot.lot]+'签',detail:lotNotes[lot.lot]+'持续至'+g.players[lot.source].name+'的下个回合开始。'})
    for(const [source,p] of g.players.entries())if(p.flags.eastHonor===seat)
      add({id:'eastHonor'+source,label:'义',detail:'与'+p.name+'共担殉义。向第三方造成伤害令彼此摸牌，受到其他伤害令彼此弃牌。'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active).reverse())if(owns(g,i,407,'殉义'))push(g,{k:'eastHonor',seat:i,optional:false})
        return false
      case 'startTurn':
        clearLots(g,seat)
        return false
      case 'damage':{
        const lot=g.players[to].flags.eastLot?.lot
        if(lot==null||t.eastModified)return false
        t.eastModified=true
        if(lot===2)t.nature='fire'
        if(lot>=3){
          if(t.windAmount!=null)t.windAmount++
          else t.n=(t.n??1)+1
        }
        return false
      }
      case 'afterDamage':{
        if(t.eastOathDone)return false
        const jobs:Task[]=t.eastOaths??[]
        if(g.players[to].alive&&t.eastLotDraw)jobs.push({k:'draw',seat:to,n:t.n})
        if(g.players[to].alive&&t.eastReprisal)jobs.push({k:'draw',seat:to,n:t.n})
        return precede(g,t,'eastOathDone',jobs)
      }
      case 'eastLots':drawLots(g,seat);break
      case 'eastLot':{
        const bucket=[0,1,2,3,4]
        if(t.extra!==undefined)bucket.push(t.extra)
        const lot=randomFrom(g,bucket)!
        p.flags.eastLotRound=g.round
        chooseSeat(g,seat,'天算',lots[lot]+'签 · '+lotNotes[lot],order(g,seat),{k:'eastLotGive',seat,lot},false)
        break
      }
      case 'eastLotGive':giveLot(g,t);break
      case 'eastLotTake':
        if(p.alive&&areas(g,to).includes(card))moveToHand(g,seat,card)
        break
      case 'eastHonor':
        if(p.alive)chooseSeat(g,seat,'殉义','选择结义的另一人',targetsOf(g,seat),{k:'eastHonorPair',seat},t.optional)
        break
      case 'eastHonorPair':
        mark(g,seat,'殉义',to)
        p.flags.eastHonor=to
        break
      case 'eastHonorConsequence':
        if(g.players[to].alive){
          mark(g,seat,'殉义',to,t.n)
          push(g,t.gain?{k:'draw',seat:to,n:t.n}:{k:'packDiscard',seat:to,n:t.n,name:'殉义'})
        }
        break
      case 'eastReprisal':
        chooseSeat(g,seat,'备诛','查看谁的手牌',targetsOf(g,seat).filter(i=>g.players[i].hand.length),{k:'eastReprisalInspect',seat})
        break
      case 'eastReprisalInspect':{
        spend(g,'备诛')
        mark(g,seat,'备诛',to)
        const ids=g.players[to].hand.filter(id=>isSlash(g.cards[id].name))
        viewHand(g,seat,to,'备诛',{k:ids.length?'eastForceSlashes':'eastReprisalDiscard',seat,to,ids})
        break
      }
      case 'eastForceSlashes':forceSlashes(g,t);break
      case 'eastReprisalDiscard':
        chooseCard(g,seat,'备诛','对方没有杀，弃其一张牌',cardsOf(g,to),{k:'eastReprisalGift',seat,to},false)
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastReprisalGift':
        push(g,{k:'eastReprisalOffer',seat,to})
        discard(g,card)
        break
      case 'eastReprisalOffer':
        if(p.alive&&g.players[to].alive&&g.pile.some(i=>isSlash(g.cards[i].name)))
          ask(g,seat,'备诛 · 是否让其获得一张杀？',[opt('give','令其获得杀',{k:'eastGiftSlash',seat,to}),opt('pass','不赠牌')],{skill:'备诛'})
        break
      case 'eastGiftSlash':{
        const id=randomFrom(g,g.pile.filter(i=>isSlash(g.cards[i].name)))
        if(id!==undefined)moveToHand(g,to,id)
        break
      }
      case 'eastFollow':{
        const options=followups(g,seat,to)
        if(options.length)ask(g,seat,'合击 · 追击'+g.players[to].name,[...options,opt('pass','放弃')],{skill:'合击',selectedSeats:[to]})
        break
      }
      case 'eastFollowUse':followUse(g,t);break
      case 'eastRedGift':{
        const redId=randomFrom(g,g.pile.filter(i=>red(g,i)))
        if(redId!==undefined)moveToHand(g,seat,redId)
        break
      }
      case 'eastForcedFinish':
        if(g.turn.eastForced?.card===card){
          if(t.previous)g.turn.eastForced=t.previous
          else delete g.turn.eastForced
        }
        break
      default:return false
    }
    return true
  },
}
