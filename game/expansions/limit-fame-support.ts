import { frontier } from './frontier'
import {offerFaen} from './mobile-council'
import { inAttackRange, canSlash } from '../cards'
import { ruleFor } from '../military'
import { ask, discard, emit, label, moveToHand, opt, push, random, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseCards, chooseSeats, others } from './picks'

/** Changing a general's orientation is shared by wine, a skipped turn, and other generals' skills. */
export function setFameFace(g:Game,seat:number,flipped:boolean,sober=false) {
  const p=g.players[seat]
  if(!!p.flags.flipped===flipped)return
  p.flags.flipped=flipped
  for(const rule of frontier(g,'flip'))rule.flip?.(g,seat,flipped)
  offerFaen(g,seat)
  if(p.hero!=='界曹植'||!skill(g,seat,'酒诗')||(!sober&&!p.flags.jieChengzhang))return
  const tricks=g.pile.filter(id=>['锦囊','延时'].includes(ruleFor(g.cards[id].name).type))
  if(tricks.length)moveToHand(g,seat,tricks[Math.floor(random(g)*tricks.length)])
}

/** A settlement step moves one batch. Separate single-card gifts never combine for 恩怨. */
export function noteFazhengGain(g:Game,seat:number,source:number,amount:number) {
  const p=g.players[seat]
  if(source===seat||amount===0||p.hero!=='界法正'||!skill(g,seat,'恩怨'))return
  const key=g.turns+'/'+(g.turn.btStep??0)
  if(p.flags.jieGain?.key!==key)p.flags.jieGain={key,counts:{}}
  const counts=p.flags.jieGain.counts,previous=counts[source]??0
  counts[source]=previous+amount
  if(previous<2&&counts[source]>=2)push(g,{k:'jieGratitude',seat,source})
}

function offered(g:Game,seat:number,name:string,next:Task) {
  ask(g,seat,'是否发动'+name+'？',[opt('invoke','发动'+name,next),opt('pass','放弃')],{skill:name})
}
const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})
const possessions=(g:Game,seat:number)=>[...g.players[seat].hand,...g.players[seat].equip]

function takeDazzledCards(g:Game,t:Task) {
  const {seat,owner}=t,other=g.players[owner],already:number[]=t.cards
  if(!g.players[seat].alive||!other.alive)return
  const hand=other.hand.filter(id=>!already.includes(id)),equips=other.equip.filter(id=>!already.includes(id))
  const all=[...hand,...equips],need=2-already.length
  if(all.length<=need||need===0||!equips.length){
    const taken=[...already]
    if(all.length<=need)taken.push(...all)
    else while(taken.length<2&&hand.length)taken.push(hand.splice(Math.floor(random(g)*hand.length),1)[0])
    for(const id of taken)moveToHand(g,seat,id)
    return
  }
  const options:Option[]=equips.map(card=>opt('card:'+card,label(g,card),{...t,cards:[...already,card]}))
  if(hand.length)options.unshift(opt('hand','一张随机手牌',{k:'jieTakeBlind',seat,owner,cards:already}))
  ask(g,seat,'眩惑 · 选择获得的牌（'+already.length+'/2）',options,{skill:'眩惑',selectedSeats:[owner]})
}

