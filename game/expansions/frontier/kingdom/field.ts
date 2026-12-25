import { ask,discard,draw,emit,label,log,moveToHand,opt,order,push,shuffled,skill } from '../../../shared'
import { ruleFor,toggleChain } from '../../../military'
import { kingdomAlly,knownSide } from '../../../kingdoms-cards'
import { bindKingdomDeclaration,hiddenKingdomSlot,kingdomSideOnShow,showKingdom } from '../../../kingdoms'
import { kingdomHeroesForEdition,kingdomHero,isKingdomPair } from '../../../kingdoms-catalog'
import { hasPrinted } from '../../../kingdoms-generals'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { formation,formationRing } from './reinforcements'

export function canDeclare(g:Game,seat:number,name:string){
  return skill(g,seat,name)||!!hiddenKingdomSlot(g,seat,name)
}
export function allyAfterShow(g:Game,seat:number,name:string,other:number){
  if(!canDeclare(g,seat,name))return false
  if(seat===other||kingdomAlly(g,seat,other))return true
  const slot=hiddenKingdomSlot(g,seat,name)
  return !!slot&&knownSide(g,other)===kingdomSideOnShow(g,seat,slot)
}
const allies:FrontierRules={
  event(g,e){
    if(e.type==='damage'&&e.from===g.active)g.turn.kg24Damaged=true
  },
  loss(g,seat,_,zone){
    if(zone!=='hand'||g.active===seat||g.players[seat].hand.length||!g.players[seat].alive)return
    for(const i of order(g,g.active).reverse())if(allyAfterShow(g,i,'守成',seat))
      push(g,{k:'kg24Shoucheng',seat:i,to:seat,movementTrigger:true})
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'discardPhase':
        if(t.kgPeace||g.turn.kg24Damaged||!p.alive||!canDeclare(g,seat,'生息'))return false
        push(g,{...t,kgPeace:true})
        offer(g,seat,'生息',[{k:'draw',seat,n:2}])
        bindKingdomDeclaration(g,seat,'生息')
        return true
      case 'kg24Shoucheng':
        if(allyAfterShow(g,seat,'守成',to)&&g.players[to].alive&&!g.players[to].hand.length){
          ask(g,seat,'守成 · 令'+g.players[to].name+'摸一张牌？',[
            opt('invoke','摸一张牌',{k:'skillEvent',seat,name:'守成',to},{k:'draw',seat:to,n:1}),opt('pass','放弃')],{skill:'守成'})
          bindKingdomDeclaration(g,seat,'守成')
        }
        return true
      case 'kg24Duanxie':
        chooseSeat(g,seat,'断绁','横置一名其他人，再横置自己',targetsOf(g,seat).filter(i=>!g.players[i].flags.chained),{k:'kg24Link',seat})
        return true
      case 'kg24Link':
        if(g.turn.kg24Link||!skill(g,seat,'断绁')||g.players[to].flags.chained)return true
        g.turn.kg24Link=true
        emit(g,{type:'skill',from:seat,to,label:'断绁'})
        toggleChain(g,to)
        if(!p.flags.chained)toggleChain(g,seat)
        return true
      case 'endPhase':
        if(t.kg24Cut||!p.alive||!p.flags.chained||!canDeclare(g,seat,'奋命'))return false
        push(g,{...t,kg24Cut:true})
        offer(g,seat,'奋命',order(g,seat).filter(i=>g.players[i].flags.chained&&cardsOf(g,i).length)
          .map(i=>i===seat?{k:'kg24FenmSelf',seat}:{k:'cardChooseFrom',name:'奋命',from:seat,to:i,allowJudge:false}))
        bindKingdomDeclaration(g,seat,'奋命')
        return true
      case 'kg24FenmSelf':
        chooseCard(g,seat,'奋命','弃置自己一张牌',cardsOf(g,seat),{k:'discard'},false)
        return true
    }
    return false
  },
}

