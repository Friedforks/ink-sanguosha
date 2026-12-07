export type GodZhaoyunVersion = 'mobile'
export type GodZhaoyunEdition = GodZhaoyunVersion | 'mountain'

export const godZhaoyunSources={
  mobile:'https://www.sanguosha.cn/pc/hero-detail-145.html',
  mountain:'https://www.sanguosha.com/news/20161207_6342_3611',
}

const originalSkills:Record<string,string>={
  绝境:'锁定技。摸牌阶段多摸已失体力值张牌，手牌上限加二。',
  龙魂:'使用等于体力值（至少一张）的同花色牌，红桃作桃，方块作火杀，梅花作闪，黑桃作无懈可击。',
}

export function godSkillText<T extends {name:string;description:string}>(skill:T,edition?:GodZhaoyunEdition):T{
  return edition==='mountain'&&originalSkills[skill.name]?{...skill,description:originalSkills[skill.name]}:skill
}

export function heroInEdition<T extends {name:string;skills:{name:string;description:string}[]}>(hero:T,edition?:GodZhaoyunEdition):T{
  return hero.name==='神赵云'&&edition==='mountain'?{...hero,skills:hero.skills.map(s=>godSkillText(s,edition))}:hero
}

/** Games saved before the mobile printing was added retain the original Mountain skills. */
export function usesMobileGodZhaoyun(game:{godZhaoyunVersion?:GodZhaoyunVersion}) {
  return game.godZhaoyunVersion==='mobile'
}
