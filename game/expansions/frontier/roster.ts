import { roster as far } from './far/roster'
import { roster as west } from './west/roster'
import { roster as east } from './east/roster'
import { roster as north } from './north/roster'
import { mobileId } from '../../editions'

export const frontierPrints = [...west,...east,...north,...far]
const locked = new Map(frontierPrints.map(({entry})=>[entry[1],new Set(entry.slice(4).flatMap(x=>
  Array.isArray(x)&&/^(?:主公技[，、。])?(?:锁定技|觉醒技)/.test(x[1])?[x[0]]:[]))]))
export function frontierLocked(hero:string,name:string){return locked.get(hero)?.has(name)??false}
const replaced = new Map<string, Set<string>>()
export const replacedNames = new Set<string>()
for(const {id,replaces} of frontierPrints) {
  if(!replaces?.length)continue
  replaced.set(mobileId('identity',id),new Set(replaces))
  for(const name of replaces)replacedNames.add(name)
}
export function replacesLegacy(id:string|undefined,name:string){
  return !!id && replaced.get(id)?.has(name)===true
}
