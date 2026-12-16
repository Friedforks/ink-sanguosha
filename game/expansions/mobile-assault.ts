import { distance, inAttackRange } from '../cards'
import { ask, discard, draw, effectiveSuit, emit, moveToHand, opt, order, push, skill } from '../shared'
import type { Game, Task } from '../types'
import { cardsOf } from './choices'
import { chooseSeats, chooseZone } from './picks'

export function fuqiSeats(g:Game,seat:number):number[] {
  if(!skill(g,seat,'伏骑'))return []
  return order(g,seat).filter(other=>other!==seat && distance(g,other,seat)===1)
}

export function mobileAssaultUse(g:Game,seat:number,name:string,targets:number[],playId:number):Task[] {
  if(g.edition!=='mobile'||g.mode==='kingdoms')return []
  const blocked=fuqiSeats(g,seat)
  if(blocked.length){
    ;(g.turn.fuqi??={})[playId]=blocked
    emit(g,{type:'skill',from:seat,targets:blocked,label:'伏骑'})
  }
  if(g.active!==seat||g.phase!=='出牌阶段'||(name!=='杀'&&name!=='决斗')||g.turn.fengpoFirst)return []
  g.turn.fengpoFirst=true
  if(targets.length!==1||!skill(g,seat,'凤魄'))return []
  return [{k:'mobileFengpo',seat,to:targets[0],playId}]
}

export function jiaoziActive(g:Game,seat:number) {
  return skill(g,seat,'骄恣') && g.players.every((p,i)=>!p.alive || seat===i || p.hand.length<g.players[seat].hand.length)
}

export function mobileAssaultDamage(g:Game,t:Task) {
  if(t.mobileAssaultChecked===t.to)return
  t.mobileAssaultChecked=t.to
  if(!t.chain&&!t.transferred){
    if(t.name==='杀'&&t.from!=null&&skill(g,t.from,'暗箭')&&!inAttackRange(g,t.to,t.from)){
      emit(g,{type:'skill',from:t.from,to:t.to,label:'暗箭'})
      t.n=(t.n??1)+1
    }
    const bonus=g.turn.fengpoBonus?.[t.playId]??0
    if(bonus)t.n=(t.n??1)+bonus
    if(t.from!=null&&jiaoziActive(g,t.from)){
      emit(g,{type:'skill',from:t.from,to:t.to,label:'骄恣'})
      t.n=(t.n??1)+1
    }
  }
  if(jiaoziActive(g,t.to)){
    emit(g,{type:'skill',from:t.to,label:'骄恣'})
    t.n=(t.n??1)+1
    if(t.windAmount!=null)t.windAmount++
  }
}

export function mobileDodgeSteps(g:Game,t:Task):Task[]{
  const {from,to,playId,targetKey}=t
  const steps:Task[]=[]
  if(g.turn.moukui?.[playId]?.[targetKey]===to && g.players[to].alive)
    steps.push({k:'mobileMoukuiDiscard',seat:to,to:from})
  if(g.active===from && g.phase==='出牌阶段' && t.responseSeat===to && skill(g,from,'忠勇') &&
    t.paid?.length && t.paid.every((id:number)=>g.table.includes(id)))
    steps.push({k:'mobileZhongyong',seat:from,victim:to,ids:t.paid})
  return steps
}

export function handleMobileAssault(g:Game,t:Task):boolean {
  const {seat,to,playId,targetKey}=t
  switch(t.k){
    case 'mobileFengpo':
      // Never reveal a hand's suit count in the option labels or IDs.
      if(skill(g,seat,'凤魄')&&g.players[to].alive)ask(g,seat,'凤魄 · 按目标方块手牌数选择效果',[
        opt('draw','摸等量的牌',{...t,k:'mobileFengpoApply',draw:true}),
        opt('damage','此牌伤害增加相同数值',{...t,k:'mobileFengpoApply'}),
        opt('pass','放弃发动'),
      ],{skill:'凤魄',selectedSeats:[to]})
      break
    case 'mobileFengpoApply': {
      const n=g.players[to].hand.filter(id=>effectiveSuit(g,to,id)==='方块').length
      emit(g,{type:'skill',from:seat,to,label:'凤魄'})
      if(t.draw)draw(g,seat,n)
      else (g.turn.fengpoBonus??={})[playId]=n
      break
    }
    case 'mobileMoukui': {
      if(!skill(g,seat,'谋溃')||!g.players[to].alive)break
      const choices=[opt('draw','摸一张牌',{...t,k:'mobileMoukuiUse',draw:true})]
      if(cardsOf(g,to).length)choices.push(opt('discard','弃置目标一张牌',{...t,k:'mobileMoukuiUse'}))
      ask(g,seat,'谋溃 · 若被闪抵消，对方将弃你一张牌',[...choices,opt('pass','放弃发动')],{skill:'谋溃',selectedSeats:[to]})
      break
    }
    case 'mobileMoukuiUse':
      ;((g.turn.moukui??={})[playId]??={})[targetKey]=to
      emit(g,{type:'skill',from:seat,to,label:'谋溃'})
      if(t.draw)draw(g,seat,1)
      else push(g,{k:'mobileMoukuiDiscard',seat,to})
      break
    case 'mobileMoukuiDiscard':
      if(g.players[seat].alive&&g.players[to].alive)
        chooseZone(g,seat,to,'谋溃',{k:'mobileMoukuiRemove',seat},'he')
      break
    case 'mobileMoukuiRemove':
      if(cardsOf(g,to).includes(t.card))discard(g,t.card)
      break
    case 'mobileZhongyong':
      chooseSeats(g,seat,'忠勇',order(g,seat).filter(i=>i!==t.victim),{...t,k:'mobileZhongyongGive'})
      break
    case 'mobileZhongyongGive':
      if(!skill(g,seat,'忠勇')||!g.players[to].alive||!t.ids.every((id:number)=>g.table.includes(id)))break
      emit(g,{type:'skill',from:seat,to,label:'忠勇'})
      for(const id of t.ids)moveToHand(g,to,id)
      if(seat!==to&&g.players[t.victim].alive)
        push(g,{k:'response',seat,name:'杀',useSlashTo:t.victim,prompt:'忠勇 · 是否再向原目标使用一张杀？',
          success:[{k:'cardFollowSlash',from:seat,to:t.victim}],failure:[]})
      break
    default:return false
  }
  return true
}
