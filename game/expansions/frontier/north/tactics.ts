import { playable } from '../../../cards'
import { ruleFor,toggleChain } from '../../../military'
import { ask,discard,draw,effectiveSuit,label,moveToHand,opt,order,push,random,skill } from '../../../shared'
import { cardsOf,chooseCard,chooseSeat,targetsOf } from '../../choices'
import { setFameFace } from '../../limit-fame-support'
import { jileiLocked } from '../../mobile-council'
import { addArmor } from '../armor'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,atPhase,select,spend,spent } from './tools'

const pang:FrontierRules={
  options(g,seat,list){
    if(!owns(g,seat,508,'连环'))return
    for(const id of g.players[seat].hand){
      if(effectiveSuit(g,seat,id)!=='梅花'||jileiLocked(g,seat,id)||g.cards[id].name==='铁索连环')continue
      if(!spent(g,seat,'连环')&&playable(g,seat,'铁索连环',[id]))
        list.push(opt('lianhuan:'+id,'连环 · '+label(g,id)+' 作铁索连环',{k:'cardSelect',name:'铁索连环',conversion:'连环',from:seat,costs:[id],chosen:[]}))
      list.push(opt('recast:'+id,'连环 · 重铸 '+label(g,id),{k:'militaryRecast',skill:'连环',seat,card:id}))
    }
  },
  targetBonus(g,from,name){
    return name==='铁索连环'&&g.players[from].flags.northChain&&owns(g,from,508,'连环')?g.players.length:0
  },
  response(g,t,list){
    const {seat}=t
    if(t.name==='桃'&&t.dyingSeat===seat&&!g.players[seat].flags.nirvanaUsed&&owns(g,seat,508,'涅槃'))
      list.push(opt('skill:涅槃','涅槃 · 复原并升级连环',{k:'northRebirth',seat}))
  },
  use(g,c,before){
    if(c.name!=='铁索连环'||!owns(g,c.from,508,'连环'))return
    if(c.conversion==='连环')spend(g,c.from,'连环')
    const targets=c.targets.filter(i=>!g.players[i].flags.chained)
    const upgraded=g.players[c.from].flags.northChain
    if(targets.length||!upgraded)before.push({k:upgraded?'northChainDiscard':'northChainAsk',seat:c.from,targets})
  },
  handle(g,t){
    const {seat}=t,p=g.players[seat]
    switch(t.k){
      case 'northChainAsk':
        ask(g,seat,'连环 · 失去一点体力，随机弃掉未横置目标各一张手牌？',[
          opt('invoke','发动连环',{k:'loseHp',from:null,to:seat,n:1},{...t,k:'northChainDiscard'}),opt('pass','放弃')],{skill:'连环'})
        return true
      case 'northChainDiscard':
        for(const i of t.targets){
          const cards=g.players[i].hand
          if(g.players[i].alive&&cards.length){
            announce(g,seat,'连环',i)
            discard(g,cards[Math.floor(random(g)*cards.length)])
          }
        }
        return true
      case 'northRebirth':
        if(p.flags.nirvanaUsed||p.hp>0)return true
        p.flags.nirvanaUsed=true
        announce(g,seat,'涅槃')
        push(g,{k:'discard',cards:[...p.hand,...p.equip,...p.judge]},{k:'draw',seat,n:2},{k:'northRevive',seat})
        return true
      case 'northRevive':
        push(g,{k:'heal',from:seat,to:seat,n:Math.max(0,2-p.hp)},{k:'northUpgrade',seat})
        return true
      case 'northUpgrade':
        setFameFace(g,seat,false)
        if(p.flags.chained)toggleChain(g,seat)
        p.flags.northChain=true
        return true
    }
    return false
  },
  status(g,seat,_private,add){
    if(g.players[seat].flags.northChain)add({id:'north-chain',label:'连环·二级',tone:'positive',detail:'使用铁索不受目标数限制，未横置目标随机弃一张手牌。'})
  }
}

