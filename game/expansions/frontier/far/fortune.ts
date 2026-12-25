import type { Game, Task } from '../../../types'
import { addToHand, ask, discard, draw, label, opt, order, push, red, remove, skill } from '../../../shared'
import { distance, playable } from '../../../cards'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, pile, selectMany, spent, storeCards, usable } from '../west/core'
import { kind } from '../west/campaign'

import { zones, fromTop, gainRandom, spendTurn, usedTurn, batchGain, native } from './common'

const few=(g:Game,s:number)=>order(g,s).every(i=>g.players[i].hand.length>=g.players[s].hand.length)
const most=(g:Game,s:number)=>order(g,s).every(i=>g.players[i].hand.length<=g.players[s].hand.length)
function pos(g:Game,s:number){return others(g,s).filter(i=>g.players[i].hand.length<=g.players[s].hand.length)}
function putTop(g:Game,ids:number[]){
  g.pile.push(...ids.filter(id=>remove(g,id)!==false).reverse())
}
function reputation(g:Game,s:number,id:number){
  return pile(g,s,'名').includes(id)&&!g.turn.farUsedSuits?.includes(g.cards[id].suit)
}
function exchange(g:Game,a:number,b:number){
  const left=[...g.players[a].hand],right=[...g.players[b].hand]
  for(const id of [...left,...right])remove(g,id)
  for(const [s,ids] of [[a,right],[b,left]] as const){
    if(ids.length)(g.players[s].flags.farTrade??={})[a]=[...ids]
    addToHand(g,s,...ids)
  }
}
function plan(g:Game,s:number,to:number,extra=false){
  if(!owns(g,s,618,'蓄业')||!g.players[to].alive||(!extra&&usedTurn(g,s,'蓄业')))return
  offer(g,s,'蓄业',[{k:'farIndustryPay',seat:s,to,extra}])
}
function distribute(g:Game,t:Task){
  const {seat,ids,hue}=t
  const chosen=ids.filter((i:number)=>red(g,i)===hue)
  const seats=order(g,seat).filter(i=>!t.extra||!g.turn.farGained?.[i])
  if(!seats.length){putTop(g,ids);return}
  chooseSeat(g,seat,'润微','把'+chosen.length+'张牌交给一人',seats,{...t,k:'farTenderGive',selected:chosen},false)
}
function lastHand(g:Game,s:number){
  if(!owns(g,s,623,'死谏')||usedTurn(g,s,'死谏')>=2)return
  const opts=[
    opt('discard','指定一人下次用牌后弃一张',{k:'farDissuadeAim',seat:s}),
    opt('draw','当前行动者摸两张',{k:'farDissuadeApply',seat:s,draw:true})
  ]
  if(order(g,s).every(i=>g.players[i].hp>0))
    opts.push(opt('both','背水 · 失去'+(g.players[s].flags.farFlood??0)+'点体力并执行两项',{k:'farDissuadeAim',seat:s,both:true}))
  ask(g,s,'死谏 · 选择效果',[...opts,opt('pass','放弃')],{skill:'死谏'})
}
function maxScroll(g:Game,s:number){return g.players[s].flags.farScroll?.round===g.round?g.players[s].flags.farScroll.n:0}
function canRefresh(g:Game,s:number){return g.turn.farTender?.lost>=g.turn.farTender?.n&&!g.turn.farTender?.used&&order(g,s).some(i=>!g.turn.farGained?.[i])}
export const fortune:FrontierRules={
  gain(g,s,ids){
    if(ids.length>=2&&g.phase!=='选将'&&owns(g,s,605,'漫卷')&&maxScroll(g,s)<5)
      push(g,{k:'farManjuan',seat:s,ids,movementTrigger:true})
    if(owns(g,g.active,619,'润微'))(g.turn.farGained??={})[s]=true
  },
  inDiscard(g,_,id){
    if(!owns(g,g.active,605,'养名'))return
    const suits=g.turn.farSuits??=[]
    if(!suits.includes(g.cards[id].suit))suits.push(g.cards[id].suit)
  },
  use(g,c,_,after){
    if(c.respondOnly)return
    const f=g.players[c.from].flags
    if(c.conversion==='养名'&&c.ids.length)(g.turn.farUsedSuits??=[]).push(g.cards[c.ids[0]].suit)
    if(f.farDissuaded){
      for(let i=0;i<f.farDissuaded;i++)after.push({k:'farDissuadePay',seat:c.from})
      delete f.farDissuaded
    }
  },
  loss(g,s,id,zone){
    const p=g.players[s]
    if(zone==='hand'){
      if(owns(g,s,605,'养名')&&g.active===s&&g.phase==='出牌阶段')g.turn.farHandLoss=(g.turn.farHandLoss??0)+1
      if(!p.hand.length&&owns(g,s,623,'死谏'))push(g,{k:'farDissuade',seat:s,movementTrigger:true})
      if(p.flags.farTrade)for(const [from,ids] of Object.entries(p.flags.farTrade) as [string,number[]][]){
        const i=ids.indexOf(id)
        if(i<0)continue
        ids.splice(i,1)
        if(!ids.length){
          delete p.flags.farTrade[from]
          push(g,{k:'farIndustry',seat:Number(from),to:s,extra:true,movementTrigger:true})
        }
      }
    }
    if(g.active===s&&g.turn.farTender&&zone!=='judge')g.turn.farTender.lost++
  },
  options(g,s,opts){
    if(owns(g,s,618,'匡襄')&&!spent(g,'匡襄')&&g.players[s].hand.length&&pos(g,s).length)
      action(opts,s,'匡襄','与手牌较少或相同的人交换手牌','farTrade')
    if(owns(g,s,619,'润微')&&(!spent(g,'润微')||canRefresh(g,s))&&(g.pile.length||g.discard.length))
      action(opts,s,'润微','展示牌堆顶至多五张牌','farTender',{extra:spent(g,'润微')})
    if(owns(g,s,623,'刚鲠')&&!spent(g,'刚鲠')&&g.players[s].hand.length>=2)
      action(opts,s,'刚鲠','交出至少两张手牌','farStraight')
  },
  freeUse(g,s,_,ids){return !!ids.length&&reputation(g,s,ids[0])},
  endPlay(g,s,steps){
    if(owns(g,s,605,'养名')&&g.turn.farHandLoss>=3&&g.turn.farSuits?.length)
      steps.push({k:'farReputeOffer',seat:s,n:g.turn.farSuits.length})
    if(g.turn.farTenderOwn?.length)steps.push({k:'farTenderFinish',seat:s})
  },
  defend(g,t){
    const {to}=t
    const seat=others(g,to).find(s=>owns(g,s,619,'霜怀')&&!usedTurn(g,s,'霜怀')&&!t.farFrost?.includes(s)&&distance(g,s,to)<=1)
    if(seat==null)return false
    const next={...t,farFrost:[...(t.farFrost??[]),seat]}
    const opts=[opt('prevent','防止此次伤害',{k:'farFrost',seat,to,next,prevent:true})]
    if(g.discard.some(id=>g.cards[id].name==='桃'))opts.push(opt('peach','令其从弃牌堆获得桃',{k:'farFrost',seat,to,next}))
    ask(g,seat,'霜怀 · '+g.players[to].name+'即将受到伤害',[...opts,opt('pass','放弃',next)],{skill:'霜怀'})
    return true
  },
  status(g,s,_,add){
    const f=g.players[s].flags
    if(f.farDissuaded)add({id:'farDissuaded',label:'死谏',value:f.farDissuaded,detail:'下一次用牌后需弃牌。'})
    if(f.farRecipient!=null)add({id:'farRecipient',label:'霜怀',detail:'上次保护了'+g.players[f.farRecipient].name+'。'})
    if(g.active===s&&g.turn.farTender&&!g.turn.farTender.used)add({id:'farTender',label:'润微',value:g.turn.farTender.lost+'/'+g.turn.farTender.n,detail:'失牌达到指定数量后可再发动一次。'})
    if(f.farTrade)for(const key of Object.keys(f.farTrade))add({id:'farTrade'+key,label:'匡襄',sourceSeat:Number(key),value:f.farTrade[key].length,detail:'换得的牌全部离手时，来源可额外发动蓄业。'})
  },
  handle(g,t){
    const {seat,from,to,selected,card,ids,n}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(g.turn.farTender)delete g.turn.farTender
        if(g.turn.farHandLoss)delete g.turn.farHandLoss
        if(p?.heroId==='mobile:identity:618'||p?.flags.farTrade||p?.flags.gainedSkills)for(const player of g.players)if(player.flags.farTrade)delete player.flags.farTrade[seat]
        return false
      case 'farManjuan':{
        if(maxScroll(g,seat)>=5||!owns(g,seat,605,'漫卷'))break
        const held=ids.filter((i:number)=>p.hand.includes(i))
        selectMany(g,seat,'漫卷',held,held.length,{k:'farReturn',seat},{prompt:'按牌堆顶到下的顺序选择'})
        break
      }
      case 'farReturn':
        p.flags.farScroll={round:g.round,n:maxScroll(g,seat)+1}
        event(g,seat,'漫卷')
        putTop(g,selected)
        for(const id of selected.slice(0,5))gainRandom(g,seat,i=>kind(g,i)!==kind(g,id),1,g.discard)
        break
      case 'farReputeOffer':offer(g,seat,'养名',[{k:'farReputeDraw',seat,n}]);break
      case 'farReputeDraw':
        storeCards(g,seat,'名',fromTop(g,n));g.turn.farUsedSuits=[]
        push(g,{k:'farRepute',seat});break
      case 'farRepute':{
        const ids=pile(g,seat,'名')
        const opts=ids.filter(i=>reputation(g,seat,i)&&playable(g,seat,g.cards[i].name,[i])).map(i=>
          opt('card:'+i,label(g,i),native(g,seat,i,'养名',{freeSlash:true}),{k:'farRepute',seat}))
        if(!opts.length||!p.alive)push(g,{k:'farReputeDone',seat})
        else ask(g,seat,'养名 · 使用不同花色的牌',[...opts,opt('pass','结束使用',{k:'farReputeDone',seat})],{skill:'养名',revealed:[...ids]})
        break
      }
      case 'farReputeDone':
        for(const id of [...pile(g,seat,'名')])discard(g,id,'move')
        delete g.turn.farUsedSuits;break
      case 'afterDamage':{
        if(t.farIndustryDone||!g.players[to].alive||!few(g,to))return false
        const jobs=order(g,g.active).filter(s=>owns(g,s,618,'蓄业')&&!usedTurn(g,s,'蓄业')).map(seat=>({k:'farIndustry',seat,to}))
        return jobs.length?before(g,t,'farIndustryDone',...jobs):false
      }
      case 'farIndustry':plan(g,seat,to,t.extra);break
      case 'farIndustryPay':
        if(!t.extra)spendTurn(g,seat,'蓄业')
        draw(g,to,2)
        if(most(g,to)&&zones(g,to).length){
          if(seat===to)chooseCard(g,seat,'蓄业','将自己区域的一张牌置顶',zones(g,seat),{k:'farIndustryTop',seat,to},false)
          else chooseZone(g,seat,to,'蓄业',{k:'farIndustryTop',seat,to})
        }
        break
      case 'farIndustryTop':putTop(g,[card]);break
      case 'farTrade':
        chooseSeat(g,seat,'匡襄','与谁交换手牌？',pos(g,seat),{k:'farTradeDo',seat});break
      case 'farTradeDo':pay(g,'匡襄');event(g,seat,'匡襄',to);exchange(g,seat,to);break
      case 'farTender':{
        const n=Math.min(5,g.pile.length+g.discard.length)
        const opts=Array.from({length:n},(_,i)=>opt('count:'+(i+1),'展示'+(i+1)+'张',{k:'farTenderShow',seat,n:i+1,extra:t.extra}))
        ask(g,seat,'润微 · 展示牌数',[...opts,opt('pass','取消')],{skill:'润微'});break
      }
      case 'farTenderShow':{
        const ids=fromTop(g,n)
        if(!ids.length)break
        pay(g,'润微');event(g,seat,'润微')
        reveal(g,'show','润微',ids,{seat})
        const opts=[...new Set(ids.map(i=>red(g,i)))].map(hue=>opt(hue?'red':'black',hue?'红色牌':'黑色牌',{...t,k:'farTenderAim',hue,ids}))
        ask(g,seat,'润微 · 指定颜色',opts,{skill:'润微',revealed:ids})
        break
      }
      case 'farTenderAim':distribute(g,t);break
      case 'farTenderGive':
        putTop(g,ids.filter((id:number)=>!selected.includes(id)))
        g.turn.farTender={n:selected.length,used:t.extra,lost:0}
        if(seat===to)(g.turn.farTenderOwn??=[]).push(...selected)
        batchGain(g,to,selected);break
      case 'farTenderFinish':
        for(const id of g.turn.farTenderOwn)if(p.hand.includes(id))discard(g,id)
        delete g.turn.farTenderOwn;delete g.turn.farTender;break
      case 'farFrost':{
        event(g,seat,'霜怀',to);spendTurn(g,seat,'霜怀')
        if(t.prevent)targetResult(g,t.next.playId,t.next.targetKey,'prevented','霜怀防止伤害',to)
        else {gainRandom(g,to,id=>g.cards[id].name==='桃',1,g.discard);push(g,t.next)}
        if(p.flags.farRecipient===to){draw(g,seat,1);draw(g,to,1)}
        else if(p.flags.farRecipient!=null)push(g,{k:'loseHp',to:seat,n:1,name:'霜怀'})
        p.flags.farRecipient=to;break
      }
      case 'farStraight':
        selectMany(g,seat,'刚鲠',[...p.hand],p.hand.length,{k:'farStraightAim',seat},{min:2});break
      case 'farStraightAim':chooseSeat(g,seat,'刚鲠','交给另一人',others(g,seat),{k:'farStraightGive',seat,selected});break
      case 'farStraightGive':
        pay(g,'刚鲠');event(g,seat,'刚鲠',to);(g.turn.farStraight??=[]).push({k:'farStraightEnd',seat,to})
        batchGain(g,to,selected);break
      case 'nextTurn':
        if(!g.turn.farStraight?.length)return false
        return before(g,t,'farStraightDone',...g.turn.farStraight.splice(0))
      case 'farStraightEnd':
        if(!p.alive||!g.players[to].alive)break
        if(most(g,to))draw(g,seat,1)
        else chooseZone(g,seat,to,'刚鲠',{k:'farDiscardOne',seat,to})
        break
      case 'dying':
        if(!owns(g,to,623,'死谏')||g.players[to].hp>0||usedTurn(g,to,'死谏')>=2)return false
        return before(g,t,'farLastWish',{k:'farDissuade',seat:to})
      case 'farDissuade':lastHand(g,seat);break
      case 'farDissuadeAim':chooseSeat(g,seat,'死谏','指定下次用牌后弃牌的人',others(g,seat),{...t,k:'farDissuadeApply'});break
      case 'farDissuadeApply':
        event(g,seat,'死谏',to);spendTurn(g,seat,'死谏')
        if(t.both){
          const cost=p.flags.farFlood??0
          p.flags.farFlood=cost+1
          if(cost)push(g,{k:'loseHp',to:seat,n:cost,name:'死谏'})
        }
        if(to!=null)g.players[to].flags.farDissuaded=(g.players[to].flags.farDissuaded??0)+1
        if(t.both||t.draw)draw(g,g.active,2)
        break
      case 'farDissuadePay':if(p.alive)chooseCard(g,seat,'死谏','弃置一张牌',usable(g,seat),{k:'farDiscardOne',seat},false);break
      case 'farDiscardOne':discard(g,card);break
      default:return false
    }
    return true
  }
}

