import { acquiredGear,distance,inAttackRange } from '../../../cards'
import { reveal } from '../../../reveals'
import { addToHand,ask,discard,draw,label,moveToHand,nextSeat,opt,order,push,red,shuffled,skill } from '../../../shared'
import type { Game,Task } from '../../../types'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { contest,pile,selectMany,slash,storeCards } from '../west/core'
import { announce,atPhase,inPlay,payable,spend,spent } from './tools'
import { randomOne } from './envoys'

const opponents=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节'))
const contestants:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,555,'扞难')&&!spent(g,seat,'扞难')&&g.players[seat].hand.length&&opponents(g,seat).length)
      opts.push(opt('skill:扞难','扞难',{k:'northDuelSelect',seat}))
  },
  use(g,c,before,after){
    if(c.respondOnly)return
    if(c.name==='南蛮入侵'&&g.active===c.from)g.turn.northInvasion=true
    if(c.name==='杀'&&c.targets.length===1&&owns(g,c.from,565,'烈刃')){
      before.push({k:'northBladeAsk',seat:c.from,to:c.targets[0],playId:c.playId})
      after.push({k:'northBladeEffect',seat:c.from,to:c.targets[0],playId:c.playId})
    }
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'afterDamage':
        if(owns(g,to,555,'借兵'))push(g,{k:'northBorrow',seat:to,except:t.from})
        return false
      case 'northBorrow':
        chooseSeat(g,seat,'借兵','获得一人一张随机牌',targetsOf(g,seat).filter(i=>i!==t.except&&cardsOf(g,i).length),{k:'northBorrowShow',seat},false)
        return true
      case 'northBorrowShow':{
        const id=randomOne(g,cardsOf(g,to))
        if(id==null)return true
        announce(g,seat,'借兵',to)
        moveToHand(g,seat,id)
        if(!p.hand.includes(id))return true
        reveal(g,'show','借兵',[id],{seat})
        const use=acquiredGear(g,seat,id)
        if(use)push(g,use)
        return true
      }
      case 'northDuelSelect':
        chooseSeat(g,seat,'扞难','与一人拼点',opponents(g,seat),{k:'northDuelStart',seat})
        return true
      case 'northDuelStart':
        announce(g,seat,'扞难',to)
        spend(g,seat,'扞难')
        contest(g,seat,to,'扞难',{k:'northDuelResult',seat,to})
        return true
      case 'northDuelResult':
        if(!t.tied)push(g,{k:'damage',from:t.won?seat:to,to:t.won?to:seat,n:1,name:'扞难'})
        return true
      case 'northBladeAsk':
        if(p.alive&&p.hand.length&&opponents(g,seat).includes(to))offer(g,seat,'烈刃',[{...t,k:'northBladeStart'}])
        return true
      case 'northBladeStart':
        contest(g,seat,to,'烈刃',{...t,k:'northBladeResult'})
        return true
      case 'northBladeResult':
        if(t.won)(g.turn.northBlades??={})[t.playId]=true
        return true
      case 'northBladeEffect':
        if(p.alive&&g.turn.northBlades?.[t.playId]){
          delete g.turn.northBlades[t.playId]
          chooseSeat(g,seat,'烈刃','对原目标外的另一人造成一点伤害',targetsOf(g,seat).filter(i=>i!==to),{k:'damage',from:seat,n:1,name:'烈刃'})
        }
        return true
      case 'endPhase':
        return !g.turn.northInvasion&&owns(g,seat,565,'巨象')&&atPhase(g,t,{k:'northElephant',seat})
      case 'northElephant':
        chooseSeat(g,seat,'巨象','令一人获得一张游戏外的南蛮入侵',order(g,seat),{k:'northInvasion',seat},false)
        return true
      case 'northInvasion':{
        // Sample the existing physical printings, without removing one from a player's hand.
        const pool=g.cards.filter(c=>c.name==='南蛮入侵'&&!p.flags.northSpawned?.includes(c.id)).map(c=>c.id)
        const template=randomOne(g,pool)
        if(template==null)return true
        const id=g.cards.length
        g.cards.push({...g.cards[template],id})
        ;(p.flags.northSpawned??=[]).push(id)
        addToHand(g,to,id)
        announce(g,seat,'巨象',to)
        return true
      }
    }
    return false
  }
}