const marked=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].flags.northGlare?.source===seat)
const fa:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,511,'眩惑')&&!spent(g,seat,'眩惑')&&cardsOf(g,seat).length&&targetsOf(g,seat).some(i=>!g.players[i].flags.northGlare))
      list.push(opt('skill:眩惑','眩惑 · 赠牌并标记',{k:'northGlare',seat}))
  },
  loss(g,seat,id,zone){
    const mark=g.players[seat].flags.northGlare
    if(mark&&zone!=='judge')(g.turn.northGlareLoss??={})[id]=seat
  },
  gain(g,seat,ids){
    if(g.turn.northGlareLoss)for(const id of ids){
      const from=g.turn.northGlareLoss[id],mark=g.players[from]?.flags.northGlare
      if(mark?.source===seat)mark.received++
      delete g.turn.northGlareLoss[id]
    }
    const mark=g.players[seat].flags.northGlare
    if(mark&&mark.taken<5&&g.phase!=='摸牌阶段'&&owns(g,mark.source,511,'眩惑'))
      push(g,{k:'northGlareTake',seat:mark.source,to:seat})
  },
  inDiscard(g,_seat,id){if(g.turn.northGlareLoss)delete g.turn.northGlareLoss[id]},
  death(g,seat){for(const i of marked(g,seat))delete g.players[i].flags.northGlare},
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat],q=g.players[to]
    switch(t.k){
      case 'northGlare':
        chooseCard(g,seat,'眩惑','交给另一人一张牌',cardsOf(g,seat),{k:'northGlareWho',seat})
        return true
      case 'northGlareWho':
        chooseSeat(g,seat,'眩惑','选择没有眩的人',targetsOf(g,seat).filter(i=>!g.players[i].flags.northGlare),{k:'northGlareGift',seat,card})
        return true
      case 'northGlareGift':
        spend(g,seat,'眩惑')
        announce(g,seat,'眩惑',to)
        moveToHand(g,to,card)
        q.flags.northGlare={source:seat,received:0,taken:0}
        return true
      case 'northGlareTake':{
        const mark=q.flags.northGlare
        if(!q.alive||mark?.source!==seat||mark.taken>=5||!q.hand.length||!owns(g,seat,511,'眩惑'))return true
        mark.taken++
        announce(g,seat,'眩惑',to)
        moveToHand(g,seat,q.hand[Math.floor(random(g)*q.hand.length)])
        return true
      }
      case 'turnPreparation':
        return owns(g,seat,511,'恩怨')&&marked(g,seat).length>0&&atPhase(g,t,{k:'northGlareResolve',seat})
      case 'northGlareResolve':
        push(g,...marked(g,seat).map(to=>({k:'northGlarePay',seat,to})))
        return true
      case 'northGlarePay':{
        const mark=q.flags.northGlare
        if(!q.alive||mark?.source!==seat||!owns(g,seat,511,'恩怨'))return true
        announce(g,seat,'恩怨',to)
        if(mark.received>=3){
          delete q.flags.northGlare
          const all=cardsOf(g,seat)
          if(all.length<=3)push(g,{k:'moveHand',to,cards:all})
          else select(g,seat,'恩怨',all,3,3,{k:'northReturn',to},'归还',false)
        }else push(g,{k:'loseHp',from:null,to,n:1},{k:'heal',from:seat,to:seat,n:1},{k:'northGlareClear',to})
        return true
      }
      case 'northReturn':push(g,{k:'moveHand',to,cards:t.picked});return true
      case 'northGlareClear':delete q.flags.northGlare;return true
    }
    return false
  },
  status(g,seat,_private,add){
    const mark=g.players[seat].flags.northGlare
    if(mark)add({id:'north-glare',label:'眩',sourceSeat:mark.source,value:mark.received,tone:'negative',detail:'下个准备阶段结算恩怨。标记期间已被眩惑取走 '+mark.taken+' 张，最多五张。'})
  }
}

function relentless(g:Game,seat:number){
  const p=g.players[seat]
  return !!p&&(g.turn.northPlayed?.[seat]??0)<p.maxHp-p.hp&&owns(g,seat,514,'诈降')
}
const huang:FrontierRules={
  handle(g,t){
    const {seat,to,card}=t
    switch(t.k){
      case 'playPhase':
        return owns(g,seat,514,'苦肉')&&cardsOf(g,seat).length>0&&atPhase(g,t,{k:'northKurou',seat})
      case 'northKurou':
        chooseCard(g,seat,'苦肉','给出一张牌',cardsOf(g,seat),{k:'northKurouTo',seat})
        return true
      case 'northKurouTo':
        chooseSeat(g,seat,'苦肉','给谁？',targetsOf(g,seat),{k:'northLose',seat,card})
        return true
      case 'northLose':
        announce(g,seat,'苦肉',to)
        push(g,{k:'moveHand',to,card},{k:'loseHp',from:null,to:seat,n:['桃','酒'].includes(g.cards[card].name)?2:1})
        return true
    }
    return false
  },
  event(g,e){
    if(e.type==='status'&&e.label==='失去体力'&&e.to!=null&&owns(g,e.to,514,'苦肉')){
      announce(g,e.to,'苦肉')
      addArmor(g,e.to,2*(e.amount??1))
    }
  },
  use(g,c){
    const seat=c.from
    if(c.respondOnly||!owns(g,seat,514,'诈降'))return
    const free=relentless(g,seat)
    const used=g.turn.northPlayed??={}
    used[seat]=(used[seat]??0)+1
    ;(g.turn.northFreeStrike??={})[seat]=free
    if(free){
      announce(g,seat,'诈降')
      if(c.playId!=null)(g.turn.unanswerable??=[]).push(c.playId)
    }
  },
  freeUse:relentless,
  freeRange:relentless,
  freeSlash(g,seat){return !!g.turn.northFreeStrike?.[seat]},
  drawBonus(g,seat){const p=g.players[seat];return owns(g,seat,514,'诈降')?Math.max(0,p.maxHp-p.hp):0}
}

