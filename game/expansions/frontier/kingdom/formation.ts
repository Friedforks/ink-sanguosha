import { ask,emit,label,opt,order,push,red,skill } from '../../../shared'
import { knownSide } from '../../../kingdoms-cards'
import { hiddenKingdomSlot,kingdomSideOnShow } from '../../../kingdoms'
import { rememberLook } from '../../../match-memory'
import { chooseSeat,targetsOf } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { formationRing,removeSlot } from './reinforcements'

/** Formation positions are evaluated with the current living neighbors. During a
 * reveal preview the actor's new side is known, but other hidden slots stay private. */
function siege(g:Game,seat:number){
  const ring=formationRing(g,seat)
  if(ring.length<4)return false
  const actor=g.players[seat]
  const side=knownSide(g,seat)||kingdomSideOnShow(g,seat,actor.kingdom!.headShown?'head':'deputy')
  const right=knownSide(g,ring[1]),left=knownSide(g,ring.at(-1)!)
  return !!((right&&right===left&&right!==side)||
    (right&&right!==side&&knownSide(g,ring[2])===side)||(left&&left!==side&&knownSide(g,ring.at(-2)!)===side))
}
function surrounding(g:Game,seat:number){
  const ring=formationRing(g,seat)
  if(ring.length<4)return false
  const side=knownSide(g,seat)
  return !!side&&[1,-1].some(d=>{
    const other=knownSide(g,ring.at(d)!)
    return other&&other!==side&&knownSide(g,ring.at(2*d)!)===side
  })
}

const zhang:FrontierRules={
  freeRange(g,from){
    return !g.turn.kg24Used?.[from]&&skill(g,from,'锋矢')&&formationRing(g,from).length>=4&&!siege(g,from)
  },
  use(g,c){
    if(c.respondOnly)return
    const used=g.turn.kg24Used??={}
    if(used[c.from])return
    used[c.from]=true
    if(skill(g,c.from,'锋矢')&&formationRing(g,c.from).length>=4){
      emit(g,{type:'skill',from:c.from,label:'锋矢'})
      if(siege(g,c.from)&&c.playId!=null)(g.turn.unanswerable??=[]).push(c.playId)
    }
  },
  handle(g,t){
    if(t.k==='forestSourceDamage'){
      const {from,to}=t
      if(t.kgPierced||from==null||t.chain||t.transferred||!['杀','决斗'].includes(t.name)||!g.players[to]?.alive)return false
      const hidden=hiddenKingdomSlot(g,from,'穿心')
      if(!hidden&&!skill(g,from,'穿心'))return false
      const a=g.players[from],b=g.players[to]
      const enemy=!!knownSide(g,to)&&knownSide(g,to)!==(hidden?kingdomSideOnShow(g,from,hidden):knownSide(g,from))
      const same=!a.flags.kgRemovedSlots?.includes('deputy')&&!b.flags.kgRemovedSlots?.includes('deputy')&&
        (!!a.kingdom!.deputyShown||hidden==='deputy')===b.kingdom!.deputyShown
      if(!enemy&&!same)return false
      if(hidden){
        push(g,{k:'kgTriggerWindow',seat:from,skills:['穿心']},{...t,kgPierced:true},{k:'kg24Pierce',from,to})
        return true
      }
      push(g,{k:'kg24Pierce',from,to})
      return false
    }
    if(t.k!=='kg24Pierce')return false
    const {from,to}=t,a=g.players[from],b=g.players[to]
    if(!skill(g,from,'穿心')||!b.alive)return true
    const enemy=!!knownSide(g,to)&&knownSide(g,from)!==knownSide(g,to)
    const same=!a.flags.kgRemovedSlots?.includes('deputy')&&!b.flags.kgRemovedSlots?.includes('deputy')&&
      a.kingdom!.deputyShown===b.kingdom!.deputyShown
    const n=Number(enemy)+Number(same)
    if(!n)return true
    emit(g,{type:'skill',from,to,label:'穿心',amount:n})
    if(n===2&&!a.flags.kgPierceSpent){
      a.flags.kgPierceSpent=true
      push(g,{k:'kg24RemoveDeputy',to})
    }
    push(g,{k:'packDiscard',name:'穿心',seat:to,n})
    return true
  },
  status(g,seat,_private,add){
    if(g.players[seat].flags.kgPierceSpent)add({id:'kg-pierce',label:'穿心',tone:'neutral',detail:'本局乘势效果已使用，仍能按条件令目标弃牌。'})
  }
}

