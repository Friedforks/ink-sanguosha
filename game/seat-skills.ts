import { heroes, type Hero } from './catalog'
import { acquiredDescriptions } from './skill-ui'

const printedSkills = new Map(heroes.flatMap(h=>h.skills.map(s=>[s.name,s] as const)))
export function seatHero(player?:{hero:string;extraSkills?:string[]} | null) {
  const hero=heroes.find(h=>h.name===player?.hero)
  if(!hero||!player)return hero
  const extra=(player.extraSkills??[]).filter(name=>!hero.skills.some(s=>s.name===name))
  if(!extra.length)return hero
  const skills:Hero['skills']=[...hero.skills,...extra.map(name=>printedSkills.get(name)??{name,description:acquiredDescriptions[name]??'此技能由本局效果获得。'})]
  return {...hero,skills}
}
