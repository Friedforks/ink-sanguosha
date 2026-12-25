import { ask,discard,draw,effectiveSuit,label,moveToHand,opt,order,push,skill } from '../../../shared'
import { canSlash,inAttackRange,playable } from '../../../cards'
import { reveal } from '../../../reveals'
import { ruleFor } from '../../../military'
import { cardsOf,chooseCard,chooseSeat,targetsOf } from '../../choices'
import { wineForbidden } from '../../limit-fame-warriors'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { off,pile,selectMany,storeCards } from '../west/core'
import { announce,atPhase,select,spend,spent } from './tools'

const donations=(g:Game,i:number)=>targetsOf(g,i).filter(to=>!spent(g,i,'仁德'+to))
const entitled=(g:Game,i:number)=>targetsOf(g,i).filter(to=>g.players[i].flags.northReceived?.includes(to))
const benevolent=(g:Game,seat:number)=>owns(g,seat,509,'仁德')&&g.players[seat].flags.northKind>=2&&!g.turn.northCharity?.[seat]
const officers=(g:Game,seat:number,target:number)=>targetsOf(g,seat).filter(i=>i!==target&&g.players[i].faction==='蜀'&&
  g.players[i].hp>=g.players[seat].hp&&inAttackRange(g,i,target))
function kindness(g:Game,seat:number,n:number){
  const f=g.players[seat].flags
  f.northKind=Math.min(8,(f.northKind??0)+n)
}
function payKind(g:Game,seat:number){
  if(g.turn.northCharity?.[seat])return
  ;(g.turn.northCharity??={})[seat]=true
  kindness(g,seat,-2)
}
const liu:FrontierRules={
  options(g,seat,list){
    const p=g.players[seat]
    if(owns(g,seat,509,'仁德')&&cardsOf(g,seat).length&&donations(g,seat).length)
      list.push(opt('skill:仁德','仁德 · 赠牌并获得仁望',{k:'northRende',seat}))
    if(benevolent(g,seat))for(const name of ['杀','火杀','雷杀','桃','酒'])if(playable(g,seat,name,[]))
      list.push(opt('rende:'+name,'仁望 −2 · '+name,{k:'cardSelect',from:seat,name,costs:[],chosen:[],conversion:'仁德'}))
    if(owns(g,seat,509,'章武')&&!p.flags.northZhangwu&&p.flags.northReceived?.length)
      list.push(opt('skill:章武','章武 · 回收赠礼并回复三点，失去仁德',{k:'northRecall',seat}))
  },
  response(g,t,options){
    const {seat,name}=t
    if(!benevolent(g,seat)||!['杀','闪','桃','酒'].includes(name))return
    if(t.useSlashTo!=null&&!canSlash(g,seat,t.useSlashTo,[],!!t.ignoreSlashDistance))return
    const titles=name==='杀'&&t.useSlashTo!=null?['杀','火杀','雷杀']:[name]
    if(name==='桃'&&t.dyingSeat===seat&&!skill(g,seat,'禁酒')&&!wineForbidden(g,seat))titles.push('酒')
    for(const title of titles)options.push(opt('rende:'+title,'仁望 −2 · '+title,
      {k:'payResponse',req:title==='酒'?{...t,name:'酒'}:t,ids:[],skill:'仁德',soulNature:title==='火杀'?'fire':title==='雷杀'?'thunder':undefined}))
  },
  use(g,c){
    if(c.conversion==='仁德'&&owns(g,c.from,509,'仁德'))payKind(g,c.from)
  },
  endPlay(g,seat,steps){
    if(owns(g,seat,509,'激将'))steps.push({k:'northCallAlly',seat})
  },
  handle(g,t){
    const {seat,to,picked}=t,p=g.players[seat]
    switch(t.k){
      case 'payResponse':
        if(t.skill==='仁德'&&owns(g,t.req.seat,509,'仁德'))payKind(g,t.req.seat)
        return false
      case 'playPhase':
        if(p.flags.northMissPlay&&p.alive&&!g.turn.skipPlay){
          delete p.flags.northMissPlay
          g.turn.skipPlay=true
          announce(g,seat,'激将 · 跳过出牌')
        }
        return owns(g,seat,509,'仁德')&&atPhase(g,t,{k:'northReceiveKind',seat})
      case 'northReceiveKind':
        kindness(g,seat,2);announce(g,seat,'仁德',seat,2)
        return true
      case 'northRende':
        chooseSeat(g,seat,'仁德','选择本阶段未受赠的人',donations(g,seat),{k:'northCharityCost',seat})
        return true
      case 'northCharityCost':
        select(g,seat,'仁德',cardsOf(g,seat),1,cardsOf(g,seat).length,{k:'northGiveKind',seat,to},'交给'+g.players[to].name)
        return true
      case 'northGiveKind':
        if(!donations(g,seat).includes(to)||!picked.every((id:number)=>cardsOf(g,seat).includes(id)))return true
        spend(g,seat,'仁德'+to)
        p.flags.northReceived=[...new Set([...(p.flags.northReceived??[]),to])]
        announce(g,seat,'仁德',to,picked.length)
        for(const id of picked)moveToHand(g,to,id)
        kindness(g,seat,picked.length)
        return true
      case 'northRecall':
        p.flags.northZhangwu=true
        announce(g,seat,'章武')
        push(g,...entitled(g,seat).map(to=>({k:'northRecallGift',seat,to})),
          {k:'heal',from:seat,to:seat,n:3},{k:'northRetire',seat})
        return true
      case 'northRecallGift':{
        const ids=cardsOf(g,to),n=Math.min(g.round-1,3,ids.length)
        if(!p.alive||!g.players[to].alive||n<=0)return true
        if(n===ids.length)push(g,{k:'northReturnDelivery',seat,to,picked:ids})
        else select(g,to,'章武',ids,n,n,{k:'northReturnDelivery',seat,to},'交给'+p.name,false)
        return true
      }
      case 'northReturnDelivery':
        if(p.alive)for(const id of picked)if(cardsOf(g,to).includes(id))moveToHand(g,seat,id)
        return true
      case 'northRetire':
        off(g,seat,'仁德')
        delete p.flags.northKind
        return true
      case 'northCallAlly':
        chooseSeat(g,seat,'激将','指定杀的目标',order(g,seat).filter(i=>officers(g,seat,i).length),{k:'northChooseAlly',seat})
        return true
      case 'northChooseAlly':
        chooseSeat(g,seat,'激将','选择出杀的蜀将',officers(g,seat,to),{k:'northAllyOrder',seat,victim:to})
        return true
      case 'northAllyOrder':{
        announce(g,seat,'激将',to)
        const options=[opt('skip','跳过下个出牌阶段',{k:'northAllySkip',to})]
        if(canSlash(g,to,t.victim,[],true))options.unshift(opt('slash','对'+g.players[t.victim].name+'使用普通杀',
          {k:'slash',from:to,to:t.victim,conversion:'激将',fuhunSlash:true}))
        ask(g,to,'激将 · 选择执行方式',options,{skill:'激将'})
        return true
      }
      case 'northAllySkip':g.players[to].flags.northMissPlay=true;return true
    }
    return false
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.northKind)add({id:'north-kind',label:'仁望',value:f.northKind,detail:'每回合可消耗两点使用或打出一张基本牌，最多八点。'})
    if(f.northMissPlay)add({id:'north-skip',label:'激将',tone:'negative',detail:'下个出牌阶段将跳过。'})
  }
}

