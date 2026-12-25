import { ask,discard,draw,label,moveToHand,opt,order,push,random,skill } from '../../../shared'
import { canSlash,distance,playable } from '../../../cards'
import { cardsOf,chooseSeat,targetsOf } from '../../choices'
import { jileiLocked } from '../../mobile-council'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { slash } from '../west/core'
import { addArmor } from '../armor'
import { announce,atPhase,inPlay } from './tools'
import { randomOne } from './envoys'

const focused=(g:Game,seat:number)=>inPlay(g,seat)&&g.turn.northFocused?.seat===seat?g.turn.northFocused:undefined
const protectedThisTurn=(g:Game,seat:number,to:number)=>!!g.turn.northYijue?.[seat]?.includes(to)
const over=(g:Game,seat:number)=>g.turn.slashes>=1+(g.turn.moreSlashes??0)&&!skill(g,seat,'咆哮')&&
  !g.players[seat].equip.some(id=>g.cards[id].name==='诸葛连弩')
const guan:FrontierRules={
  options(g,seat,list){
    if(!owns(g,seat,572,'武圣'))return
    for(const id of g.players[seat].hand)if(g.cards[id].name!=='杀'&&playable(g,seat,'杀',[id]))
      list.push(opt('wusheng:'+id,'武圣 · '+label(g,id)+'作杀',{k:'cardSelect',from:seat,costs:[id],chosen:[],name:'杀',conversion:'武圣'}))
  },
  response(g,t,list){
    const {seat}=t
    if(t.handLocked||t.name!=='杀'||!owns(g,seat,572,'武圣'))return
    for(const id of g.players[seat].hand){
      if(g.cards[id].name==='杀'||jileiLocked(g,seat,id)||t.useSlashTo!=null&&!canSlash(g,seat,t.useSlashTo,[id],!!t.ignoreSlashDistance))continue
      list.push(opt('wusheng:'+id,'武圣 · '+label(g,id)+'作杀',{k:'payResponse',req:t,ids:[id],skill:'武圣'}))
    }
  },
  freeUse(g,seat,name){
    const m=focused(g,seat)
    return slash(name)&&m?.count<3&&g.players[m.to].alive&&!protectedThisTurn(g,seat,m.to)
  },
  freeRange(g,seat,to,name){return slash(name)&&focused(g,seat)?.to===to},
  prohibit(g,seat,to,name){
    const m=focused(g,seat)
    return protectedThisTurn(g,seat,to)||!!m&&slash(name)&&(m.to===to?m.count>=3:m.count<3&&over(g,seat))
  },
  changeTargets(g,t,current){
    if(!g.turn.northYijue?.[t.from])return false
    const legal=current.filter(to=>!protectedThisTurn(g,t.from,to))
    if(legal.length===current.length)return false
    push(g,{...t,frontierTargets:legal})
    return true
  },
  use(g,c,before){
    const m=focused(g,c.from)
    if(!m||c.respondOnly||!slash(c.name)||!c.targets.includes(m.to))return
    m.count++
    before.push({k:'skillEvent',seat:c.from,name:'武圣',to:m.to},{k:'draw',seat:c.from,n:['identity','standard','military8'].includes(g.mode??'identity')?2:1})
  },
  beforeHp(g,t,n){
    const {from,to}=t,p=g.players[to]
    if(from==null||from!==g.active||from===to||p.hp+(p.flags.frontierArmor??0)>n||
      g.players[from].flags.northSpared?.includes(to)||!owns(g,from,572,'义绝'))return n
    ;(g.players[from].flags.northSpared??=[]).push(to)
    const protectedSeats=g.turn.northYijue??={}
    ;(protectedSeats[from]??=[]).push(to)
    announce(g,from,'义绝',to)
    return 0
  },
  handle(g,t){
    const {seat,to}=t
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northFocused
        return owns(g,seat,572,'武圣')&&atPhase(g,t,{k:'northWusheng',seat})
      case 'northWusheng':
        chooseSeat(g,seat,'武圣','指定一名非主公角色',targetsOf(g,seat).filter(i=>g.players[i].role!=='主公'),{k:'northFocusEnemy',seat})
        return true
      case 'northFocusEnemy':
        g.turn.northFocused={seat,to,count:0}
        announce(g,seat,'武圣',to)
        return true
    }
    return false
  },
  status(g,seat,_,add){
    const m=g.turn.northFocused
    if(m?.to===seat&&inPlay(g,m.seat))add({id:'north-wusheng',label:'武圣',tone:'negative',value:m.count+'/3',sourceSeat:m.seat,detail:'本阶段被武圣指定，至多成为三次杀的目标。'})
    if(protectedThisTurn(g,g.active,seat))add({id:'north-yijue',label:'义绝',sourceSeat:g.active,detail:'本回合不再成为该角色用牌的目标。'})
  }
}