function troop(g:Game,seat:number){
  const flags=g.players[seat].flags
  return flags.kgYiRound===g.round?flags.kgYi:{out:0,in:0}
}
function cavalryBonus(g:Game,seat:number){
  const own=skill(g,seat,'义从')?troop(g,seat):{in:0,out:0}
  if(!knownSide(g,seat)||!formationRing(g,seat).length)return own
  for(const other of formation(g,seat)){
    if(seat===other||!skill(g,other,'衡轭'))continue
    const source=troop(g,other)
    return {in:own.in+Math.min(2,source.in),out:own.out+Math.min(2,source.out)}
  }
  return own
}
function flying(g:Game,seat:number){
  if(!knownSide(g,seat)||!formationRing(g,seat).length||skill(g,seat,'飞影'))return false
  const line=formation(g,seat)
  if(line.size===1)return skill(g,seat,'鹤翼')
  for(const i of line)if(i!==seat&&skill(g,i,'鹤翼'))return true
  return false
}
const ranks:FrontierRules={
  distance(g,from,to){
    return cavalryBonus(g,to).in-cavalryBonus(g,from).out+Number(flying(g,to))
  },
  handle(g,t){
    const {seat,to,from}=t
    if(t.k==='afterDamage'&&t.kingdomWindow!=='afterDamage'){
      for(const [actor,dir] of [[to,'in'],[from,'out']] as const)if(actor!=null&&hasPrinted(g,actor,'义从')){
        push(g,{k:'kgTriggerWindow',seat:actor,skills:['义从']},{k:'kg24Yicong',seat:actor,dir})
      }
      return false
    }
    if(t.k!=='kg24Yicong')return false
    if(!skill(g,seat,'义从'))return true
    const state=troop(g,seat),f=g.players[seat].flags
    f.kgYi=state
    f.kgYiRound=g.round
    state[t.dir]++
    emit(g,{type:'skill',from:seat,label:'义从',amount:state[t.dir]})
    if(state[t.dir]===3){
      const id=g.pile.findLast(id=>['杀','火杀','雷杀','闪'].includes(g.cards[id].name))
      if(id!=null)moveToHand(g,seat,id)
    }
    return true
  },
  status(g,seat,_,add){
    if(!knownSide(g,seat))return
    const mod=cavalryBonus(g,seat)
    if(mod.out||mod.in)add({id:'kg-yicong',distance:{...mod},label:skill(g,seat,'义从')?'义从':'衡轭',tone:'positive',
      detail:'本轮计算与他人的距离减少'+mod.out+'，他人计算与你的距离增加'+mod.in+'。'})
    if(flying(g,seat))add({id:'kg-heyi',label:'飞影',tone:'positive',detail:'鹤翼令其他角色计算与你的距离增加一。'})
  },
}

