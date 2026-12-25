import { emit,moveToHand,order,push } from '../../../shared'
import { chooseCard,chooseSeat,targetsOf } from '../../choices'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { issueOrder,orderRules } from '../orders'
import { atPhase } from './tools'

const scepter:FrontierRules={
  drawBonus(g,seat){return g.active===seat&&g.turn.northScepter?3:0},
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        return owns(g,seat,655,'节钺')&&p.hand.length>0&&targetsOf(g,seat).some(i=>g.players[i].faction!=='魏')&&atPhase(g,t,{k:'northScepter',seat})
      case 'northScepter':
        chooseCard(g,seat,'节钺','选择交给其他势力的手牌',p.hand,{k:'northScepterTo',seat})
        return true
      case 'northScepterTo':
        chooseSeat(g,seat,'节钺','交给一名非魏角色并令其执行军令',targetsOf(g,seat).filter(i=>g.players[i].faction!=='魏'),{k:'northScepterOrder',seat,card})
        return true
      case 'northScepterOrder':
        if(!p.hand.includes(card)||!g.players[to].alive||g.players[to].faction==='魏')return true
        emit(g,{type:'skill',from:seat,to,label:'节钺'})
        moveToHand(g,to,card)
        issueOrder(g,seat,to,'节钺',[{k:'draw',seat,n:1}],[{k:'northScepterRefused',seat}])
        return true
      case 'northScepterRefused':
        g.turn.northScepter=true
        return true
    }
    return false
  }
}
export const orders=[orderRules,scepter]
