import { heroes, type Hero } from './catalog'
import { kingdomHero } from './kingdoms-catalog'
import { acquiredDescriptions } from './skill-ui'
import { godSkillText, heroInEdition, type GodZhaoyunEdition } from './god-zhaoyun-version'

const printedSkills = new Map(heroes.flatMap(h=>h.skills.map(s=>[s.name,s] as const)))
export function seatHero(player?:{hero:string;extraSkills?:string[];godZhaoyunEdition?:GodZhaoyunEdition; kingdom?:{head:string|null;deputy:string|null}} | null) {
  const pair=player?.kingdom
  const members=pair?[pair.head,pair.deputy].flatMap(name=>name&&kingdomHero(name)?[kingdomHero(name)!]:[]):[]
  const hero=pair?(members.length?{...members[0],name:members.map(h=>h.name).join(' · '),skills:[...new Map(members.flatMap(h=>h.skills).map(s=>[s.name,s])).values()]}:undefined):heroes.find(h=>h.name===player?.hero)
  if(!hero||!player)return hero
  const extra=(player.extraSkills??[]).filter(name=>!hero.skills.some(s=>s.name===name))
  const printed=heroInEdition(hero,player.godZhaoyunEdition)
  if(!extra.length)return printed
  const skills:Hero['skills']=[...printed.skills,...extra.map(name=>godSkillText(printedSkills.get(name)??{name,description:acquiredDescriptions[name]??'此技能由本局效果获得。'},player.godZhaoyunEdition))]
  return {...printed,skills}
}
