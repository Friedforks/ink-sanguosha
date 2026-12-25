import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, red, remove, skill, takeTop } from '../../../shared'
import { distance, inAttackRange } from '../../../cards'
import { ruleFor } from '../../../military'
import { judgmentName, reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { before, event, grant, pile, selectMany, storeCards, usable } from './core'
import { blackStrike, kind } from './campaign'

const rice=(g:Game,s:number)=>pile(g,s,'米')
function finishRice(g:Game,s:number){
  if(!rice(g,s).length&&owns(g,s,196,'义舍'))push(g,{k:'heal',to:s,from:s,n:1})
}
function endTasks(g:Game,seat:number){
  const tasks:Task[]=[]
  if(owns(g,seat,196,'义舍')&&!rice(g,seat).length)tasks.push({k:'westRefuge',seat})
  for(const i of others(g,seat))if(owns(g,i,197,'礼下')&&!inAttackRange(g,seat,i))tasks.push({k:'westCourtesy',seat:i,to:seat})
  return tasks
}
function equipment(g:Game,s:number){return usable(g,s).filter(id=>kind(g,id)==='装备')}
export const temple:FrontierRules={
  targetBonus(g,seat,name,costs){
    const x=g.players[seat].flags.westChaos
    return x&&owns(g,seat,198,'乱战')&&blackStrike(g,seat,name,costs)&&name!=='借刀杀人'?x:0
  },
  changeTargets(g,t,current){
    if(t.westShelter||!t.costs.length||!['基本','锦囊'].includes(ruleFor(t.name).type)||
        !t.costs.every((id:number)=>red(g,id,t.from)))return false
    const extra=others(g,t.from).filter(i=>!current.includes(i)&&owns(g,i,199,'寄篱')&&current.some(to=>distance(g,to,i)===1))
    if(!extra.length)return false
    for(const i of extra)event(g,i,'寄篱',t.from)
    t.westShelter=true
    current.push(...extra);t.frontierTargets=current
    return false
  },
  use(g,c){
    if(c.respondOnly)return
    const f=g.players[c.from].flags
    if(f.westChaos&&owns(g,c.from,198,'乱战')&&blackStrike(g,c.from,c.name,c.ids)&&c.targets.length<f.westChaos){
      event(g,c.from,'乱战')
      delete f.westChaos
    }
  },
  event(g,e){
    if(e.type==='damage'&&e.from!=null&&owns(g,e.from,198,'乱战')){
      const f=g.players[e.from].flags
      f.westChaos=(f.westChaos??0)+1
      event(g,e.from,'乱战')
    }
  },
  death(g,fallen){
    for(const i of order(g,g.active).reverse())if(i!==fallen&&owns(g,i,200,'征南'))
      push(g,{k:'westConquest',seat:i})
  },
  distance(g,from,to){
    let n=g.players[to].flags.westDistance??0
    if(owns(g,from,200,'撷芳'))n-=g.players.filter(p=>p.alive&&p.gender==='女').length
    return n
  },
  limit(g,seat){
    return owns(g,seat,203,'玲珑')&&!g.players[seat].equip.some(id=>ruleFor(g.cards[id].name).type.endsWith('马'))?1:0
  },
  prohibit(g,from,to){return g.active===from&&g.turn.westRaidOnlySelf&&from!==to},
  handle(g,t){
    const {seat,to,from,card,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'judged':{
        if(t.westRice)return false
        const list=order(g,g.active).filter(i=>owns(g,i,196,'米道')&&rice(g,i).length)
        if(!list.length)return false
        push(g,{k:'westRiceJudge',list,next:{...t,westRice:true}})
        break
      }
      case 'westRiceJudge':{
        const [i,...list]=t.list,next=t.next
        if(i==null){push(g,next);break}
        ask(g,i,'米道 · 可用米替换'+label(g,next.card),[
          ...rice(g,i).map(card=>opt('card:'+card,label(g,card),{k:'westRiceSwap',seat:i,card,next,list})),
          opt('pass','保留判定牌',{...t,list})
        ],{skill:'米道',revealed:[next.card,...rice(g,i)]})
        break
      }
      case 'westRiceSwap':{
        const next=t.next
        event(g,seat,'米道',next.seat)
        reveal(g,'replace',judgmentName(next.then),[next.card,card],{seat:next.seat,group:next.group,captions:['原判定','米道']})
        push(g,{k:'westRiceJudge',list:t.list,next:{...next,card}})
        discard(g,next.card,'move');remove(g,card);g.table.push(card);finishRice(g,seat)
        break
      }
      case 'afterDamage':{
        if(t.westAfter)return false
        const list:Task[]=[]
        const owner=owns(g,to,196,'布施')?to:from!=null&&owns(g,from,196,'布施')?from:undefined
        if(owner!=null&&rice(g,owner).length&&g.players[to].alive)
          for(let j=0;j<t.n;j++)list.push({k:'westRiceRequest',seat:to,from:owner})
        if(from===g.active&&from!==to&&g.phase==='出牌阶段'&&!g.turn.westFirstRaid&&owns(g,from,199,'雉盗')){
          g.turn.westFirstRaid=true
          if(g.players[to].alive&&(cardsOf(g,to).length||g.players[to].judge.length))
            list.push({k:'westRob',seat:from,to})
        }
        return list.length>0&&before(g,t,'westAfter',...list)
      }
      case 'westRiceRequest':
        chooseCard(g,seat,'布施','可取得一张米',rice(g,from),{k:'westRiceTake',seat,from})
        break
      case 'westRiceTake':
        event(g,from,'布施',seat);moveToHand(g,seat,card);finishRice(g,from)
        break
      case 'endPhase':{
        if(t.westTemple||!p.alive)return false
        const list=endTasks(g,seat)
        return list.length>0&&before(g,t,'westTemple',...list)
      }
      case 'westRefuge':
        offer(g,seat,'义舍',[{k:'draw',seat,n:2},{k:'westStock',seat}])
        break
      case 'westStock':
        selectMany(g,seat,'义舍',cardsOf(g,seat),2,{k:'westStockPut',seat},{min:2,mandatory:true})
        break
      case 'westStockPut':
        storeCards(g,seat,'米',selected);reveal(g,'show','义舍 · 米',selected,{seat})
        break
      case 'drawPhase':
        if(t.westAvoid||g.turn.skipDraw||!owns(g,seat,197,'避乱')||!others(g,seat).some(i=>distance(g,i,seat)===1))return false
        offer(g,seat,'避乱',[{k:'westRetreat',seat}],[{...t,westAvoid:true}])
        break
      case 'westRetreat':
        p.flags.westDistance=(p.flags.westDistance??0)+new Set(order(g,seat).map(i=>g.players[i].faction)).size
        break
      case 'westCourtesy':
        if(!p.alive||inAttackRange(g,to,seat))break
        chooseSeat(g,seat,'礼下','令谁摸一张牌？距离随后减一',[seat,to],{k:'westCourtesyDraw',seat},false)
        break
      case 'westCourtesyDraw':
        event(g,seat,'礼下',to);draw(g,to,1)
        p.flags.westDistance=(p.flags.westDistance??0)-1
        break
      case 'playPhase':
        delete g.turn.westFirstRaid
        if(t.westCraft||g.turn.skipPlay||!owns(g,seat,203,'机巧')||!equipment(g,seat).length)return false
        return before(g,t,'westCraft',{k:'westCraft',seat})
      case 'westCraft':{
        const ids=equipment(g,seat)
        selectMany(g,seat,'机巧',ids,ids.length,{k:'westCraftPay',seat})
        break
      }
      case 'westCraftPay':
        event(g,seat,'机巧')
        push(g,{k:'westCraftShow',seat,n:selected.length*2})
        for(const id of selected)discard(g,id)
        break
      case 'westCraftShow':{
        const ids:number[]=[]
        for(let i=0;i<t.n;i++){
          const id=takeTop(g)
          if(id==null)break
          ids.push(id);g.table.push(id)
        }
        reveal(g,'show','机巧',ids,{seat,note:'取得所有锦囊牌'})
        for(const id of ids)if(kind(g,id)==='锦囊')moveToHand(g,seat,id);else discard(g,id,'move')
        break
      }
      case 'westRob':
        event(g,seat,'雉盗',to)
        g.turn.mobileOnlySelf=true;g.turn.westRaidOnlySelf=true
        push(g,...['h','e','j'].map(zone=>({k:'westSteal',seat,to,zone})))
        break
      case 'westSteal':
        if(p.alive&&g.players[to].alive)chooseZone(g,seat,to,'雉盗',{k:'westRobTake',seat},t.zone)
        break
      case 'westRobTake':
        moveToHand(g,seat,card)
        break
      case 'westConquest':
        offer(g,seat,'征南',[{k:'draw',seat,n:3},{k:'westConquestChoose',seat}])
        break
      case 'westConquestChoose':{
        const opts=['武圣','当先','制蛮'].filter(name=>!skill(g,seat,name))
        if(opts.length)ask(g,seat,'征南 · 选择获得的技能',opts.map(name=>opt('skill:'+name,name,{k:'westConquestGrant',seat,name})),{skill:'征南'})
        break
      }
      case 'westConquestGrant':
        grant(g,seat,t.name);event(g,seat,'征南 · '+t.name)
        break
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    const f=g.players[seat].flags
    if(f.westDistance)add({id:'westDistance',label:'避乱/礼下',value:f.westDistance,detail:'其他角色到你的距离修正。'})
    if(f.westChaos)add({id:'westChaos',label:'乱',value:f.westChaos,detail:'使用杀或黑色普通锦囊可额外指定目标。目标少于乱数时清空。'})
  }
}
