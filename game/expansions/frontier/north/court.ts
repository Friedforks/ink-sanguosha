import { addToEquip,ask,draw,effectiveSuit,label,moveToHand,opt,order,push,red,remove } from '../../../shared'
import { ruleFor,toggleChain } from '../../../military'
import { setFameFace } from '../../limit-fame-support'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import { disabled } from '../../thunder'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,select,spend,spent } from './tools'

const suits=['黑桃','红桃','梅花','方块']
const hostile=['杀','火杀','雷杀','南蛮入侵','万箭齐发','决斗','火攻','水淹七军','水淹七军·国']
const sparrow=(g:Game,seat:number)=>g.players.findIndex(p=>p.alive&&p.flags.northSparrow?.seat===seat)
function clearSparrow(g:Game,seat:number){
  const i=sparrow(g,seat)
  if(i!==-1)delete g.players[i].flags.northSparrow
}
const guo:FrontierRules={
  gain(g,to,ids){
    const mark=g.players[to].flags.northSparrow
    if(!mark?.pending||!owns(g,mark.seat,562,'易宠'))return
    const card=ids.find(id=>effectiveSuit(g,to,id)===mark.suit)
    if(card==null)return
    mark.pending=false
    push(g,{k:'northSparrowTake',seat:mark.seat,to,card})
  },
  death(g,seat){clearSparrow(g,seat)},
  handle(g,t){
    const {seat,to,from,card}=t
    switch(t.k){
      case 'startTurn':
        clearSparrow(g,seat)
        return false
      case 'turnPreparation':
        if(!t.northEntered)clearSparrow(g,seat)
        return owns(g,seat,562,'易宠')&&atPhase(g,t,{k:'northSparrow',seat})
      case 'northSparrow':
        chooseSeat(g,seat,'易宠','选择雀的持有者',targetsOf(g,seat),{k:'northSparrowSuit',seat})
        return true
      case 'northSparrowSuit':
        ask(g,seat,'易宠 · 收取哪种花色？',[
          ...suits.map(suit=>opt('suit:'+suit,suit,{k:'northSparrowMark',seat,to,suit})),opt('pass','取消')],{skill:'易宠'})
        return true
      case 'northSparrowMark':{
        const ids=cardsOf(g,to).filter(id=>effectiveSuit(g,to,id)===t.suit)
        announce(g,seat,'易宠',to,ids.length)
        for(const p of g.players)delete p.flags.northSparrow
        g.players[to].flags.northSparrow={seat,suit:t.suit,pending:true}
        for(const id of ids)moveToHand(g,seat,id)
        return true
      }
      case 'northSparrowTake':
        if(g.players[seat].alive&&g.players[to].hand.includes(card)){
          announce(g,seat,'易宠',to)
          moveToHand(g,seat,card)
        }
        return true
      case 'damage':{
        if(t.northBlame||from==null||!hostile.includes(t.name)||!owns(g,from,562,'诬诽'))return false
        const i=sparrow(g,from)
        if(i===-1)return false
        announce(g,from,'诬诽',i)
        push(g,{...t,northBlame:true,from:i})
        return true
      }
      case 'afterDamage':{
        if(!owns(g,to,562,'诬诽'))return false
        const i=sparrow(g,to)
        if(i!==-1&&g.players[i].hp>3)push(g,{k:'northSparrowHit',seat:to,to:i})
        return false
      }
      case 'northSparrowHit':
        if(g.players[to].alive&&g.players[to].hp>3)offer(g,seat,'诬诽',[{k:'damage',name:'诬诽',from:null,to,n:1}])
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags.northSparrow
    if(f)add({id:'north-sparrow',label:'雀',value:f.suit,sourceSeat:f.seat,detail:'代为承担杀及伤害锦囊的来源。'+(f.pending?'下张获得的'+f.suit+'牌交给发动者。':'本次易宠已经收取牌。')})
  }
}

const boy:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,567,'慧夭')&&!spent(g,seat,'慧夭')&&targetsOf(g,seat).length)
      list.push(opt('skill:慧夭','慧夭 · 受伤并制造伤害事件',{k:'northWizard',seat}))
  },
  event(g,e){
    if(e.type==='damage'&&e.label==='慧夭'&&e.to!=null&&owns(g,e.to,567,'慧夭'))g.turn.northWizardPaid=true
    if(e.type==='damage'&&e.to!=null&&owns(g,e.to,567,'雀颂'))(g.turn.northSong??={})[e.to]=true
  },
  handle(g,t){
    const {seat,to,actor}=t,p=g.players[seat]
    switch(t.k){
      case 'northWizard':
        delete g.turn.northWizardPaid
        spend(g,seat,'慧夭')
        announce(g,seat,'慧夭')
        push(g,{k:'damage',from:null,to:seat,n:1,name:'慧夭'},{k:'northWizardSource',seat})
        return true
      case 'northWizardSource':
        if(p.alive&&g.turn.northWizardPaid)chooseSeat(g,seat,'慧夭','选择视为造成伤害的人',targetsOf(g,seat),{k:'northWizardVictim',seat},false)
        return true
      case 'northWizardVictim':
        chooseSeat(g,seat,'慧夭','谁视为受到伤害？',targetsOf(g,to),{k:'northWizardEcho',seat,actor:to},false)
        return true
      case 'northWizardEcho':{
        announce(g,seat,'慧夭',to)
        const echo={name:'慧夭',from:actor,to,n:1,hpLost:0,northImagined:true}
        // A simulated hit reaches the after-damage windows without paying HP, spreading fire or entering dying.
        if(owns(g,to,567,'雀颂'))(g.turn.northSong??={})[to]=true
        push(g,{...echo,k:'forestSourceDamage'},{...echo,k:'afterDamage'})
        return true
      }
      case 'endPhase':{
        const seats=order(g,seat).filter(i=>g.turn.northSong?.[i]&&owns(g,i,567,'雀颂'))
        if(!seats.length||t.northSongAsked)return false
        push(g,...seats.map(seat=>({k:'northSong',seat})),{...t,northSongAsked:true})
        return true
      }
      case 'northSong':
        if(p.alive)chooseSeat(g,seat,'雀颂','令一人摸牌复原或回复体力',order(g,seat),{k:'northSongChoice',seat})
        return true
      case 'northSongChoice':{
        announce(g,seat,'雀颂',to)
        const q=g.players[to],n=q.equip.length>=3?2:3
        const opts=[opt('restore','摸'+n+'张并复原武将牌',{k:'northSongReset',to,n})]
        if(q.hp<q.maxHp)opts.push(opt('heal','回复一点体力',{k:'heal',from:to,to,n:1}))
        ask(g,to,'雀颂 · 选择效果',opts,{skill:'雀颂'})
        return true
      }
      case 'northSongReset':
        draw(g,to,t.n)
        if(g.players[to].flags.flipped)setFameFace(g,to,false)
        if(g.players[to].flags.chained)toggleChain(g,to)
        return true
    }
    return false
  }
}

