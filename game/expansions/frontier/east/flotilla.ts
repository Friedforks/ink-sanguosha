import type {Game,Task} from '../../../types'
import {ask,discard,draw,moveToHand,opt,order,push,red} from '../../../shared'
import {toggleChain} from '../../../military'
import {reveal} from '../../../reveals'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {pile,storeCards} from '../west/core'
import {changeOne} from './contests'
import {canDiscard,chooseMany,isSlash,mark,ownPhase,precede,randomFrom,returnTop,selectCards,spend,survey,used} from './common'

const vanguard=(g:Game,seat:number)=>order(g,seat).filter(i=>g.players[i].equip.length)
const linked=(g:Game,seat:number)=>order(g,seat).filter(i=>g.players[i].flags.chained)
const swallows=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>isSlash(g.cards[i].name))
const gifts=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>cardsOf(g,i).length)
const protectedCard=(g:Game,seat:number,id:number)=>g.active===seat&&!!g.turn.eastBreakFree?.includes(id)
const supplies=(g:Game,seat:number)=>targetsOf(g,seat).flatMap(i=>g.players[i].equip)
const fieldCards=(g:Game,seat:number)=>order(g,seat).flatMap(i=>[...g.players[i].equip,...g.players[i].judge])
function sealCard(g:Game,t:Task){
  const {seat,from,card,playId}=t,p=g.players[seat]
  if(!p.alive||!g.table.includes(card)||pile(g,seat,'绝').length>=p.hp||g.turn.eastChanges?.[playId]?.[seat])return
  mark(g,seat,'绝勇',from)
  changeOne(g,playId,seat,'绝勇')
  storeCards(g,seat,'绝',[card])
  ;(p.flags.eastFuAbsolute??={})[card]={from,name:t.name,nature:t.nature}
}
function releaseCard(g:Game,t:Task){
  const {seat,card}=t,p=g.players[seat]
  if(!p.alive||!pile(g,seat,'绝').includes(card))return
  const origin=p.flags.eastFuAbsolute[card]
  delete p.flags.eastFuAbsolute[card]
  if(!origin||!g.players[origin.from].alive){discard(g,card,'move');return}
  mark(g,seat,'绝勇',origin.from)
  ;(g.turn.eastRepeat??={})[card]=true
  push(g,{k:'cardCommit',...origin,chosen:[seat],costs:[card],fanChecked:true},{k:'eastFuAbsoluteDone',card})
}
function surveyDraw(g:Game,t:Task){
  if(t.eastSeen||g.turn.skipDraw||!owns(g,t.seat,473,'明察'))return false
  const seat=t.seat,ids=survey(g,seat,3,'明察')
  if(!ids.length)return false
  reveal(g,'show','明察',ids,{seat})
  if(!ids.some(i=>g.cards[i].rank<=8)){returnTop(g,ids);return false}
  ask(g,seat,'明察 · 放弃正常摸牌，改为拿走点数不超过八的牌？',[
    opt('invoke','拿走点数不超过八的牌',{k:'eastInspect',seat,ids}),
    opt('pass','正常摸牌',{k:'eastInspectBack',seat,ids},{...t,eastSeen:true}),
  ],{skill:'明察',revealed:ids})
  return true
}
function makeAssist(g:Game,seat:number,to:number){
  const f=g.players[seat].flags,counts=f.eastAssistCount??={}
  f.eastAssist=to
  counts[to]=(counts[to]??0)+1
  mark(g,seat,'结姻',to)
}
function loseAssist(g:Game,seat:number){
  const f=g.players[seat].flags
  if(f.eastMarriageLost||!g.players[seat].alive)return
  delete f.eastAssist
  f.eastMarriageLost=true
  mark(g,seat,'结姻')
  push(g,{k:'heal',from:seat,to:seat,n:1},{k:'eastMarryBack',seat})
}
function marriageStart(g:Game,t:Task){
  if(t.eastMarryStart)return false
  const steps=order(g,g.active).filter(i=>owns(g,i,493,'结姻')&&!g.players[i].flags.eastAssistCount)
    .map(seat=>({k:'eastMarry',seat}))
  return precede(g,t,'eastMarryStart',steps)
}
function moveAssist(g:Game,seat:number,to:number){
  if(g.players[seat].flags.eastAssistCount?.[to]>1){loseAssist(g,seat);return}
  const candidates=targetsOf(g,seat).filter(i=>i!==to)
  ask(g,seat,'结姻 · 移动助，或移除并归吴',[
    ...candidates.map(i=>opt('target:'+i,'移给'+g.players[i].name,{k:'eastMarryMark',seat,to:i})),
    opt('remove','移除助，归吴',{k:'eastMarryLose',seat}),
  ],{skill:'结姻'})
}
function atPlay(g:Game,t:Task){
  const {seat}=t
  if(t.eastFlotilla||used(g,'东吴结姻检查')||!owns(g,seat,493,'结姻'))return false
  const to=g.players[seat].flags.eastAssist
  if(to==null)return false
  spend(g,'东吴结姻检查')
  return precede(g,t,'eastFlotilla',[{k:'eastAskAssist',seat,to}])
}
function endPhase(g:Game,t:Task){
  if(t.eastFuAbsoluteEnd||!owns(g,t.seat,472,'绝勇'))return false
  return precede(g,t,'eastFuAbsoluteEnd',pile(g,t.seat,'绝').map(card=>({k:'eastFuAbsoluteUse',seat:t.seat,card})))
}
function afterInjury(g:Game,t:Task){
  const {from,to}=t
  if(t.eastWoodcut||from==null||from===to||!g.players[from].alive||!owns(g,to,497,'樵拾')||g.turn.eastWoodcut?.[to])return false
  return precede(g,t,'eastWoodcut',[{k:'eastWoodcut',seat:to,to:from,n:t.n}])
}
export const flotillaRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,472,'破降')&&!used(g,'破降')&&cardsOf(g,seat).length)
      out.push(opt('skill:破降','破降 · 赠一摸三，移除绝并失去体力',{k:'eastSurrender',seat}))
    if(owns(g,seat,493,'良助')&&!used(g,'良助')&&g.players[seat].faction==='蜀'&&g.players[seat].flags.eastAssist!=null&&supplies(g,seat).length)
      out.push(opt('skill:良助','良助 · 将别人的装备收为妆',{k:'eastAdornment',seat}))
    if(owns(g,seat,495,'筑舰')&&!used(g,'筑舰')&&vanguard(g,seat).length>=2)
      out.push(opt('skill:筑舰','筑舰 · 选择至少两名有装备的角色摸牌',{k:'eastShip',seat}))
    if(owns(g,seat,495,'断索')&&!used(g,'断索')&&linked(g,seat).length)
      out.push(opt('skill:断索','断索 · 解除连环并造成火焰伤害',{k:'eastCutRope',seat}))
    if(owns(g,seat,497,'燕语')&&(g.turn.eastSwallow??0)<2&&swallows(g,seat).length)
      out.push(opt('skill:燕语','燕语 · 弃一张杀并摸牌',{k:'eastDove',seat}))
  },
  limit:(g,seat)=>!g.turn.eastBreakFree?0:g.players[seat].hand.filter(i=>protectedCard(g,seat,i)).length,
  exempt:protectedCard,
  endPlay(g,seat,steps){
    if(owns(g,seat,497,'燕语')&&g.turn.eastSwallowAll)steps.push({k:'eastDoveGift',seat})
    if(g.turn.eastRespectCount)steps.push({k:'eastRespectReset'})
  },
  use(g,c,before,after){
    const {from,ids}=c
    if(c.respondOnly||!ids.length)return
    const seat=c.targets.length===1?c.targets[0]:undefined
    if(seat!=null&&owns(g,seat,472,'绝勇')&&ids.length===1&&!c.conversion&&c.playId!=null&&
      !g.turn.eastRepeat?.[ids[0]]&&!['桃','酒'].includes(c.name))
      before.push({k:'eastFuAbsolute',seat,from,card:ids[0],name:c.name,nature:c.nature,playId:c.playId})
    if(!ownPhase(g,from))return
    for(const i of targetsOf(g,from))if(g.players[i].flags.eastRespect===from&&owns(g,i,473,'敬重'))
      after.push({k:'eastRespectTake',seat:i,from,ids})
  },
  loss(g,seat,id,zone){
    if(zone==='equip'&&g.players[seat].faction==='吴'&&owns(g,seat,493,'枭姬'))
      push(g,{k:'eastJiEquip',seat})
    if(zone==='hand'&&protectedCard(g,seat,id))g.turn.eastBreakFree=g.turn.eastBreakFree.filter((i:number)=>i!==id)
  },
  death(g,seat){
    for(const i of order(g,g.active))if(i!==seat&&g.players[i].flags.eastAssist===seat)loseAssist(g,i)
    delete g.players[seat].flags.eastAssist
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.eastRespect!=null)add({id:'eastRespect',label:'敬重',value:g.players[f.eastRespect].name,detail:'收取其下个回合出牌阶段留在弃牌堆的牌，每阶段至多三次。'})
    for(const p of g.players)if(p.flags.eastAssist===seat)
      add({id:'eastAssist',label:'助',value:p.name,detail:p.flags.eastAssistCount[seat]>1?'再次获助，拒绝交牌将使助移除。':'可交牌获护甲，或让其移动或移除助。'})
    if(f.eastMarriageLost)add({id:'eastMarriageLost',label:'结姻',value:'归吴',detail:'使命失败，良助不再生效，失去装备时发动枭姬。'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':return marriageStart(g,t)
      case 'play':return atPlay(g,t)
      case 'endPhase':return endPhase(g,t)
      case 'drawPhase':return surveyDraw(g,t)
      case 'afterDamage':return afterInjury(g,t)
      case 'packAfterDiscard':{
        if(t.eastRespect||!owns(g,seat,473,'敬重')||(g.turn.phaseDiscards??[]).filter((i:number)=>!red(g,i,seat)).length<2)return false
        return precede(g,t,'eastRespect',[{k:'eastRespectPick',seat}])
      }
      case 'nextTurn':
        for(const v of g.players)if(v.flags.eastRespect===seat)delete v.flags.eastRespect
        return false
      case 'eastFuAbsolute':sealCard(g,t);break
      case 'eastFuAbsoluteUse':releaseCard(g,t);break
      case 'eastFuAbsoluteDone':delete g.turn.eastRepeat[card];break
      case 'eastSurrender':
        chooseCard(g,seat,'破降','交出一张牌',cardsOf(g,seat),{k:'eastSurrenderPick',seat})
        break
      case 'eastSurrenderPick':
        chooseSeat(g,seat,'破降','将牌交给谁',targetsOf(g,seat),{k:'eastSurrenderGive',seat,card})
        break
      case 'eastSurrenderGive':
        mark(g,seat,'破降',to)
        spend(g,'破降')
        push(g,{k:'eastSurrenderDraw',seat})
        moveToHand(g,to,card)
        break
      case 'eastSurrenderDraw':{
        if(!p.alive)break
        const ids=draw(g,seat,3)
        ;(g.turn.eastBreakFree??=[]).push(...ids)
        push(g,{k:'loseHp',to:seat,n:1,name:'破降'})
        delete p.flags.eastFuAbsolute
        for(const id of [...pile(g,seat,'绝')])discard(g,id,'move')
        break
      }
      case 'eastInspectBack':returnTop(g,t.ids);break
      case 'eastInspect':
        mark(g,seat,'明察')
        push(g,{k:'eastInspectExtra',seat})
        for(const id of t.ids)if(g.cards[id].rank<=8)moveToHand(g,seat,id)
        returnTop(g,t.ids)
        break
      case 'eastInspectExtra':
        if(p.alive)chooseSeat(g,seat,'明察','额外从他人处随机取得一张牌',gifts(g,seat),{k:'eastInspectTake',seat})
        break
      case 'eastInspectTake':{
        const id=randomFrom(g,cardsOf(g,to))
        if(id!=null)moveToHand(g,seat,id)
        break
      }
      case 'eastRespectPick':
        chooseSeat(g,seat,'敬重','收取谁下回合出牌阶段用过的牌',targetsOf(g,seat),{k:'eastRespectSet',seat})
        break
      case 'eastRespectSet':
        mark(g,seat,'敬重',to)
        p.flags.eastRespect=to
        break
      case 'eastRespectReset':delete g.turn.eastRespectCount;break
      case 'eastRespectTake':{
        const count=g.turn.eastRespectCount??={}
        if((count[seat]??0)>=3||!p.alive||!t.ids.every((i:number)=>g.discard.includes(i)))break
        count[seat]=(count[seat]??0)+1
        for(const id of t.ids)moveToHand(g,seat,id)
        break
      }
case 'eastMarry':
        chooseSeat(g,seat,'结姻','选择一人获得助',targetsOf(g,seat),{k:'eastMarryMark',seat},false)
        break
      case 'eastMarryMark':makeAssist(g,seat,to);break
      case 'eastAskAssist':{
        if(!g.players[to].alive){loseAssist(g,seat);break}
        const hand=g.players[to].hand
        const opts=[]
        if(hand.length)opts.push(opt('give','交给'+p.name+Math.min(2,hand.length)+'张手牌，获得一点护甲',{k:'eastAssistGive',seat,to}))
        opts.push(opt('move',p.flags.eastAssistCount[to]>1?'移除助':'令其移动或移除助',{k:'eastAssistMove',seat,to}))
        ask(g,to,'结姻 · 选择助的去留',opts,{skill:'结姻'})
        break
      }
      case 'eastAssistGive':{
        const hand=g.players[to].hand.slice()
        if(hand.length<=2)push(g,{k:'eastAssistGift',seat,to,picks:hand})
        else selectCards(g,to,'结姻',hand,2,{k:'eastAssistGift',seat,to},[],false)
        break
      }
      case 'eastAssistGift':
        push(g,{k:'eastArmorAdd',seat:to,n:1})
        for(const id of t.picks)moveToHand(g,seat,id)
        break
      case 'eastAssistMove':moveAssist(g,seat,to);break
      case 'eastMarryLose':loseAssist(g,seat);break
      case 'eastMarryBack':
        if(!p.alive)break
        for(const id of [...pile(g,seat,'妆')])moveToHand(g,seat,id)
        p.faction='吴'
        p.maxHp--
        p.hp=Math.min(p.hp,p.maxHp)
        if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
        break
      case 'eastAdornment':
        chooseCard(g,seat,'良助','把一张他人装备收为妆',supplies(g,seat),{k:'eastAdornmentTake',seat})
        break
      case 'eastAdornmentTake':
        spend(g,'良助')
        mark(g,seat,'良助',p.flags.eastAssist)
        push(g,{k:'eastAdornmentGift',seat,to:p.flags.eastAssist})
        storeCards(g,seat,'妆',[card])
        break
      case 'eastAdornmentGift':
        if(g.players[to].alive&&p.flags.eastAssist===to)ask(g,to,'良助 · 回复体力或摸牌',[
          opt('draw','摸两张',{k:'draw',seat:to,n:2}),
          opt('heal','回复一点体力',{k:'heal',from:seat,to,n:1}),
        ],{skill:'良助'})
        break
      case 'eastJiEquip':
        if(!p.alive)break
        mark(g,seat,'枭姬')
        push(g,{k:'draw',seat,n:2},{k:'eastJiDiscard',seat})
        break
      case 'eastJiDiscard':
        if(p.alive)chooseCard(g,seat,'枭姬','可弃置一张场上牌',fieldCards(g,seat),{k:'discard'})
        break
      case 'eastShip':
        chooseMany(g,seat,'筑舰',vanguard(g,seat),2,g.players.length,{k:'eastShipReward',seat})
        break
      case 'eastShipReward':
        spend(g,'筑舰')
        mark(g,seat,'筑舰')
        push(g,...order(g,seat).filter(i=>t.seats.includes(i)).map(seat=>({k:'draw',seat,n:1})))
        break
      case 'eastCutRope':
        chooseMany(g,seat,'断索',linked(g,seat),1,g.players.length,{k:'eastFireShips',seat})
        break
      case 'eastFireShips':{
        spend(g,'断索')
        mark(g,seat,'断索')
        const selected=order(g,seat).filter(i=>t.seats.includes(i))
        for(const i of selected)if(g.players[i].flags.chained)toggleChain(g,i)
        push(g,...selected.map(to=>({k:'damage',from:seat,to,n:1,name:'断索',nature:'fire'})))
        break
      }
      case 'eastDove':
        chooseCard(g,seat,'燕语','弃一张杀再摸一张',swallows(g,seat),{k:'eastDoveTake',seat})
        break
      case 'eastDoveTake':
        g.turn.eastSwallow=(g.turn.eastSwallow??0)+1
        g.turn.eastSwallowAll=(g.turn.eastSwallowAll??0)+1
        mark(g,seat,'燕语')
        push(g,{k:'draw',seat,n:1})
        discard(g,card)
        break
      case 'eastDoveGift':
        delete g.turn.eastSwallow
        chooseSeat(g,seat,'燕语','令一人摸'+(g.turn.eastSwallowAll*3)+'张',targetsOf(g,seat),{k:'eastDoveDraw',seat})
        break
      case 'eastDoveDraw':draw(g,to,g.turn.eastSwallowAll*3);break
      case 'eastWoodcut':
        ask(g,to,'樵拾 · 令'+p.name+'回复'+t.n+'点体力，随后摸两张',[
          opt('invoke','令其回复',{k:'eastWoodcutHeal',seat,to,n:t.n}),
          opt('pass','放弃'),
        ],{skill:'樵拾'})
        break
      case 'eastWoodcutHeal':
        ;(g.turn.eastWoodcut??={})[seat]=true
        mark(g,seat,'樵拾',to)
        push(g,{k:'heal',to:seat,from:to,n:t.n},{k:'draw',seat:to,n:2})
        break
      default:return false
    }
    return true
  },
}
