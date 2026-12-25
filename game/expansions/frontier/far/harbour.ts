import type { Game, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { inAttackRange, targets } from '../../../cards'
import { toggleChain } from '../../../military'
import { reveal } from '../../../reveals'
import { cardsOf, chooseSeat } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules, FrontierUse } from '../contract'
import { action, before, event, pay, selectMany, spent, usable } from '../west/core'
import { kind } from '../west/campaign'

import { randomOne } from '../west/edict'
import { cardinal, category, batchGain } from './common'

function different(g:Game,s:number,selected:number[]){
  const allowed=usable(g,s).filter(i=>selected.every(id=>effectiveSuit(g,s,id)!==effectiveSuit(g,s,i)))
  const opts=allowed.map(id=>opt('card:'+id,label(g,id),{k:'farDefiance',seat:s,selected:[...selected,id]}))
  if(selected.length)opts.push(opt('done','确认弃置',{k:'farDefianceDo',seat:s,selected}))
  opts.push(opt('pass','取消'))
  ask(g,s,'逆固 · 选择花色各异的牌',opts,{skill:'逆固',selectedCards:selected})
}
function collect(g:Game,t:Task){
  const {seat,queue,gifts}=t
  if(!queue.length){
    for(const id of gifts)if(id!=null)moveToHand(g,seat,id)
    g.turn.farIncrease=gifts.filter((id:number|null)=>id==null).length
    return
  }
  const [who,...rest]=queue
  const next=(id:number|null)=>({...t,queue:rest,gifts:[...gifts,id]})
  const choices=cardsOf(g,who).map(id=>opt('card:'+id,label(g,id),next(id)))
  if(!choices.length){push(g,next(null));return}
  ask(g,who,'逆固 · 同时选择是否交一张牌',[...choices,opt('pass','不给牌',next(null))],{skill:'逆固'})
  g.decision!.privateToActor=true
}
function burn(g:Game,t:Task){
  const {seat,targets,kind:category}=t,p=g.players[seat]
  if(!p.alive||p.hand.some(id=>kind(g,id)===category))return
  const valid=targets.filter((i:number)=>g.players[i].alive) as number[]
  const low=valid.some(i=>g.players[i].hp<=p.hp),few=valid.some(i=>g.players[i].equip.length<=p.equip.length)
  if(!low&&!few)return
  event(g,seat,'戮连')
  if(low)for(const i of valid)if(!g.players[i].flags.chained)toggleChain(g,i)
  if(few)draw(g,seat,1)
  if(low&&few){
    const all=order(g,seat),min=Math.min(...all.map(i=>g.players[i].hp))
    chooseSeat(g,seat,'戮连','乘势 · 选择体力高于最低值的人',all.filter(i=>g.players[i].hp>min),{k:'farBurn',seat},false)
  }
}
function first(g:Game,s:number,ids:number[]){
  if(s!==g.active||!owns(g,s,661,'先率')||!ids.length||!ids.every(i=>cardinal(g,s,i)))return
  const suit=effectiveSuit(g,s,ids[0])
  if(!g.turn.farPioneers?.includes(suit)&&ids.every(i=>effectiveSuit(g,s,i)===suit))return suit
}
function attack(g:Game,s:number,to:number,card:number){
  const n=4-(g.turn.farGoneSuits?.length??0)
  const opts=[opt('discard','弃掉这张牌',{k:'farDiscardOne',seat:s,card})]
  const ids=usable(g,s)
  if(n<=ids.length)opts.push(opt('damage','弃'+n+'张牌并造成一点伤害',{k:'farCruelCost',seat:s,to,n,ids}))
  reveal(g,'show','凶图',[card],{seat:to})
  ask(g,s,'凶图 · '+label(g,card),opts,{skill:'凶图',revealed:[card]})
}
function repel(g:Game,c:FrontierUse,before:Task[],after:Task[]){
  for(let s=0;s<g.players.length;s++)if(owns(g,s,667,'拒战')){
    const f=g.players[s].flags,offense=!!f.拒战
    const n=(f.farRepel??0)+1
    f.farRepel=n
    const own=offense?c.from===s:c.targets.includes(s)
    if(!own&&n!==3)continue
    const available=offense?c.targets.filter(i=>i!==s&&cardsOf(g,i).length):[c.from]
    if(!available.length)continue
    before.push({k:'farRepel',seat:s,offense,available,bonus:n===3&&own,playId:c.playId})
    if(own&&n===3)after.push({k:'farRepelReturn',seat:s,ids:c.ids,playId:c.playId})
  }
}
export const harbourRules:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,660,'逆固')&&usable(g,s).length&&!spent(g,'逆固')&&others(g,s).some(i=>inAttackRange(g,s,i)))
      action(opts,s,'逆固','弃置花色各异的牌','farDefiance',{selected:[]})
    if(owns(g,s,661,'凶图')&&(g.turn.farCruel??0)<(g.turn.farCruelPlus?2:1)&&others(g,s).some(i=>g.players[i].hand.length))
      action(opts,s,'凶图','公开一名其他角色的一张手牌','farCruel')
  },
  freeUse(g,s,_,ids){return !!first(g,s,ids)},
  freeSlash(g,s,ids){return g.active===s&&ids.length>0&&ids[0]===g.turn.farFirstSlash},
  inDiscard(g,_,id){
    if(!owns(g,g.active,661,'凶图'))return
    const suits=g.turn.farGoneSuits??=[]
    if(!suits.includes(g.cards[id].suit))suits.push(g.cards[id].suit)
  },
  use(g,c,before,after){
    if(c.respondOnly)return
    const {from,name,ids,targets}=c
    if(name==='杀')repel(g,c,before,after)
    if(owns(g,from,660,'戮连')&&targets.length&&ids.length&&ids.every(i=>cardinal(g,from,i)))
      after.push({k:'farBurnCheck',seat:from,targets,kind:category(name)})
    if(owns(g,from,661,'先率')){
      const suit=first(g,from,ids)
      delete g.turn.farFirstSlash
      if(!suit)return
      event(g,from,'先率');(g.turn.farPioneers??=[]).push(suit)
      if(name==='杀')g.turn.farFirstSlash=ids[0]
      if(name==='酒'&&!g.turn.wineUsed)after.push({k:'farFirstWine'})
    }
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(g.active===s&&g.turn.farIncrease)add({id:'farIncrease',label:'逆固',value:g.turn.farIncrease,detail:'本回合接下来的伤害各加一点。'})
    if(owns(g,s,667,'拒战'))add({id:'farRepel',label:'拒战 · '+(f.拒战?'阴':'阳'),value:f.farRepel??0,detail:'本状态杀的指定次数。第三次且自己符合条件时可获得乘势收益。'})
  },
  handle(g,t){
    const {seat,from,to,card,selected,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,667,'拒战'))g.players[i].flags.拒战=g.players[i].faction==='蜀'
        return false
      case 'playPhase':
        if(!t.farCruelReady&&owns(g,seat,661,'凶图')){t.farCruelReady=true;g.turn.farCruel=0}
        return false
      case 'damage':
        if(!t.farIncrease&&from===g.active&&g.turn.farIncrease>0){
          g.turn.farIncrease--;t.farIncrease=true;t.n=(t.n??1)+1
        }
        return false
      case 'afterDamage':
        if(!t.farCruelHit&&from!=null&&from===g.active&&t.name!=='凶图'&&owns(g,from,661,'凶图')){
          t.farCruelHit=true;g.turn.farCruelPlus=true
          draw(g,from,1)
        }
        return false
      case 'farDefiance':different(g,seat,selected);break
      case 'farDefianceDo':
        pay(g,'逆固');event(g,seat,'逆固')
        push(g,{k:'farDefianceGive',seat,queue:others(g,seat).filter(i=>inAttackRange(g,seat,i)),gifts:[]})
        for(const id of selected)discard(g,id)
        break
      case 'farDefianceGive':collect(g,t);break
      case 'farBurnCheck':burn(g,t);break
      case 'farBurn':push(g,{k:'damage',from:seat,to,name:'戮连',nature:'fire',n:1});break
      case 'farFirstWine':delete g.turn.wineUsed;break
      case 'farCruel':
        chooseSeat(g,seat,'凶图','展示一人的一张手牌',others(g,seat).filter(i=>g.players[i].hand.length),{k:'farCruelShow',seat});break
      case 'farCruelShow':{
        const id=randomOne(g,g.players[to].hand)
        if(id==null)break
        event(g,seat,'凶图',to);g.turn.farCruel=(g.turn.farCruel??0)+1
        attack(g,seat,to,id);break
      }
      case 'farCruelCost':
        if(t.n===0)push(g,{k:'farCruelDo',seat,to,selected:[]})
        else selectMany(g,seat,'凶图',t.ids,t.n,{k:'farCruelDo',seat,to},{min:t.n,mandatory:true})
        break
      case 'farCruelDo':
        for(const id of selected)discard(g,id)
        push(g,{k:'damage',from:seat,to,n:1,name:'凶图'});break
      case 'farRepel':
        chooseSeat(g,seat,'拒战',t.offense?'获得杀的目标一张牌':'与使用者各摸一张',t.available,{...t,k:'farRepelDo'});break
      case 'farRepelDo':
        event(g,seat,'拒战',to);p.flags.拒战=!t.offense;p.flags.farRepel=0
        ;(g.turn.noTarget??=[]).push(t.offense?[seat,to]:[to,seat])
        if(t.bonus){(g.turn.farRepelBack??={})[playId]=true;g.turn.moreSlashes=(g.turn.moreSlashes??0)+1}
        if(t.offense)chooseZone(g,seat,to,'拒战',{k:'farChargeGain',seat,to},'he')
        else {draw(g,seat,1);draw(g,to,1)}
        break
      case 'farRepelReturn':
        if(g.turn.farRepelBack?.[playId]&&p.alive)batchGain(g,seat,t.ids.filter((id:number)=>g.discard.includes(id)))
        break
      default:return false
    }
    return true
  }
}

