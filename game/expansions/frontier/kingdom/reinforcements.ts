import { ask, discard, draw, effectiveSuit, emit, label, opt, order, push, red, skill } from '../../../shared'
import { kingdomHero } from '../../../kingdoms-catalog'
import { bindKingdomDeclaration, hiddenKingdomSlot, kingdomSideOnShow } from '../../../kingdoms'
import { kingdomAlly, knownSide } from '../../../kingdoms-cards'
import { chooseSeat } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'

/** A temporarily absent seat still owns its cards and general slots. It supplies
 * neither a formation position nor the fourth player required for formation skills. */
export function formationRing(g:Game,seat:number){
  const ring=order(g,seat).filter(i=>!g.turn.kgAbsent?.includes(i))
  return ring[0]===seat&&ring.length>=4?ring:[]
}

/** Seat order is circular. A hidden neighbor is not an ally. */
export function formation(g:Game,seat:number){
  const ring=formationRing(g,seat)
  if(!ring.length)return new Set<number>()
  const side=knownSide(g,seat)||kingdomSideOnShow(g,seat,'head')
  const seats=ring.slice(1)
  const allies=new Set([seat])
  for(const direction of [seats,[...seats].reverse()]){
    for(const i of direction){
      if(knownSide(g,i)!==side)break
      allies.add(i)
    }
  }
  return allies
}

const jiang:FrontierRules={
  response(g,t,list){
    const {seat}=t
    if(t.name!=='无懈可击'||t.handLocked||!skill(g,seat,'天覆'))return
    const line=formation(g,seat)
    if(!line.has(g.active))return
    for(const id of g.players[seat].hand){
      if(line.size>1?red(g,id,seat):effectiveSuit(g,seat,id)!=='黑桃')continue
      list.push(opt('tianfu:'+id,'天覆 · '+label(g,id)+' 作无懈可击',{k:'payResponse',req:t,ids:[id],skill:'天覆'}))
    }
  }
}

// Mark usage follows the national-war rules in /news/20181102_6118_0814.
const gan:FrontierRules={
  options(g,seat,list){
    if(g.players[seat].flags.kgFish>0)list.push(opt('fish:draw','阴阳鱼 · 摸一张牌',{k:'kg24Fish',seat,draw:true}),
      opt('fish:limit','阴阳鱼 · 本回合手牌上限加二',{k:'kg24Fish',seat}))
  },
  limit(g,seat){return g.active===seat?g.turn.kgFishLimit??0:0},
  status(g,seat,_private,add){
    const n=g.players[seat].flags.kgFish
    if(n)add({id:'kg-fish',label:'阴阳鱼',value:n,tone:'positive',detail:'出牌阶段可消耗一枚，摸一张或本回合手牌上限增加二。'})
    if(g.active===seat&&g.turn.kgFishLimit)add({id:'kg-fish-limit',label:'手牌上限',value:'+'+g.turn.kgFishLimit,tone:'positive',detail:'阴阳鱼增加的上限持续到回合结束。'})
  },
  handle(g,t){
    const {seat}=t
    if(t.k==='kg24Fenwei'){
      if(!skill(g,seat,'奋威'))return true
      const targets=order(g,seat).filter(i=>kingdomAlly(g,seat,i))
      emit(g,{type:'skill',from:seat,label:'奋威',targets})
      for(const i of targets){
        const p=g.players[i]
        p.flags.kgFish=(p.flags.kgFish??0)+1
      }
      return true
    }
    if(t.k!=='kg24Fish')return false
    if(g.players[seat].flags.kgFish>0){
      g.players[seat].flags.kgFish--
      emit(g,{type:'status',to:seat,label:t.draw?'阴阳鱼 · 摸牌':'阴阳鱼 · 手牌上限加二'})
      if(t.draw)draw(g,seat,1)
      else g.turn.kgFishLimit=(g.turn.kgFishLimit??0)+2
    }
    return true
  }
}

/** The original damage and its actual propagation share a serializable frame. A prevented
 * hit never enters the frame. Nested independent damage starts its own frame. */
