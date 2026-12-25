import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, red, reduceMaxHp, shuffled, skill } from '../../../shared'
import { targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, contest, event, pay, pile, selectMany, slash, spent, storeCards, usable } from './core'
import { kind } from './campaign'

import { disabled } from '../../thunder'
import { randomOne, watch } from './edict'
const inferior=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].equip.length<g.players[s].equip.length)
const hearts=(g:Game,s:number,hand=false)=>(hand?g.players[s].hand:cardsOf(g,s)).filter(id=>effectiveSuit(g,s,id)==='红桃')
const eligibleReward=(g:Game,s:number)=>owns(g,s,279,'应势')&&!g.players.some((_,i)=>pile(g,i,'酬').length)&&hearts(g,s).length>0
const spare=(g:Game,s:number)=>usable(g,s,true).filter(id=>slash(g.cards[id].name))
function randomGear(g:Game,s:number,n:number){
  const p=g.players[s],used=new Set(p.equip.map(id=>ruleFor(g.cards[id].name).type))
  const steps:Task[]=[]
  const ids=shuffled(g,g.pile.filter(id=>kind(g,id)==='装备'))
  for(const id of ids){
    if(steps.length>=n)break
    const type=ruleFor(g.cards[id].name).type
    if(used.has(type)||disabled(g,s,type))continue
    used.add(type);steps.push({k:'westIssueGear',seat:s,card:id})
  }
  push(g,...steps)
}

