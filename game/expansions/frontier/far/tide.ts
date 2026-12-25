import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, label, opt, order, push, red, skill } from '../../../shared'
import { targets } from '../../../cards'
import { toggleChain } from '../../../military'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, selectMany, usable } from '../west/core'

import { randomOne } from '../west/edict'
import { cardinal, batchGain } from './common'

const phases=['judgmentPhase','drawPhase','playPhase','discardPhase','endPhase','nextTurn']
const enabled=(g:Game,s:number,name:string)=>owns(g,s,662,name)&&(!g.players[s].flags.farTideMode||g.active===s)
const option=(g:Game,s:number,index:number)=>!g.players[s].flags.farTideMode||g.players[s].flags.farTideMode===index
const linked=(g:Game,s:number)=>{if(g.players[s]?.alive&&!g.players[s].flags.chained)toggleChain(g,s)}
function waveChoice(g:Game,s:number,to:number,selected:number[]){
  const give=batchGain(g,to,selected)
  if(!give.length)return
  event(g,s,'炽沄',to)
  const colors=give.map(id=>red(g,id,to))
  const opts:Option[]=[]
  if(option(g,s,1))opts.push(opt('show','展示同色手牌，受到一点火焰伤害',{k:'farWaveShow',seat:s,to,colors}))
  if(option(g,s,2))opts.push(opt('chain','令对方摸两张，自己连环',{k:'farWaveLink',seat:s,to}))
  ask(g,to,'炽沄 · 选择结算方式',opts,{skill:'炽沄'})
}
function waveReward(g:Game,s:number,seats:number[]){
  if(!enabled(g,s,'焰洄'))return
  const opts:Option[]=[]
  if(option(g,s,1))for(const to of seats)if(g.players[to].alive)
    opts.push(opt('target:'+to,'烧伤'+g.players[to].name,{k:'damage',from:s,to,n:1,name:'焰洄',nature:'fire'}))
  const n=g.turn.farShownSeats?.length??0
  if(option(g,s,2)&&n)opts.push(opt('draw','摸'+n+'张牌',{k:'draw',seat:s,n}))
  if(opts.length)ask(g,s,'焰洄 · 阶段结束',opts,{skill:'焰洄'})
}
function fire(g:Game,s:number,t:Task){
  const {to}=t
  const count=Math.ceil(cardsOf(g,to).length/2),ids=usable(g,to)
  const opts:Option[]=[]
  if(option(g,s,1))opts.push(opt('spread','本次后续传导伤害加一',{k:'farWaveSpread',seat:s,hit:t}))
  if(option(g,s,2))opts.push(opt('discard','弃'+count+'张，受伤后重新连环',{k:'farWaveHalf',seat:s,hit:t,n:Math.min(ids.length,count),ids}))
  ask(g,to,'焚涛 · 选择火焰伤害的结算方式',opts,{skill:'焚涛'})
}
export const tide:FrontierRules={
  shown(g,s,ids){
    if(s==null||!g.players.some((_,i)=>owns(g,i,662,'焰洄')))return
    g.turn.farShown=[...new Set([...(g.turn.farShown??[]),...ids])]
    g.turn.farShownSeats=[...new Set([...(g.turn.farShownSeats??[]),s])]
  },
  gain(g,s,ids){
    if(!ids.length||!g.turns||!enabled(g,s,'炽沄')||g.turn.farWaveFirst?.[s]===g.phase)return
    ;(g.turn.farWaveFirst??={})[s]=g.phase
    push(g,{k:'farWave',seat:s,movementTrigger:true})
  },
  use(g,c,pre){
    if(!c.respondOnly&&enabled(g,c.from,'焰洄')&&c.targets.length)
      pre.push({k:'farWaveReveal',seat:c.from,targets:c.targets})
  },
  defend(g,t){
    if(t.farTideChecked||t.nature!=='fire'||!g.players[t.to].flags.chained)return false
    const s=order(g,g.active).find(i=>i!==t.to&&enabled(g,i,'焚涛'))
    if(s==null)return false
    event(g,s,'焚涛',t.to)
    fire(g,s,{...t,farTideChecked:true})
    return true
  },
  status(g,s,_,add){
    const v=g.players[s].flags.farTideMode
    if(v)add({id:'farTideMode',label:'雄姿',value:v,detail:'炽沄、焰洄和焚涛仅自己的回合可用，保留第'+v+'项。'})
  },
  handle(g,t){
    const {seat,to,selected,targets,hit}=t,p=g.players[seat]
    if(phases.includes(t.k)&&!t.farWaveEnd&&g.turn.farWaveRewards){
      const rewards=g.turn.farWaveRewards
      delete g.turn.farWaveRewards
      return before(g,t,'farWaveEnd',...Object.keys(rewards).map(s=>({k:'farWaveReward',seat:+s,seats:rewards[s]})))
    }
    switch(t.k){
      case 'turnPreparation':
        if(!p.flags.farTideMode&&owns(g,seat,662,'雄姿'))return before(g,t,'farTideAsk',{k:'farTideAsk',seat})
        return false
      case 'farTideAsk':
        ask(g,seat,'雄姿 · 此后仅自己回合发动其余技能并摸两张牌',[
          opt('first','只保留第一项',{k:'farTideDo',seat,mode:1}),opt('second','只保留第二项',{k:'farTideDo',seat,mode:2}),opt('pass','不发动')
        ],{skill:'雄姿'});break
      case 'farTideDo':
        p.flags.farTideMode=t.mode;event(g,seat,'雄姿');draw(g,seat,2);break
      case 'farWave':
        if(enabled(g,seat,'炽沄')&&p.hand.length)chooseSeat(g,seat,'炽沄','交给一人手牌',others(g,seat),{k:'farWaveChoose',seat})
        break
      case 'farWaveChoose':
        selectMany(g,seat,'炽沄',p.hand,p.hand.length,{k:'farWaveDo',seat,to});break
      case 'farWaveDo':waveChoice(g,seat,to,selected);break
      case 'farWaveLink':linked(g,to);draw(g,seat,2);break
      case 'farWaveShow':{
        const ids=g.players[to].hand.filter(id=>t.colors.includes(red(g,id,to)))
        if(ids.length)reveal(g,'show','炽沄',ids,{seat:to})
        push(g,{k:'damage',from:seat,to,n:1,nature:'fire',name:'炽沄'});break
      }
      case 'farWaveReveal':
        chooseSeat(g,seat,'焰洄','展示一名目标的手牌',targets.filter((i:number)=>g.players[i].alive&&g.players[i].hand.length),{k:'farWaveLook',seat});break
      case 'farWaveLook':
        if(to===seat)chooseCard(g,seat,'焰洄','展示自己的牌',p.hand,{k:'farWaveShowOne',seat,to},false)
        else push(g,{k:'farWaveShowOne',seat,to,card:randomOne(g,g.players[to].hand)})
        break
      case 'farWaveShowOne':{
        if(t.card==null)break
        const seen=g.turn.farShown?.includes(t.card)
        event(g,seat,'焰洄',to)
        reveal(g,'show','焰洄',[t.card],{seat:to})
        const seats=(g.turn.farWaveRewards??={})[seat]??=[]
        if(seen&&cardinal(g,to,t.card)){discard(g,t.card);if(!seats.includes(to))seats.push(to)}
        break
      }
      case 'farWaveReward':waveReward(g,seat,t.seats);break
      case 'farWaveSpread':
        if(hit.chain){
          for(const pending of g.stack)if(pending.k==='militaryChainHit'&&pending.chainOrigin===hit.chainOrigin)pending.n++
        }else hit.farSpread=(hit.farSpread??0)+1
        push(g,hit);break
      case 'farWaveHalf':
        push(g,{...hit,farTideReset:true})
        if(t.n)selectMany(g,hit.to,'焚涛',t.ids,t.n,{k:'westDiscard',seat:hit.to},{min:t.n,mandatory:true})
        break
      case 'afterDamage':
        if(t.farTideReset){delete t.farTideReset;linked(g,to)}
        return false
      default:return false
    }
    return true
  }
}

