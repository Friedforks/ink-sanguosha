import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, opt, order, push, skill } from '../../../shared'
import { playable, targets } from '../../../cards'
import { rememberLook } from '../../../match-memory'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, off, pay, pile, spent, usable } from '../west/core'

import { zones, gainRandom, isDamage, selectTargets, native } from './common'

const suits=['黑桃','红桃','梅花','方块']
const allies=(g:Game,s:number,to:number)=>{
  const side=(i:number)=>['主公','忠臣'].includes(g.players[i].role)?'主忠':g.players[i].role
  return s===to||side(s)!=='内奸'&&side(s)===side(to)
}
function harm(g:Game,e:{type:string;playId?:number;to?:number}){
  if(e.type==='damage'&&e.playId!=null&&e.to!=null&&owns(g,e.to,631,'清蹈'))
    (g.turn.farFlashed??={})[e.playId+':'+e.to]=true
}
function relief(g:Game,s:number,hit:boolean){
  if(!g.players[s].alive)return
  const name=hit?'闪':'杀'
  const opts:Option[]=[]
  if([...g.pile,...g.discard].some(i=>g.cards[i].name===name))
    opts.push(opt('find','寻找'+name,{k:'farCleanFind',seat:s,name}))
  if(hit&&order(g,s).some(i=>zones(g,i).length))opts.push(opt('discard','弃置一人区域的牌',{k:'farCleanCost',seat:s}))
  if(!hit){
    const preview={...g,turn:{...g.turn,farClean:s}}
    for(const id of usable(g,s,true))if(playable(preview,s,g.cards[id].name,[id]))
      opts.push(opt('card:'+id,'使用'+label(g,id),{k:'farCleanUse',seat:s,card:id}))
  }
  if(opts.length)ask(g,s,'清蹈 · '+(hit?'受伤':'未受伤'),[...opts,opt('pass','放弃')],{skill:'清蹈'})
}
function pardon(g:Game,t:Task){
  const {seat,queue,paid,to}=t
  if(!queue.length){
    if(paid.length===3&&new Set(paid).size===1&&g.players[to].alive){
      off(g,seat,'陈赦')
      push(g,{k:'heal',from:seat,to,n:g.players[to].maxHp-g.players[to].hp})
    }
    return
  }
  const [owner,...rest]=queue
  const next={...t,k:'farPardonPay',owner,patient:to,queue:rest}
  if(owner==null||!g.players[owner].alive||!zones(g,owner).length)push(g,{...t,queue:rest})
  else if(seat===owner)chooseCard(g,seat,'陈赦','先弃置自己一张牌',zones(g,seat),next,false)
  else chooseZone(g,seat,owner,'陈赦',next)
}
function show(g:Game,s:number,to:number){
  const ids=g.players[s].hand
  if(!ids.length)return
  pay(g,'诫节'+to);event(g,to,'诫节',s)
  const n=new Set(ids.map(i=>effectiveSuit(g,s,i))).size
  const f=g.players[to].flags
  if(f.farSuitRound!==g.round){
    f.farSuitRound=g.round;f.farSuitMax=0;f.farSuitUsed=0
  }
  const reward=n>f.farSuitMax&&f.farSuitUsed<2
  if(reward)f.farSuitUsed++
  f.farSuitMax=Math.max(n,f.farSuitMax)
  rememberLook(g,to,ids,'诫节 · '+g.players[s].name)
  const next={k:'farTeachApply',seat:to,to:s}
  if(reward)push(g,{k:'farInsightApply',seat:to,to:s})
  ask(g,to,'诫节 · '+ids.map(i=>label(g,i)).join('、'),[
    ...suits.map(suit=>opt('suit:'+suit,suit,{...next,suit})),opt('pass','不指定花色')
  ],{skill:'诫节',revealed:[...ids]})
  g.decision!.privateToActor=true
}
export const counsel:FrontierRules={
  options(g,s,opts){
    if(g.players[s].hand.length)for(const i of order(g,s))
      if(owns(g,i,633,'诫节')&&!spent(g,'诫节'+i))
        opts.push(opt('teach:'+i,'诫节 · 让'+g.players[i].name+'查看你的手牌',{k:'farTeach',seat:s,to:i}))
  },
  limit(g,s){return g.active===s?g.turn.farFarmLimit??0:0},
  freeRange(g,s){return g.turn.farClean===s},
  freeUse(g,s,_,ids){
    return g.active===s&&!!g.turn.farTeachSuit&&ids.length>0&&ids.every(id=>g.turn.farTeachSuit.includes(effectiveSuit(g,s,id)))
  },
  event: harm,
  use(g,c,_,after){
    if(!isDamage(c.name)||c.respondOnly)return
    for(const s of c.targets)if(s!==c.from&&owns(g,s,631,'清蹈'))after.push({k:'farClean',seat:s,playId:c.playId})
  },
  status(g,s,_,add){
    const records=g.players[s].flags.farFarm
    if(records)for(const [source,n] of Object.entries(records))
      add({id:'farFarm'+source,label:'修耕',value:Number(n),sourceSeat:Number(source),detail:'摸牌阶段比较手牌数，不多于记录值时额外摸两张，不少于时本回合上限加一。'})
    if(g.active===s&&g.turn.farTeachSuit?.length)add({id:'farTeachSuit',label:'诫节',detail:'本回合用'+g.turn.farTeachSuit.join('、')+'牌无次数限制。'})
  },
  handle(g,t){
    const {seat,to,card,selected,from}=t,p=g.players[seat]
    switch(t.k){
      case 'farClean':relief(g,seat,!!g.turn.farFlashed?.[t.playId+':'+seat]);break
      case 'farCleanFind':event(g,seat,'清蹈');gainRandom(g,seat,i=>g.cards[i].name===t.name,1,[...g.pile,...g.discard]);break
      case 'farCleanCost':
        chooseSeat(g,seat,'清蹈','弃置谁区域里的一张牌？',order(g,seat).filter(i=>zones(g,i).length),{k:'farCleanDiscard',seat});break
      case 'farCleanDiscard':
        event(g,seat,'清蹈',to)
        if(seat===to)chooseCard(g,seat,'清蹈','选择牌',zones(g,seat),{k:'farDiscardOne',seat},false)
        else chooseZone(g,seat,to,'清蹈',{k:'farDiscardOne',seat,to})
        break
      case 'farCleanUse':g.turn.farClean=seat;push(g,native(g,seat,card,'清蹈'),{k:'farCleanReset'});break
      case 'farCleanReset':delete g.turn.farClean;break
      case 'turnPreparation':
        if(!owns(g,seat,631,'修耕'))return false
        return before(g,t,'farFarmReady',{k:'farFarm',seat})
      case 'farFarm':
        selectTargets(g,seat,'修耕',order(g,seat),2,{k:'farFarmRecord',seat});break
      case 'farFarmRecord':
        event(g,seat,'修耕')
        for(const other of g.players)if(other.flags.farFarm)delete other.flags.farFarm[seat]
        for(const i of selected)(g.players[i].flags.farFarm??={})[seat]=g.players[i].hand.length
        break
      case 'drawPhase':{
        if(!p.alive||g.turn.skipDraw||!p.flags.farFarm||t.farFarmDone)return false
        t.farFarmDone=true
        const n=p.hand.length
        for(const [source,value] of Object.entries(p.flags.farFarm) as [string,number][]){
          if(!owns(g,Number(source),631,'修耕'))continue
          if(n<=value)draw(g,seat,2)
          if(n>=value)g.turn.farFarmLimit=(g.turn.farFarmLimit??0)+1
        }
        return false
      }
      case 'dying':{
        if(t.farPardoned||!g.players[to].alive||g.players[to].hp>0)return false
        const jobs=others(g,to).filter(i=>owns(g,i,631,'陈赦')).map(seat=>({k:'farPardonOffer',seat,to,from}))
        return jobs.length?before(g,t,'farPardoned',...jobs):false
      }
      case 'farPardonOffer':
        if(g.players[to].hp<=0)offer(g,seat,'陈赦',[{k:'farPardon',seat,to,queue:[seat,to,from],paid:[]}]);break
      case 'farPardon':pardon(g,t);break
      case 'farPardonPay':{
        const suit=effectiveSuit(g,t.owner,card)
        discard(g,card)
        push(g,{...t,k:'farPardon',to:t.patient,paid:[...t.paid,suit]})
        break
      }
      case 'farTeach':show(g,seat,to);break
      case 'farTeachApply':{
        const who=g.players[to],match=(id:number)=>effectiveSuit(g,to,id)===t.suit
        if(who.hand.some(match)){
          for(const i of usable(g,to,true))if(!match(i))discard(g,i)
          ;(g.turn.farTeachSuit??=[]).push(t.suit)
        }else gainRandom(g,to,i=>g.cards[i].suit===t.suit,1,[...g.pile,...g.discard])
        break
      }
      case 'afterDamage':
        if(!owns(g,to,633,'清识'))return false
        return before(g,t,'farInsightDone',{k:'farInsight',seat:to})
      case 'farInsight':chooseSeat(g,seat,'清识','选择一名角色',order(g,seat),{k:'farInsightApply',seat});break
      case 'farInsightApply':
        if(!p.alive||!g.players[to].alive)break
        event(g,seat,'清识',to)
        if(allies(g,seat,to)){draw(g,seat,1);draw(g,to,1)}
        else {
          push(g,{k:'farInsightOther',seat,to})
          chooseCard(g,seat,'清识','弃置自己一张牌',usable(g,seat),{k:'farDiscardOne',seat},false)
        }
        break
      case 'farInsightOther':chooseZone(g,seat,to,'清识',{k:'farDiscardOne',seat,to},'he');break
      default:return false
    }
    return true
  }
}

