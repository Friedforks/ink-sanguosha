import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, opt, order, push, red, skill } from '../../../shared'
import { acquiredGear, canSlash, playable, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, grant, pay, pile, revoke, selectMany, slash, spent, storeCards, usable } from '../west/core'
import { kind } from '../west/campaign'

import { randomOne } from '../west/edict'
import { addArmor } from '../armor'
import { zones, gainRandom, spendTurn, usedTurn, cardinal, take, isDamage, category } from './common'

const finalPhase=new Set(['turnPreparation','judgmentPhase','drawPhase','playPhase','discardPhase','endPhase','nextTurn'])
function deny(g:Game,playId:number|undefined) {
  if(playId!=null)(g.turn.unanswerable??=[]).push(playId)
}
function garrisonCards(g:Game,s:number){
  const available=usable(g,s,true)
  return available.filter(id=>g.players[s].hand.every(i=>available.includes(i)||effectiveSuit(g,s,i)!==effectiveSuit(g,s,id)))
}
function courage(g:Game,s:number){
  if(!owns(g,s,617,'弘毅'))return
  const f=g.players[s].flags
  if((f.farYi??0)<4){f.farYi=(f.farYi??0)+1;event(g,s,'弘毅')}
}
function slashChoices(g:Game,s:number,id:number){
  return others(g,s).filter(i=>canSlash(g,s,i,[id],true))
}
function highHand(g:Game,s:number,min:number){return others(g,s).filter(i=>cardsOf(g,i).length>=min)}
function strike(g:Game,s:number,to:number,id:number,skillName:string){
  push(g,{k:'cardCommit',from:s,costs:[id],chosen:[to],name:'杀',conversion:skillName,freeSlash:true})
}
function horse(g:Game,t:Task){
  const {seat,to}=t
  if(!g.players[to].alive||!g.players[seat].alive)return
  const n=Math.min(zones(g,to).length,t.n)
  if(!n)return
  const opts=Array.from({length:n},(_,i)=>opt('take:'+(i+1),'获得'+(i+1)+'张',{k:'farBribe',seat,to,n:i+1}))
  ask(g,seat,'利驭 · 取牌数',[...opts,opt('pass','放弃')],{skill:'利驭'})
}
function forceDuel(g:Game,a:number,b:number){
  const opts=targets(g,a,'决斗',[]).filter(i=>i!==b).map(i=>opt('target:'+i,'令其决斗 · '+g.players[i].name,
    {k:'cardCommit',from:a,costs:[],chosen:[i],name:'决斗',conversion:'利驭'}))
  if(!skill(g,b,'无双',true))opts.push(opt('gain','获得无双至下个回合结束',{k:'farUnrivaled',seat:b}))
  if(opts.length)ask(g,b,'利驭 · 两人取得了三类牌',opts,{skill:'利驭'})
}
function payShaft(g:Game,s:number,to:number,n:number){
  if(!g.players[s].alive||!g.players[to].alive)return
  if(!n||!zones(g,to).length){draw(g,s,4);return}
  chooseZone(g,s,to,'断鞅',{k:'farRecast',seat:s,to,n},'hej',false)
}
export const swords:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,616,'敢决')&&!spent(g,'敢决'))for(const id of g.players[s].equip)
      if(slashChoices(g,s,id).length)opts.push(opt('ganjue:'+id,'敢决 · '+label(g,id)+'作普通杀',{k:'farDare',seat:s,card:id}))
  },
  loss(g,s,id,zone){
    if(zone==='hand'&&owns(g,s,620,'断鞅')&&slash(g.cards[id].name))g.players[s].flags.farLastSlash=id
  },
  inDiscard(g,s,id){
    if(s==null||g.players[s].flags.farLastSlash!==id||!owns(g,s,620,'断鞅')||usedTurn(g,s,'断鞅'))return
    delete g.players[s].flags.farLastSlash
    const all=(g.turn.farShaftQueue??={})[s]??=[]
    if(!all.length)push(g,{k:'farShaftOffer',seat:s,movementTrigger:true})
    all.push(id)
  },
  event(g,e){
    if(e.type!=='damage')return
    if(e.from!=null)courage(g,e.from)
    if(e.to!=null&&e.to!==e.from)courage(g,e.to)
  },
  freeRange(g,s,_,name,costs){
    return (costs.includes(g.turn.farFierce)&&owns(g,s,617,'往烈'))||isDamage(name)&&owns(g,s,620,'鸱张')
  },
  use(g,c,before,after){
    const {from,name,ids,playId,respondPlayId}=c
    if(c.response&&respondPlayId!=null&&(name==='杀'||name==='闪')&&g.turn.farDoubles?.[respondPlayId])
      g.turn.farDoubles[respondPlayId][from]=true
    if(c.respondOnly)return
    if((name==='决斗'||name==='杀')&&playId!=null&&(owns(g,from,613,'无双')||
        name==='决斗'&&c.targets.some(s=>owns(g,s,613,'无双'))))(g.turn.farDoubles??={})[playId]={}
    if(owns(g,from,612,'惩凶')){
      const n=usedTurn(g,from,'惩凶'+g.phase)+1
      spendTurn(g,from,'惩凶'+g.phase)
      if(category(name)==='锦囊'&&c.targets.length&&!c.targets.includes(from)&&highHand(g,from,n).length)
        before.push({k:'farChasten',seat:from,n,hue:ids.length&&ids.every(i=>red(g,i,from)===red(g,ids[0],from))?red(g,ids[0],from):null})
    }
    if(c.conversion==='敢决'&&ids.length){
      const suit=effectiveSuit(g,from,ids[0])
      for(const who of c.targets)if(!g.players[who].hand.some(id=>effectiveSuit(g,who,id)===suit))
        (g.turn.farNoDodge??={})[playId!+':'+who]=true
    }
    if(ids.includes(g.turn.farFierce)&&owns(g,from,617,'往烈')){
      deny(g,playId);after.push({k:'farFierceEnd',seat:from})
    }
    if(c.conversion==='断鞅'&&playId!=null)(g.turn.farShaftHits??={})[playId]=true
    if(owns(g,from,620,'鸱张')&&isDamage(name)&&name!=='闪电'&&c.targets.length&&ids.length&&ids.every(i=>cardinal(g,from,i)))
      before.push({k:'farEagle',seat:from,playId})
  },
  response(g,t,opts){
    const blocked=g.turn.farColors?.[t.playId]
    if(!blocked||blocked.seat===t.seat)return
    for(let i=opts.length-1;i>=0;i--){
      const ids=opts[i].next.find(q=>q.k==='payResponse')?.ids
      if(ids?.length&&ids.every((id:number)=>red(g,id,t.seat)===red(g,ids[0],t.seat))&&blocked.hues.includes(red(g,ids[0],t.seat)))opts.splice(i,1)
    }
  },
  endPlay(g,s,steps){
    if(owns(g,s,616,'筑墼')&&garrisonCards(g,s).length)steps.push({k:'farBuild',seat:s})
    if(g.turn.farFierce!=null||g.turn.farSelf)steps.push({k:'farFierceReset',seat:s})
    for(const seat of order(g,s))if(pile(g,seat,'鞅').length)steps.push({k:'farShaftPlay',seat})
  },
  status(g,s,priv,add){
    const f=g.players[s].flags
    if(f.farYi!=null)add({id:'farYi',label:'毅',value:f.farYi,detail:'至多四枚。准备阶段记录数值，准备与结束阶段分别摸牌或清空。'})
    if(f.farBorrowed)add({id:'farBorrowed',label:'利驭',detail:'无双持续至下个回合结束。'})
    if(g.active===s&&g.turn.farFierce!=null)add({id:'farFierce',label:'往烈',detail:g.turn.farSelf?'本阶段只能对自己用牌。':priv?'指定牌 · '+label(g,g.turn.farFierce):'已暗选一张手牌。'})
  },
  handle(g,t){
    const {seat,from,to,card,playId,selected,n}=t,p=g.players[seat]
    if(finalPhase.has(t.k)&&!t.farShaftEnd){
      const jobs=order(g,g.active).filter(s=>pile(g,s,'鞅').length).map(seat=>({k:'farShaftPlay',seat}))
      if(jobs.length)return before(g,t,'farShaftEnd',...jobs)
    }
    switch(t.k){
      case 'damage':
        if(!t.farDouble&&!t.chain&&!t.transferred&&from!=null&&to!==from&&['杀','决斗'].includes(t.name)&&
           owns(g,from,613,'无双')&&!usedTurn(g,from,'无双')&&!g.turn.farDoubles?.[playId]?.[to]){
          t.farDouble=true;t.n=(t.n??1)+1;spendTurn(g,from,'无双');event(g,from,'无双',to)
        }
        return false
      case 'afterDamage':{
        if(t.farSteelDone)return false
        const jobs:Task[]=[]
        if(!ruleFor(t.name))for(const s of new Set([from,to]))
          if(s!=null&&owns(g,s,612,'妄专'))jobs.push({k:'farTyrant',seat:s})
        if(t.name==='杀'&&from!=null&&from!==to&&g.players[to].alive){
          if(owns(g,from,613,'利驭')&&zones(g,to).length)jobs.push({k:'farBribeOffer',seat:from,to,n})
          if(g.turn.farShaftHits?.[playId]&&owns(g,from,620,'断鞅'))jobs.push({k:'farRecastOffer',seat:from,to})
        }
        return jobs.length?before(g,t,'farSteelDone',...jobs):false
      }
      case 'farChasten':
        if(p.alive)chooseSeat(g,seat,'惩凶','弃一名至少有'+n+'张牌的其他角色一张牌',highHand(g,seat,n),{k:'farSevere',seat,hue:t.hue});break
      case 'farSevere':chooseZone(g,seat,to,'惩凶',{...t,k:'farSeverePay'},'he');break
      case 'farSeverePay':
        event(g,seat,'惩凶',to)
        if(t.hue===red(g,card,to))push(g,{k:'damage',from:seat,to,n:1,name:'惩凶'})
        discard(g,card);break
      case 'farTyrant':offer(g,seat,'妄专',[{k:'farSuppress',seat}]);break
      case 'farSuppress':draw(g,seat,1);(g.turn.btSilenced??={})[g.active]=true;break
      case 'farBribeOffer':horse(g,t);break
      case 'farBribe':event(g,seat,'利驭',to);take(g,seat,to,n,'利驭',{k:'farBribeCheck',seat,to});break
      case 'farBribeCheck':{
        if(!p.alive||!g.players[to].alive)break
        const got=[...t.obtained,...draw(g,to,t.obtained.length)]
        if(new Set(got.map(i=>kind(g,i))).size===3)forceDuel(g,seat,to)
        break
      }
      case 'farUnrivaled':
        grant(g,seat,'无双');(p.flags.frSources??={})['无双']='mobile:identity:613'
        p.flags.farBorrowed={start:g.turns}
        break
      case 'nextTurn':
        if(p.flags.farBorrowed&&p.flags.farBorrowed.start<g.turns){
          revoke(g,seat,'无双');delete p.flags.farBorrowed
        }
        return false
      case 'farDare':chooseSeat(g,seat,'敢决','指定普通杀的目标',slashChoices(g,seat,card),{...t,k:'farDareCommit'});break
      case 'farDareCommit':pay(g,'敢决');strike(g,seat,to,card,'敢决');break
      case 'response':
        if(g.turn.farNoDodge?.[playId+':'+seat]){push(g,...t.failure);return true}
        return false
      case 'farBuild':chooseCard(g,seat,'筑墼','弃置一种花色的全部手牌',garrisonCards(g,seat),{k:'farBuildCommit',seat});break
      case 'farBuildCommit':{
        const suit=effectiveSuit(g,seat,card),ids=p.hand.filter(i=>effectiveSuit(g,seat,i)===suit)
        event(g,seat,'筑墼')
        for(const id of ids)discard(g,id)
        const [id]=gainRandom(g,seat,i=>kind(g,i)==='装备'&&g.cards[i].suit===suit)
        const use=id==null?undefined:acquiredGear(g,seat,id)
        push(g,...(use?[use]:[]),{k:'farBuildBonus',seat,n:ids.length})
        break
      }
      case 'farBuildBonus':
        if(p.alive&&n>=p.equip.length)ask(g,seat,'筑墼 · 选择收益',[
          opt('draw','摸两张',{k:'draw',seat,n:2}),
          ...(p.hp<p.maxHp?[opt('heal','回复一点体力',{k:'heal',to:seat,from:seat,n:1})]:[]),
          opt('armor','获得一点护甲',{k:'farBuildArmor',seat})],{skill:'筑墼'})
        break
      case 'farBuildArmor':addArmor(g,seat,1);break
      case 'deal':
        for(const s of order(g,g.active))if(owns(g,s,617,'弘毅'))g.players[s].flags.farYi=2
        return false
      case 'playPhase':
        if(!owns(g,seat,617,'往烈')||!p.hand.length||g.turn.skipPlay)return false
        return before(g,t,'farFierceReady',{k:'farFierceChoose',seat})
      case 'farFierceChoose':chooseCard(g,seat,'往烈','指定一张手牌',[...p.hand],{k:'farFierceSet',seat});break
      case 'farFierceSet':g.turn.farFierce=card;event(g,seat,'往烈');break
      case 'farFierceEnd':g.turn.mobileOnlySelf=true;g.turn.farSelf=true;break
      case 'farFierceReset':delete g.turn.farFierce;if(g.turn.farSelf){delete g.turn.farSelf;delete g.turn.mobileOnlySelf}break
      case 'turnPreparation':
        if(!owns(g,seat,617,'弘毅'))return false
        return before(g,t,'farYiSeen',{k:'farYi',seat,n:p.flags.farYi??0})
      case 'farYi':
        ask(g,seat,'弘毅 · 记录'+n+'枚毅，结束阶段执行另一项',[
          opt('draw','先摸'+n+'张',{k:'farYiApply',seat,n,first:true,clear:false}),
          opt('clear','先清空毅',{k:'farYiApply',seat,n,first:true,clear:true})],{skill:'弘毅'});break
      case 'farYiApply':
        event(g,seat,'弘毅')
        if(t.first)g.turn.farYiEnd={k:'farYiApply',seat,n,clear:!t.clear}
        if(t.clear)p.flags.farYi=0
        else draw(g,seat,n)
        break
      case 'endPhase':
        if(!g.turn.farYiEnd||!owns(g,seat,617,'弘毅'))return false
        {const job=g.turn.farYiEnd;delete g.turn.farYiEnd;return before(g,t,'farYiEndReady',job)}
      case 'farEagle':
        if(p.alive)selectMany(g,seat,'鸱张',usable(g,seat,true),p.hand.length,{k:'farEaglePay',seat,playId})
        break
      case 'farEaglePay':
        event(g,seat,'鸱张')
        ;(g.turn.farColors??={})[playId]={seat,hues:[...new Set(selected.map((i:number)=>red(g,i,seat)))]}
        for(const id of selected)discard(g,id)
        break
      case 'farShaftOffer':{
        const ids=g.turn.farShaftQueue?.[seat]?.filter((id:number)=>g.discard.includes(id))??[]
        if(g.turn.farShaftQueue)delete g.turn.farShaftQueue[seat]
        if(ids.length&&owns(g,seat,620,'断鞅')&&!usedTurn(g,seat,'断鞅'))offer(g,seat,'断鞅',[{k:'farShaftSave',seat,ids}])
        break
      }
      case 'farShaftSave':{
        const id=randomOne(g,t.ids as number[])
        if(id!=null&&g.discard.includes(id)){storeCards(g,seat,'鞅',[id]);spendTurn(g,seat,'断鞅')}
        break
      }
      case 'farShaftPlay':{
        const id=pile(g,seat,'鞅')[0]
        if(id==null)break
        const seats=targets(g,seat,'杀',[id])
        if(!p.alive||!seats.length)discard(g,id,'move')
        else chooseSeat(g,seat,'断鞅','为'+label(g,id)+'指定目标',seats,{k:'farShaftUse',seat,card:id},false)
        break
      }
      case 'farShaftUse':strike(g,seat,to,card,'断鞅');break
      case 'farRecastOffer':
        offer(g,seat,'断鞅',[{k:'farRecastCount',seat,to}]);break
      case 'farRecastCount':{
        const max=Math.min(zones(g,to).length,2)
        const choices=Array.from({length:max+1},(_,n)=>opt('count:'+n,'重铸'+n+'张',{k:'farRecastPick',seat,to,n}))
        ask(g,seat,'断鞅 · 重铸后摸四张',choices,{skill:'断鞅'})
        break
      }
      case 'farRecastPick':payShaft(g,seat,to,n);break
      case 'farRecast':discard(g,card,'move');draw(g,to,1);payShaft(g,seat,to,n-1);break
      default:return false
    }
    return true
  }
}

