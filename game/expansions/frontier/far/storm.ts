import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { targets } from '../../../cards'
import { toggleChain } from '../../../military'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { event, slash, usable } from '../west/core'
import { kind } from '../west/campaign'

import { randomOne } from '../west/edict'
import { spendTurn, usedTurn } from './common'

function storm(g:Game,s:number,kind:'attack'|'defense'){
  const f=g.players[s].flags
  event(g,s,'驭雳')
  if(!f.farExhausted)return
  f.farExhausted[kind]=true
  if(f.farExhausted.attack&&f.farExhausted.defense)delete f.farExhausted
}
function seals(g:Game,t:Task){
  const {seat,to,chosen}=t,q=g.players[to]
  if(!q.alive)return
  const choices=['封锁非锁定技','交一张装备牌','增伤一点','随机弃牌'].flatMap((name,i)=>{
    if(chosen.includes(i)||i===1&&!cardsOf(g,to).some(id=>kind(g,id)==='装备')||i===3&&!usable(g,to).length)return []
    return [opt('mode:'+i,name,{...t,k:'farThunderApply',index:i})]
  })
  choices.push(opt('done',chosen.length?'完成':'不选并进入连环',{...t,k:'farThunderDone'}))
  ask(g,to,'霆威 · 每选一项令其失去一枚霆',choices,{skill:'霆威'})
}
function thunderHit(g:Game,t:Task){
  const {seat,to,index,playId}=t,q=g.players[to]
  g.players[seat].flags.farBolts--
  const next={...t,k:'farThunderCost',chosen:[...t.chosen,index]}
  if(index===1){
    chooseCard(g,to,'霆威','交出一张装备牌',cardsOf(g,to).filter(id=>kind(g,id)==='装备'),{k:'farThunderGift',seat,to,next},false)
    return
  }
  push(g,next)
  if(index===0)q.flags.farThunderSeal={turn:g.turns,source:seat}
  if(index===2)(g.turn.farThunderPlus??={})[playId+':'+to]=true
  if(index===3){
    const id=randomOne(g,usable(g,to))
    if(id!=null)discard(g,id)
  }
}
function neighbours(g:Game,s:number){
  const arr=others(g,s)
  return arr.length>1?[arr[0],arr.at(-1)!]:arr
}
function openRoad(g:Game,s:number){
  return owns(g,s,658,'驱乘')
}
function attackNext(g:Game,t:Task){
  const {seat,to,playId}=t
  if(!openRoad(g,seat)||!g.players[to]?.alive||g.turn.farRampage?.[playId])return
  // Preserve the initial direction even if all intervening targets are immune.
  // Capture visited seats so a swap during a response cannot send the slash back.
  const direction=t.ride?.direction??(others(g,seat)[0]===to?1:-1)
  const visited=[...(t.ride?.visited??[seat]),to]
  const i=others(g,to).at(direction===1?0:-1)
  if(i==null||visited.includes(i))return
  event(g,seat,'驱乘',to)
  if(g.active===seat&&!t.extra)g.turn.slashes=Math.max(0,g.turn.slashes-1)
  push(g,{k:'slash',from:seat,to:i,name:'杀',conversion:'驱乘',black:false,physicals:[],ignoreDistance:true,ride:{direction,visited}})
}
function damage(g:Game,t:Task){
  const {from,to,playId}=t
  if(from!=null&&!t.chain&&!t.farThunder&&owns(g,from,657,'驭雳')){
    t.farThunder=true
    if(t.nature==='thunder')t.n=(t.n??1)+1
    else t.nature='thunder'
    storm(g,from,'attack')
  }
  if(!t.chain&&!t.farAmplified&&g.turn.farThunderPlus?.[playId+':'+to]){
    t.farAmplified=true;t.n=(t.n??1)+1
  }
  if(!t.farRide&&!t.chain&&from!=null&&t.name==='杀'&&owns(g,from,658,'羌勇')){
    t.farRide=true
    const count=Math.max(1,usedTurn(g,from,'羌勇'))
    push(g,{k:'farRideStrip',seat:from,to,count,next:t})
    return true
  }
  return false
}
export const stormRules:FrontierRules={
  prohibit(g,s,to,name){return name==='杀'&&openRoad(g,s)&&!neighbours(g,s).includes(to)},
  freeRange(g,s,_,name){return name==='杀'&&openRoad(g,s)},
  event(g,e){
    if(e.type==='damage'&&e.from!=null&&e.playId!=null&&openRoad(g,e.from))(g.turn.farRampage??={})[e.playId]=true
  },
  use(g,c,steps,after){
    if(c.respondOnly||c.name!=='杀')return
    if(owns(g,c.from,657,'霆威')&&c.targets.length)steps.push({k:'farThunder',seat:c.from,playId:c.playId,targets:c.targets})
    if(owns(g,c.from,658,'羌勇'))spendTurn(g,c.from,'羌勇')
    if(c.targets.length===1&&openRoad(g,c.from))after.push({k:'farRideFollow',seat:c.from,to:c.targets[0],playId:c.playId,extra:c.conversion==='驱乘',ride:c.ride??{direction:others(g,c.from)[0]===c.targets[0]?1:-1,visited:[c.from]}})
  },
  beforeHp(g,t,n){
    if(t.nature!=='thunder'||!owns(g,t.to,657,'驭雳'))return n
    storm(g,t.to,'defense');draw(g,t.to,n)
    return 0
  },
  endPlay(g,s,steps){
    const f=g.players[s].flags
    if(owns(g,s,657,'寂灭')&&f.farBolts>=8&&!f.farExhausted)steps.push({k:'farStormEnd',seat:s})
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(f.farBolts)add({id:'farBolts',label:'霆',value:f.farBolts,detail:'出牌阶段结束时，可消耗八枚发动寂灭。'})
    if(f.farExhausted)add({id:'farStormEnd',label:'寂灭',detail:'重新发动还需驭雳'+(!f.farExhausted.attack?'造成雷伤':'')+(!f.farExhausted.defense?'防止雷伤':'')+'。'})
    if(f.farThunderSeal)add({id:'farThunderSeal',label:'霆威',sourceSeat:f.farThunderSeal.source,detail:'非锁定技失效至下个回合结束。'})
  },
  handle(g,t){
    const {seat,to,playId,card,next}=t,p=g.players[seat]
    switch(t.k){
      case 'damage':return damage(g,t)
      case 'farThunder':
        chooseSeat(g,seat,'霆威','获得四枚霆并指定杀的一名目标',t.targets.filter((i:number)=>g.players[i].alive),{k:'farThunderDo',seat,playId})
        break
      case 'farThunderDo':event(g,seat,'霆威',to);p.flags.farBolts=(p.flags.farBolts??0)+4;seals(g,{...t,chosen:[]});break
      case 'farThunderCost':seals(g,t);break
      case 'farThunderApply':thunderHit(g,t);break
      case 'farThunderGift':moveToHand(g,seat,card);push(g,next);break
      case 'farThunderDone':if(!t.chosen.length&&!g.players[to].flags.chained)toggleChain(g,to);break
      case 'farStormEnd':
        chooseSeat(g,seat,'寂灭','消耗八枚霆，造成等于目标体力上限的伤害',order(g,seat),{k:'farStormCommit',seat});break
      case 'farStormCommit':
        p.flags.farBolts-=8;p.flags.farExhausted={};event(g,seat,'寂灭',to)
        push(g,{k:'damage',from:seat,to,n:g.players[to].maxHp,name:'寂灭'});break
      case 'nextTurn':
        if(p.flags.farThunderSeal?.turn<g.turns)delete p.flags.farThunderSeal
        return false
      case 'farRideFollow':attackNext(g,t);break
      case 'farRideStrip':
        if(t.count&&cardsOf(g,to).length&&p.alive&&g.players[to].alive)
          chooseZone(g,seat,to,'羌勇',{...t,k:'farRidePay'},'he')
        else{
          event(g,seat,'羌勇',to)
          if(!g.players[to].hand.length)next.n=(next.n??1)+1
          push(g,next)
        }
        break
      case 'farRidePay':
        discard(g,card);push(g,{...t,k:'farRideStrip',count:t.count-1});break
      default:return false
    }
    return true
  }
}

