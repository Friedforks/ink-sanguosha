import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, log, moveToHand, opt, order, push, skill } from '../../../shared'
import { canSlash, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, off, selectMany, usable } from './core'

import { changeOne } from '../east/contests'
const areas=(g:Game,i:number)=>cardsOf(g,i).length+g.players[i].judge.length>0
const available=(g:Game,s:number)=>others(g,s).filter(i=>!g.players[i].flags.westPuppet)
const men=(g:Game)=>g.players.filter(p=>p.alive&&p.gender==='男').length
function grantPuppet(g:Game,s:number,to:number){
  g.players[to].flags.westPuppet=s+1
  event(g,s,'纵傀',to)
}
function puppetStart(g:Game,t:Task){
  if(t.westPuppets)return false
  const todo:Task[]=[]
  for(const s of order(g,t.seat))if(owns(g,s,281,'纵傀')){
    const p=g.players[s]
    if(p.flags.westPuppetRound!==g.round){
      p.flags.westPuppetRound=g.round;todo.push({k:'westPuppet',seat:s,required:true})
    }
    if(s===t.seat)todo.push({k:'westPuppet',seat:s})
  }
  if(owns(g,t.seat,281,'拜假'))todo.push({k:'westFalseKing',seat:t.seat})
  if(owns(g,t.seat,289,'烈直')&&!g.players[t.seat].flags.westDelay)todo.push({k:'westUprightStart',seat:t.seat})
  return todo.length>0&&before(g,t,'westPuppets',...todo)
}
function defense(g:Game,t:Task){
  const {from,seat}=t
  if(g.turn.westDefended?.[seat]||!owns(g,seat,289,'守邺')||!g.players[from]?.alive)return
  ask(g,seat,'守邺 · 选择守法，双方决定后揭示',[
    opt('lure','开城诱敌 · 克制全力攻城',{...t,k:'westSiege',lure:true}),
    opt('raid','奇袭粮道 · 克制分兵围城',{...t,k:'westSiege',lure:false}),
    opt('pass','不发动')
  ],{skill:'守邺'})
  g.decision!.privateToActor=true
}
function eat(g:Game,t:Task,ids:number[]){
  const {from,costs,name}=t
  if(t.westEating||ids.length!==1||!['基本','锦囊'].includes(ruleFor(name).type)||!skill(g,from,'蚕食'))return false
  let pool:number[]=[]
  if(name==='杀')pool=others(g,from).filter(i=>canSlash(g,from,i,costs,true))
  else if(name==='桃')pool=order(g,from).filter(i=>g.players[i].hp<g.players[i].maxHp)
  else if(['无中生有','酒'].includes(name))pool=order(g,from)
  else if(name!=='借刀杀人')pool=targets(g,from,name,costs,true)
  pool=pool.filter(i=>g.players[i].flags.westPuppet&&!ids.includes(i))
  if(!pool.length)return false
  const next={...t,westEating:true}
  selectMany(g,from,'蚕食',pool,pool.length,{k:'westConsume',seat:from,ids,next},{seats:true,prompt:'移去傀并追加为目标',cancel:[next]})
  return true
}
export const puppets:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,280,'许身')&&!g.players[s].flags.westVowed&&men(g)>0)
      action(opts,s,'许身','失去'+men(g)+'点体力，若濒死可授技救命者','westVow')
  },
  changeTargets:eat,
  use(g,c,steps){
    const {from,targets,playId,name}=c
    if(name==='杀'&&owns(g,from,280,'姝勇'))steps.push({k:'westIntrepid',seat:from})
    if(c.respondOnly||playId==null)return
    if(targets.length>1&&targets.length>g.players[from].hp)
      for(const seat of targets)if(owns(g,seat,280,'镇南'))steps.push({k:'westSouth',seat,from})
    if(targets.length!==1||targets[0]===from)return
    const seat=targets[0]
    if(skill(g,seat,'蚕食')&&g.players[from].flags.westPuppet&&['基本','锦囊'].includes(ruleFor(name)?.type))
      steps.push({k:'westEatOffer',from,seat,playId})
    if(owns(g,seat,289,'守邺')&&!g.turn.westDefended?.[seat])
      steps.push({k:'westDefense',from,seat,playId,ids:c.ids})
  },
  event(g,e){
    if(e.type==='damage'&&e.to!=null){
      const s=e.to
      if(owns(g,s,289,'烈直'))g.players[s].flags.westDelay=true
      if(g.players[s].flags.westPuppet)for(const i of order(g,g.active))if(owns(g,i,281,'骨疽')){
        const f=g.players[i].flags
        f.westWound=(f.westWound??0)+1;event(g,i,'骨疽',s);draw(g,i,1)
      }
    }
    if(e.type==='heal'&&e.to!=null&&g.turn.westVow?.seat===e.to&&g.players[e.to].hp>0
      &&g.players[e.to].hp-(e.amount??0)<=0)g.turn.westVow.savior=e.from
  },
  handle(g,t){
    const {seat,from,to,card,playId,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':return puppetStart(g,t)
      case 'endPhase':
        delete p.flags.westDelay
        return false
      case 'westIntrepid':
        if(p.alive)chooseSeat(g,seat,'姝勇','取得一张牌并令其摸一张',others(g,seat).filter(i=>areas(g,i)),{k:'westIntrepidPick',seat})
        break
      case 'westIntrepidPick':
        chooseZone(g,seat,to,'姝勇',{k:'westIntrepidTake',seat})
        break
      case 'westIntrepidTake':
        event(g,seat,'姝勇',to);moveToHand(g,seat,card);draw(g,to,1);break
      case 'westVow':
        p.flags.westVowed=true;event(g,seat,'许身')
        g.turn.westVow={seat}
        push(g,{k:'loseHp',from:null,to:seat,n:men(g),name:'许身'},{k:'westVowCheck',seat})
        break
      case 'westVowCheck':{
        const saved=g.turn.westVow?.savior
        delete g.turn.westVow
        if(saved!=null&&p.alive&&p.hp>0&&g.players[saved]?.alive)
          ask(g,seat,'许身 · 授予救命者'+g.players[saved].name+'武圣与当先？',[
            opt('grant','授予技能',{k:'westVowGrant',seat,to:saved}),opt('pass','放弃')
          ],{skill:'许身'})
        break
      }
      case 'westVowGrant':event(g,seat,'许身',to);grant(g,to,'武圣','当先');break
      case 'westSouth':
        if(p.alive&&g.players[from].alive)chooseCard(g,seat,'镇南','弃一张牌对用牌者造成伤害',usable(g,seat),{k:'westSouthHit',seat,to:from})
        break
      case 'westSouthHit':
        discard(g,card);event(g,seat,'镇南',to);push(g,{k:'damage',from:seat,to,n:1,name:'镇南'});break
      case 'westPuppet':{
        let pool=available(g,seat)
        if(t.required){
          const min=Math.min(...pool.map(i=>g.players[i].hp))
          pool=pool.filter(i=>g.players[i].hp===min)
        }
        if(t.required&&pool.length===1)grantPuppet(g,seat,pool[0])
        else chooseSeat(g,seat,'纵傀',t.required?'给最低体力的其他角色加傀':'可再指定一名角色获得傀',pool,{k:'westPuppetGive',seat},!t.required)
        break
      }
      case 'westPuppetGive':grantPuppet(g,seat,to);break
      case 'westFalseKing':
        if(p.flags.westAscend||!((p.flags.westWound??0)>=7||p.flags.huishiReady==='拜假'))break
        p.flags.westAscend=true;event(g,seat,'拜假');p.maxHp++
        push(g,{k:'heal',from:seat,to:seat,n:1},{k:'westConsumeAwake',seat});break
      case 'westConsumeAwake':
        for(const i of available(g,seat))grantPuppet(g,seat,i)
        off(g,seat,'骨疽');grant(g,seat,'蚕食');break
      case 'westConsume':
        for(const i of selected){delete g.players[i].flags.westPuppet;event(g,seat,'蚕食',i)}
        push(g,{...t.next,frontierTargets:order(g,g.active).filter(i=>t.ids.includes(i)||selected.includes(i))});break
      case 'westEatOffer':
        if(p.alive&&g.players[from].flags.westPuppet)offer(g,seat,'蚕食',[{k:'westEatCancel',seat,from,playId}])
        break
      case 'westEatCancel':
        delete g.players[from].flags.westPuppet;changeOne(g,playId,seat,'蚕食');break
      case 'westDefense':defense(g,t);break
      case 'westSiege':
        ;(g.turn.westDefended??={})[seat]=true;event(g,seat,'守邺',from)
        ask(g,from,'守邺 · 选择攻法，双方决定后揭示',[
          opt('force','全力攻城',{...t,k:'westSiegeReveal',force:true}),
          opt('surround','分兵围城',{...t,k:'westSiegeReveal',force:false})
        ],{skill:'守邺'})
        g.decision!.privateToActor=true
        break
      case 'westSiegeReveal':
        log(g,'守邺 · '+(t.lure?'开城诱敌':'奇袭粮道')+' 对 '+(t.force?'全力攻城':'分兵围城')+'，'+(t.force===t.lure?'守方获胜':'攻方获胜')+'。')
        if(t.force===t.lure){
          changeOne(g,playId,seat,'守邺')
          for(const id of t.ids)if(g.table.includes(id))(g.turn.westSiegeSpoils??={})[id]=seat
        }
        break
      case 'finishCard':{
        const recipient=g.turn.westSiegeSpoils?.[card]
        if(recipient==null)return false
        delete g.turn.westSiegeSpoils[card]
        if(!g.players[recipient].alive||!g.table.includes(card))return false
        moveToHand(g,recipient,card);break
      }
      case 'westUprightStart':
        selectMany(g,seat,'烈直',others(g,seat).filter(i=>areas(g,i)),2,{k:'westJustice',seat},{seats:true});break
      case 'westJustice':
        event(g,seat,'烈直')
        push(g,...selected.map((to:number)=>({k:'westJusticeCut',seat,to})))
        break
      case 'westJusticeCut':
        if(p.alive&&g.players[to].alive)chooseZone(g,seat,to,'烈直',{k:'discard',seat,name:'弃置'})
        break
      default:return false
    }
    return true
  },
  status(g,s,_privateView,add){
    const f=g.players[s].flags
    if(f.westPuppet)add({id:'westPuppet',label:'傀',sourceSeat:f.westPuppet-1,detail:'受伤后能触发骨疽，且可被蚕食消耗。'})
    if(f.westWound&&!f.westAscend)add({id:'westWound',label:'疽',value:f.westWound,detail:'积攒七枚后在准备阶段觉醒。'})
    if(f.westDelay)add({id:'westDelay',label:'烈直失效',tone:'negative',detail:'将在下个结束阶段恢复。'})
  }
}
