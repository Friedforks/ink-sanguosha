import type {Game,Option,Task} from '../../../types'
import {ask,discard,draw,effectiveSuit,label,moveToHand,opt,order,push,remove} from '../../../shared'
import {acquiredGear,canSlash,playable} from '../../../cards'
import {ruleFor} from '../../../military'
import {slashNature} from '../../../military-deck'
import {targetResult} from '../../../resolution'
import {rememberLook} from '../../../match-memory'
import {revealUse} from '../../../reveals'
import {cardsOf,chooseCard,chooseSeat,offeredCards,targetsOf} from '../../choices'
import {jileiLocked} from '../../mobile-council'
import {wineForbidden} from '../../limit-fame-warriors'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {canDiscard,cardKind,isSlash,mark,precede,randomFrom,selectCards,spend,used} from './common'

const bells=(g:Game,seat:number):number[]=>g.players[seat].flags.eastBells??[]
const printed=(name:string)=>isSlash(name)?'杀':name
const holders=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].flags.eastCanal)
const weapons=(g:Game,seat:number)=>[...g.players[seat].hand,...bells(g,seat)].filter(i=>isSlash(g.cards[i].name)&&!jileiLocked(g,seat,i))
const dingpinCards=(g:Game,seat:number)=>canDiscard(g,seat).filter(id=>!g.turn.eastDingpin?.[cardKind(g,id)])
const dingpinTargets=(g:Game,seat:number)=>order(g,seat).filter(i=>!g.turn.eastDingpinTargets?.includes(i))
function recordClass(g:Game,k:string){
  const map=g.turn.eastDingpin??={}
  map[k]=(map[k]??0)+1
}
function prepareArchive(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],f=p.flags,jobs:Task[]=[]
  if(t.eastArchives||!p.alive)return false
  if(f.eastMemorial?.length&&owns(g,seat,350,'表召'))jobs.push({k:'eastPetition',seat})
  if(f.eastClosed!=null){
    const card=f.eastClosed
    delete f.eastClosed
    if(p.hand.includes(card))jobs.push({k:'discard',card})
  }
  if(owns(g,seat,355,'通渠'))jobs.push({k:'eastCanal',seat})
  if(p.equip.length)for(const i of targetsOf(g,seat)){
    if(owns(g,i,376,'射却')&&weapons(g,i).length)jobs.push({k:'eastShoot',seat:i,to:seat})
  }
  return precede(g,t,'eastArchives',jobs)
}
function defendCanal(g:Game,t:Task,n:number){
  if(t.eastLevee||n<g.players[t.to].hp)return false
  const helpers=order(g,g.active).filter(i=>owns(g,i,355,'挽澜')&&g.players[i].equip.length)
  if(!helpers.length)return false
  push(g,{k:'eastLevee',helpers,next:{...t,eastLevee:true}})
  return true
}
function prepareBell(g:Game,seat:number,picks:number[]){
  const p=g.players[seat],suits=new Set([...picks,...bells(g,seat)].map(i=>g.cards[i].suit))
  const options=p.hand.filter(id=>!suits.has(g.cards[id].suit)).map(id=>
    opt('card:'+id,label(g,id),{k:'eastBell',seat,picks:[...picks,id]}))
  if(!options.length){
    if(picks.length)push(g,{k:'eastBellStore',seat,picks})
    return
  }
  if(picks.length)options.push(opt('done','确定放置',{k:'eastBellStore',seat,picks}))
  options.push(opt('pass','放弃'))
  ask(g,seat,'锦帆 · 选择不同花色的手牌放置为铃',options,{skill:'锦帆',selectedCards:picks})
  g.decision!.privateToActor=true
}
function useBell(g:Game,seat:number,id:number){
  const ids=bells(g,seat),index=ids.indexOf(id)
  if(index<0)return
  ids.splice(index,1)
  mark(g,seat,'锦帆')
  const next=randomFrom(g,g.pile.filter(i=>g.cards[i].suit===g.cards[id].suit))
  if(next!==undefined)moveToHand(g,seat,next)
}
function bellAnswers(g:Game,req:Task,out:Option[]){
  const {seat,name}=req
  if(req.handLocked||!owns(g,seat,376,'锦帆'))return
  for(const id of bells(g,seat)){
    const actual=printed(g.cards[id].name)
    if(actual!==name&&!(name==='桃'&&req.dyingSeat===seat&&actual==='酒'&&!wineForbidden(g,seat)))continue
    if(['桃','酒'].includes(actual)&&g.players[seat].flags.eastLot?.lot===4)continue
    out.push(opt('bell:'+id,'锦帆 · '+label(g,id),{k:'payResponse',req:{...req,name:actual},ids:[id]}))
  }
}
function duoduan(g:Game,t:Task){
  const strike=t.strike,{from,to}=strike
  if(t.eastResolve||g.turn.eastReshape?.[to]||!owns(g,to,362,'度断'))return false
  const choices=cardsOf(g,to).filter(i=>!jileiLocked(g,to,i))
  if(!choices.length)return false
  const next={...t,eastResolve:true}
  const opts=choices.map(card=>opt('card:'+card,label(g,card),{k:'eastReshape',seat:to,from,card,next}))
  ask(g,to,'度断 · 重铸一张牌，由杀的使用者选择效果',[...opts,opt('pass','不发动',next)],{skill:'度断'})
  return true
}
function giveTop(g:Game,seat:number,to:number){
  const card=g.pile.at(-1)
  if(card===undefined||!g.players[to].alive)return
  const name=g.cards[card].name
  const preview={...g,turn:{...g.turn,slashes:0,eastJourney:{from:to,card}}}
  const options:Option[]=[]
  if(playable(preview,to,name,[card]))options.push(opt('use','直接使用，不限距离',{k:'eastJourneyUse',seat,to,card,name}))
  if(canSlash(g,to,seat,[card])||order(g,to).some(i=>canSlash(g,to,i,[card])))
    options.push(opt('slash','当普通杀使用',{k:'eastJourneyUse',seat,to,card,name:'杀',asSlash:true}))
  if(!options.length)options.push(opt('continue','没有合法用途'))
  rememberLook(g,to,[card],'图南')
  ask(g,to,'图南 · 牌堆顶 '+label(g,card),options,{skill:'图南',revealed:[card]})
  g.decision!.privateToActor=true
}
function startCommonLoss(g:Game,t:Task){
  const {seat}=t
  if(!owns(g,seat,362,'共损')||used(g,'共损时机'))return false
  spend(g,'共损时机')
  return precede(g,t,'eastCommonLoss',[{k:'eastCoLoss',seat}])
}
function releaseCommonLoss(g:Game,source:number){
  for(const p of g.players)if(p.flags.eastCommonLoss?.source===source)delete p.flags.eastCommonLoss
}
export const archivesRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,352,'图南')&&!used(g,'图南')&&g.pile.length)
      out.push(opt('skill:图南','图南 · 让他人查看并使用牌堆顶牌',{k:'eastJourney',seat}))
    if(owns(g,seat,376,'锦帆'))for(const id of bells(g,seat)){
      const name=g.cards[id].name
      if(playable(g,seat,name,[id]))out.push(opt('bell:'+id,'锦帆 · '+label(g,id),{k:'cardSelect',from:seat,name,chosen:[],costs:[id]}))
    }
    if(owns(g,seat,406,'定品')&&dingpinCards(g,seat).length&&dingpinTargets(g,seat).length)
      out.push(opt('skill:定品','定品 · 弃牌令一人判定',{k:'eastDingpin',seat}))
  },
  response:bellAnswers,
  defend:defendCanal,
  drawBonus:(g,seat)=>g.players[seat].flags.eastCanal?1:0,
  handLocked(g,seat,id){
    return g.players[seat].flags.eastCommonLoss?.name===printed(g.cards[id].name)
  },
  freeRange(g,seat,_to,_name,costs){
    const route=g.turn.eastJourney
    return route?.from===seat&&!route.asSlash&&costs.length===1&&costs[0]===route.card
  },
  freeSlash:(g,seat,costs)=>g.turn.eastJourney?.from===seat&&g.turn.eastJourney.card===costs[0],
  gain(g,seat){
    if(g.players[seat].flags.eastCanal&&seat===g.active&&g.phase==='摸牌阶段')g.turn.eastCanalDrew=true
  },
  use(g,c){
    if(c.from===g.active&&!c.respondOnly&&owns(g,c.from,406,'定品')){
      const type=ruleFor(c.name)?.type
      recordClass(g,type==='基本'?'基本':['锦囊','延时'].includes(type)?'锦囊':'装备')
    }
    if(bells(g,c.from).length)for(const id of c.ids)useBell(g,c.from,id)
  },
  discarded(g,seat,id){
    if(seat===g.active&&owns(g,seat,406,'定品'))recordClass(g,cardKind(g,id))
  },
  inDiscard(g,_owner,id){
    for(const [seat,p] of g.players.entries()){
      const note=p.flags.eastMemorial?.[0]
      if(note==null||g.cards[id].rank!==g.cards[note].rank||!owns(g,seat,350,'表召'))continue
      delete p.flags.eastMemorial
      mark(g,seat,'表召')
      discard(g,note,'move')
      push(g,{k:'loseHp',to:seat,n:1})
    }
  },
  loss(g,seat,id,zone){
    if(zone!=='hand'||g.players[seat].flags.eastClosed!==id)return
    delete g.players[seat].flags.eastClosed
    if(g.active!==seat&&owns(g,seat,352,'闭境'))g.turn.eastClosedPenalty=(g.turn.eastClosedPenalty??0)+2
  },
  death(g,seat){
    if(owns(g,seat,350,'业仇'))push(g,{k:'eastFeud',seat})
    delete g.players[seat].flags.eastCanal
    releaseCommonLoss(g,seat)
  },
  afterDeath(g,seat){
    const f=g.players[seat].flags
    const held=[...f.eastMemorial??[],...f.eastBells??[]]
    delete f.eastMemorial
    delete f.eastBells
    for(const id of held)discard(g,id,'move')
  },
  status(g,seat,privateView,add){
    const f=g.players[seat].flags
    if(f.eastMemorial?.length)add({id:'eastMemorial',label:'表',detail:privateView?label(g,f.eastMemorial[0]):'表已扣置。牌堆中同点数牌进入弃牌堆时移除。'})
    if(f.eastFeud!=null)add({id:'eastFeud',label:'业仇',tone:'negative',detail:'每回合结束失去一点体力，直到自己的回合开始。'})
    if(f.eastClosed!=null)add({id:'eastClosed',label:'闭境',detail:privateView?label(g,f.eastClosed):'回合外失去该牌将令行动者另弃两张。'})
    if(f.eastCanal)add({id:'eastCanal',label:'渠',detail:'摸牌阶段多摸一张，随后交牌或弃牌。濒死时移除。'})
    if(f.eastCommonLoss)add({id:'eastCommonLoss',label:'共损',value:f.eastCommonLoss.name,tone:'negative',detail:g.players[f.eastCommonLoss.source].name+'的下个回合开始前，该手牌不能使用、打出或弃置。'})
    if(f.eastBells?.length)add({id:'eastBells',label:'铃',value:f.eastBells.length,detail:privateView?bells(g,seat).map(i=>label(g,i)).join('，'):'可视为手牌使用或打出，离开后补同花色牌。'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,355,'通渠'))g.players[i].flags.eastCanal=true
        return false
      case 'startTurn':
        delete p.flags.eastFeud
        releaseCommonLoss(g,seat)
        return false
      case 'turnPreparation':return prepareArchive(g,t)
      case 'play':return startCommonLoss(g,t)
      case 'cardPrepareOne':return duoduan(g,t)
      case 'cardSlashDefend':
        if(!t.eastNullified)return false
        targetResult(g,t.playId,t.targetKey,'prevented','度断令杀无效',to)
        return true
      case 'payResponse':
        if(t.req&&bells(g,t.req.seat).length)for(const id of t.ids??[])useBell(g,t.req.seat,id)
        return false
      case 'drawPhase':
        if(!t.eastCanal&&p.alive&&p.flags.eastCanal&&!g.turn.skipDraw){
          t.eastCanal=true
          delete g.turn.eastCanalDrew
          push(g,{k:'eastCanalSettle',seat})
        }
        return false
      case 'dying':
        if(g.players[to].hp<=0)delete g.players[to].flags.eastCanal
        return false
      case 'discardPhase':{
        if(t.eastArchives||!p.alive)return false
        const jobs:Task[]=[]
        if(g.turn.eastClosedPenalty){
          jobs.push({k:'packDiscard',seat,name:'闭境',n:g.turn.eastClosedPenalty})
          delete g.turn.eastClosedPenalty
        }
        if(owns(g,seat,376,'锦帆')&&p.hand.length)jobs.push({k:'eastBell',seat,picks:[]})
        return precede(g,t,'eastArchives',jobs)
      }
      case 'endPhase':{
        if(t.eastArchives||!p.alive)return false
        const jobs:Task[]=[]
        if(owns(g,seat,350,'表召')&&!p.flags.eastMemorial?.length)jobs.push({k:'eastMemorial',seat})
        if(owns(g,seat,352,'闭境')&&p.hand.length)jobs.push({k:'eastClose',seat})
        return precede(g,t,'eastArchives',jobs)
      }
      case 'nextTurn':
        if(t.eastFeud)return false
        return precede(g,t,'eastFeud',order(g,seat).filter(i=>g.players[i].flags.eastFeud!=null).map(to=>({k:'loseHp',to,n:1})))
      case 'eastMemorial':
        chooseCard(g,seat,'表召','选择一张牌暗置为表',offeredCards(g,seat),{k:'eastMemorialSet',seat})
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastMemorialSet':
        if(!offeredCards(g,seat).includes(card)||remove(g,card)===false)break
        mark(g,seat,'表召')
        p.flags.eastMemorial=[card]
        break
      case 'eastPetition':{
        const id=p.flags.eastMemorial?.[0]
        if(id==null)break
        delete p.flags.eastMemorial
        discard(g,id,'move')
        chooseSeat(g,seat,'表召','选择一人回复一点并摸三张',order(g,seat),{k:'eastPetitionGrant',seat},false)
        break
      }
      case 'eastPetitionGrant':
        mark(g,seat,'表召',to)
        push(g,{k:'heal',from:seat,to,n:1},{k:'draw',seat:to,n:3})
        break
      case 'eastFeud':
        chooseSeat(g,seat,'业仇','选择已损失两点以上体力的角色',targetsOf(g,seat).filter(i=>g.players[i].maxHp-g.players[i].hp>1),{k:'eastFeudBegin',seat})
        break
      case 'eastFeudBegin':
        mark(g,seat,'业仇',to)
        g.players[to].flags.eastFeud=seat
        break
      case 'eastClose':
        chooseCard(g,seat,'闭境','给一张手牌加标记',p.hand,{k:'eastCloseSet',seat})
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastCloseSet':
        mark(g,seat,'闭境')
        p.flags.eastClosed=card
        break
      case 'eastJourney':
        chooseSeat(g,seat,'图南','令谁观看并使用牌堆顶牌',targetsOf(g,seat),{k:'eastJourneyShow',seat})
        break
      case 'eastJourneyShow':
        spend(g,'图南')
        mark(g,seat,'图南',to)
        giveTop(g,seat,to)
        break
      case 'eastJourneyUse':
        if(g.pile.at(-1)!==card)break
        g.turn.eastJourney={from:to,card,asSlash:t.asSlash}
        push(g,{k:'cardSelect',from:to,costs:[card],name:t.name,chosen:[],conversion:t.asSlash?'图南':undefined},{k:'eastJourneyEnd',card})
        break
      case 'eastJourneyEnd':
        delete g.turn.eastJourney
        break
      case 'eastCanal':
        chooseSeat(g,seat,'通渠','失去一点体力，令其获得渠',order(g,seat).filter(i=>!g.players[i].flags.eastCanal),{k:'eastCanalPay',seat})
        break
      case 'eastCanalPay':
        mark(g,seat,'通渠',to)
        push(g,{k:'loseHp',to:seat,n:1},{k:'eastCanalGive',seat,to})
        break
      case 'eastCanalGive':
        if(g.players[to].alive)g.players[to].flags.eastCanal=true
        break
      case 'eastCanalSettle':{
        if(!p.alive||!g.turn.eastCanalDrew||!p.flags.eastCanal)break
        const options=holders(g,seat).map(i=>opt('target:'+i,'交给'+g.players[i].name,{k:'eastCanalPick',seat,to:i}))
        if(canDiscard(g,seat).length)options.push(opt('discard','弃置一张牌',{k:'packDiscard',seat,name:'通渠',n:1}))
        if(options.length&&cardsOf(g,seat).length)ask(g,seat,'通渠 · 交牌或弃置',options,{skill:'通渠'})
        break
      }
      case 'eastCanalPick':
        chooseCard(g,seat,'通渠','交给'+g.players[to].name,cardsOf(g,seat),{k:'eastCanalHand',seat,to},false)
        break
      case 'eastCanalHand':
        if(cardKind(g,card)==='装备')push(g,{k:'eastCanalEquip',to,card})
        moveToHand(g,to,card)
        break
      case 'eastCanalEquip':{
        const use=acquiredGear(g,to,card)
        if(use)push(g,use)
        break
      }
      case 'eastLevee':{
        const [helper,...rest]=t.helpers
        if(helper==null){push(g,t.next);break}
        const pass={...t,helpers:rest},victim=t.next.to
        ask(g,helper,'挽澜 · 弃置全部装备，防止'+g.players[victim].name+'受到致命伤害？',[
          opt('invoke','发动挽澜',{k:'eastLeveeBlock',seat:helper,next:t.next}),opt('pass','放弃',pass),
        ],{skill:'挽澜',selectedSeats:[victim]})
        break
      }
      case 'eastLeveeBlock':
        mark(g,seat,'挽澜',t.next.to)
        targetResult(g,t.next.playId,t.next.targetKey,'prevented','挽澜防止伤害',t.next.to)
        for(const id of p.equip.slice())discard(g,id)
        break
case 'eastReshape':
        ;(g.turn.eastReshape??={})[seat]=true
        mark(g,seat,'度断',t.from)
        push(g,{k:'draw',seat,n:1},{...t,k:'eastReshapeChoice'})
        discard(g,card,'move')
        break
      case 'eastReshapeChoice':{
        const {from,next}=t
        const options=[opt('draw','摸两张，杀无效',{k:'draw',seat:from,n:2},{...next,strike:{...next.strike,eastNullified:true}})]
        if(canDiscard(g,from).length)options.push(opt('cut','弃置一张，此杀不可响应',{k:'packDiscard',seat:from,n:1,name:'度断'},{...next,strike:{...next.strike,unavoidable:true}}))
        ask(g,from,'度断 · 选择杀的结算方式',options,{skill:'度断'})
        break
      }
      case 'eastCoLoss':
        selectCards(g,seat,'共损',canDiscard(g,seat),2,{k:'eastCoLossWho',seat})
        break
      case 'eastCoLossWho':
        chooseSeat(g,seat,'共损','指定另一人',targetsOf(g,seat),{k:'eastCoLossName',seat,picks:t.picks})
        break
      case 'eastCoLossName':{
        const names=[...new Set(g.cards.filter(c=>['基本','锦囊'].includes(ruleFor(c.name)?.type)).map(c=>printed(c.name)))]
        const options=names.map(name=>opt('name:'+name,name,{...t,k:'eastCoLossCommit',name}))
        ask(g,seat,'共损 · 选择禁止的牌名',[...options,opt('pass','取消')],{skill:'共损',selectedCards:t.picks})
        break
      }
      case 'eastCoLossCommit':
        if(!t.picks.every((i:number)=>canDiscard(g,seat).includes(i)))break
        mark(g,seat,'共损',to)
        for(const id of t.picks)discard(g,id)
        for(const i of [seat,to])g.players[i].flags.eastCommonLoss={source:seat,name:t.name}
        break
      case 'eastBell':prepareBell(g,seat,t.picks);break
      case 'eastBellStore':
        if(!t.picks.every((i:number)=>p.hand.includes(i)))break
        mark(g,seat,'锦帆')
        for(const id of t.picks){
          remove(g,id)
          ;(p.flags.eastBells??=[]).push(id)
        }
        break
      case 'eastShoot':{
        if(!p.alive||!g.players[to].alive||!g.players[to].equip.length)break
        const legal=weapons(g,seat).filter(id=>canSlash(g,seat,to,[id],true))
        chooseCard(g,seat,'射却','无视距离和防具对'+g.players[to].name+'用杀',legal,{k:'eastShootUse',seat,to})
        break
      }
      case 'eastShootUse':
        if(!weapons(g,seat).includes(card)||!canSlash(g,seat,to,[card],true))break
        mark(g,seat,'射却',to)
        useBell(g,seat,card)
        remove(g,card)
        g.table.push(card)
        revealUse(g,'use',seat,'杀',[card],undefined,slashNature(g.cards[card].name))
        push(g,{k:'slash',name:'杀',from:seat,to,card,physicals:[card],black:!['红桃','方块'].includes(g.cards[card].suit),nature:slashNature(g.cards[card].name),ignoreArmor:true},{k:'finishCard',card})
        break
      case 'eastDingpin':
        chooseCard(g,seat,'定品','弃置未用过的类别',dingpinCards(g,seat),{k:'eastDingpinWho',seat})
        break
      case 'eastDingpinWho':
        chooseSeat(g,seat,'定品','谁来判定',dingpinTargets(g,seat),{k:'eastDingpinPay',seat,card})
        break
      case 'eastDingpinPay':
        if(!dingpinCards(g,seat).includes(card))break
        mark(g,seat,'定品',to)
        push(g,{k:'judge',seat:to,then:{k:'eastDingpinResult',seat,to,kind:cardKind(g,card),judgeName:'定品'}})
        discard(g,card)
        break
      case 'eastDingpinResult':{
        if(card==null)break
        const suit=effectiveSuit(g,to,card)
        if(suit==='红桃')g.turn.eastDingpin[t.kind]=Math.max(0,g.turn.eastDingpin[t.kind]-1)
        else if(suit==='方块')push(g,{k:'windFlip',seat})
        else{
          ;(g.turn.eastDingpinTargets??=[]).push(to)
          draw(g,to,Math.max(0,Math.min(3,g.players[to].hp)))
        }
        break
      }
      default:return false
    }
    return true
  },
}
