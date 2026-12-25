import type { Game, Task } from '../../../types'
import { addToHand, ask, discard, draw, label, opt, order, push, remove, shuffled, skill } from '../../../shared'
import { targets } from '../../../cards'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, pay, pile, revoke, spent, usable } from '../west/core'
import { kind } from '../west/campaign'

import { randomOne, face } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { changeOne } from '../east/contests'
import { spendTurn, usedTurn, isDamage, selectTargets } from './common'

function rise(g:Game,s:number,n:number){
  if(!owns(g,s,640,'挟志')||n<=0)return
  const f=g.players[s].flags,total=(f.farPower??4)+n
  if(total>4)f.farSurplus=(f.farSurplus??0)+1
  f.farPower=Math.min(4,total);event(g,s,'挟志')
}
function endPower(g:Game,t:Task){
  const {seat,to}=t,p=g.players[seat]
  if(!p.alive||!p.flags.farReign)return
  const jobs:Task[]=[{k:'draw',seat,n:2}]
  const list=order(g,to).filter(i=>g.turn.farSlashed?.[i])
  if(!list.length&&p.flags.farReign.extra)list.push(to)
  for(const v of list)jobs.push({k:'loseHp',to:v,n:1,name:'肆恣'})
  if(--p.flags.farReign.remaining<=0)delete p.flags.farReign
  push(g,...jobs)
}
function palace(g:Game,s:number){
  const p=g.players[s]
  if(!p.alive||oncePerRound(g,s,'权宠'))return
  markRound(g,s,'权宠');event(g,s,'权宠')
  p.flags.farCourt=true
  ;(g.turn.extraQueue??=[]).push(s)
  for(const id of usable(g,s))discard(g,id)
}
function targetsFor(g:Game,s:number){return order(g,s).filter(i=>cardsOf(g,i).length&&!g.turn.farSlashActivity?.[i])}
function indulgence(g:Game,s:number){
  if(!owns(g,s,639,'任行')||twice(g,s))return
  const opts=[opt('draw','你和当前角色各摸一张',{k:'farIndulgePay',seat:s})]
  if(targetsFor(g,s).length)opts.push(opt('discard','弃一名本回合未出过杀的角色一张牌',{k:'farIndulgeAim',seat:s}))
  ask(g,s,'任行 · 选择效果',[...opts,opt('pass','不发动')],{skill:'任行'})
}
function twice(g:Game,s:number){return oncePerRound(g,s,'任行二')}
function pact(g:Game,s:number,to:number){
  event(g,s,'共谋',to)
  const a=g.players[s],b=g.players[to]
  const left=[...a.hand],right=[...b.hand]
  for(const id of [...left,...right])remove(g,id)
  addToHand(g,s,...right);addToHand(g,to,...left)
  for(const [who,name] of [[s,'奇策'],[to,'看破']] as const){
    if(skill(g,who,name,true)||g.players[who].flags.gainedSkills?.includes(name))continue
    grant(g,who,name);(g.turn.farPact??=[]).push({who,name})
  }
}
function recover(g:Game,s:number,to:number){
  const p=g.players[s],q=g.players[to]
  if(!p.alive||!q.alive)return
  const opts=[opt('draw','摸一张',{k:'farDeterPay',seat:s,to})]
  if(q.hand.length)opts.push(opt('top','将其一张手牌置顶',{k:'farDeterPay',seat:s,to,top:true}))
  return opts
}
export const power:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,640,'肆恣')&&!spent(g,'肆恣')&&p.flags.farPower>0)
      action(opts,s,'肆恣','选择消耗的蓄力点数','farPower')
    if(owns(g,s,644,'正朔')&&!p.flags.farEra)action(opts,s,'正朔','弃尽全场手牌并重发','farEra')
  },
  freeRange(g,s,_,name){
    return name==='杀'&&g.players[s].faction==='群'&&g.players.some((p,i)=>owns(g,i,640,'克昌'))
  },
  limit(g,s){return g.players[s].flags.farSurplus??0},
  slashBonus(g,s){return g.players[s].flags.farSurplus??0},
  hpLost(g,t,n){rise(g,t.to,n)},
  discarded(g){
    if(g.phase==='弃牌阶段'||g.turn.farFirstDiscard)return
    const owners=order(g,g.active).filter(i=>owns(g,i,639,'任行'))
    if(owners.length){g.turn.farFirstDiscard=true;push(g,...owners.map(seat=>({k:'farIndulge',seat,movementTrigger:true})))}
  },
  event(g,e){
    if(e.type==='heal'&&e.to!=null)rise(g,e.to,e.amount??0)
    if(e.type==='death')for(const s of order(g,g.active))if(owns(g,s,640,'迂难'))g.players[s].flags.farLossRound=g.round
    if(e.type==='dying'&&e.to!=null&&g.players.some((_,s)=>owns(g,s,641,'开济')))g.players[e.to].flags.farRescued=true
  },
  use(g,c,steps){
    if(c.name==='杀'){
      if(g.players.some((p,i)=>owns(g,i,639,'任行')))(g.turn.farSlashActivity??={})[c.from]=true
      if(!c.respondOnly){
        if(g.players.some(p=>p.flags.farReign))(g.turn.farSlashed??={})[c.from]=true
        if(owns(g,c.from,640,'克昌')&&g.players[c.from].flags.farAwake&&!g.players[c.from].flags.farLevelOne&&c.playId!=null)(g.turn.unanswerable??=[]).push(c.playId)
      }
    }
    if(c.respondOnly||!isDamage(c.name))return
    for(const seat of c.targets)if(seat!==c.from&&owns(g,seat,641,'慑叛')&&!oncePerRound(g,seat,'慑叛'+face(c))&&!usedTurn(g,seat,'慑叛'))
      steps.push({k:'farDeter',seat,to:c.from,name:face(c),playId:c.playId})
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(f.farPower!=null)add({id:'farPower',label:'蓄力',value:f.farPower+'/4',detail:'挟志溢出累计 '+(f.farSurplus??0)+' 次，手牌上限和杀次数相应提高。'})
    if(f.farReign)add({id:'farReign',label:'肆恣',value:f.farReign.remaining,detail:'所有人用杀伤害增加一点。回合结束时，用杀者失去一点体力。'})
    if(f.farAwake)add({id:'farAwake',label:'迂难',detail:'已觉醒，势力改为群。'})
  },
  handle(g,t){
    const {seat,from,to,selected,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,640,'挟志'))g.players[i].flags.farPower=4
        return false
      case 'startTurn':delete p.flags.farReign;return false
      case 'turnPreparation':{
        if(!p.alive||t.farCourtPrep)return false
        const jobs:Task[]=[]
        if(p.flags.farCourt){
          delete p.flags.farCourt
          if(others(g,seat).some(i=>g.players[i].hp>=p.hp))jobs.push({k:'loseHp',to:seat,n:1,name:'权宠'})
        }
        if(owns(g,seat,641,'开济'))jobs.push({k:'farAid',seat})
        if(owns(g,seat,644,'共谋'))jobs.push({k:'farPact',seat})
        return jobs.length?before(g,t,'farCourtPrep',...jobs):false
      }
      case 'endPhase':
        if(!owns(g,seat,639,'权宠')||oncePerRound(g,seat,'权宠'))return false
        return before(g,t,'farPalaceDone',{k:'farPalace',seat})
      case 'farPalace':palace(g,seat);break
      case 'farIndulge':indulgence(g,seat);break
      case 'farIndulgeAim':
        chooseSeat(g,seat,'任行','选择未使用或打出过杀的人',targetsFor(g,seat),{k:'farIndulgePay',seat});break
      case 'farIndulgePay':
        event(g,seat,'任行',to);markRound(g,seat,oncePerRound(g,seat,'任行一')?'任行二':'任行一')
        if(to==null){draw(g,seat,1);draw(g,g.active,1)}
        else if(to===seat)chooseCard(g,seat,'任行','弃置一张牌',usable(g,seat),{k:'farDiscardOne',seat},false)
        else chooseZone(g,seat,to,'任行',{k:'farDiscardOne',seat,to},'he')
        break
      case 'farPower':
        ask(g,seat,'肆恣 · 当前体力'+p.hp,[
          ...Array.from({length:p.flags.farPower},(_,i)=>opt('cost:'+(i+1),'消耗'+(i+1)+'点'+(i+1>p.hp?' · 强化':''),{k:'farPowerSpend',seat,n:i+1})),
          opt('pass','取消')],{skill:'肆恣'});break
      case 'farPowerSpend':
        p.flags.farReign={remaining:t.n,extra:t.n>p.hp}
        p.flags.farPower-=t.n;pay(g,'肆恣');event(g,seat,'肆恣');break
      case 'damage':{
        if(t.farReign||t.name!=='杀'||t.chain||from==null)return false
        const bonus=g.players.filter(p=>p.alive&&p.flags.farReign).length
        if(bonus){t.farReign=true;t.n=(t.n??1)+bonus}
        return false
      }
      case 'dying':
        if(from!=null&&g.players[to].hp<=0&&owns(g,from,640,'迂难')){
          const f=g.players[from].flags
          if(!f.farAwake&&f.farLossRound===g.round){
            f.farAwake=true;g.players[from].faction='群';event(g,from,'迂难')
            if(!skill(g,from,'克昌',true)){grant(g,from,'克昌');(f.frSources??={})['克昌']='mobile:identity:640';f.farLevelOne=true}
          }
        }
        return false
      case 'nextTurn':{
        if(g.turn.farPact){
          for(const {who,name} of g.turn.farPact)revoke(g,who,name)
          delete g.turn.farPact
        }
        const jobs=order(g,seat).filter(i=>g.players[i].flags.farReign).map(i=>({k:'farPowerEnd',seat:i,to:seat}))
        return jobs.length?before(g,t,'farPowerOver',...jobs):false
      }
      case 'farPowerEnd':endPower(g,t);break
      case 'farAid':
        selectTargets(g,seat,'开济',order(g,seat),Math.max(1,g.players.filter(p=>p.alive&&p.flags.farRescued).length),{k:'farAidDo',seat});break
      case 'farAidDo':{
        let earn=false
        event(g,seat,'开济')
        for(const i of selected)if(draw(g,i,1).some(id=>kind(g,id)!=='基本'))earn=true
        if(earn)draw(g,seat,1)
        break
      }
      case 'farDeter':{
        const opts=recover(g,seat,to)
        if(opts?.length)ask(g,seat,'慑叛 · 手牌相等则此牌对你无效',[
          ...opts.map(o=>({...o,next:o.next.map(q=>({...q,playId,name:t.name}))})),opt('pass','放弃')],{skill:'慑叛'})
        break
      }
      case 'farDeterPay':
        markRound(g,seat,'慑叛'+t.name);spendTurn(g,seat,'慑叛');event(g,seat,'慑叛',to)
        if(t.top){
          const id=randomOne(g,g.players[to].hand)
          if(id!=null){remove(g,id);g.pile.push(id)}
        }else draw(g,seat,1)
        if(p.hand.length===g.players[to].hand.length)changeOne(g,playId,seat,'慑叛')
        break
      case 'farPact':chooseSeat(g,seat,'共谋','交换手牌并获得技能',others(g,seat),{k:'farPactDo',seat});break
      case 'farPactDo':pact(g,seat,to);break
      case 'farEra':
        offer(g,seat,'正朔',[{k:'farEraDeal',seat}]);break
      case 'farEraDeal':
        p.flags.farEra=true
        for(const i of order(g,seat))for(const id of [...g.players[i].hand])discard(g,id)
        g.pile=shuffled(g,[...g.pile,...g.discard]);g.discard=[]
        for(const i of order(g,seat))draw(g,i,4)
        break
      default:return false
    }
    return true
  }
}