const available=(g:Game,seat:number)=>g.players[seat].flags.shiCharge??4
const campaigners=(g:Game,seat:number):number[]=>g.players[seat].flags.northExpedition??[]
function unmark(g:Game,seat:number){
  for(const p of g.players)if(p.flags.northExpedition)p.flags.northExpedition=p.flags.northExpedition.filter((i:number)=>i!==seat)
}
const jiang:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,510,'挑衅')&&available(g,seat)>0&&!spent(g,seat,'挑衅')&&targetsOf(g,seat).length)
      list.push(opt('skill:挑衅','挑衅 · 蓄力 '+available(g,seat),{k:'northProvoke',seat}))
  },
  discarded(g,seat){
    if(seat!=null&&seat===g.active&&g.phase==='弃牌阶段'&&owns(g,seat,510,'挑衅'))
      g.players[seat].flags.shiCharge=Math.min(g.players[seat].flags.shiCap??4,available(g,seat)+1)
  },
  death(g,seat){unmark(g,seat)},
  prohibit(g,from,to){return from!==to&&campaigners(g,from).some(seat=>seat!==to)},
  changeTargets(g,t,current){
    if(!campaigners(g,t.from).length)return false
    const legal=current.filter(to=>to===t.from||campaigners(g,t.from).every(i=>i===to))
    if(legal.length===current.length)return false
    push(g,{...t,frontierTargets:legal})
    return true
  },
  handle(g,t){
    const {seat,to,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active))if(owns(g,i,510,'挑衅'))Object.assign(g.players[i].flags,{shiCap:4,shiCharge:4})
        return false
      case 'northProvoke':
        selectMany(g,seat,'挑衅',targetsOf(g,seat),available(g,seat),{k:'northProvokeList',seat},{seats:true})
        return true
      case 'northProvokeList':
        spend(g,seat,'挑衅')
        p.flags.northProvokeCount=(p.flags.northProvokeCount??0)+selected.length
        push(g,...targetsOf(g,seat).filter(i=>selected.includes(i)).map(to=>({k:'northTakeChallenge',seat,to})),{k:'northProvokeFinish',seat,n:selected.length})
        return true
      case 'northProvokeFinish':p.flags.shiCharge=Math.max(0,available(g,seat)-t.n);return true
      case 'northTakeChallenge':{
        if(!p.alive||!g.players[to].alive)return true
        announce(g,seat,'挑衅',to)
        const failure=[{k:'northSurrender',seat,to}]
        if(canSlash(g,to,seat,[],true))
          push(g,{k:'response',seat:to,from:seat,useSlashTo:seat,ignoreSlashDistance:true,name:'杀',prompt:'挑衅 · 出杀或交给对方一张牌',
            success:[{k:'cardFollowSlash',from:to,to:seat}],failure})
        else push(g,...failure)
        return true
      }
      case 'northSurrender':
        if(p.alive&&g.players[to].alive)chooseCard(g,to,'挑衅','交出一张牌',cardsOf(g,to),{k:'northGiveUp',seat,to},false)
        return true
      case 'northGiveUp':
        if(cardsOf(g,to).includes(t.card))moveToHand(g,seat,t.card)
        return true
      case 'startTurn':
        unmark(g,seat)
        return false
      case 'turnPreparation':
        if(!t.northEntered)unmark(g,seat)
        return !p.flags.northResolved&&p.flags.northProvokeCount>=4&&owns(g,seat,510,'志继')&&atPhase(g,t,{k:'northWake',seat})
      case 'northWake':
        announce(g,seat,'志继')
        p.flags.northResolved=true
        p.hp=Math.min(--p.maxHp,p.hp)
        if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null})
        else selectMany(g,seat,'志继',order(g,seat),g.players.length,{k:'northMarkCampaign',seat},{seats:true,prompt:'授予北伐标记'})
        return true
      case 'northMarkCampaign':
        for(const i of selected)(g.players[i].flags.northExpedition??=[]).push(seat)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    if(owns(g,seat,510,'挑衅'))add({id:'north-provocation',label:'蓄力',value:available(g,seat)+'/'+(g.players[seat].flags.shiCap??4),
      detail:'累计挑衅 '+(g.players[seat].flags.northProvokeCount??0)+' 人次。弃牌阶段每弃一张回复一点。'})
    for(const i of campaigners(g,seat))add({id:'north-campaign-'+i,label:'北伐',tone:'negative',detail:'只能指定自己和'+g.players[i].name+'，至其下回合开始。'})
  }
}

