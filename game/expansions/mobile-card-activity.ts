import { attackRange } from '../cards'
import { ask, emit, moveToHand, opt, random, red, skill } from '../shared'
import type { Game, Task } from '../types'

const rewards: [number,string[]][] = [
  [3,['杀','火杀','雷杀','闪']],
  [5,['桃','酒']],
  [8,['无中生有','决斗']],
]

// Each committed use or response is one event, regardless of costs or targets.
// Follow-up attacks are counted on committing the attack, not on supplying it.
export function mobileCardActivity(g:Game,seat:number,ids:number[],respondOnly=false):Task[] {
  if(g.edition!=='mobile'||g.mode==='kingdoms')return []
  const steps:Task[]=[]
  const counts=g.turn.jiliCounts??={}
  const n=counts[seat]=(counts[seat]??0)+1
  if(skill(g,seat,'蒺藜') && n===attackRange(g,seat,ids))
    steps.push({k:'mobileJili',seat,n})
  if(skill(g,seat,'勤政')){
    const flags=g.players[seat].flags
    const count=flags.qinzhengCount=(flags.qinzhengCount??0)+1
    if(rewards.some(([period])=>count%period===0))steps.push({k:'mobileQinzheng',seat,count})
  }
  if(respondOnly||g.active!==seat)return steps
  g.turn.activeCardUses=(g.turn.activeCardUses??0)+1
  const previous=g.turn.lastUseRed
  const color=ids.length ? red(g,ids[0],seat) : null
  const current=ids.every(id=>red(g,id,seat)===color) ? color : null
  g.turn.lastUseRed=current
  if(previous!=null && current!=null && previous!==current && skill(g,seat,'奋音'))
    steps.push({k:'skillEvent',seat,name:'奋音'},{k:'draw',seat,n:1})
  return steps
}

export function handleMobileCardActivity(g:Game,t:Task) {
  const {seat,n}=t
  if(t.k==='mobileJili'){
    if(skill(g,seat,'蒺藜'))ask(g,seat,'蒺藜 · 本回合第'+n+'张牌，是否摸'+n+'张牌？',[
      opt('invoke','发动蒺藜',{k:'skillEvent',seat,name:'蒺藜'},{k:'draw',seat,n}),
      opt('pass','放弃发动'),
    ],{skill:'蒺藜'})
    return true
  }
  if(t.k!=='mobileQinzheng')return false
  if(skill(g,seat,'勤政')){
    emit(g,{type:'skill',from:seat,label:'勤政'})
    for(const [period,names] of rewards){
      if(t.count%period)continue
      const pool=g.pile.filter(id=>names.includes(g.cards[id].name))
      if(pool.length)moveToHand(g,seat,pool[Math.floor(random(g)*pool.length)])
    }
  }
  return true
}