/** Guide 11 shows three unoccupied, same-side options. A change keeps HP and prior rewards. */
function substituteOptions(g:Game,seat:number){
  const p=g.players[seat],k=p.kingdom!
  if(p.flags.kgRemovedSlots?.includes('deputy'))return []
  const faction=kingdomHero(k.head,k.edition)?.faction
  const used=new Set(g.players.flatMap(other=>other.kingdom?[other.kingdom.head,other.kingdom.deputy]:[]))
  return kingdomHeroesForEdition(k.edition).filter(h=>h.faction===faction&&isKingdomPair(k.head,h.name)&&!used.has(h.name)&&!g.seasonPool?.heroes.includes(h.name))
}
function changeDeputy(g:Game,seat:number,name:string){
  const p=g.players[seat],k=p.kingdom!
  if(!substituteOptions(g,seat).some(h=>h.name===name))return
  p.flags.kgOriginalDeputy??=k.deputy
  if(k.deputy==='邓艾')for(const id of [...p.flags.fields??[]])discard(g,id,'move')
  if(k.deputy==='界周泰')for(const id of [...p.flags.westPiles?.['创']??[]])discard(g,id,'move')
  p.flags.kgDisabledSlots=p.flags.kgDisabledSlots?.filter((slot:string)=>slot!=='deputy')??[]
  k.deputy=name
  k.deputyShown=false
  log(g,p.name+' 变更了副将。')
  emit(g,{type:'status',to:seat,label:'变更副将'})
  showKingdom(g,seat,['deputy'])
}
const quartermaster:FrontierRules={
  loss(g,seat,_,zone){
    if(zone==='judge'||seat===g.active||g.phase!=='出牌阶段'||!hasPrinted(g,seat,'典财'))return
    const counts=g.turn.kg24Lost??={}
    counts[seat]=(counts[seat]??0)+1
  },
  use(g,c,before){
    if(c.respondOnly||!['武器','防具','+1马','-1马','宝物'].includes(ruleFor(c.name)?.type))return
    for(const seat of order(g,g.active))if(allyAfterShow(g,seat,'调度',c.from))
      before.push({k:'kg24EquipmentBonus',seat,to:c.from})
  },
  endPlay(g,actor,steps){
    for(const seat of targetsOf(g,actor))if(g.turn.kg24Lost?.[seat]>=g.players[seat].hp&&canDeclare(g,seat,'典财'))
      steps.push({k:'kg24Diancai',seat})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':{
        if(t.kg24Schedule||g.turn.skipPlay||!p.alive)return false
        delete g.turn.kg24Lost
        delete g.turn.kg24Link
        if(!canDeclare(g,seat,'调度'))return false
        const choices=order(g,seat).filter(i=>g.players[i].equip.length&&allyAfterShow(g,seat,'调度',i))
        if(!choices.length)return false
        push(g,{...t,kg24Schedule:true})
        chooseSeat(g,seat,'调度','从同势力角色处获得一张装备',choices,{k:'kg24Supply',seat})
        bindKingdomDeclaration(g,seat,'调度')
        return true
      }
      case 'kg24Supply':
        chooseCard(g,seat,'调度','获得一张装备牌',g.players[to].equip,{k:'kg24EquipmentTake',seat,to},false)
        return true
      case 'kg24EquipmentTake':
        if(!g.players[to].equip.includes(card)||!p.alive)return true
        emit(g,{type:'skill',from:seat,to,label:'调度'})
        push(g,{k:'kg24Relay',seat,card})
        moveToHand(g,seat,card)
        return true
      case 'kg24Relay':
        if(p.alive&&p.hand.includes(card))chooseSeat(g,seat,'调度','可以将'+label(g,card)+'交给另一人',targetsOf(g,seat),{k:'kg24RelayGive',seat,card})
        return true
      case 'kg24RelayGive':
        if(p.hand.includes(card))moveToHand(g,to,card)
        return true
      case 'kg24EquipmentBonus':
        if(hiddenKingdomSlot(g,seat,'调度')&&!t.shown){
          push(g,{k:'kgTriggerWindow',seat,skills:['调度']},{...t,shown:true})
        }else if(skill(g,seat,'调度')&&kingdomAlly(g,seat,to))
          ask(g,to,'调度 · 使用装备时摸一张牌？',[opt('invoke','摸一张',{k:'skillEvent',seat,name:'调度',to},{k:'draw',seat:to,n:1}),opt('pass','放弃')],{skill:'调度'})
        return true
      case 'kg24Diancai':
        if(!p.alive||p.hand.length>=p.maxHp||!canDeclare(g,seat,'典财'))return true
        offer(g,seat,'典财',[{k:'draw',seat,n:p.maxHp-p.hand.length},{k:'kg24Deputies',seat}])
        bindKingdomDeclaration(g,seat,'典财')
        return true
      case 'kg24Deputies':{
        if(!p.alive)return true
        const name=t.skill??'典财'
        const choices=shuffled(g,substituteOptions(g,seat)).slice(0,3)
        if(choices.length){
          ask(g,seat,name+' · 选择同势力新副将或保留原副将',[
            ...choices.map(h=>opt('deputy:'+h.name,h.name+' · '+h.skills.map(s=>s.name).join('、'),{k:'kg24ChangeDeputy',seat,name:h.name})),
            opt('pass','保留原副将')],{skill:name})
          g.decision!.privateToActor=true
        }
        return true
      }
      case 'kg24ChangeDeputy':
        changeDeputy(g,seat,t.name)
        return true
    }
    return false
  },
}
export const field=[allies,ranks,quartermaster]
