import type { Game, Task } from '../../../types'
import { addToHand, ask, discard, draw, label, moveToHand, opt, order, push, red, remove, shuffled, skill, takeTop } from '../../../shared'
import { canSlash, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { offeredCards, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, slash, spent, usable } from './core'
import { kind } from './campaign'
import { transformations } from './edict'

const overflowing=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].hand.length>g.players[i].hp)
const redBonus=(g:Game,s:number,costs:number[])=>g.active===s&&g.turn.westBlessing&&costs.length&&costs.every(id=>red(g,id,s))
const restricted=['桃','酒','无中生有','闪电']
function added(g:Game,t:Task,current:number[]){
  const {name,costs,from}=t
  if(!redBonus(g,from,costs)||t.westBlessed||!['基本','锦囊'].includes(ruleFor(name).type))return false
  const seats=order(g,from).filter(i=>!current.includes(i)&&g.players[i].alive)
  const valid=seats.filter(i=>{
    if(name==='杀')return canSlash(g,from,i,costs,true)
    if(name==='无中生有'||name==='酒')return true
    if(name==='桃')return g.players[i].hp<g.players[i].maxHp
    return name!=='借刀杀人'&&targets(g,from,name,costs,true).includes(i)
  })
  if(!valid.length)return false
  const next={...t,westBlessed:true}
  selectMany(g,from,'福绵',valid,g.turn.westBlessing,{k:'westBlessingGrant',seat:from,next,current},{seats:true,cancel:[next],prompt:'追加额外目标'})
  return true
}
function end(g:Game,seat:number){
  const p=g.players[seat],steps:Task[]=[]
  if(owns(g,seat,226,'怠宴'))steps.push({k:'westFeast',seat})
  if(p.gender==='男')for(const i of others(g,seat))if(owns(g,i,227,'伏诛')&&g.pile.length<=g.players[i].hp*10&&g.pile.some(id=>slash(g.cards[id].name)))
    steps.push({k:'westExecute',seat:i,to:seat})
  if(owns(g,seat,228,'惠民')){
    const list=order(g,seat).filter(i=>g.players[i].hand.length<g.players[i].hp)
    if(list.length)steps.push({k:'westRelief',seat,list})
  }
  return steps
}
function seal(g:Game,t:Task){
  const {from,to}=t.strike
  if(t.westSeal||!owns(g,to,228,'守玺'))return false
  const names=[...transformations,'闪电','乐不思蜀','兵粮寸断'].filter(n=>!g.players[to].flags.westSeals?.includes(n))
  if(!names.length)return false
  const next={...t,westSeal:true}
  ask(g,to,'守玺 · 声明一种尚未选过的非装备牌',[
    ...names.map(name=>opt('name:'+name,name,{k:'westSeal',seat:to,to:from,name,next})),opt('pass','放弃',next)
  ],{skill:'守玺'})
  return true
}
export const courtiers:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,225,'忠鉴')&&p.hand.length&&overflowing(g,s).length&&(g.turn.westInspect??0)<(g.turn.westTwice?2:1))
      action(opts,s,'忠鉴','展示手牌并与别人多出的手牌比较','westInspect')
    if(offeredCards(g,s).length&&!spent(g,'问卦')&&order(g,s).some(i=>owns(g,i,227,'问卦')))
      action(opts,s,'问卦','交一张牌给徐氏问卦','westDivine')
  },
  limit(g,s){return g.players[s].flags.westWisdom??0},
  drawBonus(g,s){return g.active===s?g.turn.westExtraBless??0:0},
  prohibit(g,from,to){return from===to&&from===g.active&&!!g.turn.westNoSelf},
  blocked(g,s,name){return s===g.active&&!!g.turn.westNoSelf&&(restricted.includes(name)||!['基本','锦囊','延时'].includes(ruleFor(name)?.type))},
  changeTargets(g,t,current){
    if(t.from===g.active&&g.turn.westNoSelf&&current.includes(t.from)){
      current.splice(current.indexOf(t.from),1)
      t.frontierTargets=current
    }
    return added(g,t,current)
  },
  handle(g,t){
    const {seat,to,from,card,name,selected,list,next}=t,p=g.players[seat]
    switch(t.k){
      case 'westInspect':
        chooseCard(g,seat,'忠鉴','展示一张手牌',p.hand,{k:'westInspectTarget',seat});break
      case 'westInspectTarget':
        chooseSeat(g,seat,'忠鉴','选择手牌多于体力的一人',overflowing(g,seat),{k:'westInspectCompare',seat,card});break
      case 'westInspectCompare':{
        const q=g.players[to]
        const ids=shuffled(g,q.hand).slice(0,q.hand.length-q.hp)
        g.turn.westInspect=(g.turn.westInspect??0)+1;event(g,seat,'忠鉴',to)
        reveal(g,'show','忠鉴',[card,...ids],{seat,captions:[p.name,...ids.map(()=>q.name)]})
        const hue=ids.some(id=>red(g,id,to)===red(g,card,seat)),match=ids.some(id=>g.cards[id].rank===g.cards[card].rank)
        if(match)g.turn.westTwice=true
        if(hue)ask(g,seat,'忠鉴 · 有同色牌',[
          opt('draw','摸一张',{k:'draw',seat,n:1}),opt('discard','弃对方一张牌',{k:'westInspectRemove',seat,to})
        ],{skill:'忠鉴',revealed:[card,...ids]})
        else if(!match)p.flags.westWisdom=(p.flags.westWisdom??0)-1
        break
      }
      case 'westInspectRemove':
        chooseZone(g,seat,to,'忠鉴',{k:'discard'},'he');break
      case 'drawPhase':
        if(!owns(g,seat,225,'才识')||t.westWisdom||g.turn.skipDraw)return false
        ask(g,seat,'才识 · 选择本回合的限制',[
          opt('limit','上限加一，只能对自己用牌',{k:'westWisdom',seat,limit:true}),
          ...(p.hp<p.maxHp?[opt('heal','回复一点，不能对自己用牌',{k:'westWisdom',seat})]:[]),
          opt('pass','放弃')
        ],{skill:'才识'})
        push(g,{...t,westWisdom:true});break
      case 'westWisdom':
        event(g,seat,'才识')
        if(t.limit){p.flags.westWisdom=(p.flags.westWisdom??0)+1;g.turn.mobileOnlySelf=true}
        else{g.turn.westNoSelf=true;push(g,{k:'heal',from:seat,to:seat,n:1})}
        break
      case 'turnPreparation':
        if(t.westBlessed||!owns(g,seat,226,'福绵'))return false
        p.flags.westPriorFeast=p.flags.westFeast;delete p.flags.westFeast
        ask(g,seat,'福绵 · 选择本回合的增益',[
          opt('draw','摸牌阶段多摸 '+(p.flags.westBless==='target'?2:1)+' 张',{k:'westBless',seat,choice:'draw'}),
          opt('target','红色牌追加 '+(p.flags.westBless==='draw'?2:1)+' 个目标',{k:'westBless',seat,choice:'target'}),
          opt('pass','放弃',{k:'westBless',seat})
        ],{skill:'福绵'})
        push(g,{...t,westBlessed:true});break
      case 'westBless':{
        const n=p.flags.westBless&&p.flags.westBless!==t.choice?2:1
        p.flags.westBless=n===2?undefined:t.choice
        if(t.choice){
          event(g,seat,'福绵')
          if(t.choice==='draw')g.turn.westExtraBless=n
          else g.turn.westBlessing=n
        }
        break
      }
      case 'westBlessingGrant':{
        delete g.turn.westBlessing;event(g,seat,'福绵')
        const chosen=order(g,g.active).filter(i=>selected.includes(i)||t.current.includes(i))
        push(g,{...next,frontierTargets:chosen});break
      }
      case 'endPhase':{
        if(t.westCourtiers||!p.alive)return false
        const tasks=end(g,seat)
        return tasks.length>0&&before(g,t,'westCourtiers',...tasks)
      }
      case 'westFeast':
        chooseSeat(g,seat,'怠宴','让一人获得红桃基本牌',others(g,seat),{k:'westFeastGive',seat});break
      case 'westFeastGive':{
        const id=g.pile.findLast(i=>g.cards[i].suit==='红桃'&&kind(g,i)==='基本')
        p.flags.westFeast=to;event(g,seat,'怠宴',to)
        if(to===p.flags.westPriorFeast)push(g,{k:'loseHp',to,n:1,name:'怠宴'})
        if(id!=null)moveToHand(g,to,id)
        break
      }
      case 'westDivine':
        chooseCard(g,seat,'问卦','选择一张牌交给徐氏',offeredCards(g,seat),{k:'westDivineWho',seat});break
      case 'westDivineWho':{
        const list=order(g,seat).filter(i=>owns(g,i,227,'问卦'))
        if(list.length===1)push(g,{k:'westDivinePass',seat,to:list[0],card})
        else chooseSeat(g,seat,'问卦','选择问卦对象',list,{k:'westDivinePass',seat,card})
        break
      }
      case 'westDivinePass':
        if(!offeredCards(g,seat).includes(card))break
        pay(g,'问卦');event(g,seat,'问卦',to)
        push(g,{k:'westDivineChoose',seat:to,to:seat,card})
        if(seat!==to)moveToHand(g,to,card)
        break
      case 'westDivineChoose':
        if(!offeredCards(g,seat).includes(card))break
        ask(g,seat,'问卦 · '+label(g,card)+' 放至哪端？',[
          opt('top','置顶，从底摸牌',{k:'westDivinePut',seat,to,card,top:true}),
          opt('bottom','置底，从顶摸牌',{k:'westDivinePut',seat,to,card}),opt('pass','不放入牌堆')
        ],{skill:'问卦',selectedCards:[card]})
        g.decision!.privateToActor=true;break
      case 'westDivinePut':
        if(!offeredCards(g,seat).includes(card)||remove(g,card)===false)break
        if(t.top)g.pile.push(card)
        else g.pile.unshift(card)
        for(const i of new Set([seat,to])){
          const id=takeTop(g,t.top===true)
          if(id!=null)addToHand(g,i,id)
        }
        break
      case 'westExecute':
        if(g.players[to].alive)offer(g,seat,'伏诛',[{k:'westExecuteOne',seat,to,n:order(g,seat).length},{k:'westReshuffle'}])
        break
      case 'westExecuteOne':{
        if(t.n<=0||!p.alive||!g.players[to].alive||!canSlash(g,seat,to,[],true))break
        const id=g.pile.findLast(i=>slash(g.cards[i].name))
        if(id==null)break
        const name=g.cards[id].name
        push(g,{k:'cardCommit',from:seat,name:'杀',chosen:[to],costs:[id],nature:name==='雷杀'?'thunder':name==='火杀'?'fire':undefined,conversion:'伏诛',freeSlash:true},
          {...t,n:t.n-1});break
      }
      case 'westReshuffle':
        g.pile=shuffled(g,g.pile);break
      case 'cardPrepareOne':return seal(g,t)
      case 'westSeal':{
        ;(p.flags.westSeals??=[]).push(name)
        event(g,seat,'守玺',to)
        const canceled={...next,strike:{...next.strike,westSealCancel:true}}
        const cards=usable(g,to).filter(id=>g.cards[id].name===name)
        ask(g,to,'守玺 · 弃置'+name+'并获得对方一张牌，否则杀无效',[
          ...cards.map(id=>opt('card:'+id,label(g,id),{k:'westSealPay',seat:to,to:seat,card:id},next)),opt('pass','令此杀无效',canceled)
        ],{skill:'守玺'})
        break
      }
      case 'westSealPay':
        push(g,{k:'westSealSteal',seat,to});discard(g,card);break
      case 'westSealSteal':
        chooseZone(g,seat,to,'守玺',{k:'westSealTake',seat},'he');break
      case 'westSealTake':
        moveToHand(g,seat,card);break
      case 'cardSlashDefend':
        if(!t.westSealCancel)return false
        targetResult(g,t.playId,t.targetKey,'prevented','守玺令杀无效',to)
        break
      case 'westRelief':
        offer(g,seat,'惠民',[{k:'draw',seat,n:list.length},{k:'westReliefDisplay',seat,list}]);break
      case 'westReliefDisplay':
        selectMany(g,seat,'惠民',p.hand.slice(),list.length,{k:'westReliefStart',seat,list},{mandatory:true,min:list.length});break
      case 'westReliefStart':
        reveal(g,'show','惠民',selected,{seat})
        chooseSeat(g,seat,'惠民','选择第一名拿牌者',list,{k:'westReliefOrder',seat,list,selected},false);break
      case 'westReliefOrder':
        push(g,{k:'westReliefNext',seat,list:order(g,to).filter(i=>list.includes(i)),selected});break
      case 'westReliefNext':{
        const [who,...remaining]=list
        const ids=selected.filter((id:number)=>p.hand.includes(id))
        if(who==null||!ids.length)break
        ask(g,who,'惠民 · 拿取一张展示牌',ids.map((id:number)=>opt('card:'+id,label(g,id),{k:'westReliefTake',seat,to:who,card:id},{...t,list:remaining,selected:ids.filter((i:number)=>i!==id)})),{skill:'惠民',revealed:ids})
        break
      }
      case 'westReliefTake':
        if(seat!==to)moveToHand(g,to,card)
        break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westWisdom)add({id:'westWisdom',label:'忠鉴/才识',value:f.westWisdom,detail:'手牌上限永久修正。'})
    if(f.westSeals?.length)add({id:'westSeals',label:'守玺',value:f.westSeals.length,detail:'已声明 '+f.westSeals.join('、')})
    if(g.active===s&&g.turn.westBlessing)add({id:'westBlessing',label:'福绵',value:g.turn.westBlessing,detail:'下一张红色基本或普通锦囊可追加目标，限一次。'})
    if(g.active===s&&g.turn.westNoSelf)add({id:'westNoSelf',label:'才识',detail:'本回合不能对自己用牌。',tone:'negative'})
  }
}
