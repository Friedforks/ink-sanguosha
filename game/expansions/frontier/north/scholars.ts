import { ask,discard,draw,moveToHand,opt,order,push,red,shuffled,swapSeats } from '../../../shared'
import { reveal } from '../../../reveals'
import { ruleFor } from '../../../military'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { selectMany,slash } from '../west/core'
import { mercyCards,storeMercy,takeMercy } from '../east/mercy'
import { announce,atPhase,inPlay,select,spend,spent } from './tools'

const team=(g:Game)=>g.mode==='team2v2'||g.mode==='team3v3'
const animals=['虎','鹤','熊','猿','鹿']
const effects=['单目标牌伤害增加一点','摸三张牌','每回合抵消一点伤害','获得他人一张装备','回复一点，清除并免疫延时锦囊']
const lesson=(g:Game,seat:number)=>g.players[seat].flags.northLesson as {seat:number,queue:string[]}|undefined
const spirit=(g:Game,seat:number)=>lesson(g,seat)?.queue?.[0]
const teachable=(g:Game,seat:number)=>order(g,seat).filter(i=>!lesson(g,i))
const drops=(g:Game):number[]=>[...new Set<number>(g.turn.northMedicDrops??[])].filter(i=>g.discard.includes(i))
const medic:FrontierRules={
  options(g,seat,options){
    if(owns(g,seat,568,'五灵')&&(g.turn.northLessons??0)<2&&teachable(g,seat).length)
      options.push(opt('skill:五灵','五灵 · 传授五禽戏',{k:'northTeach',seat}))
    if(owns(g,seat,568,'游医')&&mercyCards(g).length&&!spent(g,seat,'游医'))
      options.push(opt('skill:游医','游医 · 清空仁区，所有人回复一点',{k:'northCure',seat}))
  },
  use(g,c,_,after){
    if(c.respondOnly||c.playId==null||c.targets.length!==1||spirit(g,c.from)!=='虎')return
    ;(g.turn.northTiger??={})[c.playId]={from:c.from,to:c.targets[0]}
    after.push({k:'northTigerEnd',playId:c.playId})
  },
  prohibit(g,_from,to,name){return spirit(g,to)==='鹿'&&ruleFor(name)?.type==='延时'},
  discarded(g,seat,id){
    if(seat!=null&&g.active===seat&&g.phase==='弃牌阶段'&&owns(g,seat,568,'游医'))(g.turn.northMedicDrops??=[]).push(id)
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northLessons
        return false
      case 'turnPreparation':
        if(!lesson(g,seat)||t.northLessonAdvanced)return false
        lesson(g,seat)!.queue.shift()
        if(!lesson(g,seat)!.queue.length){delete p.flags.northLesson;return false}
        push(g,{k:'northSpirit',seat},{...t,northLessonAdvanced:true})
        return true
      case 'northTeach':
        chooseSeat(g,seat,'五灵','选择传授对象',teachable(g,seat),{k:'northLessonOrder',seat,queue:[]})
        return true
      case 'northLessonOrder':{
        const queue:string[]=t.queue
        if(queue.length===5){
          if(!teachable(g,seat).includes(to))return true
          g.turn.northLessons=(g.turn.northLessons??0)+1
          announce(g,seat,'五灵',to)
          g.players[to].flags.northLesson={seat,queue}
          push(g,{k:'northSpirit',seat:to})
          return true
        }
        ask(g,seat,'五灵 · 依次选择五禽顺序 '+queue.join(' → '),[
          ...animals.flatMap((a,i)=>queue.includes(a)?[]:[opt('spirit:'+a,a+' · '+effects[i],{...t,queue:[...queue,a]})]),
          opt('cancel','取消')],{skill:'五灵',selectedSeats:[to]})
        return true
      }
      case 'northSpirit':
        switch(spirit(g,seat)){
          case '鹤':draw(g,seat,3);break
          case '猿':chooseSeat(g,seat,'五灵','获得一张装备',targetsOf(g,seat).filter(i=>g.players[i].equip.length>0),
            {k:'northApe',seat},false);break
          case '鹿':
            for(const id of [...p.judge]){delete p.flags.delayedAs?.[id];discard(g,id,'move')}
            push(g,{k:'heal',from:seat,to:seat,n:1})
            break
        }
        return true
      case 'northApe':
        chooseCard(g,seat,'五灵','取走装备',g.players[to].equip,{k:'northApeTake',seat,to},false)
        return true
      case 'northApeTake':
        if(g.players[to].equip.includes(card))moveToHand(g,seat,card)
        return true
      case 'damage':{
        if(t.northSpiritChecked)return false
        const tiger=g.turn.northTiger?.[t.playId]
        if(!tiger&&spirit(g,to)!=='熊')return false
        if(tiger&&tiger.from===t.from&&tiger.to===to&&!t.chain){
          t.n++
          announce(g,t.from,'五灵 · 虎',to)
        }
        if(spirit(g,to)==='熊'&&!g.turn.northBear?.[to]&&t.n>0){
          ;(g.turn.northBear??={})[to]=true
          t.n--
          announce(g,to,'五灵 · 熊')
        }
        t.northSpiritChecked=true
        if(t.n<=0){
          if(t.playId!=null)push(g,{k:'useTargetResult',playId:t.playId,targetKey:t.targetKey,to,result:'prevented',label:'五灵 · 熊'})
          return true
        }
        return false
      }
      case 'northTigerEnd':if(g.turn.northTiger)delete g.turn.northTiger[t.playId];return true
      case 'discardPhase':delete g.turn.northMedicDrops;return false
      case 'packAfterDiscard':
        if(!owns(g,seat,568,'游医')||!drops(g).length||t.northMedicine)return false
        push(g,{...t,northMedicine:true})
        offer(g,seat,'游医',[{k:'northHerbs',seat}])
        return true
      case 'northHerbs':storeMercy(g,drops(g));return true
      case 'northCure':
        if(!mercyCards(g).length)return true
        announce(g,seat,'游医')
        spend(g,seat,'游医')
        takeMercy(g,[...mercyCards(g)])
        push(g,...order(g,seat).map(to=>({k:'heal',to,from:seat,n:1})))
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const state=lesson(g,seat)
    if(state)add({id:'north-spirit',label:'五灵',value:state.queue[0],sourceSeat:state.seat,
      detail:effects[animals.indexOf(state.queue[0])]+'。准备阶段切换，顺序为 '+state.queue.join(' → ')+'。'})
  }
}
const fields=(g:Game,seat:number)=>[...g.players[seat].equip,...g.players[seat].judge]
const province=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>fields(g,i).length&&fields(g,i).length<=cardsOf(g,seat).length)
const rearrange=(g:Game)=>order(g,0).filter(i=>team(g)||g.players[i].role!=='主公')
const su:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,581,'定州')&&!spent(g,seat,'定州')&&province(g,seat).length)
      list.push(opt('skill:定州','定州 · 换取场上牌',{k:'northProvince',seat}))
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active))if(owns(g,seat,581,'榻谟'))push(g,{k:'northCouncilSeats',seat})
        return false
      case 'northCouncilSeats':{
        const seats=rearrange(g)
        if(seats.length<2)return true
        selectMany(g,seat,'榻谟',seats,seats.length,{k:'northCouncilSet',seat,seats},
          {seats:true,min:seats.length,prompt:'按原座次从小到大，依次选择入座者'})
        return true
      }
      case 'northCouncilSet':{
        const positions:number[]=g.tableOrder?[...g.tableOrder]:g.players.map((_,i)=>i)
        const replaceable=positions.map((i,n)=>t.seats.includes(i)?n:-1).filter(i=>i>=0)
        for(const [j,pos] of replaceable.entries())swapSeats(g,(g.tableOrder??positions)[pos],t.selected[j])
        announce(g,seat,'榻谟')
        return true
      }
      case 'northProvince':
        chooseSeat(g,seat,'定州','选择可以等量交换的角色',province(g,seat),{k:'northProvinceCost',seat})
        return true
      case 'northProvinceCost':{
        const n=fields(g,to).length
        select(g,seat,'定州',cardsOf(g,seat),n,n,{k:'northProvinceSwap',seat,to},'交给'+g.players[to].name)
        return true
      }
      case 'northProvinceSwap':{
        const cards=fields(g,to)
        if(t.picked.length!==cards.length||!cards.length)return true
        spend(g,seat,'定州');announce(g,seat,'定州',to,cards.length)
        for(const id of t.picked)moveToHand(g,to,id)
        for(const id of cards){
          delete g.players[to].flags.delayedAs?.[id]
          moveToHand(g,seat,id)
        }
        return true
      }
      case 'nextTurn':
        return owns(g,seat,581,'智盟')&&atPhase(g,t,{k:'northRandomPact',seat})
      case 'northRandomPact':
        chooseSeat(g,seat,'智盟','合并再随机平分手牌',targetsOf(g,seat).filter(i=>!team(g)||g.players[i].hand.length<=p.hand.length+1),{k:'northDivide',seat})
        return true
      case 'northDivide':{
        const cards=shuffled(g,[...p.hand,...g.players[to].hand])
        announce(g,seat,'智盟',to)
        const mine=cards.slice(0,Math.ceil(cards.length/2))
        for(const id of cards){
          const dest=mine.includes(id)?seat:to
          if(!g.players[dest].hand.includes(id))moveToHand(g,dest,id)
        }
        return true
      }
    }
    return false
  }
}
const choosers=(g:Game,seat:number)=>order(g,seat).filter(i=>g.players[i].hand.length)
const laimin:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,591,'乱群')&&!spent(g,seat,'乱群')&&g.players[seat].hand.length)
      list.push(opt('skill:乱群','乱群 · 各亮一张牌',{k:'northCommotion',seat}))
  },
  beforeHp(g,t,n){
    const p=g.players[t.to]
    if(!owns(g,t.to,591,'来寿')||p.maxHp>=9||n<p.hp+(p.flags.frontierArmor??0))return n
    p.maxHp+=n
    announce(g,t.to,'来寿',t.to,n)
    return 0
  },
  prohibit(g,from,to,name){
    const victim=g.players[from].flags.northChaos
    return victim!=null&&slash(name)&&inPlay(g,from)&&!g.turn.northChaosFirst&&victim!==to
  },
  use(g,c){
    if(c.respondOnly||!inPlay(g,c.from)||!slash(c.name))return
    if(g.players[c.from].flags.northChaos!=null)g.turn.northChaosFirst=true
  },
  death(g,seat){for(const p of g.players)if(p.flags.northChaos===seat)delete p.flags.northChaos},
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        if(!owns(g,seat,591,'来寿')||p.maxHp<9)return false
        announce(g,seat,'来寿')
        // This intercepts turnPreparation before the ordinary phase stack has been made.
        // Bury the actor and resolve any inheritance before handing control to the next seat.
        push(g,{k:'forestDeath',to:seat,from:null,direct:true},{k:'nextTurn',seat})
        return true
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northChaosFirst
        return false
      case 'nextTurn':delete p.flags.northChaos;return false
      case 'cardSlashDefend':
        if(g.players[from]?.flags.northChaos===to)t.unavoidable=true
        return false
      case 'northCommotion':
        spend(g,seat,'乱群');announce(g,seat,'乱群')
        push(g,{k:'northCommotionPick',seat,queue:choosers(g,seat),choices:[]})
        return true
      case 'northCommotionPick':{
        const choices:{seat:number,card:number}[]=t.choices
        if(card!=null)choices.push({seat:t.actor,card})
        if(t.queue.length){
          const [actor,...queue]=t.queue
          chooseCard(g,actor,'乱群','暗选一张，所有人选定后共同展示',g.players[actor].hand,{k:'northCommotionPick',seat,actor,queue,choices},false)
          if(g.decision)g.decision.privateToActor=true
          return true
        }
        const mine=choices.find(i=>i.seat===seat)
        if(!mine)return true
        const color=red(g,mine.card,seat),available:number[]=[]
        reveal(g,'show','乱群',choices.map(i=>i.card),{seat,captions:choices.map(i=>g.players[i.seat].name)})
        for(const i of choices)if(i.seat!==seat){
          if(red(g,i.card,i.seat)===color)available.push(i.card)
          else g.players[i.seat].flags.northChaos=seat
        }
        if(available.length)select(g,seat,'乱群',available,1,team(g)?2:4,{k:'northCommotionTake',seat},'取得同色牌')
        return true
      }
      case 'northCommotionTake':
        for(const id of t.picked)moveToHand(g,seat,id)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const sourceSeat=g.players[seat].flags.northChaos
    if(sourceSeat!=null)add({id:'north-chaos',label:'乱群',sourceSeat,tone:'negative',
      detail:'本人的出牌阶段首张杀只能指定来敏，来敏不能响应你的杀。回合结束后清除。'})
  }
}
export const scholars=[medic,su,laimin]
