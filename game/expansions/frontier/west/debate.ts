import type { Game, Task } from '../../../types'
import { ask, label, opt, order, push, skill } from '../../../shared'
import { targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { currentPlay } from '../../../resolution'
import { chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { contestRank } from '../../mobile-debate'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, contest, event } from './core'

const canDebate=(g:Game,s:number,i:number)=>i!==s&&g.players[i].hand.length>0&&!skill(g,i,'谦节')
function request(g:Game,t:Task){
  const seat=t.targets.find((i:number)=>!t.westRequested?.includes(i)&&owns(g,i,132,'求援'))
  if(seat==null)return false
  const others=order(g,seat).filter(i=>i!==t.from&&!t.targets.includes(i))
  if(!others.length)return false
  const next={...t,westRequested:[...(t.westRequested??[]),seat]}
  ask(g,seat,'求援 · 另选一人交给你闪，或一起成为杀的目标',[
    ...others.map(to=>opt('target:'+to,g.players[to].name,{k:'westAppealHelp',seat,to,next})),opt('pass','放弃',next)
  ],{skill:'求援'})
  return true
}
export const debate:FrontierRules={
  distance(g,from,to){return from===g.active&&g.turn.westFear?.includes(to)?-Infinity:0},
  prohibit(g,from,to){return from===g.active&&from!==to&&!!g.turn.westFeared},
  blocked(g,seat,name){return seat===g.active&&g.turn.westNoTricks&&['锦囊','延时'].includes(ruleFor(name).type)},
  response(g,t,opts){
    if(t.seat===g.active&&g.turn.westNoTricks&&!t.respondOnly&&['锦囊','延时'].includes(ruleFor(t.name)?.type))opts.splice(0)
  },
  changeTargets(g,t,current){
    const s=t.from
    if(s!==g.active||!g.turn.westTalk||!['基本','锦囊'].includes(ruleFor(t.name).type))return false
    delete g.turn.westTalk
    const candidates=['桃','酒','无中生有'].includes(t.name)?
      others(g,s).filter(i=>t.name!=='桃'||g.players[i].hp<g.players[i].maxHp):targets(g,s,t.name,t.costs)
    const extra=candidates.filter(i=>!current.includes(i)&&t.name!=='借刀杀人')
    ask(g,s,'巧说 · 可增加或减少一个目标',[
      ...extra.map(i=>opt('target:'+i,'增加 '+g.players[i].name,{...t,frontierTargets:[...current,i]})),
      ...current.map(i=>opt('remove:'+i,'移除 '+g.players[i].name,{...t,frontierTargets:current.filter(j=>j!==i)})),
      opt('pass','保留原目标',t)
    ],{skill:'巧说',selectedSeats:current})
    return true
  },
  handle(g,t){
    const {seat,to,card,next}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        if(t.westAnxiety||!p.hand.length||skill(g,seat,'谦节'))return false
        const tasks=others(g,seat).filter(i=>owns(g,i,132,'惴恐')&&g.players[i].hp<g.players[i].maxHp&&g.players[i].hand.length)
          .map(i=>({k:'westAnxiety',seat:i,to:seat}))
        return tasks.length>0&&before(g,t,'westAnxiety',...tasks)
      }
      case 'westAnxiety':
        if(p.hand.length&&canDebate(g,seat,to))offer(g,seat,'惴恐',[{k:'westFearContest',seat,to}])
        break
      case 'westFearContest':
        contest(g,seat,to,'惴恐',{k:'westFearResult',seat,to})
        break
      case 'westFearResult':
        if(t.won){g.turn.mobileOnlySelf=true;g.turn.westFeared=true}
        else (g.turn.westFear??=[]).push(seat)
        break
      case 'cardSlashGroup':return request(g,t)
      case 'westAppealHelp':{
        event(g,seat,'求援',to)
        const ids=g.players[to].hand.filter(id=>g.cards[id].name==='闪')
        if(!ids.length){push(g,{k:'westAppealJoin',to,next});break}
        ask(g,to,'求援 · 交给'+p.name+'一张闪，或成为杀的额外目标',[
          ...ids.map(card=>opt('card:'+card,label(g,card),{k:'moveHand',to:seat,card},next)),
          opt('pass','成为额外目标',{k:'westAppealJoin',to,next})
        ],{skill:'求援'})
        break
      }
      case 'westAppealJoin':{
        const active=currentPlay(g,next.playId)
        const targets=[...next.targets,to]
        if(active){
          const key=active.targets.length
          active.targets.push({key,seat:to,originalSeat:to,state:'pending'})
          active.order=order(g,g.active).flatMap(i=>active.targets.filter(row=>row.seat===i).map(row=>row.key))
        }
        if(g.lastPlay?.playId===next.playId&&g.lastPlay)g.lastPlay.targets=targets
        push(g,{...next,targets})
        break
      }
      case 'playPhase':
        if(g.turn.skipPlay||!p.hand.length||!owns(g,seat,127,'巧说'))return false
        return before(g,t,'westChat',{k:'westChat',seat})
      case 'westChat':
        chooseSeat(g,seat,'巧说','选择拼点对象',others(g,seat).filter(i=>canDebate(g,seat,i)),{k:'westDebate',seat})
        break
      case 'westDebate':
        event(g,seat,'巧说',to)
        contest(g,seat,to,'巧说',{k:'westDebateResult',seat})
        break
      case 'westDebateResult':
        if(t.won)g.turn.westTalk=true
        else g.turn.westNoTricks=true
        break
      case 'fireContestReveal':{
        if(t.westClaim)return false
        const list=[seat,to].filter(i=>owns(g,i,127,'纵适'))
        if(!list.length)return false
        const left=contestRank(g,seat,t.first),right=contestRank(g,to,t.second)
        push(g,{...t,westClaim:true},...list.map(i=>({k:'westClaim',seat:i,card:left===right?(i===seat?t.first:t.second):left<right?t.first:t.second})))
        break
      }
      case 'westClaim':
        if(g.discard.includes(card))offer(g,seat,'纵适',[{k:'moveHand',to:seat,card}])
        break
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    if(g.active===seat&&g.turn.westNoTricks)add({id:'westNoTricks',label:'巧说',detail:'本回合不能使用锦囊。',tone:'negative'})
    if(g.active===seat&&g.turn.westTalk)add({id:'westTalk',label:'巧说',detail:'下一张基本牌或普通锦囊可增加或移去一个目标。'})
    if(g.turn.westFear?.includes(seat))add({id:'westFear',label:'惴恐',sourceSeat:g.active,detail:'本回合当前行动者与你的距离固定为一。'})
  }
}
