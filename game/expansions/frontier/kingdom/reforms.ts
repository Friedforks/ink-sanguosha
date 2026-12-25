import { ask,discard,draw,effectiveSuit,emit,label,moveToHand,opt,order,push,remove,skill } from '../../../shared'
import { bindKingdomDeclaration } from '../../../kingdoms'
import { hasPrinted } from '../../../kingdoms-generals'
import { playable } from '../../../cards'
import { reveal } from '../../../reveals'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { Game, Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { survey,returnTop } from '../east/common'
import { canDeclare } from './field'

const rulers:FrontierRules={
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'kg24Rende':{
        if(!p.alive||!skill(g,seat,'仁德'))return true
        const actions=['杀','火杀','雷杀','桃','酒'].filter(name=>playable(g,seat,name,[]))
          .map(name=>opt('as:'+name,name,{k:'cardSelect',from:seat,name,conversion:'仁德',costs:[],chosen:[]}))
        if(actions.length)ask(g,seat,'仁德 · 本阶段已给出第二张牌，可视为使用一张基本牌',
          [...actions,opt('pass','不使用基本牌')],{skill:'仁德'})
        return true
      }
      case 'kg24Fan':
        chooseCard(g,seat,'反间','选择要公开赠送的手牌',p.hand,{k:'kg24FanTarget',seat})
        return true
      case 'kg24FanTarget':
        chooseSeat(g,seat,'反间','选一人接受赠牌',targetsOf(g,seat),{k:'kg24FanReveal',seat,card})
        return true
      case 'kg24FanReveal':{
        if(!p.hand.includes(card)||!skill(g,seat,'反间')||g.turn.kg24Fan||!targetsOf(g,seat).includes(to))return true
        g.turn.kg24Fan=true
        const suit=effectiveSuit(g,seat,card)
        emit(g,{type:'skill',from:seat,to,label:'反间'})
        reveal(g,'show','反间',[card],{seat,note:'公开交给'+g.players[to].name})
        push(g,{k:'kg24FanChoose',seat:to,from:seat,suit})
        moveToHand(g,to,card)
        return true
      }
      case 'kg24FanChoose':
        if(p.alive)ask(g,seat,'反间 · 选择如何处理'+t.suit+'赠牌',[
          opt('show','展示手牌并弃置所有'+t.suit+'牌',{k:'kg24FanDiscard',seat,suit:t.suit}),
          opt('loss','失去一点体力',{k:'loseHp',to:seat,n:1})],{skill:'反间'})
        return true
      case 'kg24FanDiscard':
        if(p.hand.length)reveal(g,'show','反间',[...p.hand],{seat})
        for(const id of cardsOf(g,seat).filter(id=>effectiveSuit(g,seat,id)===t.suit))discard(g,id)
        return true
    }
    return false
  }
}

const poison:FrontierRules={
  death(g,seat,killer){
    if(killer==null||seat===killer||!hasPrinted(g,killer,'戚乱'))return
    const counts=g.turn.kg24Kills??={}
    counts[killer]=(counts[killer]??0)+1
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'kg24Poison':
        if(!canDeclare(g,seat,'鸩毒')||!g.players[to].alive)return true
        chooseCard(g,seat,'鸩毒','弃一张手牌，令'+g.players[to].name+'用酒并承受一点伤害',p.hand,{k:'kg24PoisonUse',seat,to})
        bindKingdomDeclaration(g,seat,'鸩毒')
        return true
      case 'kg24PoisonUse':
        if(!skill(g,seat,'鸩毒')||!p.hand.includes(card)||!g.players[to].alive||seat===to)return true
        emit(g,{type:'skill',from:seat,to,label:'鸩毒'})
        push(g,{k:'cardCommit',from:to,name:'酒',costs:[],chosen:[],conversion:'鸩毒'},{k:'damage',from:seat,to,n:1,name:'鸩毒'})
        discard(g,card)
        return true
      case 'nextTurn':{
        if(!g.turn.kg24Kills||t.kg24Rewarded)return false
        const tasks=order(g,seat).filter(i=>g.turn.kg24Kills[i]&&canDeclare(g,i,'戚乱'))
          .flatMap(seat=>[{k:'kgTriggerWindow',seat,skills:['戚乱']},{k:'kg24Reward',seat,n:3*g.turn.kg24Kills[seat]}])
        if(!tasks.length)return false
        push(g,...tasks,{...t,kg24Rewarded:true})
        return true
      }
      case 'kg24Reward':
        if(skill(g,seat,'戚乱')){
          emit(g,{type:'skill',from:seat,label:'戚乱',amount:t.n})
          draw(g,seat,t.n)
        }
        return true
    }
    return false
  }
}

// Hide both the tabled cards and the ordering prompt from the other seats.
// The first two choices are drawn first. The third is the first bottom draw.
function study(g:Game,t:Task){
  const seat:number=t.seat
  const ids:number[]=t.ids??survey(g,seat,4,'恂恂')
  const picks:number[]=t.picks??[]
  const rest=ids.filter(i=>!picks.includes(i))
  if(rest.length<=1){
    const order=picks.concat(rest),bottom=order.slice(2)
    returnTop(g,order.slice(0,2))
    for(const id of bottom)remove(g,id)
    g.pile.unshift(...bottom)
    return
  }
  const options=rest.map(id=>opt('card:'+id,label(g,id),{k:'kg24StudyPick',seat,ids,picks:[...picks,id]}))
  if(picks.length)options.push(opt('undo','撤回上一张',{k:'kg24StudyPick',seat,ids,picks:picks.slice(0,-1)}))
  options.push(opt('keep','保留未选牌的顺序',{k:'kg24StudyPick',seat,ids,picks:picks.concat(rest)}))
  ask(g,seat,picks.length<2?'恂恂 · 选择置顶的第'+(picks.length+1)+'张':'恂恂 · 选择最底的一张',
    options,{skill:'恂恂',revealed:ids,selectedCards:picks})
  g.decision!.privateToActor=true
}

const scholar:FrontierRules={
  handle(g,t){
    const {seat,to,from}=t
    switch(t.k){
      case 'kg24Study':
        if(canDeclare(g,seat,'恂恂')&&g.pile.length+g.discard.length>0){
          offer(g,seat,'恂恂',[{k:'kg24StudyPick',seat}])
          bindKingdomDeclaration(g,seat,'恂恂')
        }
        return true
      case 'kg24StudyPick':
        study(g,t)
        return true
      case 'afterDamage':
        if(t.kingdomWindow==='afterDamage'||from==null||from===to||!g.players[from]?.alive||!g.players[to].alive)return false
        for(const owner of [to,from])if(canDeclare(g,owner,'忘隙'))
          for(let n=0;n<t.n;n++)push(g,{k:'kg24Forget',seat:owner,to:owner===to?from:to})
        return false
      case 'kg24Forget':
        if(!g.players[to].alive||!canDeclare(g,seat,'忘隙'))return true
        offer(g,seat,'忘隙',order(g,g.active).filter(i=>i===seat||i===to).map(seat=>({k:'draw',seat,n:1})))
        bindKingdomDeclaration(g,seat,'忘隙')
        return true
    }
    return false
  }
}

export const reforms=[rulers,poison,scholar]
