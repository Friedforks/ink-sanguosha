import type { FrontierRules } from '../contract'
import { reinforcements } from './reinforcements'
import { formationSkills } from './formation'
import { field } from './field'
import { court } from './court'
import { counsel } from './counsel'
import { slotSkills } from './slots'
import { reforms } from './reforms'
import { guards } from './guard'
import { hasPrinted, scheduleKingdomSkill } from '../../../kingdoms-generals'
import { kingdomAlly } from '../../../kingdoms-cards'
import { trickEligible } from '../../../military'
import { order, push } from '../../../shared'

/** One discard action may cross several prompts. The count belongs to that action only,
 * so unrelated losses in nested triggers use a separate stack frame. */
const shushen:FrontierRules={
  handle(g,t){
    delete g.turn.kgShushenStep
    if(t.k==='kg24Loss'){
      if(t.n>t.hp)scheduleKingdomSkill(g,t.seat,'淑慎')
      return true
    }
    const phase=t.k==='discardLimit'||t.k==='discardOne'
    if(!phase&&t.k!=='packDiscard'&&t.k!=='packDiscardOne')return false
    if(!hasPrinted(g,t.seat,'淑慎'))return false
    const group=phase?'phase':'cost'
    if(!g.stack.some(f=>f.k==='kg24Loss'&&f.seat===t.seat&&f.group===group))
      push(g,{k:'kg24Loss',seat:t.seat,n:0,group})
    g.turn.kgShushenStep=group
    return false
  },
  loss(g,seat,_id,zone){
    if(zone==='judge'||!hasPrinted(g,seat,'淑慎'))return
    const group=g.turn.kgShushenStep??g.turn.kgTaskSerial
    const frame=g.stack.findLast(f=>f.k==='kg24Loss'&&f.seat===seat&&f.group===group)
    if(frame){frame.n++;frame.hp=g.players[seat].hp}
    else push(g,{k:'kg24Loss',seat,group,hp:g.players[seat].hp,n:1,movementTrigger:true})
  }
}

const shuangren:FrontierRules={
  handle(g,t){
    if(t.k==='playPhase'||t.k==='discardPhase'||t.k==='endPhase')delete g.turn.kgOnlySelf
    return false
  },
  prohibit(g,from,to){return g.turn.kgOnlySelf===from&&g.phase==='出牌阶段'&&from!==to},
  blocked(g,seat,name,costs){
    if(g.turn.kgOnlySelf!==seat||g.phase!=='出牌阶段'||
      !['南蛮入侵','万箭齐发','桃园结义','五谷丰登','以逸待劳'].includes(name))return false
    return order(g,seat).some(i=>i!==seat&&(name!=='以逸待劳'||kingdomAlly(g,seat,i))&&trickEligible(g,i,name,costs))
  },
  status(g,seat,_private,add){
    if(g.turn.kgOnlySelf===seat&&g.phase==='出牌阶段')
      add({id:'kg-shuangren',label:'双刃',tone:'negative',detail:'本出牌阶段不能对其他角色使用牌。',sourceSeat:seat})
  }
}

export const rules: FrontierRules[] = [shushen,shuangren,...reinforcements,...formationSkills,...field,...court,...counsel,...slotSkills,...reforms,...guards]