const zhang:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,553,'怃戎')&&!spent(g,seat,'怃戎')&&targetsOf(g,seat).length)
      list.push(opt('skill:怃戎','怃戎 · 谋弈',{k:'northWurong',seat}))
  },
  handle(g,t){
    const {seat,to}=t
    switch(t.k){
      case 'northWurong':chooseSeat(g,seat,'怃戎','选择对手',targetsOf(g,seat),{k:'northSuppress',seat});return true
      case 'northSuppress':
        ask(g,seat,'怃戎 · 你的选择仅自己可见',[
          opt('suppress','镇压',{k:'northSubmit',seat,to,suppress:true}),
          opt('appease','安抚',{k:'northSubmit',seat,to,suppress:false}),opt('cancel','取消')],{skill:'怃戎'})
        g.decision!.privateToActor=true
        return true
      case 'northSubmit':
        spend(g,seat,'怃戎');announce(g,seat,'怃戎',to)
        ask(g,to,'怃戎 · 是否抵抗？',[
          opt('fight','反抗',{...t,k:'northContestChoice',fight:true}),
          opt('obey','归顺',{...t,k:'northContestChoice',fight:false})],{skill:'怃戎'})
        g.decision!.privateToActor=true
        return true
      case 'northContestChoice':
        if(t.fight)push(g,{k:'damage',from:t.suppress?seat:to,to:t.suppress?to:seat,n:1,name:'怃戎'},{k:'draw',seat,n:1})
        else if(t.suppress)push(g,{k:'cardChooseFrom',from:seat,to,name:'怃戎',take:true},{k:'northPayTwo',seat,to})
        else if(cardsOf(g,to).length<2)g.players[to].flags.northSkipDraw=true
        else push(g,{k:'northPayTwo',seat:to,to:seat})
        return true
      case 'northPayTwo':{
        const all=cardsOf(g,seat)
        if(all.length<=2)push(g,{k:'moveHand',to,cards:all})
        else select(g,seat,'怃戎',all,2,2,{k:'northReturn',to},'交给',false)
        return true
      }
      case 'drawPhase':
        if(g.players[seat].flags.northSkipDraw){
          delete g.players[seat].flags.northSkipDraw
          g.turn.skipDraw=true
        }
        return false
    }
    return false
  },
  status(g,seat,_private,add){
    if(g.players[seat].flags.northSkipDraw)add({id:'north-skip-draw',label:'怃戎',tone:'negative',detail:'跳过下一个摸牌阶段。'})
  }
}

const delayed=(g:Game)=>order(g,g.active).flatMap(to=>g.players[to].judge.flatMap(id=>
  (g.players[to].flags.delayedAs?.[id]??g.cards[id].name)==='乐不思蜀'?[{id,to}]:[]))
