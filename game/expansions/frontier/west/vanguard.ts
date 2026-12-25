import type { Game } from '../../../types'
import { ask, discard, draw, moveToHand, opt, order, push, red, skill } from '../../../shared'
import { canSlash, inAttackRange, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { currentPlay, targetResult } from '../../../resolution'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { action, before, contest, event, pay, selectMany, slash, spent, usable } from './core'

function candidates(g:Game,seat:number,recipient:number,restricted:boolean) {
  return order(g,seat).filter(i=>i!==recipient&&g.players[i].hand.length&&!skill(g,i,'谦节')&&
    (restricted?inAttackRange(g,i,recipient):i!==seat))
}
function recipients(g:Game,seat:number,restricted:boolean) {
  return others(g,seat).filter(i=>candidates(g,seat,i,restricted).length>0)
}
const duelTargets=(g:Game,seat:number)=>others(g,seat).filter(i=>inAttackRange(g,seat,i)&&usable(g,i).length)
const duelCosts=(g:Game,seat:number)=>usable(g,seat,true).filter(i=>slash(g.cards[i].name))
const rank=(g:Game,seat:number,ids:number[])=>g.active===seat&&g.turn.westSpear&&ids.length===1?
  g.cards[ids[0]].rank-g.turn.westSpear:0
const free=(g:Game,seat:number,ids:number[])=>rank(g,seat,ids)>0

export const vanguard:FrontierRules={
  distance(g,from,to){
    if(from===g.active&&g.turn.westFeint===to)return -Infinity
    return g.players[to].hp<=g.players[from].hp&&owns(g,from,69,'追击')?-Infinity:0
  },
  targetBonus(g,from,name){
    return name==='杀'&&owns(g,from,69,'誓仇')?Math.max(0,g.players[from].maxHp-g.players[from].hp):0
  },
  prohibit(g,_from,to,name){return ruleFor(name)?.type==='延时'&&owns(g,to,72,'缜略')},
  freeRange(g,from,_to,name,costs){return name==='杀'&&rank(g,from,costs)<0},
  slashBonus(g,seat,costs){return free(g,seat,costs)?Infinity:0},
  freeSlash:free,
  use(g,c,before){
    if(c.respondOnly)return
    if(c.from===g.active&&g.turn.westEclipse&&['锦囊','延时','基本'].includes(ruleFor(c.name)?.type))
      before.push({k:'packDiscard',seat:c.from,name:'残蚀',n:1})
    if(c.name==='杀'&&c.targets.length>1&&owns(g,c.from,69,'誓仇'))
      before.push({k:'skillEvent',seat:c.from,name:'誓仇'})
  },
  discarded(g,from,id){
    if(from==null||ruleFor(g.cards[id].name)?.type!=='基本')return
    for(const seat of order(g,g.active))if(seat!==g.active&&seat!==from&&owns(g,seat,85,'甚贤'))
      push(g,{k:'westVirtue',seat,movementTrigger:true})
  },
  options(g,seat,opts){
    const p=g.players[seat]
    if(owns(g,seat,61,'密诏')&&p.hand.length&&!spent(g,'密诏')&&recipients(g,seat,false).length)
      action(opts,seat,'密诏','赠出全部手牌并令二人拼点','westGiver')
    if(owns(g,seat,67,'决死')&&duelCosts(g,seat).length&&duelTargets(g,seat).length)
      action(opts,seat,'决死','弃一张杀，逼对方弃牌','westResolve')
    if(owns(g,seat,72,'间书')&&!p.flags.westLetter&&p.hand.some(id=>!red(g,id,seat))&&recipients(g,seat,true).length)
      action(opts,seat,'间书','赠一张黑色手牌，再令二人拼点','westLetter')
    if(owns(g,seat,73,'伪溃')&&!spent(g,'伪溃')&&others(g,seat).some(i=>g.players[i].hand.length))
      action(opts,seat,'伪溃','失去一点体力，查看对方手牌','westFeint')
    if(owns(g,seat,85,'枪舞')&&!spent(g,'枪舞'))
      action(opts,seat,'枪舞','判定，改变本回合杀的距离和次数限制','westSpear')
  },
  handle(g,t){
    const {seat,to,card,name}=t, p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        return owns(g,seat,58,'影箭')&&before(g,t,'westArrowAsked',{k:'westArrow',seat})
      case 'westArrow':
        chooseSeat(g,seat,'影箭','无距离限制地出杀',others(g,seat).filter(i=>canSlash(g,seat,i,[],true)),{k:'westArrowUse',seat})
        break
      case 'westArrowUse':
        event(g,seat,'影箭',to)
        push(g,{k:'slash',from:seat,to,name:'杀',conversion:'影箭'})
        break
      case 'damage':
        if(t.nature==='fire'&&owns(g,to,58,'释衅')){
          event(g,to,'释衅')
          targetResult(g,t.playId,t.targetKey,'prevented','释衅防止火焰伤害',to)
          break
        }
        if(!t.westHarm&&!g.players[to].hand.length&&owns(g,to,98,'仇海')){
          t.westHarm=true;t.n=(t.n??1)+1;event(g,to,'仇海')
        }
        return false
      case 'cardPrepareOne':
        return owns(g,t.strike.to,61,'天命')&&before(g,t,'westFateAsked',{k:'westFate',seat:t.strike.to})
      case 'westFate':
        if(usable(g,seat).length>=2)
          offer(g,seat,'天命',[{k:'packDiscard',seat,name:'天命',n:2},{k:'draw',seat,n:2},...(t.second?[]:[{k:'westFateNext',seat}])])
        break
      case 'westFateNext':{
        const living=order(g,seat),highest=Math.max(...living.map(i=>g.players[i].hp))
        const list=living.filter(i=>g.players[i].hp===highest)
        if(list.length===1&&list[0]!==seat)push(g,{k:'westFate',seat:list[0],second:true})
        break
      }
      case 'westLetter':
        chooseCard(g,seat,name,'交给其他角色一张黑色手牌',p.hand.filter(id=>!red(g,id,seat)),{k:'westGiver',seat,name})
        break
      case 'westGiver':
        chooseSeat(g,seat,name,'选择收牌人',recipients(g,seat,name==='间书'),{k:'westPickRival',seat,name,card})
        break
      case 'westPickRival':
        chooseSeat(g,seat,name,'选择与其拼点的角色',candidates(g,seat,to,name==='间书'),{k:'westOrder',seat,name,card,a:to})
        break
      case 'westOrder':
        event(g,seat,name,t.a)
        if(name==='间书')p.flags.westLetter=true
        else pay(g,name)
        push(g,{k:'westContest',seat,name,a:t.a,b:to})
        for(const id of name==='间书'?[card]:[...p.hand])moveToHand(g,t.a,id)
        break
      case 'westContest':
        contest(g,t.a,t.b,name,{k:'westResult',seat,name})
        break
      case 'westResult':{
        const winner=t.won?t.a:t.b, loser=t.won?t.b:t.a
        if(name==='密诏'){
          if(!t.tied&&canSlash(g,winner,loser,[],true))push(g,{k:'slash',name:'杀',from:winner,to:loser,conversion:name})
        }else{
          if(t.tied)push(g,...order(g,g.active).filter(i=>i===winner||i===loser).map(to=>({k:'loseHp',to,n:1,name})))
          else push(g,{k:'packDiscard',seat:winner,name,n:2},{k:'loseHp',to:loser,n:1,name})
        }
        break
      }
      case 'westResolve':
        chooseCard(g,seat,name,'弃置哪一张杀？',duelCosts(g,seat),{k:'westResolveTarget',seat,name})
        break
      case 'westResolveTarget':
        chooseSeat(g,seat,name,'选择攻击范围内一人',duelTargets(g,seat),{k:'westResolvePay',seat,name,card})
        break
      case 'westResolvePay':
        event(g,seat,name,to)
        push(g,{k:'westResolveDiscard',seat,name,to});discard(g,card)
        break
      case 'westResolveDiscard':
        if(g.players[to].alive)chooseCard(g,to,name,'弃一张牌',usable(g,to),{k:'westResolveResult',seat,to,name},false)
        break
      case 'westResolveResult':
        discard(g,card)
        if(!slash(g.cards[card].name)&&p.hp<=g.players[to].hp&&targets(g,seat,'决斗',[]).includes(to))
          push(g,{k:'duel',from:seat,to,name:'决斗',conversion:name,startUse:true,uncounterable:false})
        break
      case 'cardCounter':{
        const source=currentPlay(g,t.playId)?.source
        if(source!=null&&ruleFor(name)?.type==='锦囊'&&owns(g,source,72,'缜略'))t.queue=[]
        return false
      }
      case 'afterDamage':
        return !g.players[to].flags.westCrown&&owns(g,to,72,'拥嫡')&&before(g,t,'westCrownAsked',{k:'westCrown',seat:to})
      case 'westCrown':
        chooseSeat(g,seat,'拥嫡','增加一名男性角色的体力上限',others(g,seat).filter(i=>g.players[i].gender==='男'),{k:'westCrownGive',seat})
        break
      case 'westCrownGive':
        p.flags.westCrown=true;event(g,seat,'拥嫡',to)
        g.players[to].maxHp++
        if(g.players[to].role!=='主公')g.players[to].flags.frLord=true
        break
      case 'westFeint':
        chooseSeat(g,seat,name,'选择一名有手牌的角色',others(g,seat).filter(i=>g.players[i].hand.length),{k:'westFeintPay',seat,name})
        break
      case 'westFeintPay':
        pay(g,name);event(g,seat,name,to)
        push(g,{k:'loseHp',to:seat,n:1,name},{k:'westFeintView',seat,to,name})
        break
      case 'westFeintView':{
        const ids=g.players[to].hand
        if(!p.alive||!ids.length)break
        if(ids.some(id=>g.cards[id].name==='闪')){
          ask(g,seat,'伪溃 · 发现闪，向该角色使用杀',[opt('done','继续',{k:'westFeintStrike',seat,to,name})],{skill:name,revealed:[...ids]})
        }else chooseCard(g,seat,name,'对方没有闪，选择弃置的手牌',ids,{k:'discard'},false)
        g.decision!.privateToActor=true
        break
      }
      case 'westFeintStrike':
        g.turn.westFeint=to
        if(canSlash(g,seat,to,[],true))push(g,{k:'slash',name:'杀',from:seat,to,conversion:name})
        break
      case 'nextTurn':
        return owns(g,seat,73,'励战')&&before(g,t,'westEncourageAsked',{k:'westEncourage',seat})
      case 'westEncourage':{
        const wounded=order(g,seat).filter(i=>g.players[i].hp<g.players[i].maxHp)
        selectMany(g,seat,'励战',wounded,wounded.length,{k:'westEncourageGive',seat},{seats:true})
        break
      }
      case 'westEncourageGive':
        for(const i of order(g,seat))if(t.selected.includes(i)){event(g,seat,'励战',i);draw(g,i,1)}
        break
      case 'westVirtue':
        offer(g,seat,'甚贤',[{k:'draw',seat,n:1}])
        break
      case 'westSpear':
        pay(g,name);event(g,seat,name)
        push(g,{k:'judge',seat,then:{k:'westSpearRead',seat,judgeName:name}})
        break
      case 'westSpearRead':
        g.turn.westSpear=g.cards[card].rank
        break
      case 'drawPhase':
        if(g.turn.skipDraw||!owns(g,seat,98,'残蚀')||t.westEclipseAsked)return false
        g.phase='摸牌阶段'
        offer(g,seat,'残蚀',[{k:'westEclipse',seat}],[{...t,westEclipseAsked:true}])
        break
      case 'westEclipse':{
        const lord=owns(g,seat,98,'归命')
        const n=order(g,seat).filter(i=>g.players[i].hp<g.players[i].maxHp||lord&&i!==seat&&g.players[i].faction==='吴').length
        if(lord)event(g,seat,'归命')
        g.turn.westEclipse=true;draw(g,seat,n)
        break
      }
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    if(g.active===seat&&g.turn.westSpear)add({id:'westSpear',label:'枪舞',value:g.turn.westSpear,detail:'杀的点数较小时不限距离，较大时不计次数。持续到本回合结束。'})
    if(g.active===seat&&g.turn.westEclipse)add({id:'westEclipse',label:'残蚀',detail:'本回合使用基本牌或锦囊牌后须弃一张牌。'})
    if(g.turn.westFeint===seat)add({id:'westFeint',label:'伪溃',sourceSeat:g.active,detail:'本回合技能发动者与你的距离固定为一。'})
    if(g.players[seat].flags.frLord)add({id:'westCrown',label:'拥嫡',detail:'体力上限已增加，武将牌上的主公技可用。'})
  }
}
