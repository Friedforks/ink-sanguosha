import type { Game, Task } from '../../../types'
import { addToHand, ask, discard, draw, label, opt, order, push, remove, skill } from '../../../shared'
import { canSlash, playable } from '../../../cards'
import { rememberLook } from '../../../match-memory'
import { currentPlay } from '../../../resolution'
import { cardsOf, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, selectMany, slash, spent, usable } from '../west/core'

import { asCard, face, basics, ordinary, skillNames } from '../west/edict'
import { spendTurn, usedTurn, batchGain, native } from './common'

function plans(g:Game,s:number):string[]{return g.players[s].flags.farPlans??[]}
function fewest(g:Game,s:number){return Math.min(3,Math.max(1,plans(g,s).length))}
function jlTargets(g:Game,s:number,name:string){
  if(['万箭齐发','南蛮入侵','桃园结义','五谷丰登'].includes(name))return order(g,s).length-Number(['万箭齐发','南蛮入侵'].includes(name))
  return 1
}
const plannedCards=(g:Game,s:number)=>cardsOf(g,s).filter(i=>plans(g,s).includes(g.cards[i].name))
function possible(g:Game,s:number,name:string,issue:boolean){
  if(!issue)return !plans(g,s).includes(name)
  return !g.players[s].flags.farDiscussed?.includes(name)&&
    (basics.includes(name)||plans(g,s).includes(name)&&jlTargets(g,s,name)<fewest(g,s))
}
function allies(g:Game,s:number){
  if(!g.players[s]?.alive)return []
  return others(g,s).filter(i=>owns(g,i,638,'好施')&&g.players[i].flags.farAlly===s)
}
function swapTargets(g:Game,s:number){
  const size=g.players[s].hand.length
  return others(g,s).filter(i=>Math.abs(g.players[i].hand.length-size)<=3&&(g.players[i].hand.length||size))
}
function trade(g:Game,a:number,b:number){
  const left=[...g.players[a].hand],right=[...g.players[b].hand]
  for(const id of [...left,...right])remove(g,id)
  addToHand(g,a,...right);addToHand(g,b,...left)
  return left.length===right.length?null:left.length<right.length?b:a
}
function useLoan(g:Game,s:number,ids:number[],steps:Task[]){
  for(const donor of allies(g,s)){
    const p=g.players[donor]
    if(!p.hand.some(id=>ids.includes(id)))continue
    event(g,donor,'好施',s)
    if((p.flags.farRefill??0)<2&&p.hand.every(id=>ids.includes(id))){
      p.flags.farRefill=(p.flags.farRefill??0)+1
      steps.push({k:'farRefill',seat:donor})
    }
  }
}
function names(g:Game,s:number,issue:boolean){
  return (issue?[...basics,...plans(g,s)]:ordinary).filter(name=>possible(g,s,name,issue)&&playable(g,s,name,[]))
}
export const alliance:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,635,'急筹')){
      if(!usedTurn(g,s,'急筹')&&names(g,s,false).length)action(opts,s,'急筹','选择未记录的普通锦囊','farPlan')
      if(!spent(g,'急筹赠')&&plannedCards(g,s).length)action(opts,s,'急筹赠','交出已记录的锦囊牌','farPlanGive')
    }
    if(owns(g,s,638,'缔盟')&&!spent(g,'缔盟')&&order(g,s).some(i=>swapTargets(g,i).length))
      action(opts,s,'缔盟','交换两人手牌','farAlly')
    for(const owner of allies(g,s))for(const id of usable(g,owner,true))if(playable(g,s,g.cards[id].name,[id]))
      opts.push(opt('haoshi:'+id,'好施 · '+label(g,id),native(g,s,id,'好施')))
  },
  blocked(g,s,name,costs){
    return costs.length===1&&g.cards[costs[0]]?.name===name&&plans(g,s).includes(name)&&owns(g,s,635,'急筹')
  },
  response(g,t,opts){
    const s=t.seat
    if(owns(g,s,635,'急筹')){
      const face=currentPlay(g,t.playId)?.name??g.resolutionStack?.at(-1)?.name
      if(face&&plans(g,s).includes(face)){opts.splice(0);return}
      if(t.name==='无懈可击'&&!usedTurn(g,s,'急筹')&&!plans(g,s).includes(t.name))
        opts.push(opt('jichou','急筹 · 使用无懈可击',{k:'payResponse',req:t,ids:[],skill:'急筹'}))
      if(plans(g,s).includes(t.name))for(let i=opts.length-1;i>=0;i--)if(opts[i].next.some(q=>q.k==='payResponse'&&q.ids?.length===1&&g.cards[q.ids[0]].name===t.name))opts.splice(i,1)
    }
    if(t.handLocked)return
    for(const owner of allies(g,s))for(const id of usable(g,owner,true)){
      if(g.cards[id].name!==t.name&&!(t.name==='杀'&&slash(g.cards[id].name)))continue
      if(t.useSlashTo!=null&&!canSlash(g,s,t.useSlashTo,[id],!!t.ignoreSlashDistance))continue
      opts.push(opt('haoshi:'+id,'好施 · '+label(g,id),{k:'payResponse',req:t,ids:[id]}))
    }
  },
  use(g,c,before){
    const s=c.from
    if(c.conversion==='急筹'){
      spendTurn(g,s,'急筹');(g.players[s].flags.farPlans??=[]).push(c.name)
    }
    if(c.conversion==='机论')(g.players[s].flags.farDiscussed??=[]).push(face(c))
    if(c.ids.length&&g.players.some(p=>p.flags.farAlly===s))useLoan(g,s,c.ids,before)
  },
  death(g,seat){
    for(const [i,p] of g.players.entries())if(i===seat||p.flags.farAlly===seat){
      delete p.flags.farAlly
      delete p.flags.farRefill
    }
  },
  status(g,s,priv,add){
    const f=g.players[s].flags
    if(f.farPlans?.length)add({id:'farPlans',label:'急筹',value:f.farPlans.length,detail:'已记录 '+f.farPlans.join('、')+'。'})
    if(f.farAlly!=null)add({id:'farAlly',label:'好施',detail:'直到下回合开始，'+g.players[f.farAlly].name+'可以使用或打出你的手牌。已补牌'+(f.farRefill??0)+'次。'})
    for(const owner of allies(g,s))add({id:'farLoan'+owner,label:'好施',sourceSeat:owner,detail:priv?g.players[owner].hand.map(i=>label(g,i)).join('、'):'可使用或打出来源的手牌。'})
  },
  handle(g,t){
    const {seat,to,selected,code}=t,p=g.players[seat]
    switch(t.k){
      case 'farPlan':skillNames(g,seat,'急筹',names(g,seat,false),{k:'farPlanUse',seat});break
      case 'farPlanUse':push(g,asCard(seat,[],code,'急筹'));break
      case 'farPlanGive':
        selectMany(g,seat,'急筹',plannedCards(g,seat),p.hand.length,{k:'farPlanAim',seat});break
      case 'farPlanAim':
        chooseSeat(g,seat,'急筹','选择收牌人',others(g,seat),{k:'farPlanHand',seat,selected});break
      case 'farPlanHand':
        pay(g,'急筹赠');event(g,seat,'急筹',to);batchGain(g,to,selected);break
      case 'afterDamage':
        if(!owns(g,to,635,'机论')||!owns(g,to,635,'急筹'))return false
        return before(g,t,'farDebateDone',{k:'farDebate',seat:to})
      case 'farDebate':{
        const n=fewest(g,seat)
        ask(g,seat,'机论 · 摸牌或视为使用牌',[
          opt('draw','摸'+n+'张牌',{k:'skillEvent',seat,name:'机论'},{k:'draw',seat,n}),
          ...names(g,seat,true).map(code=>opt('name:'+code,'使用'+code,asCard(seat,[],code,'机论'))),
          opt('pass','放弃')
        ],{skill:'机论'})
        break
      }
      case 'startTurn':
        if(p.flags.farAlly!=null){delete p.flags.farAlly;delete p.flags.farRefill}
        return false
      case 'endPhase':
        if(!owns(g,seat,638,'好施'))return false
        return before(g,t,'farAllyOffered',{k:'farLoan',seat})
      case 'farLoan':chooseSeat(g,seat,'好施','允许谁使用或打出你的手牌？',others(g,seat),{k:'farLoanSet',seat});break
      case 'farLoanSet':
        event(g,seat,'好施',to);p.flags.farAlly=to;p.flags.farRefill=0
        rememberLook(g,to,p.hand,'好施 · '+p.name);break
      case 'farRefill':
        if(p.alive)draw(g,seat,Math.max(0,3-p.hand.length));break
      case 'farAlly':
        chooseSeat(g,seat,'缔盟','指定一人',order(g,seat).filter(i=>swapTargets(g,i).length),{k:'farAllyOther',seat});break
      case 'farAllyOther':
        chooseSeat(g,seat,'缔盟','指定与其交换手牌的人',swapTargets(g,to),{k:'farAllySwap',seat,first:to});break
      case 'farAllySwap':{
        pay(g,'缔盟');event(g,seat,'缔盟')
        const smaller=trade(g,t.first,to),n=p.maxHp-p.hp
        if(!n)break
        const ids=usable(g,seat),count=Math.min(n,ids.length)
        const opts=[opt('discard','自己弃'+count+'张牌',{k:'farAllyCost',seat,ids,count})]
        if(smaller!=null)opts.push(opt('draw','令'+g.players[smaller].name+'摸'+n+'张牌',{k:'draw',seat:smaller,n}))
        ask(g,seat,'缔盟 · 手牌已交换',opts,{skill:'缔盟'})
        break
      }
      case 'farAllyCost':
        selectMany(g,seat,'缔盟',t.ids,t.count,{k:'westDiscard',seat},{min:t.count,mandatory:true});break
      default:return false
    }
    return true
  }
}