function guose(g:Game,seat:number){
  g.turn.northGuose=(g.turn.northGuose??0)+1
  announce(g,seat,'国色')
}
const qiao:FrontierRules={
  options(g,seat,list){
    if(!owns(g,seat,556,'国色')||(g.turn.northGuose??0)>=4)return
    for(const id of cardsOf(g,seat))if(effectiveSuit(g,seat,id)==='方块'&&playable(g,seat,'乐不思蜀',[id]))
      list.push(opt('guose:'+id,'国色 · '+label(g,id)+' 作乐不思蜀',{k:'cardSelect',name:'乐不思蜀',conversion:'国色',from:seat,costs:[id],chosen:[]}))
    if(delayed(g).length)list.push(opt('skill:国色','国色 · 弃置乐不思蜀',{k:'northRemoveJoy',seat}))
  },
  use(g,c,_before,after){
    if(c.conversion==='国色'&&owns(g,c.from,556,'国色')){
      guose(g,c.from)
      after.push({k:'draw',seat:c.from,n:1})
    }
  },
  handle(g,t){
    const {seat,to}=t
    switch(t.k){
      case 'playPhase':delete g.turn.northGuose;return false
      case 'northRemoveJoy':
        ask(g,seat,'国色 · 弃掉哪张乐不思蜀？',[
          ...delayed(g).map(({id,to})=>opt('target:'+to,g.players[to].name+' · '+label(g,id),{k:'northRemoveDelayed',seat,to,id})),
          opt('cancel','取消')],{skill:'国色'})
        return true
      case 'northRemoveDelayed':
        guose(g,seat);discard(g,t.id);draw(g,seat,1)
        return true
      case 'cardRedirectCommit':
        if(owns(g,to,556,'流离')&&!g.turn.northLiuli&&effectiveSuit(g,to,t.cost)==='红桃')
          push(g,{k:'northLiuli',seat:to,exclude:t.from})
        return false
      case 'northLiuli':
        if(g.players[seat].alive)chooseSeat(g,seat,'流离','谁将在下回合额外出牌？',targetsOf(g,seat).filter(i=>i!==t.exclude),{k:'northLiuliGift',seat})
        return true
      case 'northLiuliGift':
        for(const p of g.players)delete p.flags.northLiuli
        g.players[to].flags.northLiuli=seat
        g.turn.northLiuli=true
        announce(g,seat,'流离',to)
        return true
      case 'turnPreparation':
        if(g.players[seat].flags.northLiuli!=null){
          delete g.players[seat].flags.northLiuli
          push(g,{k:'playPhase',seat},{k:'northRestorePrep',seat},t)
          return true
        }
        return false
      case 'northRestorePrep':
        g.phase='准备阶段'
        g.turn.slashes=0
        return true
    }
    return false
  },
  status(g,seat,_private,add){
    const sourceSeat=g.players[seat].flags.northLiuli
    if(sourceSeat!=null)add({id:'north-liuli',sourceSeat,label:'流离',tone:'positive',detail:'回合开始时额外执行一个出牌阶段。'})
  }
}

const zhu:FrontierRules={
  handle(g,t){
    const {seat}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':case 'playPhase':case 'discardPhase':{
        if(t.northFenTrusted||!owns(g,seat,564,'奋励'))return false
        if((t.k==='drawPhase'&&g.turn.skipDraw)||(t.k==='playPhase'&&g.turn.skipPlay)){
          g.turn.northSkipped=(g.turn.northSkipped??0)+1
          return false
        }
        const value=(i:number)=>t.k==='drawPhase'?g.players[i].hand.length:t.k==='playPhase'?g.players[i].hp:g.players[i].equip.length
        if((t.k==='discardPhase'&&!p.equip.length)||order(g,seat).some(i=>value(i)>value(seat)))return false
        const label=t.k==='drawPhase'?'摸牌':t.k==='playPhase'?'出牌':'弃牌'
        ask(g,seat,'奋励 · 跳过'+label+'阶段？',[
          opt('invoke','跳过'+label,{k:'northSkip',seat}),opt('pass','正常'+label,{...t,northFenTrusted:true})],{skill:'奋励'})
        return true
      }
      case 'northSkip':
        announce(g,seat,'奋励')
        g.turn.northSkipped=(g.turn.northSkipped??0)+1
        return true
      case 'nextTurn':
        return !!g.turn.northSkipped&&owns(g,seat,564,'平寇')&&atPhase(g,t,{k:'northPingkou',seat,chosen:[]})
      case 'northPingkou':{
        const chosen:number[]=t.chosen
        const targets=targetsOf(g,seat).filter(i=>!chosen.includes(i))
        const opts=chosen.length>=g.turn.northSkipped?[]:targets.map(i=>opt('target:'+i,g.players[i].name,{...t,chosen:[...chosen,i]}))
        if(chosen.length)opts.push(opt('done','按座次造成伤害',{k:'northRaid',seat,chosen}))
        opts.push(opt('pass','取消平寇'))
        ask(g,seat,'平寇 · 至多选择 '+g.turn.northSkipped+' 人',opts,{skill:'平寇',selectedSeats:chosen})
        return true
      }
      case 'northRaid':
        announce(g,seat,'平寇')
        push(g,...targetsOf(g,seat).filter(to=>t.chosen.includes(to)).map(to=>({k:'damage',from:seat,to,n:1,name:'平寇'})),{k:'northLoot',seat})
        return true
      case 'northLoot':{
        const pool=g.pile.filter(id=>!['基本','锦囊','延时'].includes(ruleFor(g.cards[id].name).type))
        if(pool.length&&p.alive)moveToHand(g,seat,pool[Math.floor(random(g)*pool.length)])
        return true
      }
    }
    return false
  }
}
export const tactics=[pang,fa,huang,zhang,qiao,zhu]
