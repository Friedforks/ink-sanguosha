import type { Game, Task } from '../../../types'
import { ask, draw, opt, order, push, skill } from '../../../shared'
import { inAttackRange, targets } from '../../../cards'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules, FrontierUse } from '../contract'
import { action, before, event, grant, off, pay, pile, revoke, selectMany, spent, storeCards, usable } from '../west/core'

import { basics, ordinary } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { changeOne } from '../east/contests'
import { zones, fromTop, take, batchGain, selectTargets } from './common'

import { identityHero } from '../../../catalog'
import { skillChanges, skillSourceId } from '../../../shared'
function talents(g:Game,s:number){
  const p=g.players[s],base=identityHero(p.hero,g.edition,p.heroId)?.skills.map(x=>x.name)??[]
  return [...new Set([...base,...(skillChanges(g,s).extraSkills??[])])].filter(n=>skill(g,s,n,true))
}
function similar(g:Game,s:number){
  const names=talents(g,s)
  return others(g,s).filter(i=>talents(g,i).some(name=>names.includes(name)))
}
function chooseTalent(g:Game,s:number,clear:boolean){
  const p=g.players[s],borrowed:string[]=p.flags.farTunes??[]
  if(clear){
    revoke(g,s,...borrowed)
    delete p.flags.farTunes
  }
  const choices=others(g,s).flatMap(to=>talents(g,to).filter(name=>!skill(g,s,name,true))
    .map(name=>opt('learn:'+to+':'+name,g.players[to].hero+' · '+name,{k:'farTuneDo',seat:s,to,name})))
  if(choices.length)ask(g,s,'音洄 · 选择一项其他角色当前拥有的技能',[...choices,opt('pass','放弃')],{skill:'音洄'})
}
function avoid(g:Game,c:FrontierUse,steps:Task[],after:Task[]){
  if(c.respondPlayId!=null&&g.turn.farEvaded?.[c.respondPlayId])
    g.turn.farEvaded[c.respondPlayId].responses.push(c.from)
  if(c.respondOnly||!c.playId)return
  for(const s of c.targets){
    if(c.from===g.active&&owns(g,s,669,'宿望'))(g.turn.farExpected??={})[s]=true
    if(c.targets.length<=4&&owns(g,s,669,'避锋')&&(basics.includes(c.name)||ordinary.includes(c.name))){
      steps.push({k:'farAvoid',seat:s,playId:c.playId})
      after.push({k:'farAvoidEnd',seat:s,playId:c.playId})
    }
  }
}
export const ethics:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,666,'合韵')&&!spent(g,'合韵2')&&similar(g,s).length)
      action(opts,s,'合韵','失去一个技能，令同技能角色摸两张','farChorus')
    if(owns(g,s,668,'奉迎')&&!g.players[s].flags.farWelcome)
      action(opts,s,'奉迎','以范围内手牌为目标使用无中生有','farWelcome')
  },
  use(g,c,pre,after){avoid(g,c,pre,after)},
  event(g,e){
    if(e.type==='damage'&&e.to!=null&&owns(g,e.to,669,'宿望'))(g.turn.farReceivedDamage??={})[e.to]=true
  },
  handle(g,t){
    const {seat,to,selected,playId,name,obtained,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        if(t.farEthics)return false
        const jobs:Task[]=[]
        for(const s of order(g,seat))if(owns(g,s,666,'音洄')&&!oncePerRound(g,s,'音洄'))jobs.push({k:'farTune',seat:s})
        if(owns(g,seat,668,'征辟'))jobs.push({k:'farHire',seat})
        return !!jobs.length&&before(g,t,'farEthics',...jobs)
      }
      case 'farTune':{
        markRound(g,seat,'音洄')
        if(!p.flags.farTunes?.length)chooseTalent(g,seat,false)
        else ask(g,seat,'音洄 · 是否清除先前所得技能？',[
          opt('clear','清除后再选择',{k:'farTunePick',seat,clear:true}),opt('keep','保留并选择新技能',{k:'farTunePick',seat,clear:false}),opt('pass','放弃')],{skill:'音洄'})
        break
      }
      case 'farTunePick':chooseTalent(g,seat,t.clear);break
      case 'farTuneDo':{
        if(!skill(g,to,name,true)||skill(g,seat,name,true))break
        const src=skillSourceId(g,to,name)
        if(p.flags.lostSkills?.includes(name))p.flags.lostSkills=p.flags.lostSkills.filter((n:string)=>n!==name)
        grant(g,seat,name);(p.flags.farTunes??=[]).push(name)
        if(src)(p.flags.frSources??={})[name]=src
        event(g,seat,'音洄',to)
        break
      }
      case 'farChorus':
        chooseSeat(g,seat,'合韵','选择拥有同名技能的人',similar(g,seat),{k:'farChorusCost',seat});break
      case 'farChorusCost':
        ask(g,seat,'合韵 · 选择要失去的技能',[...talents(g,seat).map(name=>opt('drop:'+name,name,{k:'farChorusDo',seat,to,name})),opt('pass','取消')],{skill:'合韵'})
        break
      case 'farChorusDo':
        pay(g,spent(g,'合韵1')?'合韵2':'合韵1')
        event(g,seat,'合韵',to)
        if(p.flags.farTunes?.includes(name)){
          revoke(g,seat,name)
          p.flags.farTunes=p.flags.farTunes.filter((n:string)=>n!==name)
        }else off(g,seat,name)
        draw(g,to,2);break
      case 'farWelcome':
        chooseSeat(g,seat,'奉迎','指定无中生有受益者',order(g,seat),{k:'farWelcomeDo',seat});break
      case 'farWelcomeDo':
        p.flags.farWelcome=true;event(g,seat,'奉迎',to)
        if(order(g,to).every(i=>g.players[i].maxHp<=g.players[to].maxHp))(g.turn.extraQueue??=[]).push(seat)
        push(g,...order(g,seat).filter(i=>i!==to&&inAttackRange(g,to,i)).map(i=>({k:'farWelcomeCard',seat:i,to})))
        break
      case 'farWelcomeCard':
        if(p.alive&&g.players[to].alive)chooseCard(g,seat,'奉迎','将一张手牌当无中生有对'+g.players[to].name+'使用',usable(g,seat,true),{k:'farWelcomeCommit',seat,to},false)
        break
      case 'farWelcomeCommit':
        push(g,{k:'cardCommit',from:seat,costs:[card],chosen:[to],name:'无中生有',conversion:'奉迎'});break
      case 'farHire':
        selectTargets(g,seat,'征辟',others(g,seat).filter(i=>zones(g,i).length),1+(p.flags.farHired?.length??0),{k:'farHireTargets',seat})
        break
      case 'farHireTargets':
        event(g,seat,'征辟');push(g,...selected.map((to:number)=>({k:'farHireCount',seat,to})));break
      case 'farHireCount':{
        const count=Math.min(3,zones(g,to).length)
        if(!count||!p.alive||!g.players[to].alive)break
        ask(g,to,'征辟 · 选择交换数量',Array.from({length:count},(_,i)=>opt('count:'+(i+1),'交换'+(i+1)+'张',{k:'farHireTake',seat,to,n:i+1})),{skill:'征辟'})
        break
      }
      case 'farHireTake':
        if(t.n===3)p.flags.farHired=[...new Set([...(p.flags.farHired??[]),to])]
        take(g,seat,to,t.n,'征辟',{k:'farHireReturn',seat,to});break
      case 'farHireReturn':
        if(obtained.length&&p.alive&&g.players[to].alive)selectMany(g,seat,'征辟',cardsOf(g,seat),obtained.length,{k:'farHireGive',seat,to},{min:Math.min(cardsOf(g,seat).length,obtained.length),mandatory:true})
        break
      case 'farHireGive':batchGain(g,to,selected);break
      case 'farAvoid':offer(g,seat,'避锋',[{...t,k:'farAvoidDo'}]);break
      case 'farAvoidDo':{
        const state=(g.turn.farEvaded??={})[playId]??={evaders:[],responses:[]}
        state.evaders.push(seat)
        changeOne(g,playId,seat,'避锋');break
      }
      case 'farAvoidEnd':{
        const state=g.turn.farEvaded?.[playId]
        if(!p.alive||!state?.evaders.includes(seat))break
        if(state.responses.some((i:number)=>i!==seat))draw(g,seat,2)
        else push(g,{k:'loseHp',to:seat,n:1})
        break
      }
      case 'nextTurn':
        if(!t.farExpect&&g.turn.farExpected){
          t.farExpect=true
          for(const s of order(g,seat))if(g.turn.farExpected[s]&&!g.turn.farReceivedDamage?.[s]&&owns(g,s,669,'宿望')){
            const ids=fromTop(g,1)
            if(ids.length){event(g,s,'宿望');storeCards(g,s,'宿望',ids)}
          }
        }
        return false
      case 'drawPhase':
        if(!t.farAsked&&!g.turn.skipDraw&&owns(g,seat,669,'宿望')&&pile(g,seat,'宿望').length){
          g.phase='摸牌阶段'
          offer(g,seat,'宿望',[{k:'farExpectTake',seat}],[{...t,farAsked:true}])
          return true
        }
        return false
      case 'farExpectTake':
        batchGain(g,seat,pile(g,seat,'宿望'))
        chooseSeat(g,seat,'宿望','可令一人摸两张',others(g,seat),{k:'farExpectGive',seat});break
      case 'farExpectGive':draw(g,to,2);break
      default:return false
    }
    return true
  }
}
