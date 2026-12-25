import type { Game, Task } from '../../../types'
import { ask, discard, label, moveToHand, opt, order, push, red, skill } from '../../../shared'
import { canSlash, playable, targets } from '../../../cards'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, usable } from '../west/core'
import { kind } from '../west/campaign'

import { asCard } from '../west/edict'
import { spendTurn, usedTurn, isDamage, selectTargets } from './common'

import { closeSlot, disabled } from '../../thunder'

const tricks=(g:Game,s:number)=>usable(g,s,true).filter(i=>kind(g,i)==='锦囊'&&isDamage(g.cards[i].name))
const weapons=(g:Game,s:number)=>others(g,s).filter(i=>!disabled(g,i,'武器'))
function roads(g:Game,t:Task,to:number){
  const seat=t.from,route=others(g,seat),pivot=route.indexOf(to)
  if(pivot<0)return false
  const next={...t,farRoute:true}
  const paths=[route.slice(0,pivot),route.slice(pivot+1).reverse()]
  const opts=paths.flatMap((path,i)=>!path.some(s=>usable(g,s,true).length)?[]:
    [opt('path:'+i,(i?'逆向':'顺向')+' · '+path.map(s=>g.players[s].name).join(' → '),{k:'farRoutePick',seat,to,path,next,shown:[]})])
  if(!opts.length)return false
  ask(g,seat,'飞径 · 选择沿途角色',[...opts,opt('pass','放弃',next)],{skill:'飞径'})
  return true
}
function revealPath(g:Game,t:Task){
  const {seat,shown}=t
  const hues:boolean[]=[]
  if(shown.length)reveal(g,'show','飞径',shown.map((v:{card:number})=>v.card),{seat,captions:shown.map((v:{who:number})=>g.players[v.who].name)})
  for(const {who,card} of shown){
    const hue=red(g,card,who)
    if(!hues.includes(hue))hues.push(hue)
  }
  push(g,...shown.map((v:{card:number})=>({k:'farDiscardOne',card:v.card})),{...t,k:'farRouteColor',hues})
}
function close(g:Game,s:number,targets:number[]){
  for(const to of targets)if(g.players[to].alive&&!disabled(g,to,'武器')){
    event(g,s,'摧阵',to);closeSlot(g,to,'武器')
  }
}
export const route:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,622,'飞径'))for(const id of tricks(g,s))if(playable(g,s,'杀',[id]))
      opts.push(opt('feijing:'+id,'飞径 · '+label(g,id)+'作杀',asCard(s,id,'杀','飞径')))
  },
  response(g,t,opts){
    const s=t.seat
    if(t.name==='杀'&&!t.handLocked&&owns(g,s,622,'飞径'))for(const id of tricks(g,s))
      opts.push(opt('feijing:'+id,'飞径 · '+label(g,id)+'作杀',{k:'payResponse',ids:[id],req:t,skill:'飞径',asNormal:true}))
  },
  changeTargets(g,t,current){
    if(t.name==='杀'&&!t.farRoute&&current.length===1&&owns(g,t.from,622,'飞径')&&usedTurn(g,t.from,'飞径')<2)
      return roads(g,t,current[0])
    return false
  },
  use(g,c,before,after){
    if(c.respondOnly)return
    if(c.name==='杀'&&owns(g,c.from,622,'骁戈')){
      if(g.turn.farPath&&c.playId!=null){
        ;(g.turn.farBao??={})[c.playId]=g.turn.farPath;delete g.turn.farPath
      }
      if(c.targets.length===1)after.push({k:'farFollowDuel',seat:c.from,to:c.targets[0]})
    }
    if(g.phase==='出牌阶段'&&g.active===c.from&&isDamage(c.name)&&owns(g,c.from,636,'摧阵')){
      for(const to of c.targets)if(to!==c.from&&!disabled(g,to,'武器')&&g.players[to].hand.length>=g.players[to].hp)
        before.push({k:'farCloseOffer',seat:c.from,to})
    }
  },
  drawBonus(g,s){return owns(g,s,636,'摧阵')?Math.min(3,1+g.players.filter((p,i)=>p.alive&&disabled(g,i,'武器')).length):0},
  defend(g,t){
    const {from,to,playId}=t
    const card=g.turn.farBao?.[playId]?.[to]
    if(card==null||from==null||!owns(g,from,622,'骁戈'))return false
    event(g,from,'骁戈',to)
    targetResult(g,playId,t.targetKey,'prevented','骁戈防止伤害',to)
    push(g,{k:'heal',from,to:from,n:1},{k:'farSalvage',seat:from,card})
    return true
  },
  handle(g,t){
    const {seat,from,to,card,selected,shown,path,next}=t
    switch(t.k){
      case 'farRoutePick':{
        if(!t.started){event(g,seat,'飞径',to);spendTurn(g,seat,'飞径')}
        if(!path.length){revealPath(g,t);break}
        const who=path[0],ids=usable(g,who,true)
        const resume={...t,started:true,path:path.slice(1)}
        if(!ids.length){push(g,resume);break}
        ask(g,who,'飞径 · 暗选一张手牌，待所有人选好时同时亮出',
          ids.map(i=>opt('card:'+i,label(g,i),{...resume,shown:[...shown,{who,card:i,hue:red(g,i,who)}]})),{skill:'飞径'})
        g.decision!.privateToActor=true;break
      }
      case 'farRouteColor':{
        const opts=t.hues.map((hue:boolean)=>opt(hue?'red':'black','追加弃置'+(hue?'红':'黑')+'牌的人',{...t,k:'farRouteAdd',hue}))
        if(opts.length)ask(g,seat,'飞径 · 选择追加的目标',[...opts,opt('pass','不追加',next)],{skill:'飞径'})
        else push(g,next)
        break
      }
      case 'farRouteAdd':{
        const extra:Record<number,number>={}
        for(const x of shown)if(x.hue===t.hue&&canSlash(g,seat,x.who,next.costs,true))extra[x.who]=x.card
        g.turn.farPath=extra
        push(g,{...next,frontierTargets:order(g,g.active).filter(i=>i===to||extra[i]!=null)});break
      }
      case 'farSalvage':if(g.discard.includes(card)&&g.players[seat].alive)moveToHand(g,seat,card);break
      case 'farFollowDuel':
        if(owns(g,seat,622,'骁戈')&&targets(g,seat,'决斗',[]).includes(to))
          push(g,{k:'duel',from:seat,to,startUse:true,uncounterable:false,name:'决斗',conversion:'骁戈'})
        break
      case 'deal':
        for(const s of order(g,g.active))if(owns(g,s,636,'摧阵'))push(g,{k:'farCloseOpening',seat:s})
        return false
      case 'farCloseOpening':selectTargets(g,seat,'摧阵',weapons(g,seat),3,{k:'farClose',seat});break
      case 'farCloseOffer':
        offer(g,seat,'摧阵',[{k:'farClose',seat,selected:[to]}]);break
      case 'farClose':close(g,seat,selected);break
      case 'afterDamage':
        if(!t.farRestored&&from!=null&&owns(g,to,636,'溃离')&&disabled(g,from,'武器')){
          event(g,to,'溃离',from);t.farRestored=true
          g.players[from].flags.closedSlots=g.players[from].flags.closedSlots.filter((s:string)=>s!=='武器')
        }
        return false
      default:return false
    }
    return true
  }
}

