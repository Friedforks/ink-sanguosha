import type { Game,Option,Task } from '../types'
import { ask,discard,draw,emit,label,moveToHand,opt,order,push,random,remove,shuffled,skill,skillSourceId,takeTop } from '../shared'
import { canSlash,targets } from '../cards'
import { slashNature } from '../military-deck'
import { rememberLook } from '../match-memory'
import { reveal } from '../reveals'
import { chooseCards,chooseSeats,chooseZone } from './picks'

const shi=(g:Game,seat:number,name:string)=>skill(g,seat,name)&&skillSourceId(g,seat,name)==='mobile:identity:643'
const slash=(g:Game,id:number)=>g.cards[id].name==='杀'||!!slashNature(g.cards[id].name)
const areas={hand:'手牌区',equip:'装备区',judge:'判定区'} as const
type Area=keyof typeof areas
const zones=Object.keys(areas) as Area[]
const zoneKey={hand:'h',equip:'e',judge:'j'}

export function offerStorm(g:Game,seat:number,options:Option[]){
  if(shi(g,seat,'屯田')&&g.players[seat].flags.shiCharge&&!g.turn.mobileUsed?.屯田)
    options.push(opt('skill:屯田','屯田 · 消耗蓄力分发红桃',{k:'mobileShiSpend',seat}))
  if(skill(g,seat,'星魂')&&!g.turn.mobileUsed?.星魂&&(g.pile.length||g.discard.length))
    options.push(opt('skill:星魂','星魂 · 交换并排列牌堆顶',{k:'mobileStars',seat}))
}

export function stormStart(g:Game,t:Task,steps:Task[]){
  for(const seat of order(g,t.seat)){
    const f=g.players[seat].flags
    if(!t.extra&&g.players[t.seat].role==='主公'&&f.huitianUsed)
      steps.push({k:'forestDeath',to:seat,from:null,direct:true})
    else if(shi(g,seat,'屯田')&&(f.shiCharge??0)===(f.shiCap??0))steps.push({k:'mobileShiFull',seat})
  }
}

function raidTargets(g:Game,seat:number){
  return targets(g,seat,'顺手牵羊',[],true).filter(i=>g.turn.shiTargets?.[seat]?.includes(i))
}
export function stormEnd(g:Game,active:number,steps:Task[]){
  for(const seat of order(g,active)){
    if(g.turn.shiTargets?.[seat]?.length&&shi(g,seat,'急袭'))steps.push({k:'mobileShiRaid',seat,active})
    if(skill(g,seat,'回天')&&seat!==active)steps.push({k:'mobileReturn',seat,active})
  }
}

// Selection only holds seat numbers. No resource is spent before the final decision.
function multi(g:Game,t:Task,name:string,seats:number[],next:Task,limit=seats.length){
  const chosen:number[]=t.chosen??[],opts:Option[]=[]
  if(chosen.length<limit)for(const i of seats)if(!chosen.includes(i))
    opts.push(opt('target:'+i,g.players[i].name,{...t,chosen:[...chosen,i]}))
  if(chosen.length||name==='天涛')opts.push(opt('confirm','确定 · '+chosen.length+' 名',{...next,chosen}))
  if(name!=='天涛')opts.push(opt('pass','取消'))
  ask(g,t.seat,name+' · 选择至多 '+Math.min(limit,seats.length)+' 名角色',opts,{skill:name,selectedSeats:chosen})
}

