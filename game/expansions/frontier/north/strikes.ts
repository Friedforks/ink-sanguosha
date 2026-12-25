import { canSlash, distance, inAttackRange, playable, targets } from '../../../cards'
import { ask, discard,draw,emit,label,moveToHand,opt,order,push,random,red,skill } from '../../../shared'
import { ruleFor } from '../../../military'
import { cardsOf,chooseCard,chooseSeat,targetsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { Game,Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,inPlay,payable,select,spend,spent } from './tools'

const kind=(g:Game,id:number)=>ruleFor(g.cards[id].name).type
const allBasics=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>kind(g,id)==='基本')
const damaging=['杀','火杀','雷杀','决斗','南蛮入侵','万箭齐发','火攻','闪电']
const eligible=(name:string)=>['基本','锦囊'].includes(ruleFor(name)?.type)
function canAdd(g:Game,t:Task,current:number[]){
  const {from,name,costs}=t
  if(['万箭齐发','南蛮入侵','桃园结义','五谷丰登','无懈可击','闪'].includes(name))return []
  const options=name==='桃'?targetsOf(g,from).filter(i=>g.players[i].hp<g.players[i].maxHp):
    name==='酒'||name==='无中生有'?targetsOf(g,from):targets(g,from,name,costs)
  return options.filter(i=>i!==from&&!current.includes(i)&&distance(g,from,i,costs)===1&&
    (name!=='借刀杀人'||canSlash(g,i,t.chosen[1])))
}
type RecordHit={
  from:number;hit:number;benxi?:boolean;guli?:boolean;peach?:boolean;dodge?:boolean;boost?:number[];giver?:number
}
const record=(g:Game,id?:number):RecordHit|undefined=>id==null?undefined:g.turn.northAttacks?.[id]
function markPlay(g:Game,seat:number,to:number){
  const a=g.turn.northAosi??={}
  const victims=a[seat]??=[]
  if(!victims.includes(to)){victims.push(to);announce(g,seat,'骜肆',to)}
}
const slashOver=(g:Game,seat:number)=>inPlay(g,seat)&&g.turn.slashes>=1+(g.turn.moreSlashes??0)&&!skill(g,seat,'咆哮')&&
  !g.players[seat].equip.some(id=>g.cards[id].name==='诸葛连弩')