const suits=['黑桃','红桃','梅花','方块']
const freeSeats=(g:Game,seat:number)=>order(g,seat).filter(i=>!pile(g,i,'威').length)
const gan:FrontierRules={
  status(g,seat,privateView,add){
    if(!privateView||!g.players[seat].flags.northWeiUsed)return
    const held=order(g,seat).filter(i=>g.players[i].flags.northWei===seat&&pile(g,i,'威').length)
    if(held.length)add({id:'north-might',label:'奋威',value:held.length,
      detail:held.map(i=>g.players[i].name+' · '+label(g,pile(g,i,'威')[0])).join('、')})
  },
  options(g,seat,list){
    const p=g.players[seat]
    if(owns(g,seat,513,'奇袭')&&!spent(g,seat,'奇袭')&&p.hand.length&&targetsOf(g,seat).length)
      list.push(opt('skill:奇袭','奇袭 · 猜花色',{k:'northQixi',seat}))
    if(owns(g,seat,513,'奋威')&&!p.flags.northWeiUsed&&cardsOf(g,seat).length&&freeSeats(g,seat).length)
      list.push(opt('skill:奋威','奋威 · 布置威牌',{k:'northMight',seat}))
  },
  use(g,c,before){
    if(c.respondOnly||!['锦囊','延时'].includes(ruleFor(c.name)?.type))return
    for(const to of c.targets){
      const seat=g.players[to].flags.northWei
      if(seat!=null&&pile(g,to,'威').length&&owns(g,seat,513,'奋威'))before.push({k:'northShield',seat,to,playId:c.playId})
    }
  },
  afterDeath(g,seat){
    delete g.players[seat].flags.northWei
    g.players.forEach((p,i)=>{
      if(p.flags.northWei!==seat)return
      delete p.flags.northWei
      for(const id of [...pile(g,i,'威')])discard(g,id,'move')
    })
  },
  handle(g,t){
    const {seat,to,picked,selected,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'northQixi':
        chooseSeat(g,seat,'奇袭','令一人猜测手牌中最多的花色',targetsOf(g,seat),{k:'northQixiGuess',seat,guesses:[]})
        return true
      case 'northQixiGuess':
        if(!t.guesses.length){announce(g,seat,'奇袭',to);spend(g,seat,'奇袭')}
        ask(g,to,'奇袭 · 哪种花色最多？',suits.filter(s=>!t.guesses.includes(s)).map(s=>opt('suit:'+s,s,{...t,k:'northQixiCheck',suit:s})),{skill:'奇袭'})
        return true
      case 'northQixiCheck':{
        const counts=suits.map(s=>p.hand.filter(id=>effectiveSuit(g,seat,id)===s).length)
        const right=counts[suits.indexOf(t.suit)]===Math.max(...counts)
        const n=t.guesses.length+Number(!right)
        const next={k:'cardChooseFrom',from:seat,to,name:'奇袭',allowJudge:true,more:n}
        if(!right){
          ask(g,seat,'奇袭 · 已猜错 '+n+' 次，继续？',[
            opt('again','继续猜',{k:'northQixiGuess',seat,to,guesses:[...t.guesses,t.suit]}),opt('done','弃牌',next)],{skill:'奇袭'})
        }else{
          reveal(g,'show','奇袭',[...p.hand],{seat})
          if(n>0)push(g,next)
        }
        return true
      }
      case 'northMight':
        select(g,seat,'奋威',cardsOf(g,seat),1,Math.min(3,freeSeats(g,seat).length),{k:'northMightSeats',seat},'置为威')
        return true
      case 'northMightSeats':
        selectMany(g,seat,'奋威',freeSeats(g,seat),picked.length,{k:'northMightSet',seat,picked},{seats:true,min:picked.length,prompt:'按选牌顺序各指定一人'})
        return true
      case 'northMightSet':
        p.flags.northWeiUsed=true
        announce(g,seat,'奋威',undefined,picked.length)
        for(const [index,i] of selected.entries()){
          storeCards(g,i,'威',[picked[index]])
          g.players[i].flags.northWei=seat
        }
        draw(g,seat,picked.length)
        return true
      case 'northShield':
        if(!pile(g,to,'威').length||!p.alive||!g.players[to].alive)return true
        ask(g,seat,'奋威 · '+g.players[to].name+' 成为锦囊目标',[
          opt('take','令其获得威',{...t,k:'northUseWei',cancel:false}),opt('cancelTarget','弃威并取消目标',{...t,k:'northUseWei',cancel:true})],{skill:'奋威'})
        return true
      case 'northUseWei':{
        const card=pile(g,to,'威')[0]
        if(card==null)return true
        delete g.players[to].flags.northWei
        if(t.cancel){
          const blocked=g.turn.northWeiCancel??={}
          ;(blocked[playId]??=[]).push(to)
          discard(g,card,'move')
        }else moveToHand(g,to,card)
        return true
      }
      case 'cardInstallDelayed':
      case 'cardCounter':
        if(!g.turn.northWeiCancel?.[playId]?.includes(to))return false
        push(g,{k:'useTargetResult',playId,targetKey:t.targetKey,to,result:'prevented',label:'奋威'},...(t.no??[]))
        return true
      case 'useFinish':
        if(g.turn.northWeiCancel)delete g.turn.northWeiCancel[playId]
        return false
    }
    return false
  }
}
export const marches=[liu,jiang,gan]