const zang:FrontierRules={
  beforeHp(g,t,n){
    if(!t.nature||!g.players[t.to].flags.chained||skill(g,t.to,'结营'))return n
    if(!t.chain){
      t.kgWave=g.turn.kgTaskSerial
      push(g,{k:'kg24WaveEnd',wave:t.kgWave,hit:[],actors:[]})
    }
    const wave=g.stack.findLast(f=>f.k==='kg24WaveEnd'&&f.wave===t.kgWave)
    if(wave){
      wave.hit.push(t.to)
      if(skill(g,t.to,'横江')||hiddenKingdomSlot(g,t.to,'横江'))wave.actors.push(t.to)
    }
    return n
  },
  handle(g,t){
    const {seat}=t
    switch(t.k){
      case 'kg24WaveEnd':
        push(g,...t.actors.map((seat:number)=>({k:'kg24Hengjiang',seat,hit:t.hit})))
        return true
      case 'kg24Hengjiang':{
        const hidden=hiddenKingdomSlot(g,seat,'横江')
        if(!skill(g,seat,'横江')&&!hidden)return true
        const side=hidden?kingdomSideOnShow(g,seat,hidden):knownSide(g,seat)
        const targets=t.hit.filter((i:number)=>i!==seat&&g.players[i].alive&&knownSide(g,i)&&knownSide(g,i)!==side)
        if(targets.length){
          ask(g,seat,'横江 · 将受伤的异势力角色手牌上限降至零？',[
            opt('invoke','发动横江',{k:'kg24Limit',seat,targets}),opt('pass','放弃')],{skill:'横江'})
          bindKingdomDeclaration(g,seat,'横江')
        }
        return true
      }
      case 'kg24Limit':
        emit(g,{type:'skill',from:seat,label:'横江',targets:t.targets})
        for(const i of t.targets)g.players[i].flags.kg24Hengjiang=seat
        return true
      case 'nextTurn':
        delete g.players[seat].flags.kg24Hengjiang
        return false
    }
    return false
  },
  status(g,seat,_private,add){
    const sourceSeat=g.players[seat].flags.kg24Hengjiang
    if(sourceSeat!=null)add({id:'kg-hengjiang',label:'横江',tone:'negative',value:0,sourceSeat,detail:'手牌上限为零，直到本席回合结束。'})
  }
}

export function removeSlot(g:Game,seat:number,slot:'head'|'deputy'){
  const p=g.players[seat],k=p.kingdom!
  if(p.flags.kgRemovedSlots?.includes(slot))return
  const heal=k[slot]==='糜夫人'&&!p.flags.kgDisabledSlots?.includes(slot)&&!p.flags.silenced&&p.hp<p.maxHp
  if(k[slot]==='邓艾')for(const id of [...p.flags.fields??[]])discard(g,id,'move')
  if(k[slot]==='界周泰')for(const id of [...p.flags.westPiles?.['创']??[]])discard(g,id,'move')
  ;(p.flags.kgRemovedSlots??=[]).push(slot)
  if(!p.flags.kgDisabledSlots?.includes(slot))(p.flags.kgDisabledSlots??=[]).push(slot)
  if(slot==='head')k.headShown=true
  else k.deputyShown=true
  const main=k.headShown&&!p.flags.kgRemovedSlots.includes('head')?k.head:
    k.deputyShown&&!p.flags.kgRemovedSlots.includes('deputy')?k.deputy:undefined
  p.hero=main??'兵卒'
  if(main)p.gender=kingdomHero(main,k.edition)!.gender
  emit(g,{type:'status',to:seat,label:slot==='head'?'移除主将':'移除副将'})
  if(heal)push(g,{k:'kg24Guixiu',seat,heal:true})
}

const mi:FrontierRules={
  use(g,c,_before,after){
    if(c.respondOnly||g.phase!=='出牌阶段'||c.from!==g.active||g.turn.kg24FirstUsed)return
    g.turn.kg24FirstUsed=true
    if(c.name==='杀'&&c.ids.length)after.push({k:'kg24Yongjue',seat:c.from,cards:c.ids})
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        delete g.turn.kg24FirstUsed
        return false
      case 'kg24Guixiu':
        if(p.alive)ask(g,seat,'闺秀 · '+(t.heal?'回复一点体力？':'摸两张牌？'),[
          opt('invoke','发动闺秀',{k:'skillEvent',seat,name:'闺秀'},t.heal?{k:'heal',from:seat,to:seat,n:1}:{k:'draw',seat,n:2}),
          opt('pass','放弃')],{skill:'闺秀'})
        return true
      case 'kg24Cunsi':
        if(skill(g,seat,'存嗣'))
          chooseSeat(g,seat,'存嗣','移除糜夫人并授予勇决',order(g,seat),{k:'kg24CunsiGift',seat})
        return true
      case 'kg24CunsiGift':{
        if(!skill(g,seat,'存嗣')||!g.players[to].alive)return true
        emit(g,{type:'skill',from:seat,to,label:'存嗣'})
        push(g,{k:'draw',seat:to,n:2},{k:'kg24Grant',to})
        removeSlot(g,seat,p.kingdom!.head==='糜夫人'?'head':'deputy')
        return true
      }
      case 'kg24Grant':
        if(g.players[to].alive){
          const skills=g.players[to].flags.gainedSkills??=[]
          if(!skills.includes('勇决'))skills.push('勇决')
          emit(g,{type:'status',to,label:'获得勇决'})
        }
        return true
      case 'kg24Yongjue':{
        if(!p.alive||!t.cards.every((id:number)=>g.discard.includes(id)))return true
        const source=order(g,g.active).find(i=>skill(g,i,'勇决')&&(i===seat||kingdomAlly(g,i,seat)))
        if(source!=null)ask(g,seat,'勇决 · 收回本阶段首张杀？',[
          opt('invoke','获得杀',{k:'skillEvent',name:'勇决',seat:source,to:seat},{k:'moveHand',to:seat,cards:t.cards}),
          opt('pass','放弃')],{skill:'勇决',revealed:t.cards})
        return true
      }
    }
    return false
  }
}
export const reinforcements=[jiang,gan,zang,mi]
