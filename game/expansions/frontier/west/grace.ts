import type { Game } from '../../../types'
import { ask, discard, label, moveToHand, opt, order, push, red, skill, takeTop } from '../../../shared'
import { inAttackRange, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, contest, event, pay, pile, selectMany, spent, usable } from './core'
import { kind } from './campaign'
import { watch } from './edict'
const flares=(g:Game,s:number)=>usable(g,s,true).filter(id=>red(g,id,s)&&kind(g,id)==='基本')
const flareTargets=(g:Game,s:number)=>others(g,s).filter(i=>inAttackRange(g,s,i)&&(cardsOf(g,i).length||g.players[i].judge.length))
const hands=(g:Game,s:number)=>others(g,s).filter(i=>g.players[i].hand.length)
const loyal=(g:Game,s:number)=>g.active===s&&g.phase==='弃牌阶段'&&owns(g,s,218,'腹鳞')
const opponents=(g:Game,s:number)=>hands(g,s).filter(i=>!skill(g,i,'谦节'))
function returnGrain(g:Game,seat:number){
  const ids:number[]=[]
  for(let j=0;j<2;j++){
    const id=takeTop(g)
    if(id!=null)ids.push(id)
  }
  if(!ids.length)return
  g.pile.push(...ids.slice().reverse())
  watch(g,seat,'督粮',ids,[{k:'westGrainCollect',seat,ids}])
}
export const grace:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,210,'闪袭')&&!spent(g,'闪袭')&&flares(g,s).length&&flareTargets(g,s).length)
      action(opts,s,'闪袭','弃置红色基本牌后弃对方一牌','westFlare')
    if(owns(g,s,218,'督粮')&&!spent(g,'督粮')&&hands(g,s).length)
      action(opts,s,'督粮','取得他人一张手牌后分粮','westGrain')
  },
  limit(g,s){return loyal(g,s)?g.players[s].hand.filter(id=>g.turn.westScales?.includes(id)).length:0},
  exempt(g,s,id){return loyal(g,s)&&!!g.turn.westScales?.includes(id)},
  drawBonus(g,s){return g.active===s?g.turn.westExtraGrain??0:0},
  gain(g,s,ids){
    if(g.active===s&&owns(g,s,218,'腹鳞'))(g.turn.westScales??=[]).push(...ids)
  },
  beforeHp(g,t,n){
    if(n<=1)return n
    const seat=order(g,g.active).find(i=>g.players[i].flags.westKuanShiTo===t.to)
    if(seat==null)return n
    const p=g.players[seat]
    event(g,seat,'宽释',t.to)
    delete p.flags.westKuanShiTo;p.flags.westForgive=true
    return 0
  },
  endPlay(g,s,steps){
    if(owns(g,s,216,'说盟')&&g.players[s].hand.length&&opponents(g,s).length)
      steps.push({k:'westAlliance',seat:s})
  },
  use(g,c,before){
    if(c.respondOnly||!['锦囊','延时'].includes(ruleFor(c.name)?.type))return
    for(const seat of c.targets)if(owns(g,seat,216,'谦雅')&&g.players[seat].hand.length)
      before.push({k:'westCourtesyGive',seat})
  },
  handle(g,t){
    const {seat,to,from,card,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'westFlare':
        chooseCard(g,seat,'闪袭','弃置一张红色基本牌',flares(g,seat),{k:'westFlareTarget',seat});break
      case 'westFlareTarget':
        chooseSeat(g,seat,'闪袭','选攻击范围内其他角色',flareTargets(g,seat),{k:'westFlarePay',seat,card});break
      case 'westFlarePay':
        pay(g,'闪袭');event(g,seat,'闪袭',to)
        push(g,{k:'westFlareRemove',seat,to});discard(g,card);break
      case 'westFlareRemove':
        chooseZone(g,seat,to,'闪袭',{k:'westFlareReveal',seat,to});break
      case 'westFlareReveal':{
        const dodge=g.cards[card].name==='闪'
        push(g,{k:'westFlareLook',seat:dodge?seat:to,to:dodge?to:seat});discard(g,card);break
      }
      case 'westFlareLook':
        watch(g,seat,'闪袭',[...g.players[to].hand]);break
      case 'playPhase':
        if(!owns(g,seat,212,'下书')||g.turn.skipPlay||!p.hand.length)return false
        return before(g,t,'westXiaShu',{k:'westXiaShu',seat})
      case 'westXiaShu':
        chooseSeat(g,seat,'下书','将所有手牌交给一人',others(g,seat),{k:'westXiaShuGive',seat});break
      case 'westXiaShuGive':
        event(g,seat,'下书',to);push(g,{k:'westXiaShuShow',seat:to,to:seat})
        for(const id of p.hand.slice())moveToHand(g,to,id)
        break
      case 'westXiaShuShow':
        selectMany(g,seat,'下书',p.hand.slice(),p.hand.length,{k:'westXiaShuDecide',seat:to,to:seat},{min:0,mandatory:true})
        break
      case 'westXiaShuDecide':{
        const hand=g.players[to].hand
        const shown:number[]=selected
        const hidden=hand.filter((id:number)=>!shown.includes(id))
        if(shown.length)reveal(g,'show','下书',shown,{seat:t.to})
        ask(g,seat,'下书 · 选择取得的手牌',[
          opt('shown','明牌 '+shown.length+' 张',{k:'westXiaShuTake',seat,to,ids:shown}),
          opt('hidden','暗牌 '+hidden.length+' 张',{k:'westXiaShuTake',seat,to,ids:hidden})
        ],{skill:'下书',revealed:shown})
        break
      }
      case 'westXiaShuTake':
        for(const id of t.ids)if(g.players[to].hand.includes(id))moveToHand(g,seat,id)
        break
      case 'endPhase':
        if(!owns(g,seat,212,'宽释'))return false
        return before(g,t,'westKuanShi',{k:'westKuanShi',seat})
      case 'westKuanShi':
        chooseSeat(g,seat,'宽释','保护一名角色',order(g,seat),{k:'westKuanShiSet',seat});break
      case 'westKuanShiSet':
        event(g,seat,'宽释',to);p.flags.westKuanShiTo=to;break
      case 'startTurn':
        delete p.flags.westKuanShiTo
        if(p.flags.westForgive&&p.flags.flipped)delete p.flags.westForgive
        return false
      case 'turnPreparation':
        if(p.flags.westForgive){delete p.flags.westForgive;g.turn.skipDraw=true}
        return false
      case 'drawPhase':
        if(p.flags.westGrain&&!g.turn.skipDraw){
          g.turn.westExtraGrain=(g.turn.westExtraGrain??0)+p.flags.westGrain
          delete p.flags.westGrain
        }
        return false
      case 'westCourtesyGive':
        selectMany(g,seat,'谦雅',p.hand.slice(),p.hand.length,{k:'westCourtesyTo',seat});break
      case 'westCourtesyTo':
        chooseSeat(g,seat,'谦雅','选择接收者',others(g,seat),{k:'westCourtesySend',seat,selected});break
      case 'westCourtesySend':
        event(g,seat,'谦雅',to)
        for(const id of selected)moveToHand(g,to,id)
        break
      case 'westAlliance':
        chooseSeat(g,seat,'说盟','选择拼点对象',opponents(g,seat),{k:'westAllianceStart',seat});break
      case 'westAllianceStart':
        event(g,seat,'说盟',to);contest(g,seat,to,'说盟',{k:'westAllianceResolve',seat,to});break
      case 'westAllianceResolve':
        if(t.won)push(g,{k:'cardCommit',from:seat,name:'无中生有',costs:[],chosen:[],conversion:'说盟'})
        else if(targets(g,to,'过河拆桥',[]).includes(seat))push(g,{k:'cardCommit',from:to,name:'过河拆桥',costs:[],chosen:[seat],conversion:'说盟'})
        break
      case 'westGrain':
        chooseSeat(g,seat,'督粮','取走他人一张手牌',hands(g,seat),{k:'westGrainSteal',seat});break
      case 'westGrainSteal':
        chooseZone(g,seat,to,'督粮',{k:'westGrainTake',seat,to},'h');break
      case 'westGrainTake':
        pay(g,'督粮');event(g,seat,'督粮',to)
        push(g,{k:'westGrainChoice',seat,to});moveToHand(g,seat,card);break
      case 'westGrainChoice':
        ask(g,seat,'督粮 · 选择给对方的补偿',[
          opt('now','看顶两张并获得基本牌',{k:'westGrainLook',seat:to}),
          opt('later','下个摸牌阶段多摸一张',{k:'westGrainLater',seat:to})
        ],{skill:'督粮'})
        break
      case 'westGrainLook':returnGrain(g,seat);break
      case 'westGrainCollect':
        for(const id of t.ids)if(g.pile.includes(id)&&kind(g,id)==='基本')moveToHand(g,seat,id)
        break
      case 'westGrainLater':
        p.flags.westGrain=(p.flags.westGrain??0)+1;break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westGrain)add({id:'westGrain',label:'督粮',value:f.westGrain,detail:'下个摸牌阶段额外摸牌。'})
    if(f.westForgive)add({id:'westForgive',label:'宽释',detail:'下回合跳过摸牌阶段。'})
    for(const i of order(g,s))if(g.players[i].flags.westKuanShiTo===s)
      add({id:'westKuanShi'+i,label:'宽释',sourceSeat:i,detail:'防止下一次超过一点的伤害，持续到来源回合开始。'})
  }
}
