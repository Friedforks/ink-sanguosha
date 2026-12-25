import type { Game } from '../../types'
import type { FrontierRules } from './contract'
import { rules as far } from './far'
import { rules as west } from './west'
import { rules as east } from './east'
import { rules as north } from './north'
import { mobileDuel,duelRules } from './duel'
import { rules as kingdoms } from './kingdom'

const duels:readonly FrontierRules[]=[duelRules]
const none: readonly FrontierRules[] = []
type Hooks=Partial<Record<keyof FrontierRules,readonly FrontierRules[]>>
let identity: readonly FrontierRules[] | undefined
const identityHooks:Hooks={},kingdomHooks:Hooks={}
/** Cache only the static shape of rule modules. Active skills, transferred powers,
 * hidden slots and temporary grants are always read from the current Game. */
export function frontier(g:Game,hook:keyof FrontierRules):readonly FrontierRules[]{
  if(g.edition!=='mobile')return none
  if(mobileDuel(g))return typeof duelRules[hook]==='function'?duels:none
  const nation=g.mode==='kingdoms'
  const cache=nation?kingdomHooks:identityHooks
  if(cache[hook])return cache[hook]!
  const all=nation?kingdoms:(identity??=[...west,...east,...north,...far])
  return cache[hook]=all.filter(rule=>typeof rule[hook]==='function')
}
export function frontierBonus(g:Game, kind:'limit'|'drawBonus', seat:number):number
export function frontierBonus(g:Game, kind:'range'|'slashBonus', seat:number, cards:number[]):number
export function frontierBonus(g:Game, kind:'limit'|'drawBonus'|'range'|'slashBonus', seat:number, cards?:number[]){
  let n=0
  for(const rules of frontier(g,kind))n+=rules[kind]?.(g,seat,cards!)??0
  return n
}
export function blockedResponse(g:Game,seat:number,name:string,ids:number[]){
  return !!ids.length&&frontier(g,'blockedResponse').some(rule=>rule.blockedResponse?.(g,seat,name,ids))
}
export function frontierTarget(g:Game, kind:'prohibit'|'freeRange', from:number,to:number,name:string,costs:number[]){
  for(const rules of frontier(g,kind))if(rules[kind]?.(g,from,to,name,costs))return true
  return false
}
