import { ask,discard,effectiveSuit,label,moveToHand,opt,order,push,random } from '../../../shared'
import { canSlash,distance,playable } from '../../../cards'
import { reveal } from '../../../reveals'
import { rememberLook } from '../../../match-memory'
import { ruleFor } from '../../../military'
import { slashNature } from '../../../military-deck'
import { cardsOf,chooseCard,chooseSeat,targetsOf } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { pile,selectMany,slash,storeCards } from '../west/core'
import { survey } from '../east/common'
import { announce,atPhase,payable } from './tools'
import { kindOf,randomOne } from './envoys'

const zone=(g:Game,seat:number)=>[...cardsOf(g,seat),...g.players[seat].judge]
const metrics=['用牌','弃牌','获牌']
type Sample={metric:number,counts:number[]}
function observe(g:Game,i:number,m:number,n=1){
  for(const p of g.players){
    const watch:Sample|undefined=p.flags.northGuimou
    if(watch?.metric===m)watch.counts[i]+=n
  }
}
function record(g:Game,seat:number,metric:number){
  g.players[seat].flags.northGuimou={metric,counts:g.players.map(()=>0)}
  announce(g,seat,'诡谋 · '+metrics[metric])
}
const harmful=['杀','火杀','雷杀','南蛮入侵','万箭齐发','决斗','火攻','水淹七军','水淹七军·国','闪电']
const schemer:FrontierRules={
  gain(g,seat,ids){observe(g,seat,2,ids.length)},
  discarded(g,seat){if(seat!=null)observe(g,seat,1)},
  use(g,c,before){
    if(c.respondOnly)return
    observe(g,c.from,0)
    if(!harmful.includes(c.name))return
    for(const seat of c.targets)if(seat!==c.from&&owns(g,seat,574,'州贤'))
      before.push({k:'northXian',seat,from:c.from,playId:c.playId})
  },
  handle(g,t){
    const {seat,from,to,playId,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active))if(owns(g,seat,574,'诡谋'))push(g,{k:'northGuimou',seat,metric:Math.floor(random(g)*3)})
        return false
      case 'nextTurn':return owns(g,seat,574,'诡谋')&&atPhase(g,t,{k:'northGuimouAsk',seat})
      case 'northGuimouAsk':
        ask(g,seat,'诡谋 · 记录到下个准备阶段',metrics.map((text,metric)=>opt('track:'+metric,'记录'+text+'最少的角色',{k:'northGuimou',seat,metric})),{skill:'诡谋'})
        return true
      case 'northGuimou':record(g,seat,t.metric);return true
      case 'turnPreparation':{
        const watch:Sample|undefined=p.flags.northGuimou
        if(!watch)return false
        delete p.flags.northGuimou
        if(!owns(g,seat,574,'诡谋'))return false
        const n=Math.min(...order(g,seat).map(i=>watch.counts[i]))
        const eligible=targetsOf(g,seat).filter(i=>watch.counts[i]===n&&g.players[i].hand.length>0)
        if(!eligible.length)return false
        push(g,t)
        chooseSeat(g,seat,'诡谋','查看'+metrics[watch.metric]+'最少者的手牌',eligible,{k:'northGuimouPick',seat},false)
        return true
      }
      case 'northGuimouPick':
        rememberLook(g,seat,g.players[to].hand,'诡谋 · '+g.players[to].name)
        chooseCard(g,seat,'诡谋','选一张手牌',g.players[to].hand,{k:'northGuimouRoute',seat,to},false)
        if(g.decision)g.decision.privateToActor=true
        return true
      case 'northGuimouRoute':
        ask(g,seat,'诡谋 · 弃置或交给其他人',[
          opt('discard','弃置',{k:'discard',card}),
          ...targetsOf(g,seat).filter(i=>i!==to).map(i=>opt('target:'+i,'交给'+g.players[i].name,{k:'moveHand',to:i,card}))],{skill:'诡谋'})
        g.decision!.privateToActor=true
        return true
      case 'northXian':{
        if(!p.alive)return true
        announce(g,seat,'州贤',from)
        const ids=survey(g,seat,3,'州贤')
        reveal(g,'show','州贤',ids,{seat})
        const kinds=ids.map(id=>kindOf(g,id))
        const options=payable(g,from).filter(id=>kinds.includes(kindOf(g,id))).map(id=>opt('card:'+id,'弃置 '+label(g,id),{k:'discard',card:id}))
        const cancel={k:'northXianCancel',seat,playId}
        push(g,{k:'northXianClear',ids})
        if(options.length)ask(g,from,'州贤 · 弃一张同类别的牌或取消此目标',[...options,opt('pass','取消目标',cancel)],{skill:'州贤',revealed:ids})
        else push(g,cancel)
        return true
      }
      case 'northXianClear':
        for(const id of t.ids)if(g.table.includes(id))discard(g,id,'move')
        return true
      case 'northXianCancel':{
        const map=g.turn.northXian??={}
        ;(map[playId]??=[]).push(seat)
        return true
      }
      case 'cardCounter':
      case 'cardSlashDefend':
      case 'cardInstallDelayed':
        if(!g.turn.northXian?.[playId]?.includes(to))return false
        push(g,{k:'useTargetResult',playId,targetKey:t.targetKey,to,result:'prevented',label:'州贤'})
        return true
      case 'useFinish':
        if(g.turn.northXian)delete g.turn.northXian[playId]
        return false
    }
    return false
  },
  status(g,seat,_,add){
    const watch:Sample|undefined=g.players[seat].flags.northGuimou
    if(watch)add({id:'north-watch',label:'诡谋',value:metrics[watch.metric],detail:order(g,seat).map(i=>g.players[i].name+' '+watch.counts[i]).join('、')})
  }
}

