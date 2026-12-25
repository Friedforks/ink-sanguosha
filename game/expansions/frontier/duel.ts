import type { Game, Task } from '../../types'
import { ask, discard, draw, emit, label, log, moveToHand, opt, push, red, skill } from '../../shared'
import { canSlash, targets } from '../../cards'
import { cardsOf, chooseCard, offer } from '../choices'
import { chooseZone } from '../picks'
import { owns } from './helpers'
import type { FrontierRules } from './contract'
import { event, usable } from './west/core'

export const mobileDuel=(g:Game)=>g.mode==='duel1v1'&&g.edition==='mobile'&&g.poolRevision===2
export function openingHand(g:Game,s:number){
  if(!mobileDuel(g)||!owns(g,s,300,'挫锐'))return 4
  const n=2+g.competition!.lineup[s].length
  g.players[s].flags.duelFirstJudge=true
  emit(g,{type:'skill',from:s,label:'挫锐',amount:n})
  return n
}
export function arrival(g:Game,s:number){
  if(mobileDuel(g)&&owns(g,s,301,'骁袭'))push(g,{k:'duelAmbush',seat:s})
}
const slash=(from:number,to:number,conversion:string)=>({k:'slash',name:'杀',from,to,conversion,physicals:[]})
const rivalCards=(g:Game,s:number)=>usable(g,s).filter(id=>!red(g,id,s)&&canSlash(g,s,1-s,[id],true))
export const duelRules:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,299,'谋诛')&&!g.turn.duelCommand&&g.players[1-s].hand.length)
      opts.push(opt('skill:谋诛','谋诛 · 令对手交出一张手牌',{k:'duelCommand',seat:s,to:1-s}))
  },
  use(g,c){
    if(!c.respondOnly&&c.name==='杀'&&c.from===g.active&&c.targets.includes(1-c.from)&&owns(g,1-c.from,301,'逆乱'))
      g.players[1-c.from].flags.duelAssault=g.turns
  },
  death(g,s,killer){
    if(owns(g,s,299,'延祸'))g.players[s].flags.duelLastCards=cardsOf(g,s).length
    if(killer!=null&&killer!==s&&owns(g,killer,300,'裂围')){
      event(g,killer,'裂围',s);draw(g,killer,3)
    }
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'judgmentPhase':
        if(!p.flags.duelFirstJudge||!owns(g,seat,300,'挫锐'))return false
        delete p.flags.duelFirstJudge
        event(g,seat,'挫锐');log(g,p.name+' 跳过首次判定阶段。');break
      case 'playPhase':delete g.turn.duelCommand;return false
      case 'duelCommand':
        if(!g.players[to].hand.length)break
        g.turn.duelCommand=true;event(g,seat,'谋诛',to)
        chooseCard(g,to,'谋诛','交给对手一张手牌',g.players[to].hand,{k:'duelConcede',seat,to},false)
        break
      case 'duelConcede':{
        moveToHand(g,seat,card)
        if(g.players[to].hand.length>=p.hand.length)break
        const opts=[]
        if(canSlash(g,to,seat,[],true))opts.push(opt('slash','视为使用杀',slash(to,seat,'谋诛')))
        if(targets(g,to,'决斗',[]).includes(seat))opts.push(opt('duel','视为使用决斗',{k:'duel',from:to,to:seat,name:'决斗',startUse:true,conversion:'谋诛'}))
        if(opts.length)ask(g,to,'谋诛 · 选择反击方式',opts,{skill:'谋诛'})
        break
      }
      case 'forestBurial':{
        const n=g.players[to].flags.duelLastCards,other=1-to
        if(!n||!cardsOf(g,other).length||t.duelRevenge)return false
        const resume={...t,duelRevenge:true}
        ask(g,to,'延祸 · 弃置对手至多'+n+'张牌？',[
          opt('invoke','发动延祸',{k:'duelRevenge',seat:to,to:other,n},resume),opt('pass','放弃',resume)
        ],{skill:'延祸'})
        break
      }
      case 'duelRevenge':
        if(t.n&&cardsOf(g,to).length)chooseZone(g,seat,to,'延祸',{k:'duelRevengeDrop',seat,n:t.n,name:'弃置'},'he')
        break
      case 'duelRevengeDrop':
        event(g,seat,'延祸',to);discard(g,card)
        if(t.n>1)push(g,{k:'duelRevenge',seat,to,n:t.n-1})
        break
      case 'duelAmbush':
        if(owns(g,seat,301,'骁袭')&&canSlash(g,seat,1-seat,[],true))offer(g,seat,'骁袭',[slash(seat,1-seat,'骁袭')])
        break
      case 'endPhase':{
        const owner=1-seat,q=g.players[owner]
        if(!owns(g,owner,301,'逆乱')||t.duelRevolt||!p.alive||p.hp<=q.hp&&q.flags.duelAssault!==g.turns)return false
        const ids=rivalCards(g,owner)
        if(!ids.length)return false
        push(g,{...t,duelRevolt:true})
        chooseCard(g,owner,'逆乱','可以用一张黑色牌对对手出杀',ids,{k:'duelRevolt',seat:owner,to:seat})
        break
      }
      case 'duelRevolt':
        event(g,seat,'逆乱',to)
        push(g,{k:'cardCommit',from:seat,chosen:[to],name:'杀',costs:[card],conversion:'逆乱',freeSlash:true})
        break
      default:return false
    }
    return true
  },
  status(g,s,_privateView,add){
    if(g.players[s].flags.duelFirstJudge)add({id:'duelFirstJudge',label:'挫锐',detail:'登场后的第一个判定阶段将被跳过。'})
  }
}

