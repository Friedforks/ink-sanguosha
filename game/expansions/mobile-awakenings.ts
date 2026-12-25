import {frontier} from './frontier'
import {jileiLocked} from './mobile-council'
import { cardMeta } from '../catalog'
import { ask, emit, label, opt, push, skill, skillSourceId } from '../shared'
import type { Game, Task } from '../types'

// Both the first and second pick must participate in a legal two-card slash.
// Batch submission reuses the same serialized options, including during a response.
export function pairedSlash(g:Game,seat:number,first?:number){
  const hand=g.players[seat].hand.filter(id=>!jileiLocked(g,seat,id))
  if(first!=null&&!hand.includes(first))return []
  const rules=frontier(g,'blocked')
  const ok=(a:number,b:number)=>a!==b&&!rules.some(r=>r.blocked?.(g,seat,'杀',[a,b]))
  return hand.filter(id=>first==null?hand.some(i=>ok(id,i)):ok(first,id))
}
export function hasJieFuhun(g:Game,seat:number) {
  return skill(g,seat,'父魂') && skillSourceId(g,seat,'父魂')==='mobile:identity:137'
}

export function nuzhanCost(g:Game,seat:number,costs:number[]) {
  if(costs.length!==1 || !skill(g,seat,'怒斩'))return
  const type=cardMeta[g.cards[costs[0]].name].type
  if(type==='锦囊'||type==='延时')return 'trick'
  if(type!=='基本')return 'equip'
}

function awaken(g:Game,seat:number,name:'逢亮'|'单骑',gains:string[]) {
  const p=g.players[seat]
  p.flags[name==='单骑'?'danqi':'fengliang']=true
  p.maxHp=Math.max(0,p.maxHp-1)
  p.hp=Math.min(p.hp,p.maxHp)
  emit(g,{type:'skill',from:seat,label:name})
  if(!p.maxHp){
    push(g,{k:'forestDeath',to:seat,from:null,direct:true})
    return
  }
  p.flags.gainedSkills=[...new Set([...(p.flags.gainedSkills??[]),...gains])]
}

export function handleMobileAwakenings(g:Game,t:Task):boolean {
  const seat:number=t.seat
  switch(t.k) {
    case 'turnPreparation': {
      const p=g.players[seat]
      if(!p.flags.danqi && (p.flags.huishiReady==='单骑'||p.hand.length>p.hp) && skill(g,seat,'单骑')){
        const lord=g.mode==='team3v3'?g.players[seat<3?1:4]:g.players.find(player=>player.role==='主公')
        if(p.flags.huishiReady==='单骑'||lord && !['刘备','界刘备','神刘备'].includes(lord.hero)){
          awaken(g,seat,'单骑',['马术','怒斩'])
          if(!p.maxHp)return true
        }
      }
      return false
    }
    case 'dying': {
      const p=g.players[t.to]
      if(p.hp>0 || p.flags.fengliang || !skill(g,t.to,'逢亮'))return false
      awaken(g,t.to,'逢亮',['挑衅'])
      if(p.maxHp)push(g,{k:'heal',from:t.to,to:t.to,n:2-p.hp},t)
      return true
    }
    case 'mobileKunfen': {
      if(!skill(g,seat,'困奋'))break
      const steps=[{k:'skillEvent',seat,name:'困奋'},{k:'loseHp',to:seat,n:1},{k:'draw',seat,n:2}]
      if(!g.players[seat].flags.fengliang)push(g,...steps)
      else ask(g,seat,'困奋 · 是否失去一点体力再摸两张牌？',[
        opt('invoke','发动困奋',...steps),opt('pass','放弃发动'),
      ],{skill:'困奋'})
      break
    }
    case 'mobileFuhun': {
      const hand=pairedSlash(g,seat,t.card)
      if(t.first!==undefined) {
        const ids=[t.first,t.card]
        push(g,t.req?{k:'payResponse',req:t.req,ids,skill:'父魂'}:
          {k:'cardSelect',from:seat,name:'杀',costs:ids,chosen:[],conversion:'父魂'})
        break
      }
      const options=hand.filter(id=>id!==t.card).map(id=>opt('card:'+id,label(g,id),{...t,first:t.card,card:id}))
      options.push(opt('cancel','取消选择',...(t.req?[t.req]:[])))
      ask(g,seat,'父魂 · 选择两张手牌当普通杀',options,{skill:'父魂',selectedCards:t.card===undefined?[]:[t.card]})
      break
    }
    case 'forestSourceDamage':
      if(t.from===g.active && g.phase==='出牌阶段' && t.fuhunSlash && t.n>0 && hasJieFuhun(g,t.from)){
        g.turn.granted=[...new Set([...(g.turn.granted??[]),'武圣','咆哮'])]
      }
      return false
    default:return false
  }
  return true
}
