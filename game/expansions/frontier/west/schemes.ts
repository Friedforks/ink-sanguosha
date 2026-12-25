import type { Game } from '../../../types'
import { ask, draw, emit, label, log, moveToHand, opt, order, push, shuffled, skill } from '../../../shared'
import { canSlash, playable, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { chooseCard, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, off, pay, pile, slash, spent, usable } from './core'
import { kind } from './campaign'
import { asCard, ordinary, randomOne, skillNames } from './edict'

const schemeCost=(g:Game,s:number)=>usable(g,s).filter(id=>slash(g.cards[id].name)||kind(g,id)==='装备')
const special=['美人计','笑里藏刀']
const attacks=['杀','决斗','火攻','万箭齐发','南蛮入侵']
function schemeNames(g:Game){
  if(!g.turn.westSchemeNames){
    const names=shuffled(g,ordinary.filter(n=>n!=='无懈可击')).slice(0,2)
    g.turn.westSchemeNames=[...names,randomOne(g,special)]
  }
  return g.turn.westSchemeNames as string[]
}
export const schemes:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,213,'连计')&&!spent(g,'连计')&&others(g,s).length>=2)
      action(opts,s,'连计','令另一人装武器并随机用牌','westPlot')
    if(skill(g,s,'矜功')&&!spent(g,'矜功')&&schemeCost(g,s).length)
      action(opts,s,'矜功','以杀或装备使用随机锦囊','westScheme')
  },
  use(g,c,_before,after){
    if(c.conversion==='连计'&&attacks.includes(c.name)&&g.turn.westPlot!=null){
      ;(g.turn.westPlotPlays??={})[c.playId!]=g.turn.westPlot
      delete g.turn.westPlot
      after.push({k:'westPlotClear',playId:c.playId})
    }
    if(c.conversion==='矜功'){
      pay(g,'矜功')
      g.turn.westScheme=true
    }
  },
  event(g,e){
    if(e.type==='damage'&&e.from===g.active)g.turn.westDealt=true
  },
  handle(g,t){
    const {seat,to,from,card,name,first,code,owner}=t,p=g.players[seat]
    switch(t.k){
      case 'westPlot':
        chooseSeat(g,seat,'连计','选择使用武器的一方',others(g,seat),{k:'westPlotTarget',seat});break
      case 'westPlotTarget':
        chooseSeat(g,seat,'连计','选择另一名角色',others(g,seat).filter(i=>i!==to),{k:'westPlotStart',seat,first:to});break
      case 'westPlotStart':{
        pay(g,'连计');event(g,seat,'连计',first)
        const gear=randomOne(g,g.pile.filter(id=>ruleFor(g.cards[id].name).type==='武器'))
        push(g,{k:'westPlotAttack',seat,first,to})
        if(gear!=null){
          if(g.cards[gear].name==='青釭剑')g.cards[gear]={...g.cards[gear],name:'七宝刀'}
          push(g,{k:'cardCommit',from:first,name:g.cards[gear].name,costs:[gear],chosen:[]})
        }
        break
      }
      case 'westPlotAttack':{
        if(!g.players[first].alive||!g.players[to].alive)break
        const chosen=randomOne(g,attacks)!
        const area=chosen==='万箭齐发'||chosen==='南蛮入侵'
        if(!area&&!(chosen==='杀'?canSlash(g,first,to,[],true):targets(g,first,chosen,[]).includes(to))){
          log(g,'连计抽到的'+chosen+'没有合法目标。');break
        }
        g.turn.westPlot=seat
        push(g,{k:'cardCommit',from:first,name:chosen,chosen:area?[]:[to],costs:[],freeSlash:true,conversion:'连计'})
        break
      }
      case 'westPlotClear':
        if(g.turn.westPlotPlays)delete g.turn.westPlotPlays[t.playId]
        break
      case 'damage':
        if(t.westSword||t.chain||t.transferred||name!=='杀'||from==null||g.players[to].hp!==g.players[to].maxHp||
          !g.players[from]?.equip.some(id=>g.cards[id].name==='七宝刀'))return false
        t.westSword=true;t.n=(t.n??1)+1
        emit(g,{type:'equip',label:'七宝刀',from,to});return false
      case 'afterDamage':{
        const who=g.turn.westPlotPlays?.[t.playId]
        if(t.westEarned||who==null||!owns(g,who,213,'连计'))return false
        t.westEarned=true
        const q=g.players[who]
        q.flags.westPlans=(q.flags.westPlans??0)+(t.hpLost??t.n)
        if(q.flags.westPlans<3||q.flags.westAwakened||!owns(g,who,213,'谋逞'))return false
        q.flags.westAwakened=true
        off(g,who,'连计');grant(g,who,'矜功');q.maxHp++
        event(g,who,'谋逞')
        push(g,{k:'heal',from:who,to:who,n:1},t);break
      }
      case 'westScheme':
        chooseCard(g,seat,'矜功','选一张杀或装备牌',schemeCost(g,seat),{k:'westSchemeNames',seat});break
      case 'westSchemeNames':{
        const opts=schemeNames(g).filter(n=>playable(g,seat,n,[card]))
        if(opts.length)skillNames(g,seat,'矜功',opts,{k:'westSchemeUse',seat,card})
        else ask(g,seat,'矜功 · 本次三种锦囊均无合法目标',[opt('pass','返回')],{skill:'矜功'})
        break
      }
      case 'westSchemeUse':
        push(g,asCard(seat,card,code,'矜功'));break
      case 'endPhase':
        if(!g.turn.westScheme||g.turn.westDealt||g.active!==seat)return false
        return before(g,t,'westSchemeEnd',{k:'loseHp',to:seat,name:'矜功',n:1})
      case 'cardEffect':
        if(!special.includes(name))return false
        if(!g.players[to].alive)break
        if(name==='笑里藏刀'){
          const q=g.players[to]
          push(g,{k:'draw',seat:to,n:Math.min(5,Math.max(0,q.maxHp-q.hp))},
            {k:'damage',from,to,n:1,name,card,playId:t.playId,targetKey:t.targetKey})
        }else{
          const women=order(g,g.active).filter(i=>g.players[i].gender==='女')
          push(g,...women.map(seat=>({k:'westBeauty',seat,to,owner:from})),{...t,k:'westBeautyEnd'})
        }
        break
      case 'westBeauty':{
        if(!p.alive||!g.players[owner].alive||!g.players[to].alive)break
        const id=randomOne(g,g.players[to].hand)
        if(id==null)break
        push(g,{k:'westBeautyGive',seat,to:owner});moveToHand(g,seat,id);break
      }
      case 'westBeautyGive':
        if(seat!==to&&p.alive)chooseCard(g,seat,'美人计','交一张手牌给使用者',p.hand,{k:'moveHand',to},false)
        break
      case 'westBeautyEnd':{
        const a=g.players[from],b=g.players[to]
        if(!a.alive||!b.alive||a.hand.length===b.hand.length)break
        const less=a.hand.length<b.hand.length
        push(g,{k:'damage',from:less?from:to,to:less?to:from,n:1,name,card,playId:t.playId,targetKey:t.targetKey})
        break
      }
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westPlans)add({id:'westPlans',label:'连计',value:f.westPlans,detail:f.westAwakened?'已觉醒，获得矜功。':'满三枚时立即觉醒。'})
  }
}
