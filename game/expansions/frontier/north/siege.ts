import { ask,discard,draw,emit,moveToHand,opt,order,push,red,remove } from '../../../shared'
import { targetResult } from '../../../resolution'
import { chooseCard,chooseSeat } from '../../choices'
import { disabled } from '../../thunder'
import type { Game,Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,payable } from './tools'
import { kindOf } from './envoys'

const attack='大攻车·进击',defense='大攻车·守御'
type Cart={id:number,owner:number,creator:number,hp:number}
// One physical engine per table. The table zone outlives seat zero, including its death.
const cart=(g:Game)=>g.players[0]?.flags.northCart as Cart|undefined
export const cartAt=(g:Game,seat:number)=>cart(g)?.owner===seat?cart(g):undefined
export function isProtected(g:Game,id:number){
  const c=cart(g)
  return !!c&&c.id===id&&c.owner>=0
}
export const retired=(g:Game,id:number)=>!!g.players[0]?.flags.northRemoved?.includes(id)
function retire(g:Game,id:number){
  if(retired(g,id)||remove(g,id)===false)return
  ;(g.players[0].flags.northRemoved??=[]).push(id)
}
function destroy(g:Game,c:Cart){
  delete g.players[0].flags.northCart
  retire(g,c.id)
  emit(g,{type:'status',to:c.owner,label:'大攻车已销毁'})
}
function wear(g:Game,c:Cart,n:number){
  const amount=Math.min(n,c.hp)
  c.hp-=amount
  emit(g,{type:'equip',from:c.owner,label:g.cards[c.id].name+' · 耐久剩余'+c.hp,amount})
  if(!c.hp)destroy(g,c)
  return amount
}
/** Shared movement guard. A prevented transfer never enters the destination range,
 * including on the last charge, where the card is destroyed rather than transferred. */
export function preventCartExit(g:Game,id:number){
  if(!isProtected(g,id))return false
  wear(g,cart(g)!,1)
  return true
}
function cost(g:Game,seat:number){
  const prices=g.mode==='team2v2'||g.mode==='team3v3'?[0,2,5,5]:[0,5,10,10]
  return prices[g.players[seat].flags.northCrafts??0]
}
const recipients=(g:Game,seat:number)=>order(g,seat).filter(i=>!disabled(g,i,'武器')&&i!==cart(g)?.owner)
const available=(g:Game,seat:number)=>recipients(g,seat).length>0&&
  (cart(g)!=null||(g.players[seat].flags.northMetal??0)>=cost(g,seat))
const recast=(g:Game,i:number)=>payable(g,i).filter(id=>kindOf(g,id)==='装备'&&!isProtected(g,id))

function transfer(g:Game,t:Task){
  const {seat,to}=t,p=g.players[seat]
  if(!available(g,seat)||!recipients(g,seat).includes(to))return
  let c=cart(g)
  if(!c){
    if(t.name!==attack&&t.name!==defense)return
    p.flags.northMetal=(p.flags.northMetal??0)-cost(g,seat)
    p.flags.northCrafts=(p.flags.northCrafts??0)+1
    const id=g.cards.length
    // The mobile profile states neither suit nor rank. It cannot pay a suit or rank cost.
    g.cards.push({id,name:t.name,suit:'无花色',rank:0})
    c={id,owner:-1,creator:seat,hp:t.name===attack?2:3}
    g.players[0].flags.northCart=c
  }
  announce(g,seat,'渠冲',to)
  c.owner=-1
  moveToHand(g,to,c.id)
  push(g,{k:'cardCommit',from:to,costs:[c.id],chosen:[],name:g.cards[c.id].name},
    {k:'northCartCleanup',card:c.id})
}

