import { identityHero } from '../../../catalog'
import { ask,draw,emit,opt,order,push,random } from '../../../shared'
import { toggleChain } from '../../../military'
import { chooseSeat,targetsOf } from '../../choices'
import { setFameFace } from '../../limit-fame-support'
import type { Game,Option,Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { grant,off,revoke } from '../west/core'
import { announce,spend,spent } from './tools'
import { category } from './envoys'

type Restriction='基本'|'锦囊'|'装备'|'失效'|'响应'
type Bans=Partial<Record<Restriction,number>>
const bans=(g:Game,i:number):Bans|undefined=>g.players[i]?.flags.northBans
const forbidden=(g:Game,seat:number,name:string,costs:number[])=>{
  const rules=bans(g,seat)
  return !!rules&&costs.length>0&&costs.every(id=>g.players[seat].hand.includes(id))&&
    (['基本','锦囊','装备'] as const).some(k=>rules[k]!=null&&k!==category(name))
}
function payFromHand(g:Game,t:Task,o:Option){
  if(t.respondOnly||t.assist||t.name==='杀'&&!t.success?.some((s:Task)=>s.k==='cardFollowSlash'||s.k==='lordSlash'))return false
  return o.next.some(s=>s.k==='payResponse'&&forbidden(g,t.seat,s.req.name,s.ids)||
    (s.k==='spearPayment'||s.k==='mobileFuhun')&&forbidden(g,t.seat,'杀',g.players[t.seat].hand))
}
export function impose(g:Game,seat:number,to:number,kind:Restriction){
  const p=g.players[to]
  ;(p.flags.northBans??={})[kind]=seat
  emit(g,{type:'status',from:seat,to,label:'放逐 · '+(kind==='失效'?'武将技能失效':kind==='响应'?'不可响应他人用牌':'限用'+kind+'手牌')})
}
const exile:FrontierRules={
  blocked:forbidden,
  response(g,t,list){
    if(!bans(g,t.seat))return
    for(let i=list.length-1;i>=0;i--)if(payFromHand(g,t,list[i]))list.splice(i,1)
  },
  handle(g,t){
    const {seat}=t
    if(t.k==='nextTurn'){
      delete g.players[seat].flags.northBans
      return false
    }
    if(t.k!=='response'||bans(g,seat)?.响应==null||t.dyingSeat!=null||t.assist)return false
    const actor=t.from??g.resolutionStack?.find(r=>r.id===t.playId)?.source
    if(actor==null||actor===seat)return false
    push(g,...t.failure)
    return true
  },
  status(g,seat,_private,add){
    const f=bans(g,seat)
    if(!f)return
    for(const [kind,sourceSeat] of Object.entries(f)){
      const effect=kind==='失效'?'武将技能失效':kind==='响应'?'不能响应他人使用的牌':'手牌只能作为'+kind+'牌使用'
      add({id:'north-exile-'+kind,label:'放逐 · '+kind,tone:'negative',sourceSeat,detail:effect+'，持续到本人的下个回合结束。'})
    }
  }
}

const printed=(g:Game,i:number)=>identityHero(g.players[i].hero,g.edition,g.players[i].heroId)
const lordNames=new Set(['若愚','制霸','立军','伪帝','护驾','激将','救援','血裔','颂威','暴虐','黄天','兴衰','诏缚','勤王','归命','卫统'])
const learnable=(g:Game,i:number)=>printed(g,i)?.skills.filter(s=>!s.description.includes('主公技')&&!lordNames.has(s.name))??[]
const dead=(g:Game)=>g.players.flatMap((p,i)=>!p.alive&&!p.flags.northMourned&&learnable(g,i).length?[i]:[])
const sing=(g:Game,i:number,n:number)=>{
  const f=g.players[i].flags,old=f.northOdes??0
  f.northOdes=Math.min(old+n,9)
  if(f.northOdes>old)emit(g,{type:'status',to:i,label:'获得颂',amount:f.northOdes-old})
}
function tribute(g:Game,seat:number,to:number){
  const q=g.players[to],amount=g.players[seat].flags.northOdes??0
  const action=(effect:string,cost:number,text:string)=>opt(effect,cost+'颂 · '+text,{k:'northOdePay',seat,to,effect,cost})
  const options=[action('draw',2,'摸三张牌')]
  if(q.flags.flipped||q.flags.chained)options.push(action('restore',2,'复原武将牌'))
  if(amount>=3&&q.maxHp<=9)options.push(action('increase',3,'回复一点体力，增加一点上限，随机恢复一个装备栏'))
  if(amount>=4&&seat===to&&q.heroId==='mobile:identity:576'&&dead(g).length)
    options.push(opt('inherit','4颂 · 追思已阵亡角色，失去原有三技',{k:'northRevere',seat,to}))
  return options
}
function penalties(g:Game,seat:number,to:number){
  const actions:[number,Restriction|'翻面',string][]=[
    [2,'基本','手牌只能用基本牌'],[4,'响应','不能响应其他人使用的牌'],
    [6,'失效','武将技能失效'],[6,'锦囊','手牌只能用锦囊牌'],
    [8,'翻面','翻转武将牌'],[8,'装备','手牌只能用装备牌']]
  return actions.filter(([cost])=>cost<=g.players[seat].flags.northOdes)
    .map(([cost,effect,text])=>opt('ban:'+effect,cost+'颂 · '+text,{k:'northOdePay',seat,to,effect,cost,ban:true}))
}
function inherit(g:Game,seat:number,victim:number){
  const f=g.players[seat].flags,h=printed(g,victim)!
  const names=learnable(g,victim).map(s=>s.name).filter(name=>!['行殇','放逐','颂威'].includes(name))
  g.players[victim].flags.northMourned=true
  grant(g,seat,...names)
  for(const name of names)(f.frSources??={})[name]=h.heroId
  revoke(g,seat,'行殇','放逐','颂威')
  for(const name of ['行殇','放逐','颂威'])off(g,seat,name)
  delete f.northOdes
  emit(g,{type:'skill',from:seat,to:victim,label:'追思 · '+h.name})
}

// Mobile rebalance 1937. The damage choice is capped per turn; deaths are independent.
const emperor:FrontierRules={
  death(g,seat){
    for(const i of order(g,g.active))if(i!==seat&&owns(g,i,576,'行殇'))sing(g,i,2)
  },
  options(g,seat,list){
    if(!owns(g,seat,576,'行殇')||!(g.players[seat].flags.northOdes>=2))return
    if((g.turn.northOdeUses??0)<2)list.push(opt('skill:行殇','行殇 · 选择受益者',{k:'northOde',seat}))
    if(!spent(g,seat,'放逐')&&owns(g,seat,576,'放逐')&&targetsOf(g,seat).length)
      list.push(opt('skill:放逐','放逐 · 限制一名其他角色',{k:'northOde',seat,ban:true}))
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat],q=g.players[to]
    switch(t.k){
      case 'afterDamage':
        for(const i of order(g,g.active))if(!g.turn.northOdeHit?.[i]&&owns(g,i,576,'行殇')){
          ;(g.turn.northOdeHit??={})[i]=true
          sing(g,i,2)
        }
        return false
      case 'playPhase':
        if(t.northOdePhase||g.turn.skipPlay)return false
        t.northOdePhase=true
        delete g.turn.northOdeUses
        if(owns(g,seat,576,'颂威')&&owns(g,seat,576,'行殇')){
          const n=2*targetsOf(g,seat).filter(i=>g.players[i].faction==='魏').length
          if(n){announce(g,seat,'颂威');sing(g,seat,n)}
        }
        return false
      case 'northOde':
        chooseSeat(g,seat,t.ban?'放逐':'行殇','选择一名角色',t.ban?targetsOf(g,seat):order(g,seat),{k:'northOdeChoices',seat,ban:t.ban})
        return true
      case 'northOdeChoices':{
        const name=t.ban?'放逐':'行殇'
        ask(g,seat,name+' · '+q.name+'　现有'+p.flags.northOdes+'颂',[
          ...(t.ban?penalties(g,seat,to):tribute(g,seat,to)),opt('cancel','取消')],{skill:name,selectedSeats:[to]})
        return true
      }
      case 'northRevere':{
        const list=dead(g).map(victim=>opt('revere:'+victim,g.players[victim].hero+' · '+learnable(g,victim).map(s=>s.name).join('、'),
          {k:'northOdePay',seat,to,effect:'inherit',cost:4,victim}))
        if(list.length)ask(g,seat,'行殇 · 追思一名阵亡角色',[...list,opt('cancel','取消')],{skill:'行殇'})
        return true
      }
      case 'northOdePay':
        if(!owns(g,seat,576,'行殇')||!q.alive||!(p.flags.northOdes>=t.cost)||t.effect==='inherit'&&!dead(g).includes(t.victim))return true
        p.flags.northOdes-=t.cost
        if(t.ban){
          spend(g,seat,'放逐')
          announce(g,seat,'放逐',to,t.cost)
          if(t.effect==='翻面')setFameFace(g,to,!q.flags.flipped)
          else impose(g,seat,to,t.effect)
          return true
        }
        g.turn.northOdeUses=(g.turn.northOdeUses??0)+1
        announce(g,seat,'行殇',to,t.cost)
        if(t.effect==='draw')draw(g,to,3)
        if(t.effect==='restore'){
          if(q.flags.flipped)setFameFace(g,to,false)
          if(q.flags.chained)toggleChain(g,to)
        }
        if(t.effect==='increase')push(g,{k:'heal',from:seat,to,n:1},{k:'northOdeLimit',seat,to})
        if(t.effect==='inherit')inherit(g,seat,t.victim)
        return true
      case 'northOdeLimit':{
        if(!q.alive)return true
        q.maxHp++
        const closed:string[]=q.flags.closedSlots??[]
        if(closed.length)closed.splice(Math.floor(random(g)*closed.length),1)
        emit(g,{type:'status',to,label:'体力上限增加一点'})
        return true
      }
    }
    return false
  },
  status(g,seat,_private,add){
    const n=g.players[seat].flags.northOdes
    if(n>0)add({id:'north-odes',label:'颂',value:n,tone:'positive',detail:'至多九枚。行殇和放逐消耗这些标记。'})
  }
}
export const odes=[exile,emperor]
