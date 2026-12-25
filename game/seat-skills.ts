import { identityHero, heroes, playableMobileHeroes, type Hero } from './catalog'
import { kingdomHero,kingdomSkillAt } from './kingdoms-catalog'
import { acquiredDescriptions } from './skill-ui'
import { godSkillText, heroInEdition, type GodZhaoyunEdition } from './god-zhaoyun-version'

// Acquired skills use the base skill rules. A later Jie printing with the same
// skill name has its own text on that general, not on every recipient.
const printedSkills = new Map([...heroes,...playableMobileHeroes].reverse().flatMap(h=>h.skills.map(s=>[s.name,s] as const)))
const derivedDescriptions: Record<string,string> = {
  神著:'用一张未经转化的实体杀结算完毕后，须选摸一张且本回合多出一次杀，或摸三张并在本回合停止使用杀。',
  彰名:'锁定技。梅花牌不能被响应。每回合首次伤及别人后，随机弃其一张手牌。就没弃掉的类别，从牌堆或弃牌堆各取一张，本回合不计手牌上限。若无牌可弃，三类都取。',
  蚕食:'你成为有傀者的基本牌或普通锦囊唯一目标时，可移去他的傀并取消此目标。你使用这两类牌只指定一人时，也可移去任意名角色的傀并追加他们为目标。',
  夺荆:'每当杀指定一名目标，可消耗一点护甲无视其防具，拿走其一张手牌，本阶段可多出一次杀。',
  展骥:'锁定技。出牌阶段每次因其他效果摸牌后，再摸一张。',
  矜功:'每出牌阶段一次。将杀或装备当作随机三种普通锦囊中的一种使用，其中包括一种专属锦囊。若本回合没造成伤害，结束阶段失去一点体力。',
  残韵:'每出牌阶段一次，弃牌并选择至多等于体力数的其他角色，不可重复指定以此技选过的角色。按照装备数比较，较少者回血、相同者摸牌、较多者失去体力，选满则你摸一张。',
  缠怨:'锁定技。不可质疑蛊惑。体力为一时，其他技能失效。',
  止息:'锁定技。出牌阶段使用的牌数不能超过当前体力，本阶段用过锦囊后不能继续出牌。',
  勇决:'同势力角色在出牌阶段使用的第一张牌若为杀，置入弃牌堆后，该角色可获得这张杀。',
  排异:'出牌阶段限一次，移去一张权，令一名角色摸两张牌。若其手牌比你多，你对其造成1点伤害。',
  荐言:'出牌阶段限一次，选择牌的类别或颜色，从牌堆顶依次亮牌直到找到符合的牌，将其交给一名男性角色，其余亮出的牌弃置。',
}
export function acquiredSkillText(name:string,edition?:GodZhaoyunEdition,sourceId?:string) {
  const special:Record<string,string>=sourceId==='mobile:identity:571'?{
    观星:'准备阶段清除旧星，依次取牌堆顶七、四、一、零张牌作为新星。可将任意星按序放回牌堆顶。若准备阶段未放回，结束阶段还可放回。星可如手牌般使用或打出。',
    空城:'锁定技。有观星时，若有星，受伤前判定，点数不大于星数则少受一点伤害。无星时伤害增加一点。',
  }:sourceId==='mobile:identity:291'?{
    观星:'准备阶段可将牌堆顶五张牌任意排列在牌堆顶、底。若存活不足四人改看三张。若全部放到牌堆底，结束阶段可以再观星一次。',
  }:sourceId==='mobile:identity:295'||sourceId==='mobile:kingdoms:54'?{
    英姿:'锁定技。摸牌阶段多摸一张。手牌上限按体力上限计算。',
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
  const members=pair?[pair.head,pair.deputy].flatMap((name,slot)=>{
    const general=name&&kingdomHero(name,pair.edition)
    if(!general)return []
    return [{...general,skills:general.skills.filter(s=>kingdomSkillAt(s,slot===0?'head':'deputy'))}]
  }):[]
  const hero=pair?(members.length?{...members[0],name:members.map(h=>h.name).join(' · '),skills:[...new Map(members.flatMap(h=>h.skills).map(s=>[s.name,s])).values()]}:undefined):identityHero(player?.hero??'',player?.edition,player?.heroId)
  if(!hero||!player)return hero
  const extra=(player.extraSkills??[]).filter(name=>!hero.skills.some(s=>s.name===name))
  const printed=heroInEdition(hero,player.godZhaoyunEdition)
  if(!extra.length)return printed
  const skills:Hero['skills']=[...printed.skills,...extra.map(name=>acquiredSkillText(name,player.godZhaoyunEdition,player.extraSkillSources?.[name]))]
  return {...printed,skills}
}
