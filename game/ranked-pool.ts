import type { Edition } from './editions'
import {heroesForRuleset,team3v3Heroes,mobileDuelHeroes} from './catalog'
import {kingdomHeroes} from './kingdoms-catalog'
import {competitiveSizes,type TableMode} from './room-rules'

// The inaugural KOF rotation uses standard generals with skills playable in a duel.
export function duelHeroes(edition?:Edition,revision=2) {
  const base=heroesForRuleset('standard',edition,revision).filter(h=>!['刘备','华佗','貂蝉','大乔','小乔','袁术'].includes(h.name))
  return edition==='mobile'&&revision===2?[...base,...mobileDuelHeroes]:base
}
export type SeasonPool={season:number;heroes:string[]}
export function checkedBans(mode:TableMode,value:unknown){
  if(!Array.isArray(value)||value.length>160||!value.every(v=>typeof v==='string'&&v.length<=32))throw Error('无效的禁将表')
  const candidates=mode==='duel1v1'?duelHeroes():mode==='kingdoms'?kingdomHeroes:mode==='team3v3'?team3v3Heroes('all','mobile'):heroesForRuleset('all')
  const names=new Set(candidates.map(h=>h.name)),banned=new Set<string>(value)
  if(value.length!==banned.size||value.some(v=>!names.has(v)))throw Error('禁将表中存在重复或该玩法无效的武将')
  const remaining=candidates.filter(h=>!banned.has(h.name))
  const min=mode==='duel1v1'?10:mode==='team2v2'?5*competitiveSizes.team2v2:mode==='team3v3'?16:mode==='kingdoms'?32:mode==='military8'?22:13
  if(remaining.length<min)throw Error('剩余将池不足以分配完整选将候选')
  if(mode==='kingdoms'){
    const factions=new Map<string,number>()
    for(const h of remaining)factions.set(h.faction,(factions.get(h.faction)??0)+1)
    if([...factions.values()].reduce((n,size)=>n+Math.floor(size/2),0)<8)throw Error('剩余将池无法组成八对同势力武将')
  }
  return [...banned].sort()
}