export function handleLimitFameSupport(g:Game,t:Task):boolean {
  const {seat,to,source,owner}=t,p=g.players[seat]
  switch(t.k){
    case 'jieAwaken': {
      const stats=g.stats?.seats[seat]
      if(p.flags.jieChengzhang||!skill(g,seat,'成章')||p.flags.huishiReady!=='成章'&&(!stats||stats.dealt+stats.taken<7))break
      push(g,event(seat,'成章'),{k:'heal',from:seat,to:seat,n:1},{k:'draw',seat,n:1},{k:'jieUpgradeWine',seat})
      break
    }
    case 'jieUpgradeWine':p.flags.jieChengzhang=true;break
    case 'jieScepter':
      chooseCards(g,seat,'节钺',possessions(g,seat),{k:'jieScepterRecipient',seat});break
    case 'jieScepterRecipient':
      chooseSeats(g,seat,'节钺',others(g,seat),{k:'jieScepterGive',seat,card:t.card});break
    case 'jieScepterGive':
      push(g,event(seat,'节钺',to),{k:'jieScepterChoice',seat,to});moveToHand(g,to,t.card);break
    case 'jieScepterChoice':
      if(p.alive&&g.players[to].alive)ask(g,to,'节钺 · 选择保留牌或令于禁摸牌',[
        opt('retain','各保留一张手牌和装备，弃置其余牌',{k:'jieRetain',seat:to,kept:[],index:0}),
        opt('draw','令于禁摸三张牌',{k:'draw',seat,n:3}),
      ],{skill:'节钺'})
      break
    case 'jieRetain': {
      const zones=[p.hand,p.equip],kept:number[]=[...t.kept]
      for(let index=t.index;index<zones.length;index++){
        const ids=zones[index]
        if(ids.length>1){
          chooseCards(g,seat,index===0?'节钺 · 保留一张手牌':'节钺 · 保留一张装备',ids,{k:'jieKeep',seat,kept,index:index+1},false)
          return true
        }
        if(ids.length)kept.push(ids[0])
      }
      for(const id of possessions(g,seat))if(!kept.includes(id))discard(g,id)
      break
    }
    case 'jieKeep':push(g,{k:'jieRetain',seat,kept:[...t.kept,t.card],index:t.index});break
    case 'jieDazzleDraw':
      push(g,event(seat,'眩惑',to),{k:'draw',seat:to,n:2},{k:'jieDazzleAim',seat,owner:to});break
    case 'jieDazzleAim':{
      if(!p.alive||!g.players[owner].alive)break
      const targets=others(g,owner).filter(i=>inAttackRange(g,owner,i)&&canSlash(g,owner,i))
      if(targets.length)chooseSeats(g,seat,'眩惑',targets,{k:'jieDazzleSlash',seat,owner},false)
      else push(g,{k:'jieDazzleTake',seat,owner,cards:[]})
      break
    }
    case 'jieDazzleSlash':
      push(g,{k:'response',seat:owner,name:'杀',useSlashTo:to,prompt:'眩惑 · 使用杀，或让法正获得你两张牌',
        success:[{k:'cardFollowSlash',from:owner,to}],failure:[{k:'jieDazzleTake',seat,owner,cards:[]}]})
      break
    case 'jieDazzleTake':takeDazzledCards(g,t);break
    case 'jieTakeBlind':{
      const options=g.players[owner].hand.filter(id=>!t.cards.includes(id))
      const id=options[Math.floor(random(g)*options.length)]
      push(g,{k:'jieDazzleTake',seat,owner,cards:id===undefined?t.cards:[...t.cards,id]});break
    }
    case 'jieGratitude':
      if(skill(g,seat,'恩怨')&&g.players[source].alive)
        offered(g,seat,'恩怨',{k:'jieThank',seat,source})
      break
    case 'jieThank':push(g,event(seat,'恩怨',source),{k:'draw',seat:source,n:1});break
    case 'jieGrudge':
      if(skill(g,seat,'恩怨')&&g.players[source].alive)offered(g,seat,'恩怨',{k:'jieGrudgePay',seat,source})
      break
    case 'jieGrudgePay':{
      const options=g.players[source].hand.map(id=>opt('card:'+id,'交 '+label(g,id),...(source===seat?[]:[{k:'moveHand',to:seat,card:id}])))
      options.push(opt('lose','失去一点体力',{k:'loseHp',to:source,n:1}))
      emit(g,{type:'skill',from:seat,to:source,label:'恩怨'})
      ask(g,source,'恩怨 · 交一张手牌或失去一点体力',options,{skill:'恩怨'})
      break
    }
    default:return false
  }
  return true
}