export function handleStorm(g:Game,t:Task):boolean{
  const seat:number=t.seat,to:number=t.to,p=g.players[seat],f=p?.flags
  const chosen:number[]=t.chosen??[],zone:Area=t.zone
  switch(t.k){
    case 'mobileShiFull':
      if(p.alive){f.shiCap=(f.shiCap??0)+1;draw(g,seat,1);emit(g,{type:'skill',from:seat,label:'屯田 · 蓄力上限 '+f.shiCap})}
      break
    case 'mobileShiCharge':
      if(p.alive&&(f.shiCharge??0)<(f.shiCap??0)){
        f.shiCharge=(f.shiCharge??0)+1
        emit(g,{type:'status',to:seat,label:'屯田 · 蓄力 '+f.shiCharge+'/'+f.shiCap})
      }
      break
    case 'mobileShiSpend':
      ask(g,seat,'屯田 · 选择蓄力消耗量',[
        ...Array.from({length:f.shiCharge},(_,i)=>opt('charge:'+(i+1),'消耗 '+(i+1)+' 点',{k:'mobileShiSelect',seat,n:i+1})),
        opt('pass','取消')
      ],{skill:'屯田'})
      break
    case 'mobileShiSelect':
      multi(g,t,'屯田',order(g,seat),{k:'mobileShiGift',seat,n:t.n},t.n)
      break
    case 'mobileShiGift':{
      if(!chosen.length||chosen.length>t.n||t.n>f.shiCharge)break
      ;(g.turn.mobileUsed??={}).屯田=true
      f.shiCharge-=t.n
      emit(g,{type:'skill',from:seat,targets:chosen,label:'屯田 · 消耗 '+t.n+' 点'})
      if(shi(g,seat,'凿险'))for(const [n,name] of [[3,'无中生有'],[5,'无懈可击'],[7,'五谷丰登']] as const){
        const id=g.discard.findLast(id=>g.cards[id].name===name)
        if(t.n>=n&&id!=null){moveToHand(g,seat,id);emit(g,{type:'skill',from:seat,label:'凿险 · '+name})}
      }
      for(const i of chosen){
        const hearts=g.pile.filter(id=>g.cards[id].suit==='红桃')
        if(hearts.length)moveToHand(g,i,hearts[Math.floor(random(g)*hearts.length)])
      }
      break
    }
    case 'mobileShiRaid':{
      const a=g.players[t.active],seats=raidTargets(g,seat)
      if(a.alive&&p.alive&&(a.hand.length||a.equip.length)&&seats.length)
        multi(g,t,'急袭',seats,{k:'mobileShiCost',seat,active:t.active})
      break
    }
    case 'mobileShiCost':{
      const next={k:'mobileShiSteal',seat,chosen}
      if(seat===t.active)chooseCards(g,seat,'急袭',[...p.hand,...p.equip],next)
      else chooseZone(g,seat,t.active,'急袭',next,'he',true)
      break
    }
    case 'mobileShiSteal':
      discard(g,t.card)
      push(g,{k:'mobileShiCommit',seat,chosen})
      break
    case 'mobileShiCommit':{
      const valid=raidTargets(g,seat).filter(i=>chosen.includes(i))
      if(valid.length&&p.alive)push(g,{k:'cardCommit',from:seat,name:'顺手牵羊',conversion:'急袭',shiJixi:true,costs:[],chosen:valid})
      break
    }
    case 'mobileStars':{
      const top:number[]=[]
      for(let i=0;i<5;i++){
        const id=takeTop(g)
        if(id==null)break
        top.push(id);g.table.push(id)
      }
      ;(g.turn.mobileUsed??={}).星魂=true
      emit(g,{type:'skill',from:seat,label:'星魂'})
      rememberLook(g,seat,top,'星魂')
      push(g,{k:'mobileStarSort',seat,top})
      break
    }
    case 'mobileStarSort':{
      const top:number[]=t.top
      if(chosen.length<top.length){
        const opts=[...top,...p.hand].filter(id=>!chosen.includes(id)).map(id=>
          opt('card:'+id,(top.includes(id)?'牌堆 · ':'手牌 · ')+label(g,id),{...t,chosen:[...chosen,id]}))
        if(chosen.length)opts.push(opt('undo','撤回上一张',{...t,chosen:chosen.slice(0,-1)}))
        opts.push(opt('keep','保留原牌及顺序',{...t,chosen:top}))
        ask(g,seat,'星魂 · 依次选择牌堆顶第 '+(chosen.length+1)+' 张，其余归手牌',opts,
          {skill:'星魂',revealed:top,selectedCards:chosen})
        g.decision!.privateToActor=true
        break
      }
      for(const id of chosen)remove(g,id)
      g.pile.push(...[...chosen].reverse())
      for(const id of top)if(!chosen.includes(id))moveToHand(g,seat,id)
      chooseSeats(g,seat,'星魂',order(g,seat).filter(i=>i!==seat),{k:'mobileStarCount',seat},false)
      break
    }
    case 'mobileStarCount':{
      const n=Math.min(5,g.pile.length+p.hand.length),opts:Option[]=[]
      for(let i=Math.max(0,n-g.pile.length);i<=Math.min(n,p.hand.length);i++)
        opts.push(opt('hand:'+i,'随机手牌 '+i+' 张 · 牌堆顶 '+(n-i)+' 张',{k:'mobileStarShow',seat,to,n,hand:i}))
      ask(g,to,'星魂 · 选择展示来源',opts,{skill:'星魂'})
      break
    }
    case 'mobileStarShow':{
      const ids=[...shuffled(g,p.hand).slice(0,t.hand),...g.pile.slice().reverse().slice(0,t.n-t.hand)]
      reveal(g,'show','星魂',ids,{seat})
      push(g,...ids.filter(id=>slash(g,id)).map(card=>({k:'mobileStarSlash',seat,to,card})))
      break
    }
    case 'mobileStarSlash':
      if((p.hand.includes(t.card)||g.pile.includes(t.card))&&canSlash(g,seat,to,[t.card],true))
        push(g,{k:'cardCommit',from:seat,name:'杀',nature:slashNature(g.cards[t.card].name),costs:[t.card],chosen:[to],conversion:'星魂'})
      break
    case 'mobileTiantao':{
      const opts=zones.filter(z=>p[z].length).map(z=>opt('zone:'+z,areas[z]+' · '+p[z].length+' 张',{k:'mobileWaveSelect',seat,zone:z}))
      if(opts.length)ask(g,seat,'天涛 · 选择弃尽的区域',opts,{skill:'天涛'})
      break
    }
    case 'mobileWaveSelect':
      multi(g,t,'天涛',order(g,seat).filter(i=>i!==seat&&g.players[i][zone].length),{k:'mobileWave',seat,zone})
      break
    case 'mobileWave':{
      const ids=[...p[zone]]
      emit(g,{type:'skill',from:seat,label:'天涛 · '+areas[zone],targets:chosen})
      push(g,...chosen.map(to=>({k:'mobileWavePick',seat,to,zone})),{k:'mobileWaveLoss',seat,chosen,losers:ids.some(id=>slash(g,id))?[]:[seat]})
      for(const id of ids)discard(g,id)
      break
    }
    case 'mobileWavePick':
      if(p.alive&&g.players[to].alive&&g.players[to][zone].length)chooseZone(g,seat,to,'天涛',{k:'mobileWaveDrop',seat,to},zoneKey[zone])
      break
    case 'mobileWaveDrop':{
      const after=g.stack.findLast(task=>task.k==='mobileWaveLoss'&&task.seat===seat)
      if(after&&!slash(g,t.card))after.losers.push(to)
      discard(g,t.card)
      break
    }
    case 'mobileWaveLoss':
      push(g,...t.losers.filter((i:number)=>g.players[i].alive).map((to:number)=>({k:'loseHp',to,n:1,name:'天涛'})))
      break
    case 'mobileShenpei':
      if(p.alive&&p.hp<=0&&!f.shenpeiSpent){
        f.shenpeiCount=(f.shenpeiCount??0)+1
        chooseSeats(g,seat,'神霈',order(g,seat),{k:'mobileRain',seat})
      }
      break
    case 'mobileRain':
      f.shenpeiSpent=true
      emit(g,{type:'skill',from:seat,to,label:'神霈'})
      push(g,{k:'heal',from:seat,to:seat,n:f.shenpeiCount},{k:'damage',from:seat,to,n:f.shenpeiCount,nature:'thunder',name:'神霈'})
      break
    case 'mobileReturn':
      if(skill(g,seat,'回天')&&g.players[t.active].hp>p.hp)
        ask(g,seat,'回天 · 摸一张并获得额外回合，下轮开始时死亡',[
          opt('invoke','发动回天',{k:'mobileReturnExtra',seat}),opt('pass','放弃发动')
        ],{skill:'回天'})
      break
    case 'mobileReturnExtra':
      f.huitianUsed=true
      ;(g.turn.extraQueue??=[]).push(seat)
      emit(g,{type:'skill',from:seat,label:'回天'})
      draw(g,seat,1)
      break
    default:return false
  }
  return true
}