const animals=['豹','鹰','熊','兔']
const protectedAnimal=(g:Game,seat:number)=>g.players[seat].flags.frontierArmor>0&&owns(g,seat,579,'御象')
const king:FrontierRules={
  distance(g,from,to){return Number(protectedAnimal(g,to))-Number(protectedAnimal(g,from))},
  options(g,seat,list){
    if(!g.players[seat].flags.northScale&&owns(g,seat,579,'咒鳞')&&skill(g,seat,'兽法'))
      list.push(opt('skill:咒鳞','咒鳞 · 获得护甲，选择兽法',{k:'northScale',seat}))
  },
  handle(g,t){
    const {seat,from,to}=t,p=g.players[seat]
    switch(t.k){
      case 'startTurn':
      case 'turnPreparation':
        delete p.flags.northAnimal
        return false
      case 'northScale':
        ask(g,seat,'咒鳞 · 选择兽法，至下个回合开始',[
          ...['豹 · 无来源伤害','鹰 · 获得随机一张牌','熊 · 弃置随机装备','兔 · 摸一张牌'].map((text,i)=>opt('beast:'+i,text,{k:'northChooseAnimal',seat,animal:i})),
          opt('pass','放弃')],{skill:'咒鳞'})
        return true
      case 'northChooseAnimal':
        p.flags.northScale=true
        p.flags.northAnimal=t.animal
        announce(g,seat,'咒鳞')
        addArmor(g,seat,2)
        return true
      case 'afterDamage':{
        const triggers=[]
        if(from!=null&&!g.turn.northBeastOnce?.[from]&&owns(g,from,579,'兽法')){
          ;(g.turn.northBeastOnce??={})[from]=true
          triggers.push({k:'northBeast',seat:from,near:true})
        }
        if((g.turn.northBeastCounts?.[to]??0)<5&&owns(g,to,579,'兽法')){
          const counts=g.turn.northBeastCounts??={}
          counts[to]=(counts[to]??0)+1
          triggers.push({k:'northBeast',seat:to,near:false})
        }
        if(triggers.length)push(g,...triggers)
        return false
      }
      case 'northBeast':
        if(p.alive)chooseSeat(g,seat,'兽法',t.near?'选择距离二以内的一人':'选择距离大于二的一人',
          order(g,seat).filter(i=>(distance(g,seat,i)<=2)===t.near),{k:'northAnimalEffect',seat})
        return true
      case 'northAnimalEffect':{
        const animal=animals[p.flags.northAnimal??Math.floor(random(g)*4)]
        announce(g,seat,'兽法 · '+animal,to)
        if(animal==='豹')push(g,{k:'damage',from:null,to,n:1,name:'兽法'})
        if(animal==='兔')draw(g,to,1)
        if(animal==='鹰'&&seat!==to){
          const card=randomOne(g,cardsOf(g,to))
          if(card!=null)moveToHand(g,seat,card)
        }
        if(animal==='熊'){
          const card=randomOne(g,g.players[to].equip)
          if(card!=null)discard(g,card)
        }
        return true
      }
    }
    return false
  },
  status(g,seat,_,add){
    const animal=g.players[seat].flags.northAnimal
    if(animal!=null)add({id:'north-beast',label:'咒鳞',value:animals[animal],detail:'至下回合开始，兽法必定执行该野兽的效果。'})
  }
}
export const beasts=[guan,king]