const hidden=(g:Game,seat:number)=>(['head','deputy'] as const).filter(slot=>{
  const p=g.players[seat]
  return !p.flags.kgRemovedSlots?.includes(slot)&&!(slot==='head'?p.kingdom!.headShown:p.kingdom!.deputyShown)
})
export const canSurvey=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length||hidden(g,i).length)
const handText=(g:Game,seat:number)=>g.players[seat].hand.map(id=>label(g,id)).join('、')
const jiang:FrontierRules={
  handle(g,t){
    const {seat,to}=t,p=g.players[seat],other=g.players[to]
    switch(t.k){
      case 'playPhase':delete g.turn.kgSurvey;return false
      case 'kg24RemoveDeputy':if(other.alive)removeSlot(g,to,'deputy');return true
      case 'kg24Shangyi':
        chooseSeat(g,seat,'尚义','选择观看你手牌的人',canSurvey(g,seat),{k:'kg24OwnHand',seat})
        return true
      case 'kg24OwnHand':{
        if(!skill(g,seat,'尚义')||g.turn.kgSurvey||!p.hand.length||!canSurvey(g,seat).includes(to))return true
        g.turn.kgSurvey=true
        emit(g,{type:'skill',from:seat,to,label:'尚义'})
        rememberLook(g,to,p.hand,'尚义 · '+p.name)
        ask(g,to,'尚义 · '+p.name+' 的手牌 '+handText(g,seat),[
          opt('ok','已查看',{k:'kg24PickLook',seat,to})],{skill:'尚义',revealed:[...p.hand]})
        g.decision!.privateToActor=true
        return true
      }
      case 'kg24PickLook':{
        const options=[]
        if(other.hand.length)options.push(opt('hand','看手牌，可弃一张黑牌',{k:'kg24LookHand',seat,to}))
        if(hidden(g,to).length)options.push(opt('hidden','查看全部暗将',{k:'kg24LookSlots',seat,to}))
        if(options.length)ask(g,seat,'尚义 · 选择查看内容',options,{skill:'尚义'})
        return true
      }
      case 'kg24LookHand':
        rememberLook(g,seat,other.hand,'尚义 · '+other.name)
        ask(g,seat,'尚义 · '+other.name+' 的手牌 '+handText(g,to),[
          ...other.hand.filter(id=>!red(g,id,to)).map(id=>opt('card:'+id,'弃掉 '+label(g,id),{k:'discard',card:id})),
          opt('pass','不弃牌')],{skill:'尚义',revealed:[...other.hand]})
        g.decision!.privateToActor=true
        return true
      case 'kg24LookSlots':{
        const notes=hidden(g,to).map(slot=>{
          const hero=other.kingdom![slot]
          rememberLook(g,seat,[hero],'尚义 · '+other.name,{seat:to,slot})
          return (slot==='head'?'主将 ':'副将 ')+hero
        })
        ask(g,seat,'尚义 · '+notes.join('、'),[opt('ok','已查看')],{skill:'尚义'})
        g.decision!.privateToActor=true
        return true
      }
      case 'cardPrepareOne':{
        const s=t.strike
        if(formationRing(g,s.from).length<4)return false
        const color=s.physicals?.length&&s.physicals.every((id:number)=>red(g,id,s.from))
        if(!s.kgBirdChecked&&hiddenKingdomSlot(g,s.from,'鸟翔')&&(color||surrounding(g,s.from))){
          push(g,{k:'kgTriggerWindow',seat:s.from,skills:['鸟翔']},{...t,strike:{...s,kgBirdChecked:true}})
          return true
        }
        if(skill(g,s.from,'鸟翔')&&(color||surrounding(g,s.from))){
          emit(g,{type:'skill',from:s.from,to:s.to,label:'鸟翔'})
          s.requiredDodges=Math.max(s.requiredDodges??1,2)
        }
        return false
      }
    }
    return false
  }
}

export const formationSkills=[zhang,jiang]
