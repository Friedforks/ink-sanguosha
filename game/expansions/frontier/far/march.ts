import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, remove, skill } from '../../../shared'
import { targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, off, pay, selectMany, slash, spent, usable } from '../west/core'
import { kind } from '../west/campaign'

import { face } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { changeOne } from '../east/contests'
import { spendTurn, usedTurn, cardinal, take, isDamage, category } from './common'

import { disabled } from '../../thunder'
import { addToEquip } from '../../../shared'
import { cartAt } from '../north/siege'

function suitOf(g:Game,s:number,ids:number[]){
  const suits=new Set(ids.map(i=>effectiveSuit(g,s,i)))
  return suits.size===1?[...suits][0]:undefined
}
function authority(g:Game,s:number){
  if(!owns(g,s,632,'令法'))return
  if(g.round>2){
    off(g,s,'令法')
    if(!skill(g,s,'治暗',true))grant(g,s,'治暗')
    if(!skill(g,s,'奸雄',true))grant(g,s,'奸雄')
    event(g,s,'令法')
  }else offer(g,s,'令法',[{k:'farLawSet',seat:s}])
}
function territory(g:Game,t:Task){
  const {seat,to,card}=t
  if(usedTurn(g,seat,'治暗')||!owns(g,seat,632,'治暗')||!g.players[to].alive)return
  const opts=[opt('hit','对使用者造成一点伤害',{...t,k:'farEnforce',mode:'hit'})]
  if(card!=null&&g.players.some(p=>p.equip.includes(card)||p.judge.includes(card))){
    opts.push(opt('discard','弃掉这张牌',{...t,k:'farEnforce',mode:'discard'}))
    if(usable(g,seat,true).length)opts.push(opt('take','弃一张手牌后取得这张牌',{...t,k:'farEnforceTake'}))
  }
  ask(g,seat,'治暗 · 他人使用装备或延时锦囊',[...opts,opt('pass','放弃')],{skill:'治暗'})
}
function rescueCost(g:Game,t:Task){
  const {seat,to}=t
  if(!g.players[seat].alive)return
  const ids=t.give?cardsOf(g,to):usable(g,to)
  const opts=ids.map(id=>opt('card:'+id,label(g,id),t.give?{k:'moveHand',card:id,to:seat}:{k:'farDiscardOne',seat:to,card:id}))
  const failure={k:'damage',from:seat,to,n:1,name:'令法'}
  if(!opts.length){push(g,failure);return}
  ask(g,to,'令法 · '+(t.give?'交出一张牌':'弃一张牌'),[...opts,opt('pass','承受一点伤害',failure)],{skill:'令法'})
}
function march(g:Game,s:number,other:number,after:Task[]){
  if(s===other||!owns(g,s,647,'冲垒')||g.active!==s||g.phase!=='出牌阶段'||usedTurn(g,s,'冲垒')>=others(g,s).length)return
  after.push({k:'farCharge',seat:s,to:other})
}
function wall(g:Game,s:number,to:number,n:number){
  const cost=usable(g,to),opts=[opt('hit','受到一点伤害',{k:'damage',from:s,to,n:1,name:'荡势'})]
  if(cost.length>=n)opts.push(opt('discard','弃置'+n+'张牌',{k:'farWallPay',seat:s,to,n,cost}))
  ask(g,to,'荡势 · 选择结果',opts,{skill:'荡势'})
}
function give(g:Game,t:Task){
  const {seat,to,card}=t,suit=effectiveSuit(g,seat,card)
  moveToHand(g,to,card)
  const opts=cardsOf(g,to).filter(i=>i!==card&&effectiveSuit(g,to,i)===suit)
    .map(i=>opt('card:'+i,'交还'+label(g,i),{k:'moveHand',to:seat,card:i}))
  ask(g,to,'堕洄 · 交还另一张'+suit+'牌或令对方摸一张',[...opts,opt('draw','令其摸牌',{k:'draw',seat,n:1})],{skill:'堕洄'})
}
const slots=['武器','防具','+1马','-1马']
function trap(g:Game,t:Task){
  const {seat,to,card,retort}=t
  if(!g.players[to].alive||!g.players[seat].alive)return
  const opts=[opt('draw','发动者摸一张，目标弃牌',{...t,k:'farTrapPay'})]
  if(card!=null&&slots.some(type=>!disabled(g,to,type)))opts.push(opt('place','将杀置入目标装备栏',{...t,k:'farTrapPlan'}))
  if(!retort)opts.push(opt('pass','不发动'))
  ask(g,retort?to:seat,'陷坚 · 指定收益',opts,{skill:'陷坚'})
}
function place(g:Game,t:Task){
  const {seat,to,card,slot}=t,p=g.players[to]
  if(disabled(g,to,slot)||!p.alive||!g.discard.includes(card))return
  const old=p.equip.find(i=>ruleFor(g.cards[i].name).type===slot)
  if(old!=null)discard(g,old,'move')
  if(cartAt(g,to)||(old!=null&&p.equip.includes(old)))return
  remove(g,card)
  ;(p.flags.farTraps??={})[card]={source:seat,name:g.cards[card].name}
  g.cards[card]={...g.cards[card],name:'陷坚·'+slot}
  addToEquip(g,to,card);event(g,seat,'陷坚',to)
}
function siege(g:Game,s:number){
  return s!==g.active&&g.phase==='出牌阶段'&&owns(g,g.active,647,'冲垒')
}
function restricted(g:Game,s:number,name:string,costs:number[]){
  return name!=='闪'&&siege(g,s)&&costs.some(id=>cardinal(g,s,id)&&kind(g,id)!=='基本')
}
export const marchRules:FrontierRules={
  blockedResponse:restricted,
  options(g,s,opts){
    if(owns(g,s,650,'跃渊')&&g.players[s].flags.farSuits?.length&&!spent(g,'跃渊'))
      action(opts,s,'跃渊','按记录花色摸牌并清除一种','farLeap')
  },
  gain(g,s,ids){
    if((s!==g.active||g.phase!=='出牌阶段')&&owns(g,s,650,'藏铗')){
      const f=g.players[s].flags;f.farSuits=[...new Set([...(f.farSuits??[]),...ids.map(i=>effectiveSuit(g,s,i))])]
    }
  },
  loss(g,s,id,zone){
    const traps=g.players[s].flags.farTraps
    if(zone!=='equip'||!traps?.[id])return
    // Only a direct equipment-to-equipment move preserves the installed slot.
    ;(g.turn.farTrapMoving??={})[id]={trap:traps[id],face:g.cards[id].name}
    g.cards[id]={...g.cards[id],name:traps[id].name}
    delete traps[id]
    for(const seat of order(g,g.active))if(owns(g,seat,649,'折锐'))
      push(g,{k:'skillEvent',seat,name:'折锐',to:s},{k:'damage',from:seat,to:s,n:1,name:'折锐'})
  },
  equip(g,s,id){
    const moving=g.turn.farTrapMoving?.[id]
    if(!moving)return
    ;(g.players[s].flags.farTraps??={})[id]=moving.trap
    g.cards[id]={...g.cards[id],name:moving.face}
    delete g.turn.farTrapMoving[id]
  },
  blocked(g,s,name,costs){
    if(restricted(g,s,name,costs))return true
    if(s!==g.active||g.phase!=='出牌阶段'||!owns(g,s,650,'藏铗'))return false
    const suit=suitOf(g,s,costs)
    return !!suit&&!g.players[s].flags.farSuits?.includes(suit)
  },
  response(g,t,opts){
    if(t.name!=='闪'||t.handLocked||!siege(g,t.seat))return
    for(const id of usable(g,t.seat,true))if(kind(g,id)!=='基本')
      opts.push(opt('chonglei:'+id,'冲垒 · '+label(g,id)+'作闪',{k:'payResponse',req:t,ids:[id],skill:'冲垒'}))
  },
  use(g,c,steps,after){
    const {from,name,ids,targets,playId}=c
    if(c.response&&c.respondTo!=null){
      march(g,c.respondTo,from,after)
      march(g,from,c.respondTo,after)
    }
    if(c.respondOnly)return
    const type=ruleFor(name)?.type
    if(name==='杀'||name==='桃'||type==='延时'||category(name)==='装备'){
      for(const seat of others(g,from)){
        if(owns(g,seat,632,'令法')&&oncePerRound(g,seat,'令法')&&name===(g.round===1?'杀':'桃'))
          (name==='桃'?after:steps).push({k:'farLawPay',seat,to:from,give:name==='桃'})
        if((type==='延时'||category(name)==='装备')&&owns(g,seat,632,'治暗')&&!usedTurn(g,seat,'治暗'))
          after.push({k:'farLawWatch',seat,to:from,card:ids[0]})
      }
    }
    if(isDamage(name)&&owns(g,from,647,'荡势')&&targets.some(i=>i!==from))
      after.push({k:'farWall',seat:from,targets})
    if(name==='杀'&&targets.length){
      const card=ids.length===1&&slash(g.cards[ids[0]].name)?ids[0]:undefined
      if(targets.length===1&&owns(g,from,649,'陷坚')){
        steps.push({k:'farTrap',seat:from,to:targets[0],card,playId})
        after.push({k:'farTrapInstall',seat:from,to:targets[0],card,playId})
      }
      if(g.players[from].equip.some(id=>g.players[from].flags.farTraps?.[id]))for(const seat of order(g,from))
        if(owns(g,seat,649,'折锐')){
          steps.push({k:'farRetort',seat,to:from,card,playId})
          after.push({k:'farTrapInstall',seat,to:from,card,playId})
        }
    }
    for(const to of targets)if(to!==from&&owns(g,to,650,'藏铗')){
      const suit=suitOf(g,from,ids)
      if(suit&&!g.players[to].flags.farSuits?.includes(suit))steps.push({k:'farFang',seat:to,to:from,playId})
    }
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(f.farSuits?.length)add({id:'farFang',label:'藏铗',value:f.farSuits.length,detail:'已记录 '+f.farSuits.join('、')+'。'})
    if(oncePerRound(g,s,'令法'))add({id:'farLaw',label:'令法',detail:g.round===1?'他人用杀需额外弃牌。':'他人用桃后需给牌。'})
    if(f.farTraps)for(const [id,m] of Object.entries(f.farTraps) as [string,{source:number;name:string}][])
      add({id:'farTrap'+id,label:'陷坚',sourceSeat:m.source,detail:'原牌为'+m.name+'。离开装备栏时触发折锐。'})
  },
  handle(g,t){
    if(g.turn.farTrapMoving)delete g.turn.farTrapMoving
    const {seat,to,card,selected,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        if(t.farDecree||!p.alive)return false
        const jobs:Task[]=[]
        for(const i of order(g,seat)){
          if(owns(g,i,632,'令法')&&!oncePerRound(g,i,'令法询问'))jobs.push({k:'farLaw',seat:i})
          if(i!==seat&&owns(g,i,650,'堕洄')&&cardsOf(g,seat).length)jobs.push({k:'farCircle',seat,to:i})
        }
        return jobs.length?before(g,t,'farDecree',...jobs):false
      }
      case 'farLaw':markRound(g,seat,'令法询问');authority(g,seat);break
      case 'farLawSet':markRound(g,seat,'令法');break
      case 'farLawPay':rescueCost(g,t);break
      case 'farLawWatch':territory(g,t);break
      case 'farEnforceTake':
        chooseCard(g,seat,'治暗','弃手牌取牌',usable(g,seat,true),{...t,k:'farEnforce',mode:'take',loot:card});break
      case 'farEnforce':
        spendTurn(g,seat,'治暗');event(g,seat,'治暗',to)
        if(t.mode==='hit')push(g,{k:'damage',from:seat,to,n:1,name:'治暗'})
        else if(t.mode==='discard')discard(g,card)
        else {discard(g,card);moveToHand(g,seat,t.loot)}
        break
      case 'farCharge':
        if(p.alive&&g.players[to].alive&&cardsOf(g,to).length&&usedTurn(g,seat,'冲垒')<others(g,seat).length){
          spendTurn(g,seat,'冲垒');event(g,seat,'冲垒',to)
          chooseZone(g,seat,to,'冲垒',{k:'farChargeGain',seat,to},'he')
        }
        break
      case 'farChargeGain':moveToHand(g,seat,card);break
      case 'farWall':
        if(p.alive)chooseSeat(g,seat,'荡势','令本次的一名目标角色选择',t.targets.filter((i:number)=>i!==seat&&g.players[i].alive),{k:'farWallChoose',seat});break
      case 'farWallChoose':
        event(g,seat,'荡势',to)
        if(!oncePerRound(g,seat,'荡势')){markRound(g,seat,'荡势');p.flags.farWall=0}
        wall(g,seat,to,Math.max(1,p.flags.farWall))
        break
      case 'farWallPay':
        p.flags.farWall++;selectMany(g,to,'荡势',t.cost,t.n,{k:'westDiscard',seat:to},{min:t.n,mandatory:true});break
      case 'farRetort':offer(g,seat,'折锐',[{...t,k:'farTrap',retort:true}]);break
      case 'farTrap':trap(g,t);break
      case 'farTrapPay':{
        const q=g.players[to],ids=usable(g,to)
        const count=Math.min(ids.length,Math.max(1,q.equip.length+q.judge.length))
        event(g,seat,'陷坚',to);draw(g,seat,1)
        selectMany(g,to,'陷坚',ids,count,{k:'westDiscard',seat:to},{min:count,mandatory:true})
        break
      }
      case 'farTrapPlan':(g.turn.farTrapPlaces??={})[playId+':'+to]=true;break
      case 'farTrapInstall':{
        if(!g.turn.farTrapPlaces?.[playId+':'+to]||card==null||!g.discard.includes(card)||!p.alive||!g.players[to].alive)break
        const opts=slots.filter(type=>!disabled(g,to,type)).map(slot=>opt('slot:'+slot,slot,{...t,k:'farTrapSet',slot}))
        if(opts.length)ask(g,seat,'陷坚 · 选择装备栏',opts,{skill:'陷坚'})
        break
      }
      case 'farTrapSet':place(g,t);break
      case 'farCircle':chooseCard(g,seat,'堕洄','可交给'+g.players[to].name+'一张牌',cardsOf(g,seat),{k:'farCircleGive',seat,to});break
      case 'farCircleGive':event(g,to,'堕洄',seat);give(g,t);break
      case 'farLeap':
        pay(g,'跃渊');event(g,seat,'跃渊');draw(g,seat,p.flags.farSuits.length)
        ask(g,seat,'跃渊 · 清除一条花色记录',p.flags.farSuits.map((suit:string)=>opt('suit:'+suit,suit,{k:'farLeapErase',seat,suit})),{skill:'跃渊'})
        break
      case 'farLeapErase':p.flags.farSuits=p.flags.farSuits.filter((s:string)=>s!==t.suit);break
      case 'farFang':{
        const opts=usable(g,to).map(id=>opt('card:'+id,'弃置'+label(g,id),{k:'farDiscardOne',seat:to,card:id}))
        event(g,seat,'藏铗',to)
        if(opts.length)ask(g,to,'藏铗 · 须另弃牌方可生效',[...opts,opt('pass','对其无效',{k:'farFangCancel',seat,playId})],{skill:'藏铗'})
        else changeOne(g,playId,seat,'藏铗')
        break
      }
      case 'farFangCancel':changeOne(g,playId,seat,'藏铗');break
      default:return false
    }
    return true
  }
}