const type=(g:Game,id:number)=>ruleFor(g.cards[id].name)?.type
const slotFree=(g:Game,to:number,kind:string)=>!disabled(g,to,kind)&&!g.players[to].equip.some(id=>type(g,id)===kind)
const available=(g:Game,seat:number)=>[...g.players[seat].hand,...g.discard].filter(id=>{
  const kind=type(g,id)
  return !['基本','锦囊','延时'].includes(kind)&&targetsOf(g,seat).some(to=>slotFree(g,to,kind))
})
const yue:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,577,'奇才')&&!spent(g,seat,'奇才')&&available(g,seat).length)
      list.push(opt('skill:奇才','奇才 · 为他人装备',{k:'northCraft',seat}))
  },
  use(g,c,before){
    if(!c.respondOnly&&ruleFor(c.name)?.type==='锦囊'&&owns(g,c.from,577,'集智'))before.push({k:'northCraftDraw',seat:c.from})
  },
  exempt(g,seat,id){return !!g.turn.northCraftExempt?.[seat]?.includes(id)},
  limit(g,seat){
    const ids=g.turn.northCraftExempt?.[seat]
    return ids?g.players[seat].hand.filter(id=>ids.includes(id)).length:0
  },
  gain(g,to,ids){
    const m=g.players[to].flags.northCraft
    if(!m?.n||!g.players[m.seat]?.alive)return
    for(const card of ids){
      if(!m.n)break
      if(type(g,card)!=='锦囊')continue
      m.n--
      push(g,{k:'northCraftTax',to,seat:m.seat,card})
    }
    if(!m.n)delete g.players[to].flags.northCraft
  },
  death(g,seat){for(const p of g.players)if(p.flags.northCraft?.seat===seat)delete p.flags.northCraft},
  handle(g,t){
    const {seat,to,card}=t
    switch(t.k){
      case 'northCraftDraw':
        if(g.players[seat].alive){
          announce(g,seat,'集智')
          const tracked=g.turn.northCraftExempt??={}
          ;(tracked[seat]??=[]).push(...draw(g,seat,1))
        }
        return true
      case 'northCraft':
        chooseCard(g,seat,'奇才','从手牌或弃牌堆选择装备',available(g,seat),{k:'northCraftSeat',seat})
        if(g.decision)g.decision.privateToActor=true
        return true
      case 'northCraftSeat':
        chooseSeat(g,seat,'奇才','将'+label(g,card)+'置入空栏',targetsOf(g,seat).filter(i=>slotFree(g,i,type(g,card))),{k:'northCraftSet',seat,card})
        return true
      case 'northCraftSet':
        if(!slotFree(g,to,type(g,card))||!available(g,seat).includes(card))return true
        announce(g,seat,'奇才',to)
        spend(g,seat,'奇才')
        remove(g,card);addToEquip(g,to,card)
        g.players[to].flags.northCraft={seat,n:3}
        return true
      case 'northCraftTax':
        if(g.players[seat].alive&&g.players[to].hand.includes(card)){
          announce(g,seat,'奇才',to)
          moveToHand(g,seat,card)
        }
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const m=g.players[seat].flags.northCraft
    if(m)add({id:'north-craft',label:'奇',sourceSeat:m.seat,value:m.n,detail:'接下来获得的这些普通锦囊须交给奇才发动者。'})
  }
}
const marked=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].flags.northScent?.seat===seat)
const clearScent=(g:Game,seat:number)=>{
  const all=marked(g,seat)
  for(const i of all)delete g.players[i].flags.northScent
  return all.length
}
const recipients=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>!g.players[i].flags.northScent)
const perfume=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>red(g,id,seat))
const qiao:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,578,'天香')&&(g.turn.northSent??0)<3&&recipients(g,seat).length&&perfume(g,seat).length)
      list.push(opt('skill:天香','天香 · 将一张红色手牌交给他人',{k:'northScent',seat}))
  },
  death(g,seat){clearScent(g,seat)},
  defend(g,t){
    const seat=t.to
    if(t.northScentChecked||!owns(g,seat,578,'天香'))return false
    const seats=marked(g,seat)
    if(!seats.length)return false
    const resume={...t,northScentChecked:true}
    ask(g,seat,'天香 · 移除一枚标记或照常受伤',[
      ...seats.map(to=>opt('target:'+to,g.players[to].name+' · '+(g.players[to].flags.northScent.suit==='红桃'?'代受一点':'交给你两张牌'),
        {k:'northScentRemove',seat,to,resume})),
      opt('pass','不发动',resume)],{skill:'天香'})
    return true
  },
  handle(g,t){
    const {seat,to,card,resume}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        if(!owns(g,seat,578,'天香'))return false
        const n=clearScent(g,seat)
        if(!n)return false
        return atPhase(g,t,{k:'draw',seat,n:n+(['team3v3','team2v2'].includes(g.mode??'identity')?2:0)})
      }
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northSent
        return false
      case 'northScent':
        chooseCard(g,seat,'天香','选择红色手牌',perfume(g,seat),{k:'northScentTarget',seat})
        return true
      case 'northScentTarget':
        chooseSeat(g,seat,'天香','交给没有天香的另一人',recipients(g,seat),{k:'northScentGive',seat,card})
        return true
      case 'northScentGive':{
        if(!perfume(g,seat).includes(card)||!recipients(g,seat).includes(to))return true
        g.turn.northSent=(g.turn.northSent??0)+1
        const suit=effectiveSuit(g,seat,card)
        announce(g,seat,'天香',to)
        moveToHand(g,to,card)
        g.players[to].flags.northScent={seat,suit}
        return true
      }
      case 'northScentRemove':{
        const q=g.players[to],s=q.flags.northScent
        delete q.flags.northScent
        announce(g,seat,'天香',to)
        if(s?.suit==='红桃'){
          push(g,{k:'damage',from:resume.from,to,name:'天香',n:1,transferred:true})
        }else{
          push(g,resume)
          const cards=cardsOf(g,to)
          if(cards.length<=2)for(const id of cards)moveToHand(g,seat,id)
          else select(g,to,'天香',cards,2,2,{k:'northScentTake',seat,to},'交给'+p.name,false)
        }
        return true
      }
      case 'northScentTake':
        for(const id of t.picked)if(cardsOf(g,to).includes(id))moveToHand(g,seat,id)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const m=g.players[seat].flags.northScent
    if(m)add({id:'north-scent',label:'天香',sourceSeat:m.seat,value:m.suit,detail:(m.suit==='红桃'?'可代受一点伤害。':'交给发动者两张牌。')+'持续至发动者准备阶段。'})
  }
}

export const court=[guo,boy,yue,qiao]
