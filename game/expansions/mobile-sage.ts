import { playable } from '../cards'
import { qiceTricks } from '../derived-card-rules'
import { awakenedSkillFlags } from '../hero-statuses'
import { ask, effectiveSuit, emit, moveToHand, opt, order, push, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseSeats } from './picks'

function maxCost(g:Game,seat:number,n:number){
  const p=g.players[seat]
  p.maxHp=Math.max(0,p.maxHp-n)
  p.hp=Math.min(p.maxHp,p.hp)
  if(!p.maxHp)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
}

function ordinary(g:Game,seat:number){
  return qiceTricks.filter(name=>playable(g,seat,name,[]))
}
export function sageOptions(g:Game,seat:number,options:Option[]){
  if(seat!==g.active||g.phase!=='出牌阶段')return
  const p=g.players[seat]
  if(p.maxHp<10&&!g.turn.mobileUsed?.慧识&&skill(g,seat,'慧识')&&(g.pile.length||g.discard.length))
    options.push(opt('skill:慧识','慧识 · 连续判定并赠牌',{k:'mobileInsight',seat}))
  if(!p.flags.huishiSpent&&skill(g,seat,'辉逝'))
    options.push(opt('skill:辉逝','辉逝 · 满足觉醒条件或摸四张，减两点体力上限',{k:'mobileRadiance',seat}))
  const giver=g.players[p.flags.zuoxingFrom]
  if(giver?.alive&&giver.maxHp>1&&!g.turn.mobileUsed?.佐幸&&skill(g,seat,'佐幸')&&ordinary(g,seat).length)
    options.push(opt('skill:佐幸','佐幸 · 减少授予者的体力上限，使用普通锦囊',{k:'mobileZuoxing',seat}))
}

export function payZuoxing(g:Game,seat:number){
  if(g.turn.mobileUsed?.佐幸)return
  const source=g.players[seat].flags.zuoxingFrom
  ;(g.turn.mobileUsed??={}).佐幸=true
  maxCost(g,source,1)
  emit(g,{type:'status',from:seat,to:source,label:'佐幸 · 体力上限减少一点'})
}

export function sagePrepare(g:Game,seat:number,steps:Task[]){
  const p=g.players[seat]
  if(p.flags.tianyiAwake||!skill(g,seat,'天翊'))return
  if(p.flags.huishiReady!=='天翊'&&!order(g,seat).every(i=>g.players[i].flags.sufferedDamage))return
  p.flags.tianyiAwake=true
  p.maxHp+=2
  steps.push({k:'skillEvent',seat,name:'天翊'},{k:'heal',from:seat,to:seat,n:1},{k:'mobileTianyi',seat})
}

function judge(seat:number,ids:number[],suits:string[]):Task{
  return {k:'judge',seat,then:{k:'mobileInsightResult',seat,ids,suits,judgeName:'慧识'}}
}

export function handleSage(g:Game,t:Task):boolean{
  const {seat,to}=t,p=g.players[seat]
  switch(t.k){
    case 'mobileInsight':
      (g.turn.mobileUsed??={}).慧识=true
      emit(g,{type:'skill',from:seat,label:'慧识'})
      push(g,judge(seat,[],[]))
      break
    case 'mobileInsightResult':{
      const suit=effectiveSuit(g,seat,t.card)
      const ids=[...t.ids,t.card]
      const finish={k:'mobileInsightGift',seat,ids}
      if(!p.alive)break
      if(t.suits.includes(suit)||p.maxHp>=10||(!g.pile.length&&!g.discard.length)){push(g,finish);break}
      ask(g,seat,'慧识 · 新花色'+suit+'，增加一点体力上限并继续判定？',[
        opt('again','增加上限，再判一次',{k:'mobileInsightAgain',seat},judge(seat,ids,[...t.suits,suit])),
        opt('stop','停止判定',finish)
      ],{skill:'慧识',revealed:ids})
      break
    }
    case 'mobileInsightAgain':p.maxHp++;break
    case 'mobileInsightGift':{
      // The nested judgment continuations leave their cards on the table until this choice ends.
      const ids=t.ids.filter((id:number)=>g.table.includes(id))
      if(ids.length)chooseSeats(g,seat,'慧识',order(g,seat),{k:'mobileInsightGive',seat,ids})
      break
    }
    case 'mobileInsightGive':
      emit(g,{type:'skill',from:seat,to,label:'慧识',amount:t.ids.length})
      for(const id of t.ids)if(g.table.includes(id))moveToHand(g,to,id)
      if(order(g,seat).every(i=>g.players[i].hand.length<=g.players[to].hand.length))maxCost(g,seat,1)
      break
    case 'mobileTianyi':
      if(p.alive)chooseSeats(g,seat,'天翊',order(g,seat),{k:'mobileGiveZuoxing',seat},false)
      break
    case 'mobileGiveZuoxing':{
      const f=g.players[to].flags
      f.zuoxingFrom=seat
      f.gainedSkills=[...new Set([...(f.gainedSkills??[]),'佐幸'])]
      emit(g,{type:'skill',from:seat,to,label:'天翊'})
      break
    }
    case 'mobileZuoxing':
      ask(g,seat,'佐幸 · 选择普通锦囊',[
        ...ordinary(g,seat).map(name=>opt('trick:'+name,name,{k:'cardSelect',from:seat,name,chosen:[],costs:[],conversion:'佐幸'})),
        opt('pass','取消发动')
      ],{skill:'佐幸'})
      break
    case 'mobileRadiance':
      chooseSeats(g,seat,'辉逝',order(g,seat),{k:'mobileRadianceChoose',seat})
      break
    case 'mobileRadianceChoose':{
      p.flags.huishiSpent=true
      emit(g,{type:'skill',from:seat,to,label:'辉逝'})
      const target=g.players[to]
      const available=Object.entries(awakenedSkillFlags).filter(([name,flag])=>!(name==='凿险'&&target.heroId==='mobile:identity:643')&&!target.flags[flag]&&skill(g,to,name))
      const pay={k:'mobileRadiancePay',seat}
      if(p.maxHp>=order(g,seat).length&&available.length){
        ask(g,seat,'辉逝 · 选择一项觉醒技，保留其发动时机',available.map(([name])=>
          opt('awaken:'+name,name,{k:'mobileRadianceReady',seat,to,name},pay)),{skill:'辉逝',selectedSeats:[to]})
      }else push(g,{k:'draw',seat:to,n:4},pay)
      break
    }
    case 'mobileRadianceReady':
      g.players[to].flags.huishiReady=t.name
      emit(g,{type:'status',from:seat,to,label:'已满足'+t.name+'的觉醒条件'})
      break
    case 'mobileRadiancePay':maxCost(g,seat,2);break
    default:return false
  }
  return true
}
