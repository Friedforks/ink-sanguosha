import { identityHero, heroes, playableMobileHeroes, type Hero } from './catalog'
import { kingdomHero } from './kingdoms-catalog'
import { acquiredDescriptions } from './skill-ui'
import { godSkillText, heroInEdition, type GodZhaoyunEdition } from './god-zhaoyun-version'

// Acquired skills use the base skill rules. A later Jie printing with the same
// skill name has its own text on that general, not on every recipient.
const printedSkills = new Map([...heroes,...playableMobileHeroes].reverse().flatMap(h=>h.skills.map(s=>[s.name,s] as const)))
const derivedDescriptions: Record<string,string> = {
  排异:'出牌阶段限一次，移去一张权，令一名角色摸两张牌。若其手牌比你多，你对其造成1点伤害。',
  荐言:'出牌阶段限一次，选择牌的类别或颜色，从牌堆顶依次亮牌直到找到符合的牌，将其交给一名男性角色，其余亮出的牌弃置。',
}
export function acquiredSkillText(name:string,edition?:GodZhaoyunEdition,sourceId?:string) {
  const special:Record<string,string>=sourceId==='mobile:identity:571'?{
    观星:'准备阶段清除旧星，依次取牌堆顶七、四、一、零张牌作为新星。可将任意星按序放回牌堆顶。若准备阶段未放回，结束阶段还可放回。星可如手牌般使用或打出。',
    空城:'锁定技。有观星时，若有星，受伤前判定，点数不大于星数则少受一点伤害。无星时伤害增加一点。',
  }:sourceId==='mobile:identity:615'?{
    狂骨:'对距离一以内角色造成伤害后，可摸一张或回复一点。升级后还可背水，弃一张牌，两项都执行并增加此阶段一次出杀机会。',
    困奋:'锁定技。结束阶段失去一点体力，再摸两张牌。',
  }:{}
  if(Object.hasOwn(special,name))return {name,description:special[name]}
  const source=sourceId&&identityHero('',undefined,sourceId)?.skills.find(s=>s.name===name)
  if(source)return godSkillText(source,edition)
  if(name==='急袭')return {name,description:acquiredDescriptions[name]}
  return godSkillText(printedSkills.get(name)??{name,description:acquiredDescriptions[name]??derivedDescriptions[name]??'此技能由本局效果获得。'},edition)
}
export function seatHero(player?:{hero:string;heroId?:string;edition?:import('./editions').Edition;extraSkills?:string[];extraSkillSources?:Record<string,string>;godZhaoyunEdition?:GodZhaoyunEdition; kingdom?:{edition?:import('./editions').Edition;head:string|null;deputy:string|null}} | null) {
  const pair=player?.kingdom
  const members=pair?[pair.head,pair.deputy].flatMap(name=>name&&kingdomHero(name,pair.edition)?[kingdomHero(name,pair.edition)!]:[]):[]
  const hero=pair?(members.length?{...members[0],name:members.map(h=>h.name).join(' · '),skills:[...new Map(members.flatMap(h=>h.skills).map(s=>[s.name,s])).values()]}:undefined):identityHero(player?.hero??'',player?.edition,player?.heroId)
  if(!hero||!player)return hero
  const extra=(player.extraSkills??[]).filter(name=>!hero.skills.some(s=>s.name===name))
  const printed=heroInEdition(hero,player.godZhaoyunEdition)
  if(!extra.length)return printed
  const skills:Hero['skills']=[...printed.skills,...extra.map(name=>acquiredSkillText(name,player.godZhaoyunEdition,player.extraSkillSources?.[name]))]
  return {...printed,skills}
}
