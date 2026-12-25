import type { PrintedSkill } from './editions'
import { heroes, playableMobileHeroes } from './catalog'
import { heroInEdition, type GodZhaoyunEdition } from './god-zhaoyun-version'
import { acquiredSkillText, seatHero } from './seat-skills'

export type SkillReference = {name: string; description: string; sourceId?: string}
export type SkillContext = {heroName?: string; heroId?:string; kingdoms?: boolean; edition?: GodZhaoyunEdition}

// Identity printings only. The classic kingdom deck has its own skill text.
const links: Readonly<Record<string, readonly string[]>> = {
  返乡:['枭姬'],天翊:['佐幸'],凌人:['奸雄','行殇'],
  拜印: ['极略'], 极略: ['鬼才','放逐','集智','制衡','完杀'],
  凿险: ['急袭'], 志继: ['观星'], 若愚: ['激将'], 魂姿: ['英姿','英魂'],
  送丧:['展骥'],谦冲:['帷幕','明哲'],龙渊:['翊赞'],
  芳魂:['龙胆'],绮胄:['马术','英姿','短兵','奋威'],谋逞:['矜功'],殚心:['矫诏'],绝响:['残韵'],
  征南:['武圣','当先','制蛮'],玲珑:['奇才','八阵'],魅步:['止息'],
  许身:['武圣','当先'], 拜假:['蚕食'], 新生: ['化身'], 无前: ['无双'], 鸿举: ['清侧'], 决堰: ['集智'], 破势: ['怀柔'],
  自立: ['排异'], 父魂: ['武圣','咆哮'], 勤学: ['攻心'], 潜心: ['荐言'], 成章: ['酒诗'],
  宴诛: ['兴学'], 渡江: ['夺荆'],
  荐杰: ['火计', '连环', '业炎'], 破围: ['神著'], 除害: ['彰名'],
  举义: ['崩坏','威重'],
  豹变: ['挑衅','咆哮','神速'],
  逢亮: ['挑衅'], 单骑: ['马术','怒斩'],
}

export function relatedSkillTexts(name: string, context: SkillContext = {}): SkillReference[] {
  if (context.kingdoms || name==='凿险'&&context.heroName==='势邓艾') return []
  if(name==='绮胄'&&(context.heroId==='mobile:identity:670'||!context.heroId&&context.heroName==='势贺齐'))return []
  if(name==='筑殿')return [acquiredSkillText('罗材',context.edition,'mobile:identity:691')]
  if(name==='志继'&&context.heroName==='界姜维')return [acquiredSkillText('观星',context.edition,'mobile:identity:291')]
  if(name==='魂姿'&&context.heroName==='界孙策')return ['英姿','英魂'].map(n=>acquiredSkillText(n,context.edition,'mobile:identity:295'))
  if(name==='神霈')return [acquiredSkillText('回天',context.edition,'mobile:identity:645')]
  if(name==='火计'&&context.heroName==='谋诸葛亮')return ['观星','空城'].map(n=>acquiredSkillText(n,context.edition,'mobile:identity:571'))
  if(name==='忠傲')return ['狂骨','困奋'].map(n=>acquiredSkillText(n,context.edition,'mobile:identity:615'))
  return (links[name] ?? []).map(child => {
    // 成章 upgrades the printed 界曹植 skill rather than granting the base 曹植 skill.
    if (name === '成章') {
      const owner = heroes.find(h => h.name === (context.heroName || '界曹植'))
      const upgraded = owner && heroInEdition(owner, context.edition).skills.find(s => s.name === child)
      if (upgraded) return upgraded
    }
    return acquiredSkillText(child, context.edition)
  })
}

/** Two entries in the official identity catalogue include their mission rewards.
 * Keep those skills out of the opening loadout and attach them for audits only. */
export function catalogueSkills(hero:{name:string;heroId?:string;skills:PrintedSkill[]}):PrintedSkill[]{
  const source=hero.heroId==='mobile:identity:571'?'火计':hero.heroId==='mobile:identity:615'?'忠傲':undefined
  if(!source||!hero.skills.some(s=>s.name===source))return hero.skills
  const rewards=relatedSkillTexts(source,{heroName:hero.name}).map(s=>({...s,skillId:hero.heroId+':'+s.name}))
  return [...hero.skills,...rewards]
}

type PublicSeat = NonNullable<Parameters<typeof seatHero>[0]> & {seat:number; silenced?:boolean; disabledSkills?:string[]}

/** Read only a choice already projected to this seat. Match the wording the recipient will see. */
export function offeredSkillText(id: string, edition?: GodZhaoyunEdition,
  actor?: PublicSeat | null, players?: readonly PublicSeat[]): SkillReference | undefined {
  const parts = id.split(':')
  if (parts[0] === 'learn' || parts[0] === 'drop') {
    const source = parts[0] === 'learn' && parts.length === 3 && /^\d+$/.test(parts[1])
      ? players?.find(p => p.seat === Number(parts[1]))
      : parts[0] === 'drop' && parts.length === 2 ? actor : undefined
    const name = parts.at(-1)!
    if (!source || source.silenced || source.disabledSkills?.includes(name)) return
    const printed = seatHero(source)?.skills.find(s => s.name === name)
    if (printed) return {...printed, sourceId:source.extraSkillSources?.[name] ?? source.heroId}
    return
  }
  if (parts.length === 3 && parts[0] === 'avatar') {
    const origin = heroes.find(h => h.name === parts[1]) ?? playableMobileHeroes.find(h => h.name === parts[1])
    if (origin?.skills.some(s => s.name === parts[2])) return acquiredSkillText(parts[2], edition,origin.heroId)
  }
  if (parts.length === 2 && parts[0] === 'steal' && [heroes,playableMobileHeroes].some(pool=>pool.some(h => h.skills.some(s => s.name === parts[1])))) {
    return acquiredSkillText(parts[1], edition)
  }
}