const cavalry=(g:Game,seat:number)=>{
  const f=g.players[seat].flags
  return f.northCavalryRound===g.round?f.northCavalry:undefined
}
const rider:FrontierRules={
  options(g,seat,list){
    if(!owns(g,seat,587,'义从'))return
    for(const id of pile(g,seat,'扈')){
      const name=g.cards[id].name
      if(slash(name)&&playable(g,seat,name,[id]))list.push(opt('hu:'+id,'扈 · '+label(g,id),{k:'cardSelect',from:seat,name,costs:[id],chosen:[],conversion:'义从'}))
    }
  },
  response(g,t,list){
    if(t.handLocked||!['杀','闪'].includes(t.name)||!owns(g,t.seat,587,'义从'))return
    for(const id of pile(g,t.seat,'扈')){
      const name=g.cards[id].name
      if((slash(name)?'杀':name)!==t.name||t.useSlashTo!=null&&!canSlash(g,t.seat,t.useSlashTo,[id],!!t.ignoreSlashDistance))continue
      list.push(opt('hu:'+id,'扈 · '+label(g,id),{k:'payResponse',req:t,ids:[id],skill:'义从',soulNature:slashNature(name)}))
    }
  },
  distance(g,from,to){return Number(cavalry(g,to)==='闪')-Number(cavalry(g,from)==='杀')},
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active))if(owns(g,seat,587,'义从'))Object.assign(g.players[seat].flags,{shiCharge:2,shiCap:4})
        return false
      case 'turnPreparation':{
        const riders=order(g,seat).filter(i=>g.players[i].flags.northCavalryRound!==g.round&&owns(g,i,587,'义从'))
        if(!riders.length)return false
        push(g,...riders.map(seat=>({k:'northRiders',seat})),t)
        return true
      }
      case 'northRiders':{
        p.flags.northCavalryRound=g.round
        delete p.flags.northCavalry
        p.flags.shiCharge??=2;p.flags.shiCap??=4
        if(p.flags.shiCharge<=0)return true
        const opts=['杀','闪'].flatMap(name=>Array.from({length:p.flags.shiCharge},(_,i)=>
          opt('ride:'+name+':'+(i+1),(name==='杀'?'进取 · 距离减一':'守备 · 被计算距离加一')+'，消耗 '+(i+1),{k:'northRide',seat,name,n:i+1})))
        ask(g,seat,'义从 · 选择本轮方向与消耗',[...opts,opt('pass','本轮不发动')],{skill:'义从'})
        return true
      }
      case 'northRide':{
        p.flags.shiCharge-=t.n;p.flags.northCavalry=t.name
        announce(g,seat,'义从',seat,t.n)
        const pool=g.pile.filter(id=>t.name==='杀'?slash(g.cards[id].name):g.cards[id].name==='闪')
        const n=Math.min(4-pile(g,seat,'扈').length,t.n)
        if(n>0)storeCards(g,seat,'扈',pool.reverse().slice(0,n))
        return true
      }
      case 'afterDamage':
        if(from!=null&&slash(t.name)&&owns(g,from,587,'趫猛')&&owns(g,from,587,'义从'))push(g,{k:'northQiaomeng',seat:from,to})
        return false
      case 'northQiaomeng':{
        if(!p.alive)return true
        const opts=[opt('charge','获得三点蓄力',{k:'northRiderCharge',seat})]
        if(g.players[to].alive&&zone(g,to).length)opts.push(opt('discard','弃置对方一张牌并摸一张',
          {k:'skillEvent',seat,to,name:'趫猛'},{k:'cardChooseFrom',name:'趫猛',from:seat,to,allowJudge:true},{k:'draw',seat,n:1}))
        ask(g,seat,'趫猛 · 选择效果',[...opts,opt('pass','放弃')],{skill:'趫猛'})
        return true
      }
      case 'northRiderCharge':
        announce(g,seat,'趫猛');p.flags.shiCharge=Math.min(p.flags.shiCap??4,(p.flags.shiCharge??2)+3)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags,mode=cavalry(g,seat),has=owns(g,seat,587,'义从')
    // A direction already chosen for this round survives a later loss of the skill.
    if(has||mode)add({id:'north-rider',label:has?'蓄力':'义从',distance:{out:Number(mode==='杀'),in:Number(mode==='闪')},
      ...(has?{value:(f.shiCharge??2)+'/'+(f.shiCap??4)}:{}),
      detail:mode?mode==='杀'?'本轮至他人距离减一。':'本轮他人至你距离加一。':'每轮开始时可消耗蓄力获得扈。'})
  }
}

