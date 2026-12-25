import type { Game } from '../../types'
import { emit } from '../../shared'
import type { FrontierRules } from './contract'

/** Armor pays the HP cost of damage. Damage triggers, propagation and injury checks
 * still use the original damage and current HP. See /news/20210713_4360_0820. */
export function addArmor(g:Game,seat:number,n:number){
  const p=g.players[seat]
  if(!p?.alive||g.edition!=='mobile'||n<=0)return
  p.flags.frontierArmor=(p.flags.frontierArmor??0)+n
  emit(g,{type:'status',to:seat,label:'获得护甲',amount:n})
}
export function armorCost(g:Game,seat:number,n:number){
  const p=g.players[seat],paid=Math.min(n,p.flags.frontierArmor??0)
  if(paid>0){
    p.flags.frontierArmor-=paid
    emit(g,{type:'status',to:seat,label:'扣除护甲',amount:paid})
  }
  return n-paid
}
export const armor:FrontierRules={
  status(g,seat,_private,add){
    const n=g.players[seat].flags.frontierArmor
    if(n>0)add({id:'armor',label:'护甲',tone:'positive',value:n,detail:'受到伤害时优先扣除护甲。伤害仍可传导。直接失去体力不扣护甲。'})
  }
}
