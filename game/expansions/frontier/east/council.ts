import type {Game,Task} from '../../../types'
import {ask,discard,draw,effectiveSuit,log,moveToHand,opt,order,push,skill} from '../../../shared'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {areas,canDiscard,mark,ownPhase,precede,selectCards,spend,used} from './common'

const fearCards=['杀','决斗','火攻','南蛮入侵','万箭齐发']
const clearFear=(g:Game,source:number)=>{
  for(const player of g.players)if(player.flags.eastFear?.source===source)delete player.flags.eastFear
}
const allowance=(g:Game,seat:number):number=>g.players[seat].flags.eastFame??2
function endWindows(g:Game,active:number){
  const tasks:Task[]=[]
  if(!g.players[active]?.alive)return tasks
  for(const seat of order(g,active)){
    if(owns(g,seat,361,'承诏')&&(g.turn.eastEdict?.[seat]??0)>=2)tasks.push({k:'eastEdict',seat})
    if(seat!==active&&owns(g,seat,389,'胆守'))tasks.push({k:'eastDefense',seat,to:active,n:g.turn.eastGuard?.[seat]??0})
    if(seat===active&&owns(g,seat,392,'精策'))tasks.push({k:'eastStrategy',seat})
  }
  return tasks
}
function fameCandidates(g:Game,seat:number,cut:boolean){
  const n=g.players[seat].hand.length
  return order(g,seat).filter(i=>cut?i!==seat&&g.players[i].hand.length>=n&&cardsOf(g,i).length>0:g.players[i].hand.length<=n)
}
function fameMenu(g:Game,seat:number){
  if(!g.players[seat].alive||!owns(g,seat,496,'邀名')||!allowance(g,seat))return
  const make=(cut:boolean)=>({k:'eastFameWho',seat,cut})
  const options=[opt('draw','让手牌不多于你的人摸一张',make(false))]
  if(fameCandidates(g,seat,true).length)options.push(opt('cut','弃置手牌不少于你的其他角色一张牌',make(true)))
  ask(g,seat,'邀名 · 剩余 '+allowance(g,seat)+' 次',[...options,opt('pass','放弃')],{skill:'邀名'})
}
function fameCommit(g:Game,t:Task){
  const {seat,to,cut,card}=t,f=g.players[seat].flags
  if(!allowance(g,seat)||!fameCandidates(g,seat,cut).includes(to)||cut&&!cardsOf(g,to).includes(card))return
  const refund=f.eastLastFame!==undefined&&f.eastLastFame!==cut
  f.eastFame=allowance(g,seat)-(refund?0:1)
  if(refund)delete f.eastLastFame
  else f.eastLastFame=cut
  mark(g,seat,'邀名',to)
  if(cut)discard(g,card)
  else draw(g,to,1)
}
function fearDamage(g:Game,t:Task){
  const {to}=t,player=g.players[to],fear=player.flags.eastFear
  if(!player.alive||!fear)return false
  const {name,source}=fear
  delete player.flags.eastFear
  if(!g.players[source]?.alive||!owns(g,source,375,'威风'))return false
  mark(g,source,'威风',to)
  if(name===t.name){
    if(t.windAmount!=null)t.windAmount++
    else t.n=(t.n??1)+1
    return false
  }
  if(!cardsOf(g,to).length)return false
  push(g,t)
  chooseZone(g,source,to,'威风',{k:'eastFearTake',seat:source},'he')
  return true
}

