import { heroes, type Hero } from './catalog'
import { kingdomHero } from './kingdoms-catalog'
import { acquiredDescriptions } from './skill-ui'
import { godSkillText, heroInEdition, type GodZhaoyunEdition } from './god-zhaoyun-version'

// Acquired skills use the base skill rules. A later Jie printing with the same
// skill name has its own text on that general, not on every recipient.
const printedSkills = new Map([...heroes].reverse().flatMap(h=>h.skills.map(s=>[s.name,s] as const)))
const derivedDescriptions: Record<string,string> = {
  排异:'出牌阶段限一次，移去一张权，令一名角色摸两张牌。若其手牌比你多，你对其造成1点伤害。',
  荐言:'出牌阶段限一次，选择牌的类别或颜色，从牌堆顶依次亮牌直到找到符合的牌，将其交给一名男性角色，其余亮出的牌弃置。',
}
export function acquiredSkillText(name:string,edition?:GodZhaoyunEdition) {
  return godSkillText(printedSkills.get(name)??{name,description:acquiredDescriptions[name]??derivedDescriptions[name]??'此技能由本局效果获得。'},edition)
}
export function seatHero(player?:{hero:string;extraSkills?:string[];godZhaoyunEdition?:GodZhaoyunEdition; kingdom?:{head:string|null;deputy:string|null}} | null) {
  const pair=player?.kingdom
  const members=pair?[pair.head,pair.deputy].flatMap(name=>name&&kingdomHero(name)?[kingdomHero(name)!]:[]):[]
  const hero=pair?(members.length?{...members[0],name:members.map(h=>h.name).join(' · '),skills:[...new Map(members.flatMap(h=>h.skills).map(s=>[s.name,s])).values()]}:undefined):heroes.find(h=>h.name===player?.hero)
  if(!hero||!player)return hero
  const extra=(player.extraSkills??[]).filter(name=>!hero.skills.some(s=>s.name===name))
  const printed=heroInEdition(hero,player.godZhaoyunEdition)
  if(!extra.length)return printed
  const skills:Hero['skills']=[...printed.skills,...extra.map(name=>acquiredSkillText(name,player.godZhaoyunEdition))]
  return {...printed,skills}
}
