import type {Game,Task} from '../../../types'
import {ask,discard,label,moveToHand,opt,order,push,red,remove,skill} from '../../../shared'
import {targets} from '../../../cards'
import {ruleFor} from '../../../military'
import {reveal} from '../../../reveals'
import {rememberLook} from '../../../match-memory'
import {cardsOf,offeredCards,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {contestRank} from '../../mobile-debate'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {canDiscard,cardKind,chooseBatch,event,isSlash,mark,ownPhase,precede,selectCards,spend,used} from './common'

const traps=(g:Game,s:number)=>g.players[s].hand.filter(id=>!red(g,id,s)&&cardKind(g,id)==='锦囊')
const costHands=(g:Game,s:number)=>canDiscard(g,s).filter(id=>g.players[s].hand.includes(id))
const duelTargets=(g:Game,s:number)=>targetsOf(g,s).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节'))
const blockedLoyal=(g:Game,s:number,ids:number[])=>g.active===s&&ids.some(i=>g.turn.eastLoyalHeld?.includes(i))
function strategyDemand(g:Game,seat:number,to:number){
  const tricks=g.players[to].hand.filter(i=>cardKind(g,i)==='锦囊')
  const legal=canDiscard(g,to).filter(i=>cardKind(g,i)!=='锦囊')
  const options=tricks.map(id=>opt('card:'+id,'交出'+label(g,id),{k:'moveHand',to:seat,card:id}))
  if(legal.length)options.push(opt('discard','弃置 '+Math.min(2,legal.length)+' 张非锦囊牌',{k:'eastPlotDiscard',seat:to,ids:legal}))
  if(!options.length)return
  ask(g,to,'灭计 · 交出一张锦囊，或弃置非锦囊牌',options,{skill:'灭计'})
  g.decision!.privateToActor=true
}
function appeal(g:Game,t:Task){
  const seat=t.targets.find((i:number)=>owns(g,i,394,'求援')&&!t.eastAsked?.includes(i))
  if(seat==null)return false
  const valid=order(g,seat).filter(i=>i!==t.from&&!t.targets.includes(i))
  if(!valid.length)return false
  const next={...t,eastAsked:[...t.eastAsked??[],seat]}
  const options=valid.map(to=>opt('target:'+to,g.players[to].name,{k:'eastAppeal',seat,to,next}))
  ask(g,seat,'求援 · 请求给牌或一起成为目标',[...options,opt('pass','放弃',next)],{skill:'求援'})
  return true
}
function talk(g:Game,t:Task,current:number[]){
  const {from,name,costs}=t
  if(!g.turn.eastTalk||!ownPhase(g,from)||!['基本','锦囊'].includes(ruleFor(name)?.type))return false
  delete g.turn.eastTalk
  const preview={...g,turn:{...g.turn,eastTalkLong:true}}
  const extra=['桃','酒','无中生有'].includes(name)?targetsOf(g,from).filter(i=>name!=='桃'||g.players[i].hp<g.players[i].maxHp)
    :targets(preview,from,name,costs).filter(i=>!current.includes(i)&&name!=='借刀杀人')
  const opts=[
    ...extra.map(i=>opt('target:'+i,'增加 '+g.players[i].name,{...t,frontierTargets:[...current,i]})),
    ...current.map(i=>opt('remove:'+i,'移除 '+g.players[i].name,{...t,frontierTargets:current.filter(j=>j!==i)})),
  ]
  if(!opts.length)return false
  ask(g,from,'巧说 · 额外增加或移除一名目标',[...opts,opt('pass','维持原状',t)],{skill:'巧说',selectedSeats:current})
  return true
}
function inspectDebate(g:Game,t:Task){
  const {seat,lower}=t,p=g.players[seat]
  if(!p.alive)return
  const top=g.pile.at(-1),options=[]
  if(top!=null){
    rememberLook(g,seat,[top],'纵适')
    options.push(opt('top','牌堆顶 · '+label(g,top),event(seat,'纵适'),{k:'moveHand',to:seat,card:top}))
  }
  if(lower!=null&&g.discard.includes(lower))
    options.push(opt('card:'+lower,'较小拼点牌 · '+label(g,lower),event(seat,'纵适'),{k:'moveHand',to:seat,card:lower}))
  if(!options.length)return
  ask(g,seat,'纵适 · 查看后决定是否取牌',[...options,opt('pass','放弃')],{skill:'纵适',revealed:top==null?[]:[top]})
  g.decision!.privateToActor=true
}
function resolveLoyal(g:Game,t:Task){
  const {seat,id}=t,record=g.turn.eastLoyal?.[id]
  if(!record)return
  delete g.turn.eastLoyal[id]
  if(!g.players[seat].alive)return
  const valid=(ids:number[])=>ids.filter(i=>g.discard.includes(i)||g.table.includes(i))
  const blades=valid(record.cards),dodge=valid(record.dodge)
  const eligible=targetsOf(g,seat).filter(i=>!record.targets.includes(i))
  if(!record.responded){
    if(blades.length)offer(g,seat,'忠勇',[{k:'eastLoyalGet',seat,ids:blades}])
    return
  }
  if(!dodge.length)return
  const opts=[opt('take','获得闪，可将杀交给另一人',event(seat,'忠勇'),{k:'eastLoyalGet',seat,ids:dodge,blades,eligible})]
  if(eligible.length)opts.push(opt('give','交出闪，增加出杀次数及下一张杀的伤害',{k:'eastLoyalChoose',seat,eligible,ids:dodge,bonus:true}))
  ask(g,seat,'忠勇 · 杀已被闪响应',[...opts,opt('pass','放弃')],{skill:'忠勇'})
}
export const courtRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,383,'灭计')&&!used(g,'灭计')&&traps(g,seat).length&&targetsOf(g,seat).some(i=>cardsOf(g,i).length))
      out.push(opt('skill:灭计','灭计 · 展示黑色锦囊并置于牌堆顶',{k:'eastDemand',seat}))
    if(owns(g,seat,384,'峻刑')&&!used(g,'峻刑')&&costHands(g,seat).length)
      out.push(opt('skill:峻刑','峻刑 · 弃手牌令他人选择代价',{k:'eastPunish',seat}))
    if(owns(g,seat,385,'巧说')&&!used(g,'巧说')&&p.hand.length&&duelTargets(g,seat).length)
      out.push(opt('skill:巧说','巧说 · 拼点调整下一张牌的目标',{k:'eastTalk',seat}))
    if(owns(g,seat,386,'纵玄')&&!used(g,'纵玄'))
      out.push(opt('skill:纵玄','纵玄 · 摸一张并将一张牌置顶',{k:'eastTop',seat}))
  },
  status(g,seat,_,add){
    if(g.active!==seat)return
    if(g.turn.eastTalk)add({id:'eastTalk',label:'巧说',detail:'本阶段下一张基本或普通锦囊可调整一名目标。'})
    if(g.turn.eastShut)add({id:'eastShut',label:'巧说',detail:'本阶段不可使用锦囊。',tone:'negative'})
    if(g.turn.eastFearOnly)add({id:'eastFearOnly',label:'惴恐',detail:'本回合用牌目标只能是自己。',tone:'negative'})
    if(g.turn.eastBravery)add({id:'eastBravery',label:'忠勇',value:'+'+g.turn.eastBravery,detail:'本回合额外出杀次数。'+(g.turn.eastLoyalHit?'下一张杀伤害加一。':'')})
  },
  changeTargets:talk,
  freeRange:g=>!!g.turn.eastTalkLong,
  prohibit:(g,from,to)=>g.active===from&&g.turn.eastFearOnly&&to!==from,
  blocked:(g,s,name,costs)=>!!(ownPhase(g,s)&&g.turn.eastShut&&['锦囊','延时'].includes(ruleFor(name)?.type)||blockedLoyal(g,s,costs)),
  response(g,t,opts){
    if(t.respondOnly)return
    if(ownPhase(g,t.seat)&&g.turn.eastShut&&['锦囊','延时'].includes(ruleFor(t.name)?.type))opts.splice(0)
    if(g.turn.eastLoyalHeld&&g.active===t.seat)for(let i=opts.length-1;i>=0;i--)
      if(opts[i].next.some(v=>v.ids&&blockedLoyal(g,t.seat,v.ids)))opts.splice(i,1)
  },
  slashBonus:(g,seat)=>seat===g.active?g.turn.eastBravery??0:0,
  endPlay(g,seat,steps){
    if(owns(g,seat,385,'巧说'))steps.push({k:'eastTalkEnd'})
  },
  use(g,c,_before,after){
    if(c.name!=='杀'||c.respondOnly||c.playId==null||!ownPhase(g,c.from)||!owns(g,c.from,410,'忠勇'))return
    const hit=g.turn.eastLoyalHit??0
    delete g.turn.eastLoyalHit
    ;(g.turn.eastLoyal??={})[c.playId]={cards:c.ids,targets:c.targets,dodge:[],hit}
    after.push({k:'eastLoyal',seat:c.from,id:c.playId})
  },
  loss(g,seat,id){
    if(owns(g,g.active,383,'绝策'))(g.turn.eastLost??={})[seat]=true
    if(g.turn.eastLoyalHeld&&g.active===seat)g.turn.eastLoyalHeld=g.turn.eastLoyalHeld.filter((i:number)=>i!==id)
  },
  discarded(g,seat,id){
    if(seat==null||!owns(g,seat,386,'纵玄'))return
    const last=g.stack.at(-1)
    if(last?.k==='westStack'&&last.seat===seat)last.ids.push(id)
    else push(g,{k:'westStack',seat,ids:[id],movementTrigger:true})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        if(t.eastFearRound||!p.hand.length||skill(g,seat,'谦节'))return false
        const jobs=targetsOf(g,seat).filter(i=>owns(g,i,394,'惴恐')&&p.hp>=g.players[i].hp&&g.players[i].hand.length&&g.players[i].flags.eastFearRound!==g.round)
          .map(i=>({k:'eastFearOffer',seat:i,to:seat}))
        return precede(g,t,'eastFearRound',jobs)
      }
      case 'endPhase':{
        if(t.eastCourt||!p.alive)return false
        const jobs:Task[]=[]
        if(owns(g,seat,383,'绝策'))jobs.push({k:'eastAbsolute',seat})
        if(owns(g,seat,386,'直言'))jobs.push({k:'westSpeak',seat})
        return precede(g,t,'eastCourt',jobs)
      }
      case 'cardSlashGroup':return appeal(g,t)
      case 'cardPrepareOne':{
        const s=t.strike,hit=g.turn.eastLoyal?.[s.playId]?.hit
        if(hit&&!s.eastLoyal){s.soulBonus=(s.soulBonus??0)+hit;s.eastLoyal=true}
        return false
      }
      case 'payResponse':{
        const r=t.req,record=g.turn.eastLoyal?.[r?.playId]
        if(r?.name==='闪'&&record){
          record.responded=true
          record.dodge.push(...t.ids)
        }
        return false
      }
      case 'cardDodged':
        if(g.turn.eastLoyal?.[t.playId])g.turn.eastLoyal[t.playId].responded=true
        return false
      case 'fireContestReveal':{
        const players=[seat,to].filter(i=>owns(g,i,385,'纵适'))
        if(!players.length||t.eastClaim)return false
        const left=contestRank(g,seat,t.first),right=contestRank(g,to,t.second)
        const lower=left===right?undefined:left<right?t.first:t.second
        push(g,{...t,eastClaim:true},...players.map(i=>({k:'eastClaim',seat:i,lower})))
        break
      }
      case 'eastAbsolute':
        chooseSeat(g,seat,'绝策','对本回合失去过牌的角色造成伤害',targetsOf(g,seat).filter(i=>g.turn.eastLost?.[i]),{k:'mobileJueceHit',seat})
        break
      case 'eastDemand':
        chooseCard(g,seat,'灭计','展示并置顶一张黑色锦囊',traps(g,seat),{k:'eastDemandWho',seat})
        break
      case 'eastDemandWho':
        chooseSeat(g,seat,'灭计','选择一名其他角色',targetsOf(g,seat).filter(i=>cardsOf(g,i).length),{k:'eastDemandDo',seat,card})
        break
      case 'eastDemandDo':
        spend(g,'灭计')
        mark(g,seat,'灭计',to)
        reveal(g,'show','灭计',[card],{seat})
        remove(g,card)
        g.pile.push(card)
        strategyDemand(g,seat,to)
        break
      case 'eastPlotDiscard':
        selectCards(g,seat,'灭计',t.ids,Math.min(2,t.ids.length),{k:'eastPlotDiscardDo'},[],false)
        break
      case 'eastPlotDiscardDo':
        for(const id of t.picks)discard(g,id)
        break
      case 'eastPunish':{
        const ids=costHands(g,seat)
        chooseBatch(g,seat,'峻刑',ids,1,ids.length,{k:'eastPunishWho',seat})
        break
      }
      case 'eastPunishWho':
        chooseSeat(g,seat,'峻刑','令哪位角色作出选择',targetsOf(g,seat),{k:'eastPunishStart',seat,picks:t.picks})
        break
      case 'eastPunishStart':
        spend(g,'峻刑')
        mark(g,seat,'峻刑',to)
        push(g,{k:'discard',cards:t.picks},{k:'eastPunishOffer',seat:to,n:t.picks.length})
        break
      case 'eastPunishOffer':{
        if(!p.alive)break
        const opts=[opt('flip','翻面并摸'+t.n+'张',{k:'windFlip',seat},{k:'draw',seat,n:t.n})]
        if(canDiscard(g,seat).length>=t.n)
          opts.push(opt('discard','弃'+t.n+'张并失去一点体力',{k:'packDiscard',seat,name:'峻刑',n:t.n},{k:'loseHp',to:seat,n:1}))
        ask(g,seat,'峻刑 · 选择一项',opts,{skill:'峻刑'})
        break
      }
      case 'eastTalk':
        chooseSeat(g,seat,'巧说','选择拼点对手',duelTargets(g,seat),{k:'eastTalkStart',seat})
        break
      case 'eastTalkStart':
        spend(g,'巧说')
        push(g,{k:'fireContestStart',seat,to,name:'巧说',after:{k:'eastTalkResult',seat}})
        break
      case 'eastTalkResult':
        if(t.won)g.turn.eastTalk=true
        else g.turn.eastShut=true
        break
      case 'eastTalkEnd':
        delete g.turn.eastTalk
        delete g.turn.eastShut
        break
      case 'eastClaim':inspectDebate(g,t);break
      case 'eastTop':
        spend(g,'纵玄')
        mark(g,seat,'纵玄')
        push(g,{k:'draw',seat,n:1},{k:'eastTopPick',seat})
        break
      case 'eastTopPick':
        chooseCard(g,seat,'纵玄','将一张牌置顶',offeredCards(g,seat),{k:'eastTopCommit',seat},false)
        break
      case 'eastTopCommit':
        if(remove(g,card)!==false)g.pile.push(card)
        break
      case 'eastFearOffer':
        if(p.alive&&p.hand.length&&g.players[to].hand.length)offer(g,seat,'惴恐',[{k:'eastFearBegin',seat,to}])
        break
      case 'eastFearBegin':
        p.flags.eastFearRound=g.round
        push(g,{k:'fireContestPick',picker:seat,seat,to,name:'惴恐',after:{k:'eastFearFinish',seat,to}})
        break
      case 'eastFearFinish':
        if(t.won){
          g.turn.eastFearOnly=true
          g.turn.mobileOnlySelf=true
        }else{
          if(g.discard.includes(t.second))moveToHand(g,seat,t.second)
          push(g,{k:'eastStrike',seat:to,to:seat,name:'惴恐',long:true})
        }
        break
      case 'eastAppeal':{
        mark(g,seat,'求援',to)
        const valid=g.players[to].hand.filter(i=>cardKind(g,i)==='基本'&&!isSlash(g.cards[i].name))
        const join={k:'westAppealJoin',to,next:t.next}
        if(!valid.length){push(g,join);break}
        const opts=valid.map(card=>opt('card:'+card,label(g,card),{k:'moveHand',to:seat,card},t.next))
        ask(g,to,'求援 · 交一张非杀基本牌，否则一同成为目标',[...opts,opt('pass','加入目标',join)],{skill:'求援'})
        break
      }
      case 'eastLoyal':resolveLoyal(g,t);break
      case 'eastLoyalGet':
        for(const id of t.ids){
          moveToHand(g,seat,id)
          ;(g.turn.eastLoyalHeld??=[]).push(id)
        }
        if(t.blades?.length&&t.eligible.length)push(g,{k:'eastLoyalChoose',seat,ids:t.blades,eligible:t.eligible})
        break
      case 'eastLoyalChoose':
        chooseSeat(g,seat,'忠勇',t.bonus?'将闪交给另一人':'可将杀交给另一人',t.eligible,{k:'eastLoyalSend',seat,ids:t.ids,bonus:t.bonus})
        break
      case 'eastLoyalSend':
        mark(g,seat,'忠勇',to)
        for(const id of t.ids)if(g.discard.includes(id)||g.table.includes(id))moveToHand(g,to,id)
        if(t.bonus){
          g.turn.eastBravery=(g.turn.eastBravery??0)+1
          g.turn.eastLoyalHit=(g.turn.eastLoyalHit??0)+1
        }
        break
      default:return false
    }
    return true
  },
}