const weapons=(g:Game,seat:number)=>g.players[seat].equip.filter(id=>ruleFor(g.cards[id].name)?.type==='武器')
const wen:FrontierRules={
  use(g,c,before){
    if(c.respondOnly||!slash(c.name)||c.targets.length!==1)return
    const to=c.targets[0]
    for(const [seat,other] of [[c.from,to],[to,c.from]])if(owns(g,seat,594,'仇铓')&&!g.turn.northVendettaUsed?.[seat])
      before.push({k:'northVendetta',seat,other,playId:c.playId})
  },
  handle(g,t){
    const {seat,to,other,playId}=t
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,594,'孛明'))push(g,{k:'northRevealArms',seat:i})
        return false
      case 'northRevealArms':{
        const counts=g.players.map((p,i)=>new Set(p.hand.map(id=>effectiveSuit(g,i,id))).size)
        selectMany(g,seat,'孛明',order(g,seat),2,{k:'northFindArms',seat,counts},{seats:true,prompt:'按初始手牌花色数获得武器'})
        return true
      }
      case 'northFindArms':
        for(const i of order(g,seat).filter(i=>t.selected.includes(i))){
          const pool=g.pile.filter(id=>ruleFor(g.cards[id].name)?.range===t.counts[i])
          const card=randomOne(g,pool)
          announce(g,seat,'孛明',i,t.counts[i])
          if(card!=null)moveToHand(g,i,card)
        }
        return true
      case 'northVendetta':{
        const options=[opt('hurt','伤害增加一点',{...t,k:'northVendettaSet',mode:'hurt'}),
          opt('seize','被闪抵消后可以取一张牌',{...t,k:'northVendettaSet',mode:'seize'})]
        if(weapons(g,seat).length||weapons(g,other).length)
          options.push(opt('both','背水 · 弃双方武器，执行两项',{...t,k:'northVendettaSet',mode:'both'}))
        ask(g,seat,'仇铓 · 选择效果',[...options,opt('pass','放弃')],{skill:'仇铓'})
        return true
      }
      case 'northVendettaSet':{
        ;(g.turn.northVendettaUsed??={})[seat]=true
        const map=g.turn.northVendetta??={}
        const state=map[playId]??={bonus:0,actors:[]}
        if(t.mode!=='hurt')state.actors.push(seat)
        if(t.mode!=='seize')state.bonus++
        announce(g,seat,'仇铓',other)
        if(t.mode==='both')for(const id of [...weapons(g,seat),...weapons(g,other)])discard(g,id)
        return true
      }
      case 'cardDodged':
        for(const i of g.turn.northVendetta?.[playId]?.actors??[])push(g,{k:'northVendettaClaim',seat:i})
        return false
      case 'northVendettaClaim':
        if(g.players[seat].alive)chooseSeat(g,seat,'仇铓','取得距离一以内的一人一张牌',targetsOf(g,seat).filter(i=>zone(g,i).length&&distance(g,seat,i)<=1),
          {k:'northVendettaTake',seat})
        return true
      case 'northVendettaTake':
        push(g,{k:'cardChooseFrom',from:seat,to,take:true,name:'仇铓',allowJudge:true})
        return true
      case 'damage':
        if(!t.chain&&!t.northVendettaPaid&&g.turn.northVendetta?.[playId]?.bonus){
          t.n+=g.turn.northVendetta[playId].bonus;t.northVendettaPaid=true
        }
        return false
      case 'useFinish':if(g.turn.northVendetta)delete g.turn.northVendetta[playId];return false
    }
    return false
  }
}
export const fronts=[schemer,rider,wen]
