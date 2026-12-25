import type { Game } from '../../types'
import { skill, skillSourceId } from '../../shared'
import { mobileId } from '../../editions'

/** Respect skill loss, transfer and incarnation, while selecting the correct historical print. */
export function owns(g:Game,seat:number,id:number,name:string){
  const p=g.players[seat]
  if(!p?.alive||p.kingdom)return false
  const expected=mobileId('identity',id)
  if(p.heroId!==expected&&!p.flags.frSources?.[name]&&p.flags.avatarSkill!==name&&
     !(g.active===seat&&g.turn.grantedSources?.[name]))return false
  return skillSourceId(g,seat,name)===expected&&skill(g,seat,name,true)
}