export const dynastyRules:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,273,'掠命')&&!spent(g,'掠命')&&inferior(g,s).length)
      action(opts,s,'掠命','指定装备比你少的角色猜点','westRaidRank')
    if(owns(g,s,273,'屯军')&&!p.flags.westIssued&&p.flags.westRaids)
      action(opts,s,'屯军','随机使用至多'+p.flags.westRaids+'件装备','westIssue')
    if(owns(g,s,298,'武缘')&&!spent(g,'武缘')&&spare(g,s).length&&others(g,s).length)
      action(opts,s,'武缘','给出一张杀并回复体力','westGiftSlash')
  },
  inDiscard(g,_s,id){
    if(red(g,id)&&owns(g,g.active,276,'再起'))g.turn.westRedCount=(g.turn.westRedCount??0)+1
  },
  death(g,s){
    const donor=g.players[s].flags.westReward
    if(donor!=null&&owns(g,donor,279,'应势'))for(const id of [...pile(g,s,'酬')])moveToHand(g,donor,id)
    delete g.players[s].flags.westReward
  },
  defend(g,t){
    const {from,to}=t
    if(t.westPeace||from==null||from===to||!g.players[from]?.alive||!owns(g,to,279,'安东'))return false
    event(g,to,'安东',from)
    ask(g,from,'安东 · 选择如何处理伤害',[
      opt('prevent','防止伤害，本回合弃牌时红桃不计上限',{k:'westRedSafe',seat:from,hit:t}),
      opt('show','让对方看手牌并取走红桃',{k:'westRedShow',seat:to,from},{...t,westPeace:true})
    ],{skill:'安东'})
    return true
  },
  beforeHp(g,t,n){
    const {to}=t,p=g.players[to]
    if(!owns(g,to,298,'仁释')||t.name!=='杀'||p.hp>=p.maxHp)return n
    event(g,to,'仁释')
    for(const id of t.physicals??[t.card])if(g.table.includes(id)||g.discard.includes(id))moveToHand(g,to,id)
    reduceMaxHp(g,to)
    return 0
  },
  exempt(g,s,id){return !!g.turn.westSafe?.[s]&&effectiveSuit(g,s,id)==='红桃'},
  limit(g,s){return g.turn.westSafe?.[s]?hearts(g,s,true).length:0},
  use(g,c,steps,after){
    const s=c.from
    if(!c.respondOnly&&c.name==='杀'&&owns(g,s,277,'烈刃'))
      for(const to of c.targets)steps.push({k:'westBlade',seat:s,to})
    if(!c.respondOnly&&g.active===s&&g.phase==='出牌阶段'&&owns(g,s,278,'观潮')&&g.turn.westTide){
      const tide=g.turn.westTide
      const rank=c.ids.length===1?g.cards[c.ids[0]].rank:0
      if(!rank||tide.last!=null&&(rank-tide.last)*tide.direction<=0)delete g.turn.westTide
      else {
        if(tide.last!=null)steps.push({k:'skillEvent',seat:s,name:'观潮'},{k:'draw',seat:s,n:1})
        tide.last=rank
      }
    }
    if(c.ids.length&&g.active!==s&&owns(g,s,278,'逊贤'))
      after.push({k:'westYield',seat:s,ids:c.ids})
  },
  handle(g,t){
    const {seat,to,card,from,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(g.turn.skipPlay||!p.alive||t.westDynasty)return false
        if(owns(g,seat,278,'观潮'))return before(g,t,'westDynasty',{k:'westTide',seat})
        if(eligibleReward(g,seat))return before(g,t,'westDynasty',{k:'westReward',seat})
        return false
      case 'westRaidRank':
        chooseSeat(g,seat,'掠命','让一人选择点数',inferior(g,seat),{k:'westGuessRank',seat});break
      case 'westGuessRank':
        pay(g,'掠命');event(g,seat,'掠命',to);p.flags.westRaids=(p.flags.westRaids??0)+1
        ask(g,to,'掠命 · 选择一个点数',Array.from({length:13},(_,i)=>opt('rank:'+(i+1),['A','2','3','4','5','6','7','8','9','10','J','Q','K'][i],
          {k:'judge',seat,then:{k:'westRaidCheck',seat,to,rank:i+1,judgeName:'掠命'}})),{skill:'掠命'});break
      case 'westRaidCheck':{
        if(!g.players[to].alive||card==null)break
        if((t.judgeRank??g.cards[card].rank)===t.rank)push(g,{k:'damage',from:seat,to,n:2,name:'掠命'})
        else {
          const id=randomOne(g,[...cardsOf(g,to),...g.players[to].judge])
          if(id!=null)moveToHand(g,seat,id)
        }
        break
      }
      case 'westIssue':
        chooseSeat(g,seat,'屯军','选择接受装备的人',order(g,seat),{k:'westIssueCommit',seat});break
      case 'westIssueCommit':
        p.flags.westIssued=true;event(g,seat,'屯军',to);randomGear(g,to,p.flags.westRaids)
        break
      case 'westIssueGear':
        if(p.alive&&g.pile.includes(card)&&!p.equip.some(id=>ruleFor(g.cards[card].name).type===ruleFor(g.cards[id].name).type))
          push(g,{k:'cardCommit',from:seat,costs:[card],chosen:[],name:g.cards[card].name,conversion:'屯军'})
        break
      case 'packAfterDiscard':
        if(!owns(g,seat,276,'再起')||!g.turn.westRedCount)return false
        return before(g,t,'westRiseAgain',{k:'westRevive',seat})
      case 'westRevive':
        selectMany(g,seat,'再起',order(g,seat),g.turn.westRedCount,{k:'westReviveSet',seat},{seats:true});break
      case 'westReviveSet':
        event(g,seat,'再起')
        push(g,...order(g,seat).filter(i=>selected.includes(i)).map(to=>({k:'westReviveChoice',seat,to})));break
      case 'westReviveChoice':
        if(g.players[to].alive)ask(g,to,'再起 · 选择效果',[
          opt('draw','摸一张',{k:'draw',seat:to,n:1}),
          opt('heal','令'+p.name+'回复一点体力',{k:'heal',from:to,to:seat,n:1})
        ],{skill:'再起'})
        break
      case 'westBlade':
        if(p.alive&&p.hand.length&&g.players[to].alive&&g.players[to].hand.length&&!skill(g,to,'谦节'))
          offer(g,seat,'烈刃',[{k:'westBladeStart',seat,to}])
        break
      case 'westBladeStart':
        contest(g,seat,to,'烈刃',{k:'westBladeResult',seat,to});break
      case 'westBladeResult':
        if(t.won)chooseZone(g,seat,to,'烈刃',{k:'westBladeTake',seat},'he')
        else{
          if(g.discard.includes(t.first))moveToHand(g,to,t.first)
          if(g.discard.includes(t.second))moveToHand(g,seat,t.second)
        }
        break
      case 'westBladeTake':moveToHand(g,seat,card);break
      case 'westTide':
        delete g.turn.westTide
        ask(g,seat,'观潮 · 选择本阶段的点数顺序',[
          opt('up','严格递增',{k:'westTideBegin',seat,direction:1}),
          opt('down','严格递减',{k:'westTideBegin',seat,direction:-1}),
          opt('pass','不发动')
        ],{skill:'观潮'});break
      case 'westTideBegin':
        event(g,seat,'观潮');g.turn.westTide={direction:t.direction};break
      case 'westYield':{
        const ids=[...new Set<number>(t.ids)].filter(id=>g.discard.includes(id))
        if(!p.alive||g.turn.westYieldUsed?.[seat]||!ids.length)break
        chooseSeat(g,seat,'逊贤','交给手牌比你多的角色',others(g,seat).filter(i=>g.players[i].hand.length>p.hand.length),{k:'westYieldTo',seat,ids})
        break
      }
      case 'westYieldTo':
        ;(g.turn.westYieldUsed??={})[seat]=true
        event(g,seat,'逊贤',to)
        for(const id of t.ids)if(g.discard.includes(id))moveToHand(g,to,id)
        break
      case 'westRedSafe':
        ;(g.turn.westSafe??={})[seat]=true;targetResult(g,t.hit.playId,t.hit.targetKey,'prevented','安东防止伤害',t.hit.to);break
      case 'westRedShow':
        watch(g,seat,'安东',[...g.players[from].hand],[{k:'westRedClaim',seat,from}]);break
      case 'westRedClaim':
        for(const id of hearts(g,from,true))moveToHand(g,seat,id)
        break
      case 'westReward':
        chooseSeat(g,seat,'应势','把全部红桃牌作为酬置于其他人武将牌上',others(g,seat),{k:'westRewardSet',seat});break
      case 'westRewardSet':
        event(g,seat,'应势',to);g.players[to].flags.westReward=seat;storeCards(g,to,'酬',hearts(g,seat));break
      case 'forestSourceDamage':
        if(t.name!=='杀'||from==null||!g.players[from]?.alive||!pile(g,to,'酬').length)return false
        return before(g,t,'westRewardChecked',{k:'westRewardOffer',seat:from,to})
      case 'westRewardOffer':
        chooseCard(g,seat,'应势','可取得一张酬',pile(g,to,'酬'),{k:'westRewardTake',seat,to})
        break
      case 'westRewardTake':event(g,seat,'应势',to);moveToHand(g,seat,card);break
      case 'westGiftSlash':
        chooseCard(g,seat,'武缘','选择一张杀',spare(g,seat),{k:'westGiftAim',seat});break
      case 'westGiftAim':
        chooseSeat(g,seat,'武缘','交给一名其他角色',others(g,seat),{k:'westGiftHeal',seat,card});break
      case 'westGiftHeal':{
        const heal=red(g,card,seat)
        pay(g,'武缘');event(g,seat,'武缘',to)
        moveToHand(g,to,card)
        push(g,{k:'heal',from:seat,to:seat,n:1},{k:'draw',seat:to,n:g.cards[card].name==='杀'?1:2},...(heal?[{k:'heal',from:seat,to,n:1}]:[]));break
      }
      default:return false
    }
    return true
  },
  status(g,s,_privateView,add){
    const f=g.players[s].flags
    if(f.westRaids&&!f.westIssued)add({id:'westRaids',label:'掠命',value:f.westRaids,detail:'屯军可用至多'+f.westRaids+'张不同类别装备。'})
    if(g.active===s&&g.turn.westTide&&g.phase==='出牌阶段')add({id:'westTide',label:g.turn.westTide.direction===1?'递增':'递减',value:g.turn.westTide.last,detail:'观潮 · 本阶段选择的点数方向与最后点数。'})
    if(g.turn.westSafe?.[s])add({id:'westSafe',label:'安东',detail:'本回合弃牌阶段红桃手牌不计上限。'})
  }
}