export const siege:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,593,'渠冲')&&recast(g,seat).length)
      list.push(opt('skill:渠冲','渠冲 · 重铸一张装备牌',{k:'northRecastEngine',seat}))
  },
  blocked(g,_seat,_name,costs){return !!cart(g)&&costs.some(id=>isProtected(g,id))},
  response(g,_t,list){
    if(!cart(g))return
    for(let i=list.length-1;i>=0;i--)
      if(list[i].next.some(t=>t.k==='payResponse'&&t.ids.some((id:number)=>isProtected(g,id))))list.splice(i,1)
  },
  equip(g,seat,id){
    const c=cart(g)
    if(!c||c.id!==id)return
    c.owner=seat
    for(const other of [...g.players[seat].equip])if(other!==id)discard(g,other)
  },
  beforeHp(g,t,n){
    const c=cartAt(g,t.to)
    return c&&g.cards[c.id].name===defense?n-wear(g,c,n):n
  },
  defend(g,t,n){
    const {to,from}=t
    if(t.northModest||from==null||!owns(g,to,593,'逊节')||g.players[from].hp<=g.players[to].hp||cart(g)?.creator===to)return false
    announce(g,to,'逊节')
    push(g,{k:'judge',seat:to,then:{k:'northModestResult',seat:to,next:{...t,northModest:true,n}}})
    return true
  },
  afterDeath(g,seat){
    const c=cartAt(g,seat)
    if(c)destroy(g,c)
  },
  handle(g,t){
    const {seat,card,from}=t,p=g.players[seat],c=cart(g)
    switch(t.k){
      case 'playPhase':
        return owns(g,seat,593,'渠冲')&&available(g,seat)&&atPhase(g,t,{k:'northForge',seat})
      case 'northForge':{
        if(!available(g,seat))return true
        if(c){push(g,{k:'northCartReceiver',seat,name:g.cards[c.id].name});return true}
        const payment=cost(g,seat)
        ask(g,seat,'渠冲 · 消耗'+payment+'铸造值，选择大攻车',[
          opt('attack','进击 · 耐久二，增加伤害',{k:'northCartReceiver',seat,name:attack}),
          opt('defense','守御 · 耐久三，抵消伤害',{k:'northCartReceiver',seat,name:defense}),
          opt('pass','暂不铸造')],{skill:'渠冲'})
        return true
      }
      case 'northCartReceiver':
        chooseSeat(g,seat,'渠冲',(c?'转交':'制造')+t.name,recipients(g,seat),{k:'northCartTransfer',seat,name:t.name})
        return true
      case 'northCartTransfer':transfer(g,t);return true
      case 'northCartCleanup':
        if(c&&c.id===card&&c.owner<0)destroy(g,c)
        return true
      case 'cardEquip':
        if(!c||c.owner!==from||c.id===card)return false
        discard(g,card,'move')
        targetResult(g,t.playId,t.targetKey,'prevented','大攻车独占装备区')
        return true
      case 'northRecastEngine':
        chooseCard(g,seat,'渠冲','重铸一张装备牌',recast(g,seat),{k:'northSmelt',seat})
        return true
      case 'northSmelt':
        if(recast(g,seat).includes(card)){
          announce(g,seat,'渠冲')
          discard(g,card,'move')
          draw(g,seat,1)
        }
        return true
      case 'nextTurn':{
        if(t.northMetalEnd)return false
        const maker=order(g,seat).find(i=>owns(g,i,593,'渠冲'))
        if(maker==null)return false
        t.northMetalEnd=true
        const ids=g.discard.filter(id=>kindOf(g,id)==='装备')
        if(ids.length){
          const f=g.players[maker].flags
          for(const id of ids)retire(g,id)
          f.northMetal=(f.northMetal??0)+ids.length
          announce(g,maker,'渠冲',undefined,ids.length)
        }
        return false
      }
      case 'damage':{
        if(t.northCartStrike||!c||from==null||c.owner!==from||g.cards[c.id].name!==attack||!g.players[t.to]?.alive)return false
        const n=Math.max(1,Math.min(3,g.round))
        const next={...t,northCartStrike:true}
        ask(g,from,'大攻车 · 消耗一点耐久，令本次伤害增加'+n+'？',[
          opt('invoke','进击',{k:'northRam',seat:from,card:c.id,n,next}),
          opt('pass','不发动',next)],{skill:attack,selectedSeats:[t.to]})
        return true
      }
      case 'northRam':
        if(c&&c.owner===seat&&c.id===card){
          wear(g,c,1)
          t.next.n=(t.next.n??1)+t.n
        }
        push(g,t.next)
        return true
      case 'northModestResult':{
        const next=t.next
        if(red(g,card,seat))next.n--
        if(next.n>0)push(g,next)
        else targetResult(g,next.playId,next.targetKey,'prevented','逊节抵消伤害')
        return true
      }
    }
    return false
  },
  status(g,seat,_private,add){
    const c=cartAt(g,seat)
    if(c)add({id:'north-cart',label:g.cards[c.id].name,value:c.hp,tone:'positive',sourceSeat:c.creator,
      detail:'剩余耐久 '+c.hp+'。本装备独占装备区。除渠冲外的移出改为扣除一点耐久。'})
    if(owns(g,seat,593,'渠冲')){
      const n=cost(g,seat)
      add({id:'north-metal',label:'铸造值',value:g.players[seat].flags.northMetal??0,
        detail:n==null?'已经完成四次铸造。':'下次制造需要 '+n+' 点铸造值。'})
    }
  }
}
