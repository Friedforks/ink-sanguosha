import type {Game} from '../../../types'
import {discard,draw,opt,order,push} from '../../../shared'
import {toggleChain} from '../../../military'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {owns} from '../helpers'
import type {FrontierRules} from '../contract'
import {canDiscard,mark,precede,spend,used} from './common'

const allies=(g:Game,i:number,j:number)=>g.players[i].faction===g.players[j].faction
const joinable=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>!g.players[i].flags.chained)
const linked=(g:Game,seat:number)=>order(g,seat).filter(i=>g.players[i].flags.chained&&cardsOf(g,i).length)

export const pairsRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,323,'断绁')&&!used(g,'断绁')&&joinable(g,seat).length)
      out.push(opt('skill:断绁','断绁 · 与另一人连环',{k:'eastBindPair',seat}))
  },
  loss(g,to,_,zone){
    if(zone!=='hand'||!g.players[to].alive||g.players[to].hand.length)return
    const jobs=[]
    if(owns(g,to,318,'死谏'))jobs.push({k:'eastLastAdvice',seat:to})
    if(to!==g.active)for(const seat of order(g,g.active))if(allies(g,to,seat)&&owns(g,seat,320,'守成'))
      jobs.push({k:'eastSustain',seat,to})
    push(g,...jobs)
  },
  death(g,to){
    for(const seat of targetsOf(g,to))if(allies(g,to,seat)&&owns(g,seat,318,'随势')){
      mark(g,seat,'随势',to)
      push(g,{k:'loseHp',to:seat,n:1,name:'随势'})
    }
  },
  event(g,e){
    if(e.type==='damage'&&e.from!=null)(g.turn.eastBrokenTruce??={})[e.from]=true
  },
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat]
    switch(t.k){
      case 'dying':
        if(t.eastTrend||from==null||g.players[to].hp>0)return false
        t.eastTrend=true
        for(const i of order(g,g.active))if(i!==to&&allies(g,i,from)&&owns(g,i,318,'随势')){
          mark(g,i,'随势',to)
          draw(g,i,1)
        }
        return false
      case 'discardPhase':
        if(!owns(g,seat,320,'生息')||g.turn.eastBrokenTruce?.[seat])return false
        return precede(g,t,'eastBreathe',[{k:'eastBreathe',seat}])
      case 'endPhase':
        if(!owns(g,seat,323,'奋命')||!p.flags.chained||!linked(g,seat).length)return false
        return precede(g,t,'eastPairSweep',[{k:'eastPairSweep',seat}])
      case 'eastLastAdvice':
        if(owns(g,seat,318,'死谏'))chooseSeat(g,seat,'死谏','弃置哪一人的牌',
          targetsOf(g,seat).filter(i=>cardsOf(g,i).length),{k:'eastAdviceDiscard',seat})
        break
      case 'eastAdviceDiscard':
        mark(g,seat,'死谏',to)
        push(g,{k:'cardChooseFrom',name:'死谏',from:seat,to,allowJudge:false,more:1})
        break
      case 'eastBreathe':offer(g,seat,'生息',[{k:'draw',seat,n:2}]);break
      case 'eastSustain':
        if(g.players[to].alive&&!g.players[to].hand.length&&owns(g,seat,320,'守成'))
          offer(g,seat,'守成',[{k:'draw',seat:to,n:1}])
        break
      case 'eastBindPair':
        chooseSeat(g,seat,'断绁','选择未横置的角色',joinable(g,seat),{k:'eastBindLink',seat})
        break
      case 'eastBindLink':
        spend(g,'断绁');mark(g,seat,'断绁',to)
        for(const i of [to,seat])if(!g.players[i].flags.chained)toggleChain(g,i)
        break
      case 'eastPairSweep':
        offer(g,seat,'奋命',linked(g,seat).map(i=>({k:'eastPairDiscard',seat,to:i})))
        break
      case 'eastPairDiscard':
        if(p.alive&&g.players[to].alive&&g.players[to].flags.chained){
          if(to===seat)chooseCard(g,seat,'奋命','弃置你自己的一张牌',canDiscard(g,seat),{k:'eastSelfSweep'},false)
          else push(g,{k:'cardChooseFrom',name:'奋命',from:seat,to,allowJudge:false,more:1})
        }
        break
      case 'eastSelfSweep':discard(g,t.card);break
      default:return false
    }
    return true
  },
}