const insurgents:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,570,'募讨')&&!spent(g,seat,'募讨'))
      opts.push(opt('skill:募讨','募讨',{k:'northMuster',seat}))
    if(owns(g,seat,583,'刚烈')&&!spent(g,seat,'刚烈')&&retaliations(g,seat).length)
      opts.push(opt('skill:刚烈','刚烈',{k:'northRedress',seat}))
  },
  event(g,e){
    if(e.type==='damage'&&e.to!=null&&e.from!=null&&e.from!==e.to&&owns(g,e.to,583,'刚烈'))
      (g.players[e.to].flags.northFoes??={})[e.from]=true
  },
  use(g,c){
    if(!c.respondOnly&&c.ids.length&&g.players.some((_,i)=>owns(g,i,583,'清俭')))
      for(const id of c.ids)(g.turn.northUsedIds??={})[id]=true
  },
  gain(g,_,ids){if(g.turn.northUsedIds)for(const id of ids)delete g.turn.northUsedIds[id]},
  equip(g,_,id){delete g.turn.northUsedIds?.[id]},
  inDiscard(g,_,id){
    if(g.turn.northUsedIds?.[id]){delete g.turn.northUsedIds[id];return}
    if(!g.discard.includes(id))return
    const i=order(g,g.active).find(s=>owns(g,s,583,'清俭')&&pile(g,s,'清俭').length<Math.max(1,g.players[s].hp-1))
    if(i!=null){storeCards(g,i,'清俭',[id]);announce(g,i,'清俭')}
  },
  endPlay(g,seat,steps){
    if(owns(g,seat,583,'清俭')&&pile(g,seat,'清俭').length)steps.push({k:'northAllocate',seat,zone:'清俭',name:'清俭'})
  },
  handle(g,t){
    const {seat,to,card,from}=t,p=g.players[seat]
    switch(t.k){
      case 'northMuster':
        chooseSeat(g,seat,'募讨','指定一人分发手中的杀',order(g,seat),{k:'northMobilize',seat})
        return true
      case 'northMobilize':{
        spend(g,seat,'募讨')
        announce(g,seat,'募讨',to)
        const ring=order(g,nextSeat(g,to))
        const attacks=shuffled(g,g.players[to].hand.filter(id=>slash(g.cards[id].name)))
        if(!attacks.length)return true
        storeCards(g,to,'募讨',attacks)
        for(const [j,id] of attacks.entries())moveToHand(g,ring[j%ring.length],id)
        const last=ring[(attacks.length-1)%ring.length]
        const n=Math.min(2,g.players[last].hand.filter(id=>slash(g.cards[id].name)).length)
        if(n)push(g,{k:'damage',from:to,to:last,n,name:'募讨'})
        return true
      }
      case 'afterDamage':
        if(g.players[to].alive)for(const seat of order(g,g.active).reverse())
          if(owns(g,seat,570,'毅谋')&&distance(g,seat,to)<=1)push(g,{k:'northPlan',seat,to})
        return false
      case 'northPlan':{
        if(!p.alive||!g.players[to].alive)return true
        const opts=[opt('attack','令其从牌堆获得一张杀',{k:'northPlanSlash',seat,to})]
        if(g.players[to].hand.length&&targetsOf(g,to).length)opts.push(opt('give','令其交出一张手牌后摸一张',{k:'northPlanPass',seat,to}))
        ask(g,seat,'毅谋 · 如何帮助'+g.players[to].name+'？',[...opts,opt('pass','放弃')],{skill:'毅谋'})
        return true
      }
      case 'northPlanSlash':{
        announce(g,seat,'毅谋',to)
        const id=randomOne(g,g.pile.filter(i=>slash(g.cards[i].name)))
        if(id!=null)moveToHand(g,to,id)
        return true
      }
      case 'northPlanPass':
        announce(g,seat,'毅谋',to)
        chooseCard(g,to,'毅谋','选择交给他人的手牌',g.players[to].hand,{k:'northPlanTo',from:to},false)
        return true
      case 'northPlanTo':
        chooseSeat(g,from,'毅谋','选择收牌者',targetsOf(g,from),{k:'northPlanFinish',from,card},false)
        return true
      case 'northPlanFinish':
        moveToHand(g,to,card);draw(g,from,1)
        return true
      case 'northRedress':{
        const foes=retaliations(g,seat)
        selectMany(g,seat,'刚烈',foes,foes.length,{k:'northAvenge',seat},{seats:true})
        return true
      }
      case 'northAvenge':{
        const targets=order(g,g.active).filter(i=>t.selected.includes(i))
        spend(g,seat,'刚烈')
        ;(p.flags.northVengeance??=[]).push(...targets)
        push(g,...targets.flatMap(to=>[{k:'skillEvent',seat,to,name:'刚烈'},{k:'damage',from:seat,to,n:2,name:'刚烈'}]))
        return true
      }
      case 'northAllocate':{
        // A nested 良姻 discard can put the very same card back into 清俭.
        // Only distribute cards still pending from the start of this batch.
        const current=pile(g,seat,t.zone)
        const available=current.filter(id=>!t.pendingIds||t.pendingIds.includes(id))
        if(available.length&&p.alive)chooseCard(g,seat,t.name,'选择要分配的一张牌',available,{...t,k:'northAllocateTo',pendingIds:available},false)
        if(g.decision)g.decision.privateToActor=true
        return true
      }
      case 'northAllocateTo':
        chooseSeat(g,seat,t.name,'选择收牌者',order(g,seat),{...t,k:'northAllocateGive'},false)
        return true
      case 'northAllocateGive':{
        const current=pile(g,seat,t.zone)
        const pending:number[]=t.pendingIds??current
        if(current.includes(card)&&pending.includes(card)){
          const pendingIds=pending.filter(id=>id!==card)
          if(pendingIds.length)push(g,{k:'northAllocate',seat,zone:t.zone,name:t.name,pendingIds})
          announce(g,seat,t.name,to)
          moveToHand(g,to,card)
        }
        return true
      }
    }
    return false
  }
}
function retaliations(g:Game,seat:number){
  const f=g.players[seat].flags
  return targetsOf(g,seat).filter(i=>f.northFoes?.[i]&&!f.northVengeance?.includes(i))
}
const inReachOf=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>inAttackRange(g,i,seat))
const cavalry:FrontierRules={
  range(g,seat){return owns(g,seat,589,'弓骑')?4:0},
  options(g,seat,opts){
    if(owns(g,seat,589,'解烦')&&!spent(g,seat,'解烦')&&!g.players[seat].flags.northTruce)
      opts.push(opt('skill:解烦','解烦',{k:'northRelieve',seat}))
  },
  death(g,_,killer){if(killer!=null)delete g.players[killer].flags.northTruce},
  use(g,c){
    if(inPlay(g,c.from)&&g.turn.northArchery!=null&&c.playId!=null&&!c.respondOnly)
      (g.turn.northArrows??=[]).push(c.playId)
  },
  response(g,t,opts){
    if(t.seat===g.active||g.turn.northArchery==null||!inPlay(g,g.active)||!g.turn.northArrows?.includes(t.playId))return
    for(let i=opts.length-1;i>=0;i--){
      const task=opts[i].next[0]
      if(task?.k!=='payResponse'||task.skill||task.ids?.length!==1)continue
      const id=task.ids[0]
      if(!g.players[t.seat].hand.includes(id)||red(g,id,t.seat)!==g.turn.northArchery)opts.splice(i,1)
    }
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered){delete g.turn.northArchery;delete g.turn.northArrows}
        return owns(g,seat,589,'弓骑')&&!!payable(g,seat).length&&atPhase(g,t,{k:'northArchery',seat})
      case 'northArchery':
        chooseCard(g,seat,'弓骑','弃一张牌，限制他人的响应颜色',payable(g,seat),{k:'northArcheryColor',seat})
        return true
      case 'northArcheryColor':
        g.turn.northArchery=red(g,card,seat)
        announce(g,seat,'弓骑');discard(g,card)
        return true
      case 'northRelieve':
        chooseSeat(g,seat,'解烦','指定一人选择解围方式',order(g,seat),{k:'northRelieveAsk',seat})
        return true
      case 'northRelieveAsk':{
        spend(g,seat,'解烦')
        announce(g,seat,'解烦',to)
        const ring=inReachOf(g,to),cost=ring.map(i=>({k:'packDiscard',seat:i,n:1,name:'解烦'}))
        const refill={k:'draw',seat:to,n:ring.length}
        ask(g,to,'解烦 · 有 '+ring.length+' 人攻击范围包含你',[
          opt('discard','让这些人各弃一张',...cost),
          opt('draw','摸'+ring.length+'张牌',refill),
          opt('both','背水 · 全部执行，解烦暂时失效',{k:'northCloseTruce',seat},...cost,refill)],{skill:'解烦'})
        return true
      }
      case 'northCloseTruce':
        p.flags.northTruce=true
        return true
    }
    return false
  },
  status(g,seat,_,add){
    if(g.players[seat].flags.northTruce)add({id:'north-truce',label:'解烦失效',tone:'negative',detail:'击杀一人后重新可用。'})
    if(inPlay(g,seat)&&g.turn.northArchery!=null)add({id:'north-archery',label:'弓骑',tone:'positive',detail:'其他角色限用虚拟牌或'+(g.turn.northArchery?'红':'黑')+'色手牌响应。'})
  }
}
export const pioneers=[contestants,insurgents,cavalry]
