import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, log, moveToHand, opt, order, push, random, skill } from '../../../shared'
import { canSlash, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { rememberLook } from '../../../match-memory'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, spent, storeCards, usable } from './core'
import { face, randomOne } from './edict'
const square=(g:Game,s:number)=>pile(g,s,'方')
const sourceCards=(g:Game,s:number)=>[...cardsOf(g,s),...g.players[s].judge]
const fuel=(g:Game,s:number)=>g.players[s].flags.westCruel??0
const victims=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].flags.westCauldron==null)
function cruel(g:Game,s:number,n:number){g.players[s].flags.westCruel=fuel(g,s)+n}
function snatch(g:Game,s:number,to:number){
  return usable(g,s,true).filter(id=>targets(g,s,'顺手牵羊',[id]).includes(to))
}
function askSource(g:Game,s:number){
  return others(g,s).filter(i=>cardsOf(g,i).length)
}
function dying(g:Game,t:Task){
  const to=t.to
  if(t.westLastAid||!g.players[to].alive||g.players[to].hp>0)return false
  const list:Task[]=[]
  for(const i of order(g,g.active)){
    if(i!==to&&g.players[to].hp<0&&owns(g,i,261,'杀绝'))list.push({k:'westKillLoot',seat:i,to,ids:t.physicals??[]})
    if(owns(g,i,257,'急援'))list.push({k:'westEmergency',seat:i,to})
  }
  return list.length>0&&before(g,t,'westLastAid',...list)
}
function cauldron(g:Game,s:number,to:number){
  const p=g.players[to]
  delete p.flags.westCauldron
  if(!g.players[s].alive||!p.alive)return
  event(g,s,'凶镬',to)
  switch(Math.floor(random(g)*3)){
    case 0:
      g.turn.westCruelBan=s
      push(g,{k:'damage',from:s,to,n:1,name:'凶镬',nature:'fire'});break
    case 1:
      g.turn.westCruelLimit=true;push(g,{k:'loseHp',to,n:1,name:'凶镬'});break
    default:
      for(const pool of [p.hand,p.equip]){
        const id=randomOne(g,pool)
        if(id!=null)moveToHand(g,s,id)
      }
  }
}
function beginning(g:Game,seat:number){
  const steps:Task[]=[]
  const source=g.players[seat].flags.westCauldron
  if(source!=null)steps.push({k:'westCruelPenalty',seat:source,to:seat})
  if(owns(g,seat,256,'问计')&&askSource(g,seat).length)steps.push({k:'westAdvice',seat})
  return steps
}
export const levies:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,257,'机捷')&&!spent(g,'机捷')&&g.pile.length)action(opts,s,'机捷','看牌堆底一张牌并交给任意角色','westSwift')
    if(owns(g,s,260,'贪狈')&&!spent(g,'贪狈')&&others(g,s).length)action(opts,s,'贪狈','让另一人选择被拿牌或放开限制','westGreed')
    if(owns(g,s,261,'凶镬')&&fuel(g,s)>0&&victims(g,s).length)action(opts,s,'凶镬','交给一名角色一枚暴戾','westCruel')
  },
  limit(g,s){return g.active===s&&g.turn.westCruelLimit?-1:0},
  freeRange(g,from,to){return g.active===from&&g.turn.westGreedTarget===to},
  freeUse(g,s,name,costs){
    return name==='杀'&&g.active===s&&g.turn.westGreedTarget!=null&&canSlash(g,s,g.turn.westGreedTarget,costs,true)
  },
  prohibit(g,from,to,name){
    if(g.active!==from)return false
    if(g.turn.westGreedBan===to||name==='杀'&&g.turn.westCruelBan===to)return true
    return name==='杀'&&g.turn.westGreedTarget!=null&&g.turn.westGreedTarget!==to&&
      g.turn.slashes>=1+(g.turn.moreSlashes??0)&&!skill(g,from,'咆哮')&&!g.players[from].equip.some(id=>g.cards[id].name==='诸葛连弩')
  },
  use(g,c,before,after){
    if(c.respondOnly||c.from!==g.active)return
    const {from,targets:ids}=c
    if(g.turn.westAdvice===face(c)&&c.playId!=null){
      ;(g.turn.fuqi??={})[c.playId]=others(g,from)
      event(g,from,'问计')
    }
    if(g.phase!=='出牌阶段')return
    if(owns(g,from,256,'屯江')&&ids.some(i=>i!==from))g.turn.westVisited=true
    if(owns(g,from,248,'集军')&&ids.includes(from)&&['基本','锦囊','延时','武器'].includes(ruleFor(c.name)?.type))
      before.push({k:'westArmy',seat:from})
    if(owns(g,from,260,'伺盗')){
      const list=ids.filter(i=>i!==from&&g.turn.westGreedPrevious?.includes(i))
      g.turn.westGreedPrevious=[...ids]
      if(!spent(g,'伺盗')&&list.length)after.push({k:'westPillage',seat:from,list})
    }
  },
  handle(g,t){
    const {seat,to,from,card,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const s of order(g,g.active))if(owns(g,s,261,'凶镬')&&g.players[s].flags.westCruel==null)cruel(g,s,3)
        return false
      case 'playPhase':{
        if(t.westLevy||g.turn.skipPlay)return false
        delete g.turn.westGreedPrevious
        const list=beginning(g,seat)
        return list.length>0&&before(g,t,'westLevy',...list)
      }
      case 'endPhase':
        if(owns(g,seat,248,'方统')&&square(g,seat).length&&usable(g,seat).length)
          return before(g,t,'westTalisman',{k:'westTalisman',seat})
        if(owns(g,seat,256,'屯江')&&g.turn.enteredPlay&&!g.turn.skipPlay&&!g.turn.westVisited)
          return before(g,t,'westRiver',{k:'westRiver',seat})
        return false
      case 'westArmy':
        offer(g,seat,'集军',[{k:'judge',seat,then:{k:'westArmyResult',seat}}]);break
      case 'westArmyResult':
        if(g.table.includes(card))discard(g,card,'move')
        if(g.discard.includes(card))chooseCard(g,seat,'集军','收取判定牌为方',[card],{k:'westArmyKeep',seat})
        break
      case 'westArmyKeep':
        if(g.discard.includes(card))storeCards(g,seat,'方',[card])
        break
      case 'westTalisman':
        chooseCard(g,seat,'方统','弃一张牌，与方点数凑成三十六',usable(g,seat),{k:'westTalismanPay',seat});break
      case 'westTalismanPay':
        event(g,seat,'方统')
        push(g,{k:'westTalismanSelect',seat,card});discard(g,card);break
      case 'westTalismanSelect':
        selectMany(g,seat,'方统',square(g,seat).slice(),square(g,seat).length,{k:'westTalismanSum',seat,card},
          {mandatory:true,prompt:'选择方，还需 '+(36-g.cards[card].rank)+' 点'})
        break
      case 'westTalismanSum':{
        const sum=selected.reduce((n:number,id:number)=>n+g.cards[id].rank,g.cards[card].rank)
        log(g,'方统点数之和为 '+sum+'。')
        if(sum===36)push(g,{k:'westTalismanTarget',seat})
        for(const id of selected)discard(g,id,'move')
        break
      }
      case 'westTalismanTarget':
        chooseSeat(g,seat,'方统','造成三点雷电伤害',others(g,seat),{k:'damage',from:seat,n:3,nature:'thunder',name:'方统'},false);break
      case 'westAdvice':
        chooseSeat(g,seat,'问计','请求一张牌',askSource(g,seat),{k:'westAdviceAsk',seat});break
      case 'westAdviceAsk':
        event(g,seat,'问计',to)
        chooseCard(g,to,'问计','选择交给对方的牌',cardsOf(g,to),{k:'westAdviceGive',seat,to},false);break
      case 'westAdviceGive':
        g.turn.westAdvice=g.cards[card].name;moveToHand(g,seat,card);break
      case 'westRiver':
        offer(g,seat,'屯江',[{k:'draw',seat,n:new Set(order(g,seat).map(i=>g.players[i].faction)).size}]);break
      case 'westSwift':{
        const id=g.pile[0]
        if(id==null)break
        pay(g,'机捷');event(g,seat,'机捷');rememberLook(g,seat,[id],'机捷')
        ask(g,seat,'机捷 · '+label(g,id)+' 交给谁？',order(g,seat).map(to=>opt('target:'+to,g.players[to].name,{k:'westSwiftGive',seat,to,card:id})),{skill:'机捷',revealed:[id]})
        g.decision!.privateToActor=true;break
      }
      case 'westSwiftGive':
        if(to!==seat&&owns(g,seat,257,'急援'))push(g,{k:'westEmergency',seat,to})
        moveToHand(g,to,card);break
      case 'westEmergency':
        if(g.players[to].alive)offer(g,seat,'急援',[{k:'draw',seat:to,n:1}])
        break
      case 'dying':return dying(g,t)
      case 'westGreed':
        chooseSeat(g,seat,'贪狈','选择另一人',others(g,seat),{k:'westGreedAsk',seat});break
      case 'westGreedAsk':
        pay(g,'贪狈');event(g,seat,'贪狈',to)
        ask(g,to,'贪狈 · 选择一种后果',[
          ...(sourceCards(g,to).length?[opt('give','令其随机拿一张并禁止对你用牌',{k:'westGreedLock',seat,to})]:[]),
          opt('allow','允许其无限次对你用牌',{k:'westGreedAllow',seat,to})
        ],{skill:'贪狈'})
        break
      case 'westGreedLock':{
        g.turn.westGreedBan=to
        const id=randomOne(g,sourceCards(g,to))
        if(id!=null)moveToHand(g,seat,id)
        break
      }
      case 'westGreedAllow':
        g.turn.westGreedTarget=to;break
      case 'westPillage':{
        const list=t.list.filter((i:number)=>g.players[i].alive&&snatch(g,seat,i).length)
        if(list.length&&!spent(g,'伺盗'))chooseSeat(g,seat,'伺盗','将手牌作顺手牵羊',list,{k:'westPillageCost',seat})
        break
      }
      case 'westPillageCost':
        chooseCard(g,seat,'伺盗','选择转化的手牌',snatch(g,seat,to),{k:'westPillageTake',seat,to});break
      case 'westPillageTake':
        pay(g,'伺盗')
        push(g,{k:'cardCommit',from:seat,name:'顺手牵羊',chosen:[to],costs:[card],conversion:'伺盗'});break
      case 'westCruel':
        chooseSeat(g,seat,'凶镬','将暴戾交给其他人',victims(g,seat),{k:'westCruelGive',seat});break
      case 'westCruelGive':
        event(g,seat,'凶镬',to);cruel(g,seat,-1);g.players[to].flags.westCauldron=seat;break
      case 'westCruelPenalty':
        cauldron(g,seat,to);break
      case 'damage':
        if(!t.westBoil&&from!=null&&g.players[to].flags.westCauldron===from&&owns(g,from,261,'凶镬')){
          t.westBoil=true;t.n=(t.n??1)+1;event(g,from,'凶镬',to)
        }
        return false
      case 'westKillLoot':
        event(g,seat,'杀绝',to);cruel(g,seat,1)
        for(const id of t.ids)if(g.table.includes(id)||g.discard.includes(id))moveToHand(g,seat,id)
        break
      default:return false
    }
    return true
  },
  status(g,s,privateView,add){
    const f=g.players[s].flags
    if(f.westCruel)add({id:'westCruel',label:'暴戾',value:f.westCruel,detail:'出牌阶段可以分给其他人。'})
    if(f.westCauldron!=null)add({id:'westCauldron',label:'暴戾',sourceSeat:f.westCauldron,tone:'negative',detail:'受到来源伤害增加一点，下次出牌阶段开始时移除并随机结算。'})
    if(s===g.active&&g.turn.westAdvice)add({id:'westAdvice',label:'问计',value:privateView?g.turn.westAdvice:undefined,detail:'本回合用同名牌时，他人不能响应。'})
    if(g.turn.westGreedBan===s||g.turn.westGreedTarget===s)add({id:'westGreed',label:'贪狈',sourceSeat:g.active,detail:g.turn.westGreedBan===s?'来源不能对你用牌。':'来源对你用牌无次数与距离限制。'})
  }
}
