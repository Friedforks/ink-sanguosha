import type { Game } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { canSlash, inAttackRange } from '../../../cards'
import { toggleChain } from '../../../military'
import { rememberLook } from '../../../match-memory'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, selectMany, spent, usable } from './core'
import { fireHandLimit } from '../../../fire'
import { setFameFace } from '../../limit-fame-support'

const invaders=(g:Game,s:number)=>others(g,s).filter(i=>inAttackRange(g,i,s))
const targetsOfScorn=(g:Game,s:number)=>order(g,s).filter(i=>usable(g,i,true).length&&!g.turn.westRebuked?.includes(i))
const forbidden=(g:Game,s:number,id:number)=>g.active===s&&!!g.turn.westSatire?.includes(effectiveSuit(g,s,id))
const king=(g:Game)=>g.players.findIndex(p=>p.alive&&p.role==='主公')
export const peace:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,220,'止戈')&&!spent(g,'止戈')&&p.hand.length>p.hp&&invaders(g,s).length)
      action(opts,s,'止戈','要求能攻击你的一人出杀或交出装备','westStop')
    if(owns(g,s,221,'极奢')&&fireHandLimit(g,s)>1)
      action(opts,s,'极奢','摸一张，本回合手牌上限减一','westJiShe')
    if(owns(g,s,222,'讥谀')&&targetsOfScorn(g,s).length&&(!g.turn.westRebuked?.length||p.hand.some(id=>!forbidden(g,s,id))))
      action(opts,s,'讥谀','令一名未选过的角色弃一张手牌','westSatire')
  },
  blocked(g,s,_name,costs){return g.active===s&&!!g.turn.westSatire?.length&&costs.some(id=>forbidden(g,s,id))},
  response(g,t,opts){
    if(g.active!==t.seat||!g.turn.westSatire?.length||t.respondOnly||t.assist||t.name==='杀'&&t.useSlashTo==null)return
    for(let i=opts.length-1;i>=0;i--)
      if(opts[i].next[0]?.ids?.some((id:number)=>forbidden(g,t.seat,id)))opts.splice(i,1)
  },
  limit(g,s){return g.active===s?-(g.turn.westJiShe??0):0},
  death(g,fallen){
    if(others(g,fallen).some(i=>g.players[i].faction===g.players[fallen].faction))return
    for(const s of others(g,fallen))if(owns(g,s,220,'宗祚')){
      const p=g.players[s];event(g,s,'宗祚')
      p.hp=Math.min(p.hp,--p.maxHp)
      if(p.maxHp<=0)push(g,{k:'forestDeath',from:null,to:s,direct:true})
    }
  },
  defend(g,t){
    const {to,from}=t
    if(t.westBribed||from==null||!g.players[from]?.alive||to===from||!owns(g,to,223,'贿生')||g.players[to].flags.westBribed?.includes(from))return false
    const ids=cardsOf(g,to)
    if(!ids.length)return false
    const next={...t,westBribed:true}
    selectMany(g,to,'贿生',ids,ids.length,{k:'westBribe',seat:to,to:from,next},{cancel:[next],prompt:'私下展示给来源'})
    return true
  },
  handle(g,t){
    const {seat,to,from,card,selected,next}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':{
        const count=new Set(order(g,0).map(i=>g.players[i].faction)).size
        for(const s of order(g,g.active))if(owns(g,s,220,'宗祚')&&!g.players[s].flags.westRealm){
          const q=g.players[s]
          q.maxHp+=count;q.hp+=count;q.flags.westRealm=true
          event(g,s,'宗祚')
        }
        return false
      }
      case 'westStop':
        chooseSeat(g,seat,'止戈','要求其使用杀或交装备',invaders(g,seat),{k:'westStopPick',seat});break
      case 'westStopPick':{
        event(g,seat,'止戈',to);pay(g,'止戈')
        const give={k:'westStopGive',seat:to,to:seat}
        const victims=others(g,to).filter(i=>canSlash(g,to,i))
        ask(g,to,'止戈 · 对谁出杀？放弃则交出装备',[
          ...victims.map(i=>opt('target:'+i,g.players[i].name,{k:'response',name:'杀',seat:to,from:seat,useSlashTo:i,
            success:[{k:'cardFollowSlash',from:to,to:i}],failure:[give]})),
          opt('pass','交出装备',give)
        ],{skill:'止戈'})
        break
      }
      case 'westStopGive':
        chooseCard(g,seat,'止戈','交出一件装备',p.equip,{k:'moveHand',to},false);break
      case 'westJiShe':
        event(g,seat,'极奢');g.turn.westJiShe=(g.turn.westJiShe??0)+1;draw(g,seat,1);break
      case 'damage':
        if(!t.westIgnition&&!t.chain&&t.nature==='fire'&&owns(g,to,221,'链祸')&&g.players[to].flags.chained){
          t.westIgnition=true;t.n=(t.n??1)+1;event(g,to,'链祸')
        }
        return false
      case 'endPhase':
        if(owns(g,seat,221,'极奢')&&!p.hand.length&&p.hp>0)return before(g,t,'westJiSheAsked',{k:'westLink',seat})
        if(owns(g,seat,223,'寝情')&&king(g)>=0)return before(g,t,'westSleepAsked',{k:'westSleep',seat,lord:king(g)})
        return false
      case 'westLink':
        selectMany(g,seat,'极奢',order(g,seat).filter(i=>!g.players[i].flags.chained),p.hp,{k:'westLinkSet',seat},{seats:true});break
      case 'westLinkSet':
        event(g,seat,'极奢')
        for(const i of order(g,seat))if(selected.includes(i)&&!g.players[i].flags.chained)toggleChain(g,i)
        break
      case 'westSatire':
        chooseSeat(g,seat,'讥谀','令一人弃一张手牌',targetsOfScorn(g,seat),{k:'westSatirePay',seat});break
      case 'westSatirePay':
        event(g,seat,'讥谀',to)
        chooseCard(g,to,'讥谀','弃一张手牌',usable(g,to,true),{k:'westSatireLock',seat,to},false);break
      case 'westSatireLock':{
        const color=effectiveSuit(g,to,card)
        ;(g.turn.westSatire??=[]).push(color)
        ;(g.turn.westRebuked??=[]).push(to)
        if(color==='黑桃')push(g,{k:'westSatireFlip',seat},{k:'loseHp',to,n:1,name:'讥谀'})
        discard(g,card);break
      }
      case 'westSatireFlip':
        setFameFace(g,seat,!p.flags.flipped);break
      case 'packAfterDiscard':{
        if(t.westPoem||!owns(g,seat,222,'瑰藻'))return false
        const ids:number[]=g.turn.phaseDiscards??[]
        if(ids.length<2||new Set(ids.map(id=>effectiveSuit(g,seat,id))).size!==ids.length)return false
        ask(g,seat,'瑰藻 · 弃牌花色各异，选择收益',[
          ...(p.hp<p.maxHp?[opt('heal','回复一点',{k:'skillEvent',seat,name:'瑰藻'},{k:'heal',from:seat,to:seat,n:1})]:[]),
          opt('draw','摸一张',{k:'skillEvent',seat,name:'瑰藻'},{k:'draw',seat,n:1}),opt('pass','放弃')
        ],{skill:'瑰藻'})
        push(g,{...t,westPoem:true});break
      }
      case 'westSleep':
        selectMany(g,seat,'寝情',order(g,seat).filter(i=>inAttackRange(g,i,t.lord)),g.players.length,
          {k:'westSleepStart',seat,lord:t.lord},{seats:true});break
      case 'westSleepStart':{
        const list=order(g,seat).filter(i=>selected.includes(i));event(g,seat,'寝情')
        push(g,...list.map(to=>({k:'westSleepDiscard',seat,to})),...list.map(seat=>({k:'draw',seat,n:1})),{k:'westSleepReward',seat,list,lord:t.lord})
        break
      }
      case 'westSleepDiscard':
        if(seat===to)chooseCard(g,seat,'寝情','弃一张牌',usable(g,seat),{k:'discard'},false)
        else chooseZone(g,seat,to,'寝情',{k:'discard'},'he')
        break
      case 'westSleepReward':
        if(p.alive)draw(g,seat,t.list.filter((i:number)=>g.players[i].alive&&g.players[i].hand.length>g.players[t.lord].hand.length).length)
        break
      case 'westBribe':{
        event(g,seat,'贿生',to);rememberLook(g,to,selected,'贿生')
        const n=selected.length
        ask(g,to,'贿生 · 取一张并取消伤害，或弃'+n+'张',[
          ...selected.map((id:number)=>opt('card:'+id,label(g,id),{k:'westBribeAccept',seat,to,card:id,next})),
          ...(usable(g,to).length>=n?[opt('discard','弃牌继续造成伤害',{k:'packDiscard',seat:to,n,name:'贿生'},next)]:[])
        ],{skill:'贿生',revealed:selected})
        g.decision!.privateToActor=true
        break
      }
      case 'westBribeAccept':
        ;(p.flags.westBribed??=[]).push(to)
        targetResult(g,next.playId,next.targetKey,'prevented','贿生防止伤害',seat)
        moveToHand(g,to,card);break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    if(g.active!==s)return
    if(g.turn.westSatire?.length)add({id:'westSatire',label:'讥谀',detail:'本回合无法使用 '+g.turn.westSatire.join('、')+' 牌。'})
    if(g.turn.westJiShe)add({id:'westJiShe',label:'极奢',value:-g.turn.westJiShe,detail:'本回合手牌上限减少。'})
  }
}