export const strikes:FrontierRules={
  options(g,seat,list){
    const p=g.players[seat]
    for(const [id,name] of [[563,'孤厉'],[580,'伺怠']] as const){
      if(!owns(g,seat,id,name)||spent(g,seat,name)||name==='伺怠'&&p.flags.northSuidai)continue
      const costs=name==='孤厉'?[...p.hand]:allBasics(g,seat)
      if(costs.length&&playable(g,seat,'杀',costs))
        list.push(opt('skill:'+name,name+' · '+costs.length+' 张作普通杀',{k:'cardSelect',from:seat,name:'杀',costs,chosen:[],conversion:name}))
    }
  },
  distance(g,from){return inPlay(g,from)?-(g.turn.northBenxi?.n??0):0},
  status(g,seat,_,add){
    if(inPlay(g,seat)&&g.turn.northBenxi?.n)add({id:'benxi',label:'奔袭',value:g.turn.northBenxi.n,
      detail:'本阶段至其他人的距离减少'+g.turn.northBenxi.n+'。'+(g.turn.northBenxi.next?'下一张基本牌或普通锦囊可以额外指定目标。':'')})
  },
  freeUse(g,seat,name){
    return name==='杀'&&!!g.turn.northAosi?.[seat]?.length&&inPlay(g,seat)
  },
  prohibit(g,seat,to,name){
    return name==='杀'&&!!g.turn.northAosi?.[seat]?.length&&slashOver(g,seat)&&!g.turn.northAosi[seat].includes(to)
  },
  changeTargets(g,t,current){
    const available=g.turn.northBenxi
    if(!available?.next||!inPlay(g,t.from)||!eligible(t.name)||t.benxiDone||(t.northPlus??0)>=available.n)return false
    const extra=canAdd(g,t,current)
    if(!extra.length)return false
    ask(g,t.from,'奔袭 · 额外指定至多 '+(available.n-(t.northPlus??0))+' 人',[
      ...extra.map(i=>opt('target:'+i,g.players[i].name,{...t,northPlus:(t.northPlus??0)+1,frontierTargets:[...current,i]})),
      opt('done','确定目标',{...t,benxiDone:true})],{skill:'奔袭',selectedSeats:current})
    return true
  },
  use(g,c,before,after){
    const {name,from,playId}=c
    if(c.respondOnly)return
    if(damaging.includes(name))for(const i of c.targets)if(i!==from&&owns(g,i,580,'竭御')){
      const f=g.players[i].flags
      f.northDefenses=(f.northDefenses??0)+1
    }
    if(playId==null)return
    const info:RecordHit={from,hit:0}
    if(g.turn.northBenxi?.next&&inPlay(g,from)&&eligible(name)){
      info.benxi=true
      g.turn.northBenxi.next=false
    }
    if(name==='杀'){
      if(c.conversion==='孤厉'){
        info.guli=true;spend(g,from,'孤厉')
      }
      if(c.conversion==='伺怠'){
        g.players[from].flags.northSuidai=true
        info.peach=c.ids.some(id=>g.cards[id].name==='桃')
        info.dodge=c.ids.some(id=>g.cards[id].name==='闪')
      }
      const forced=g.turn.northFollow
      if(forced?.user===from&&c.targets.includes(forced.target)){
        info.giver=forced.seat
        delete g.turn.northFollow
      }
      for(const seat of order(g,g.active)){
        if(!owns(g,seat,630,'催进')||seat!==from&&!inAttackRange(g,seat,from))continue
        before.push({k:'northPush',seat,from,playId})
        info.boost=[]
      }
    }
    if(info.benxi||info.guli||info.peach||info.dodge||info.boost||info.giver!=null){
      (g.turn.northAttacks??={})[playId]=info
      after.push({k:'northStrikeEnd',playId})
    }
  },
  event(g,e){
    if(e.type!=='damage'||e.to==null)return
    const info=record(g,e.playId)
    if(info){
      info.hit+=e.amount??1
      if(info.peach)push(g,{k:'northReduceMax',to:e.to,from:e.from})
    }
    if(e.from!=null&&e.from!==e.to&&inPlay(g,e.from)&&owns(g,e.from,563,'骜肆')&&inAttackRange(g,e.from,e.to))
      markPlay(g,e.from,e.to)
  },
  response(g,t,opts){
    if(!t.northMilitary)return
    for(let i=opts.length-1;i>=0;i--){
      const pay=opts[i].next[0]
      if(pay?.k==='payResponse'){
        const ids:number[]=pay.ids
        if(!ids.length||ids.some(id=>red(g,id,t.seat)))continue
      }else if(opts[i].id==='spear'||opts[i].id==='fuhun')continue
      opts.splice(i,1)
    }
  },
  handle(g,t){
    const {seat,to,card,from,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered){
          delete g.turn.northAosi;delete g.turn.northBenxi
        }
        if(owns(g,seat,503,'奔袭')&&payable(g,seat).length)return atPhase(g,t,{k:'northBenxi',seat})
        if(owns(g,seat,642,'镇军')&&cardsOf(g,seat).length)return atPhase(g,t,{k:'northMilitary',seat})
        return false
      case 'northBenxi':{
        const ids=payable(g,seat)
        select(g,seat,'奔袭',ids,1,ids.length,{k:'northBenxiPay',seat})
        return true
      }
      case 'northBenxiPay':
        announce(g,seat,'奔袭',undefined,t.picked.length)
        g.turn.northBenxi={n:t.picked.length,next:true}
        push(g,{k:'discard',cards:t.picked})
        return true
      case 'northPush':
        if(owns(g,seat,630,'催进'))chooseCard(g,seat,'催进','弃一张使本次杀的伤害加一',payable(g,seat),{k:'northBoost',seat,from,playId})
        return true
      case 'northBoost':
        record(g,playId)?.boost?.push(seat)
        announce(g,seat,'催进',from)
        discard(g,card)
        return true
      case 'cardPrepareOne':{
        const s=t.strike,info=record(g,s.playId)
        if(!info||s.northReady)return false
        s.northReady=true
        if(info.guli)s.ignoreArmor=true
        if(info.boost?.length)s.soulBonus=(s.soulBonus??0)+info.boost.length
        if(!info.dodge||s.unavoidable)return false
        const basics=payable(g,s.to).filter(id=>kind(g,id)==='基本')
        const held={...t,strike:{...s,unavoidable:true}}
        if(!basics.length){push(g,held);return true}
        ask(g,s.to,'伺怠 · 可先弃一张基本牌以正常响应杀',[
          ...basics.map(id=>opt('card:'+id,'弃 '+label(g,id),{k:'discard',card:id},t)),opt('pass','不响应',held)],{skill:'伺怠'})
        return true
      }
      case 'northStrikeEnd':{
        const info=record(g,playId)
        if(!info)return true
        delete g.turn.northAttacks[playId]
        if(info.benxi&&info.hit)push(g,{k:'draw',seat:info.from,n:5})
        if(info.guli&&info.hit)push(g,{k:'northGuli',seat:info.from})
        if(info.giver!=null)push(g,{k:'draw',seat:info.giver,n:Math.min(5,1+info.hit)})
        if(!info.hit)for(const i of [...info.boost??[]].reverse())if(g.players[i].alive)
          push(g,{k:'draw',seat:i,n:1},{k:'damage',from:i,to:info.from,n:1,name:'催进'})
        return true
      }
      case 'northGuli':
        if(p.alive)ask(g,seat,'孤厉 · 失去一点体力并将手牌补至体力上限？',[
          opt('invoke','发动孤厉',{k:'loseHp',from:null,to:seat,n:1},{k:'northGuliRefill',seat}),opt('pass','放弃')],{skill:'孤厉'})
        return true
      case 'northGuliRefill':if(p.alive)draw(g,seat,Math.max(0,p.maxHp-p.hand.length));return true
      case 'northReduceMax':{
        const q=g.players[to]
        if(!q.alive)return true
        q.maxHp--;q.hp=Math.min(q.hp,q.maxHp)
        emit(g,{type:'status',to,label:'伺怠 · 体力上限减一'})
        if(q.maxHp<=0)push(g,{k:'forestDeath',to,from})
        return true
      }
      case 'endPhase':
        if(owns(g,seat,580,'竭御')&&g.discard.some(id=>kind(g,id)==='基本'))
          return atPhase(g,t,{k:'northResupply',seat})
        return false
      case 'northResupply':
        ask(g,seat,'竭御 · 从弃牌堆中获得不同牌名的基本牌？',[
          opt('invoke','发动竭御',{k:'northResupplyGet',seat}),opt('pass','放弃')],{skill:'竭御'})
        return true
      case 'northResupplyGet':{
        const n=Math.max(1,3-(p.flags.northDefenses??0))
        p.flags.northDefenses=0
        const names=['杀','闪','桃','酒']
        announce(g,seat,'竭御')
        let count=0
        while(names.length&&count<n){
          const [name]=names.splice(Math.floor(random(g)*names.length),1)
          const ids=g.discard.filter(id=>g.cards[id].name===name||name==='杀'&&['火杀','雷杀'].includes(g.cards[id].name))
          if(ids.length){moveToHand(g,seat,ids[Math.floor(random(g)*ids.length)]);count++}
        }
        return true
      }
      case 'northMilitary':
        chooseCard(g,seat,'镇军','交出一张牌',cardsOf(g,seat),{k:'northGiftTo',seat})
        return true
      case 'northGiftTo':chooseSeat(g,seat,'镇军','选择接受者',targetsOf(g,seat),{k:'northStartGift',seat,card});return true
      case 'northStartGift':
        announce(g,seat,'镇军',to)
        push(g,{k:'moveHand',to,card},{k:'northOfferStrike',seat,to})
        return true
      case 'northOfferStrike':{
        if(!p.alive||!g.players[to].alive)return true
        const valid=targetsOf(g,to).filter(i=>canSlash(g,to,i))
        const decline={k:'northDecline',seat,to}
        if(!valid.length){push(g,decline);return true}
        ask(g,to,'镇军 · 可用非黑色杀，先选目标',[
          ...valid.map(i=>opt('target:'+i,g.players[i].name,{k:'response',name:'杀',seat:to,useSlashTo:i,northMilitary:seat+1,
            prompt:'镇军 · 使用非黑色杀',success:[{k:'cardFollowSlash',from:to,to:i}],failure:[decline]})),opt('pass','不使用',decline)],{skill:'镇军'})
        return true
      }
      case 'payResponse':
        if(t.req.northMilitary)g.turn.northFollow={seat:t.req.northMilitary-1,user:t.req.seat,target:t.req.useSlashTo}
        return false
      case 'northDecline':
        delete g.turn.northFollow
        if(p.alive)chooseSeat(g,seat,'镇军','选择伤害对象',order(g,to).filter(i=>i===to||inAttackRange(g,to,i)),{k:'northPunish',seat})
        return true
      case 'northPunish':push(g,{k:'damage',from:seat,to,n:1,name:'镇军'});return true
    }
    return false
  }
}