export const councilRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,496,'邀名')&&allowance(g,seat))
      out.push(opt('skill:邀名','邀名 · 弃牌或摸牌（余 '+allowance(g,seat)+' 次）',{k:'eastFame',seat}))
  },
  gain(g,seat,ids){
    if(owns(g,seat,361,'承诏')){
      const gains=g.turn.eastEdict??={}
      gains[seat]=(gains[seat]??0)+ids.length
    }
  },
  use(g,card,_before,after){
    const {from,ids,name,targets}=card
    if(owns(g,g.active,392,'精策')&&ids.length){
      const waiting=g.turn.eastTips??={}
      for(const id of ids)waiting[id]=true
    }
    if(card.respondOnly)return
    if(from===g.active)for(const to of targets){
      if(to===from||!owns(g,to,389,'胆守'))continue
      const counts=g.turn.eastGuard??={}
      counts[to]=(counts[to]??0)+1
    }
    if(!ownPhase(g,from))return
    if(owns(g,from,375,'威风')&&!used(g,'威风')&&fearCards.includes(name)){
      spend(g,'威风')
      after.push({k:'eastFear',seat:from,name,targets})
    }
    if(owns(g,from,437,'秉清')&&ids.length===1)
      after.push({k:'eastSuits',seat:from,suit:effectiveSuit(g,from,ids[0])})
  },
  death(g,seat){
    clearFear(g,seat)
    delete g.players[seat].flags.eastFear
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.eastFear)add({id:'eastFear',label:'惧',value:f.eastFear.name,tone:'negative',detail:g.players[f.eastFear.source].name+'的威风。下次同名伤害加一，否则对方获得你一张牌。其准备阶段或阵亡后消失。'})
    if(owns(g,seat,496,'邀名')){
      const last=f.eastLastFame===undefined?'无记录':f.eastLastFame?'上次弃牌':'上次摸牌'
      add({id:'eastFame',label:'邀名',value:allowance(g,seat),detail:last+'。交替选择返还一次，受伤也可补充。'})
    }
    if(owns(g,seat,437,'秉清')&&ownPhase(g,seat)&&g.turn.eastSuits)
      add({id:'eastSuits',label:'秉清',value:g.turn.eastSuits.length,detail:'本阶段已结算的花色为'+g.turn.eastSuits.join('、')+'。'})
  },
  handle(g,t){
    const {seat,to,card,n}=t,p=g.players[seat]
    switch(t.k){
      case 'finishCard':
        if(g.turn.eastTips?.[card]){
          delete g.turn.eastTips[card]
          if(g.table.includes(card))g.turn.eastResolved=(g.turn.eastResolved??0)+1
        }
        return false
      case 'turnPreparation':
        clearFear(g,seat)
        return false
      case 'playPhase':
        delete g.turn.eastSuits
        return false
      case 'endPhase':
        if(t.eastCouncil)return false
        return precede(g,t,'eastCouncil',endWindows(g,seat))
      case 'damage':return fearDamage(g,t)
      case 'afterDamage':
        if(!t.eastFame&&g.players[to]?.alive&&owns(g,to,496,'邀名')){
          g.players[to].flags.eastFame=Math.min(4,allowance(g,to)+n)
          return precede(g,t,'eastFame',[{k:'eastFame',seat:to}])
        }
        return false
      case 'eastEdict':
        if(p.alive&&p.hand.length&&!skill(g,seat,'谦节'))
          chooseSeat(g,seat,'承诏','与一名角色拼点',targetsOf(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节')),{k:'eastEdictCompare',seat})
        break
      case 'eastEdictCompare':
        push(g,{k:'fireContestStart',name:'承诏',seat,to,after:{k:'eastEdictResult',seat,to}})
        break
      case 'eastEdictResult':
        if(t.won&&p.alive&&g.players[to].alive)
          push(g,{k:'eastStrike',seat,to,name:'承诏',long:true,ignoreArmor:true})
        break
      case 'eastDefense':
        if(!p.alive)break
        if(!n){mark(g,seat,'胆守');draw(g,seat,1)}
        else if(g.players[to].alive)selectCards(g,seat,'胆守',canDiscard(g,seat),n,{k:'eastDefensePay',seat,to})
        break
      case 'eastDefensePay':
        if(t.picks.every((id:number)=>canDiscard(g,seat).includes(id))){
          mark(g,seat,'胆守',to)
          push(g,{k:'discard',cards:t.picks},{k:'damage',from:seat,to,n:1,name:'胆守'})
        }
        break
      case 'eastStrategy':
        if(p.alive&&(g.turn.eastResolved??0)>=p.hp)offer(g,seat,'精策',[{k:'draw',seat,n:2}])
        break
      case 'eastFear':{
        if(!p.alive)break
        const valid=[...new Set<number>(t.targets)].filter(i=>i!==seat&&g.players[i].alive&&!g.players[i].flags.eastFear)
        chooseSeat(g,seat,'威风','记录惧 · '+t.name,valid,{k:'eastFearSet',seat,name:t.name},false)
        break
      }
      case 'eastFearSet':
        mark(g,seat,'威风',to)
        g.players[to].flags.eastFear={source:seat,name:t.name}
        log(g,g.players[to].name+' 受威风影响，惧'+t.name+'。')
        break
      case 'eastFearTake':
        if(p.alive&&cardsOf(g,to).includes(card))moveToHand(g,seat,card)
        break
      case 'eastSuits':{
        const suits:string[]=g.turn.eastSuits??=[]
        if(!p.alive||!ownPhase(g,seat)||!t.suit||suits.includes(t.suit))break
        const n=suits.push(t.suit)
        if(n===1)break
        const valid=order(g,seat).filter(i=>n===3?areas(g,i).length:n!==4||i!==seat)
        chooseSeat(g,seat,'秉清',['','','令一名角色摸两张','弃置一人区域的一张牌','对一名其他角色造成一点伤害'][n],valid,{k:'eastSuitsResolve',seat,n})
        break
      }
      case 'eastSuitsResolve':
        mark(g,seat,'秉清',to)
        if(n===2)draw(g,to,2)
        else if(n===4)push(g,{k:'damage',from:seat,to,n:1,name:'秉清'})
        else if(to===seat)chooseCard(g,seat,'秉清','弃置区域内一张牌',areas(g,seat),{k:'discard'},false)
        else chooseZone(g,seat,to,'秉清',{k:'discard'})
        break
      case 'eastFame':fameMenu(g,seat);break
      case 'eastFameWho':
        chooseSeat(g,seat,'邀名',t.cut?'弃置谁的一张牌':'令谁摸一张牌',fameCandidates(g,seat,t.cut),{k:t.cut?'eastFameCut':'eastFameCommit',seat,cut:t.cut})
        break
      case 'eastFameCut':
        chooseZone(g,seat,to,'邀名',{k:'eastFameCommit',seat,cut:true},'he',true)
        break
      case 'eastFameCommit':fameCommit(g,t);break
      default:return false
    }
    return true
  },
}
