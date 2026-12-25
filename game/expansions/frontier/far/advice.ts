import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { playable, targets } from '../../../cards'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, selectMany, slash, spent, usable } from '../west/core'
import { kind } from '../west/campaign'

import { asCard, watch, basics, skillNames } from '../west/edict'
import { markRound, oncePerRound } from '../west/core'
import { changeOne } from '../east/contests'
import { gainRandom, spendTurn, usedTurn, category, batchGain } from './common'

function transformed(g:Game,s:number,name:string){
  const p=g.players[s]
  if(!owns(g,s,603,'阻进')||usedTurn(g,s,'阻进'+name))return false
  return name==='杀'?p.hp===p.maxHp||others(g,s).some(i=>g.players[i].hp<p.hp):['闪','无懈可击'].includes(name)&&p.hp<p.maxHp
}
function blessing(g:Game,s:number){
  return order(g,s).filter(i=>!g.players[s].flags.farForbidden?.includes(i))
}
function missing(g:Game,s:number,to:number){
  return basics.filter(name=>!g.players[to].hand.some(i=>g.cards[i].name===name)&&
    (slash(name)?targets(g,s,'杀',[]).length>0:name==='酒'||playable(g,s,name,[])))
}
function exchange(g:Game,s:number,to:number){
  const a=g.players[s],b=g.players[to],common=new Set(a.hand.map(id=>g.cards[id].name).filter(n=>b.hand.some(i=>g.cards[i].name===n)))
  const rows=[...new Set([s,to])].map(i=>({i,cards:g.players[i].hand.filter(id=>common.has(g.cards[id].name))}))
  for(const {i,cards} of rows){
    for(const id of cards)discard(g,id,'move')
    const ids=gainRandom(g,i,id=>slash(g.cards[id].name),cards.length)
    ;(g.players[i].flags.farExempt??=[]).push(...ids)
  }
}
function fates(g:Game,s:number){
  const next=others(g,s)
  return next.length&&cardsOf(g,s).length&&!spent(g,'符济')
}
function takeToken(g:Game,s:number){
  const q=g.players[s].flags.farFavor
  if(!q)return
  if(!q.slash&&!q.dodge)delete g.players[s].flags.farFavor
}
function tao(g:Game,s:number,name:string){
  return owns(g,s,610,'道转')&&basics.includes(name)&&!oncePerRound(g,s,'道转'+name)&&!oncePerRound(g,s,'道转止')&&
    !usedTurn(g,s,'道转')&&(cardsOf(g,s).length||cardsOf(g,g.active).length)
}
function taoCost(g:Game,t:Task){
  const {seat,req,code}=t
  const opts=cardsOf(g,seat).map(card=>opt('card:'+card,'置入弃牌堆 · '+label(g,card),{...t,k:'farTaoPay',card,owner:seat}))
  if(g.active!==seat&&cardsOf(g,g.active).length)
    opts.push(opt('active','从当前行动者处取牌，本轮不再发动',{...t,k:'farTaoActive'}))
  if(opts.length)ask(g,seat,'道转 · '+code+' · 选择要置入弃牌堆的牌',[...opts,opt('pass','取消',...(req?[req]:[]))],{skill:'道转'})
}
function giveAdvice(g:Game,s:number,t:Task){
  const {to,card,from,seat}=t
  if(!g.players[s].alive)return
  const q=g.players[to]
  if(q.flags.farAdvice?.[s]!=null&&q.hp>=q.flags.farAdvice[s]){event(g,s,'节谏',to);draw(g,s,2)}
}
export const advice:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(transformed(g,s,'杀'))for(const id of usable(g,s,true))
      if(kind(g,id)==='基本'&&playable(g,s,'杀',[id]))
        opts.push(opt('zujin:'+id,'阻进 · '+label(g,id)+'作普通杀',asCard(s,id,'杀','阻进')))
    if(owns(g,s,608,'谮构')&&!spent(g,'谮构')&&blessing(g,s).length)
      action(opts,s,'谮构','查看手牌并选择仿用或换牌','farDefame')
    if(owns(g,s,610,'符济')&&fates(g,s))action(opts,s,'符济','展示并分配符济牌','farToken')
    if(owns(g,s,610,'道转'))for(const name of basics)
      if(tao(g,s,name)&&playable(g,s,name,[]))opts.push(opt('daozhuan:'+name,'道转 · '+name,{k:'farTao',seat:s,code:name}))
  },
  response(g,t,opts){
    const s=t.seat
    if(transformed(g,s,t.name)&&!t.handLocked)for(const id of usable(g,s,true))
      if(kind(g,id)==='基本')opts.push(opt('zujin:'+id,'阻进 · '+label(g,id)+' 作'+t.name,{k:'payResponse',ids:[id],req:t,skill:'阻进',asNormal:true}))
    if(!t.respondOnly&&!t.assist&&(t.name!=='杀'||t.useSlashTo!=null)&&tao(g,s,t.name))
      opts.push(opt('daozhuan:'+t.name,'道转 · '+t.name,{k:'farTao',seat:s,req:t,code:t.name}))
  },
  exempt(g,s,id){return !!g.players[s].flags.farExempt?.includes(id)},
  limit(g,s){return g.players[s].flags.farExempt?.length??0},
  loss(g,s,id,zone){
    const f=g.players[s].flags
    if(zone==='hand'&&f.farExempt)f.farExempt=f.farExempt.filter((i:number)=>i!==id)
    if(zone==='hand'&&f.farToken)delete f.farToken[id]
  },
  use(g,c,steps,after){
    const {from,playId,ids,name}=c,p=g.players[from]
    if(c.conversion==='阻进')spendTurn(g,from,'阻进'+name)
    if(c.respondOnly)return
    if(c.targets.length===1&&category(name)!=='装备'&&playId!=null){
      const to=c.targets[0]
      if(g.players[to].flags.farAdvice)
        for(const seat of others(g,from))if(owns(g,seat,603,'节谏')&&g.players[to].flags.farAdvice[seat]!=null&&!usedTurn(g,seat,'节谏'))
          steps.push({k:'farProtect',seat,to,playId})
    }
    const own=p.flags.farFavor
    const blessed=(name==='杀'&&own?.slash)||(name==='闪'&&own?.dodge)
    const token=ids.length===1&&p.flags.farToken?.[ids[0]]
    if(!token&&!blessed)return
    if(blessed){own[name==='杀'?'slash':'dodge']=false;takeToken(g,from)}
    const suit=ids.length===1?effectiveSuit(g,from,ids[0]):undefined
    steps.push({k:'farFavorDraw',seat:from,suit})
    if(name==='杀'&&playId!=null)(g.turn.farFavored??={})[playId]=true
    if(name==='闪')after.push({k:'draw',seat:from,n:1})
  },
  defend(g,t){
    const {to,from}=t
    if(t.farDefame||!owns(g,to,608,'诽离')||!owns(g,to,608,'谮构'))return false
    const ids=usable(g,to),next={...t,farDefame:true}
    const choices:Option[]=[]
    if(ids.length>=2)choices.push(opt('discard','弃两张牌防止伤害',{k:'farLiesCost',seat:to,ids,next}))
    if(from!=null&&g.players[from].flags.farRumor)choices.push(opt('erase','移去诬、防止伤害并摸两张',{k:'farLiesPrevent',seat:to,from,next,erase:true}))
    if(!choices.length)return false
    ask(g,to,'诽离 · 选择防止伤害的方式',[...choices,opt('pass','承受伤害',next)],{skill:'诽离'})
    return true
  },
  handle(g,t){
    const {seat,from,to,card,selected,code,req,next,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        if(!owns(g,seat,603,'节谏')||!p.hand.length)return false
        return before(g,t,'farAdvised',{k:'farAdvise',seat})
      case 'farAdvise':
        selectMany(g,seat,'节谏',[...p.hand],p.hand.length,{k:'farAdviceSeat',seat});break
      case 'farAdviceSeat':
        chooseSeat(g,seat,'节谏','把选好的手牌交给谁？',others(g,seat),{k:'farAdviceGive',seat,selected});break
      case 'farAdviceGive':
        event(g,seat,'节谏',to)
        ;(g.players[to].flags.farAdvice??={})[seat]=g.players[to].hp
        batchGain(g,to,selected);break
      case 'farProtect':
        if(g.turn.eastChanges?.[playId]?.[to]||!p.alive)break
        offer(g,seat,'节谏',[{k:'farProtector',seat,to,playId}]);break
      case 'farProtector':
        spendTurn(g,seat,'节谏');changeOne(g,playId,to,'节谏',seat);draw(g,seat,1);break
      case 'nextTurn':
        if(p.flags.farAdvice){
          for(const s of Object.keys(p.flags.farAdvice).map(Number))if(owns(g,s,603,'节谏'))giveAdvice(g,s,{k:'nextTurn',to:seat})
          delete p.flags.farAdvice
        }
        return false
      case 'endPhase':delete p.flags.farExempt;return false
      case 'farDefame':
        chooseSeat(g,seat,'谮构','私看一名角色的手牌',blessing(g,seat),{k:'farDefameView',seat});break
      case 'farDefameView':
        pay(g,'谮构');event(g,seat,'谮构',to)
        watch(g,seat,'谮构',[...g.players[to].hand],[{k:'farDefameMode',seat,to}]);break
      case 'farDefameMode':{
        const opts=[opt('swap','双方把同名手牌换成杀',{k:'farDefameSwap',seat,to})]
        if(missing(g,seat,to).length)opts.unshift(opt('use','使用两张其没有的基本牌',{k:'farDefameCard',seat,to,n:2,available:missing(g,seat,to)}))
        ask(g,seat,'谮构 · 选择方式',opts,{skill:'谮构'})
        break
      }
      case 'farDefameSwap':exchange(g,seat,to);push(g,{k:'farRumor',seat,to});break
      case 'farDefameCard':{
        const choices=t.available.filter((name:string)=>slash(name)?targets(g,seat,'杀',[]).length:name==='酒'||playable(g,seat,name,[]))
        if(!p.alive)break
        if(!t.n||!choices.length){push(g,{k:'farRumor',seat,to});break}
        skillNames(g,seat,'谮构',choices,{...t,k:'farDefameUse',victim:to},false);break
      }
      case 'farDefameUse':
        if(slash(code))chooseSeat(g,seat,'谮构','指定'+code+'的目标',targets(g,seat,'杀',[]),{...t,k:'farDefameCommit'},false)
        else push(g,{...t,k:'farDefameCommit',to:seat})
        break
      case 'farDefameCommit':{
        const used=slash(code)?{k:'cardCommit',from:seat,costs:[],name:'杀',chosen:[to],freeSlash:true,conversion:'谮构',nature:code==='火杀'?'fire':code==='雷杀'?'thunder':undefined}
          :{k:'cardCommit',from:seat,costs:[],chosen:[],name:code,conversion:'谮构'}
        push(g,used,{...t,k:'farDefameCard',to:t.victim,n:t.n-1})
        break
      }
      case 'farRumor':
        if(p.alive&&g.players[to]?.alive)skillNames(g,seat,'谮构',basics,{k:'farRumorSet',seat,to},false);break
      case 'farRumorSet':g.players[to].flags.farRumor={name:code,source:seat};break
      case 'farLiesCost':
        selectMany(g,seat,'诽离',t.ids,2,{k:'farLiesPrevent',seat,next},{min:2,cancel:[next]});break
      case 'farLiesPrevent':
        event(g,seat,'诽离',from)
        if(t.erase){delete g.players[from].flags.farRumor;(p.flags.farForbidden??=[]).push(from);draw(g,seat,2)}
        else for(const id of selected)discard(g,id)
        targetResult(g,next.playId,next.targetKey,'prevented','诽离防止伤害',seat);break
      case 'startTurn':delete p.flags.farFavor;return false
      case 'farToken':
        selectMany(g,seat,'符济',cardsOf(g,seat),others(g,seat).length,{k:'farTokenAim',seat,recipients:[]});break
      case 'farTokenAim':
        if(t.recipients.length===selected.length){
          pay(g,'符济');event(g,seat,'符济');reveal(g,'show','符济',selected,{seat})
          selected.forEach((id:number,i:number)=>{
            const who=t.recipients[i];moveToHand(g,who,id);(g.players[who].flags.farToken??={})[id]=seat+1
          })
          if(order(g,seat).every(i=>g.players[i].hand.length>=p.hand.length)){
            draw(g,seat,1);p.flags.farFavor={slash:true,dodge:true}
          }
        }else chooseSeat(g,seat,'符济','将'+label(g,selected[t.recipients.length])+'交给谁？',others(g,seat).filter(i=>!t.recipients.includes(i)),{...t,k:'farTokenPick'})
        break
      case 'farTokenPick':push(g,{...t,k:'farTokenAim',recipients:[...t.recipients,to]});break
      case 'farFavorDraw':event(g,seat,'符济');if(t.suit)gainRandom(g,seat,id=>g.cards[id].suit===t.suit);break
      case 'cardSlashGroup':
        if(g.turn.farFavored?.[playId]&&!t.farGift){t.farGift=true;t.soulBonus=(t.soulBonus??0)+1}
        return false
      case 'farTao':taoCost(g,t);break
      case 'farTaoActive':
        chooseZone(g,seat,g.active,'道转',{...t,k:'farTaoPay',owner:g.active},'he');break
      case 'farTaoPay':{
        const then=req?{k:'payResponse',req,ids:[],skill:'道转'}:asCard(seat,[],code,'道转',{farTao:{card,owner:t.owner,code}})
        if(req)push(g,{k:'farTaoCost',seat,card,owner:t.owner,code},then)
        else push(g,then)
        break
      }
      case 'cardCommit':
        if(!t.farTao)return false
        return before(g,t,'farTaoPaid',{k:'farTaoCost',seat:from,...t.farTao})
      case 'farTaoCost':
        spendTurn(g,seat,'道转');markRound(g,seat,'道转'+code)
        if(t.owner===g.active)markRound(g,seat,'道转止')
        discard(g,card,'move');break
      default:return false
    }
    return true
  },
  status(g,s,privateView,add){
    const f=g.players[s].flags
    if(f.farAdvice)for(const [src,hp] of Object.entries(f.farAdvice))add({id:'farAdvice:'+src,label:'节谏',sourceSeat:Number(src),detail:'回合结束时比较体力，收牌时为'+hp+'点。'})
    if(f.farExempt?.length)add({id:'farExempt',label:'不计上限',value:f.farExempt.length,detail:'谮构换得的杀至下个结束阶段前不计入手牌上限。'})
    if(f.farRumor)add({id:'farRumor',label:'诬 · '+f.farRumor.name,sourceSeat:f.farRumor.source,detail:'可被诽离移去以防止伤害。'})
    if(f.farFavor)add({id:'farFavor',label:'符济',detail:'下回合开始前，首次使用'+[f.farFavor.slash?'杀':'',f.farFavor.dodge?'闪':''].filter(Boolean).join('、')+'有符济效果。'})
    const cards=Object.keys(f.farToken??{}).map(Number)
    if(privateView&&cards.length)add({id:'farToken',label:'符济牌',value:cards.length,detail:cards.map(i=>label(g,i)).join('、')})
  }
}
