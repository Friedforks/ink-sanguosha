import { cardMeta, deck, heroes, mobileHeroes } from './catalog'
import { kingdomDeck, kingdomHeroes } from './kingdoms-catalog'
import { militaryDeck } from './military-deck'
import { qiceTricks } from './derived-card-rules'
import { godSkillText, type GodZhaoyunEdition } from './god-zhaoyun-version'
import type { TableMode } from './room-rules'

const decks = [
  {label:'标准含 EX',cards:deck},
  {label:'军争篇',cards:militaryDeck},
  {label:'国战基础',cards:kingdomDeck},
] as const

export function modeDeckSize(mode:TableMode) {
  if(mode==='duel1v1')return [...deck,...militaryDeck].filter(c=>c.name!=='闪电').length
  if(mode==='kingdoms')return kingdomDeck.length
  return mode==='standard' ? deck.length : deck.length+militaryDeck.length
}

const bluffCards=[...new Set([...deck,...militaryDeck].map(c=>c.name))].filter(name=>['基本','锦囊'].includes(cardMeta[name].type))
// The target names index the actual skill text. A conversion pays its cost in the current game.
type Recipe = [hero:string, skill:string, cards:readonly string[]]
const recipes:Recipe[] = [
  ['骥乐进','陷坚',['陷坚·武器','陷坚·防具','陷坚·+1马','陷坚·-1马']],
  ['王允','连计',['七宝刀']],['王允','矜功',['美人计','笑里藏刀']],
  ['魔曹植','黍离',['愁醴']],
  ['刘晔','破橹',['霹雳车']],
  ['张奋','渠冲',['大攻车·进击','大攻车·守御']],
  ['马钧','精械',['元戎精械弩','先天八卦阵','仁王金刚盾','照月狮子盔','桐油百韧甲']],
  ['关羽','武圣',['杀']],['赵云','龙胆',['杀','闪']],['夏侯渊','神速',['杀']],
  ['陈宫','明策',['杀']],['甄姬','倾国',['闪']],['华佗','急救',['桃']],
  ['卧龙诸葛亮','火计',['火攻']],['卧龙诸葛亮','看破',['无懈可击']],
  ['庞统','连环',['铁索连环']],['徐晃','断粮',['兵粮寸断']],
  ['董卓','酒池',['酒']],['曹植','酒诗',['酒']],['界曹植','酒诗',['酒']],['程普','醇醪',['酒']],
  ['程普','疬火',['火杀']],['神赵云','龙魂',['火杀','桃','闪','无懈可击']],
  ['神刘备','龙怒',['火杀','雷杀']],['于禁','节钺',['闪','无懈可击']],
  ['神关羽','武神',['杀']],['邓艾','凿险',['顺手牵羊']],['卧龙诸葛亮','八阵',['闪']],
  ['界吕布','利驭',['决斗']],['纪灵','双刃',['杀']],['于吉','蛊惑',bluffCards],
  ['高顺','禁酒',['杀']],['界高顺','禁酒',['杀']],['界关羽','武圣',['杀']],['界赵云','龙胆',['杀','闪']],
  ['界华佗','急救',['桃']],['界甘宁','奇袭',['过河拆桥']],['界大乔','国色',['乐不思蜀']],
  ['甘宁','奇袭',['过河拆桥']],['大乔','国色',['乐不思蜀']],
  ['袁绍','乱击',['万箭齐发']],['颜良文丑','双雄',['决斗']],
  ['貂蝉','离间',['决斗']],['荀攸','奇策',qiceTricks],
  ['陆逊','度势',['以逸待劳']],
]
export type SkillSource={hero:string;skill:string;description:string;modes:string[]}
export type CardOrigin={
  name:string
  physical:{label:string;count:number}[]
  skills:SkillSource[]
}
const origins = new Map<string, CardOrigin>()
for(const name of Object.keys(cardMeta)) {
  const physical=decks.map(d=>({label:d.label,count:d.cards.filter(c=>c.name===name).length})).filter(d=>d.count>0)
  origins.set(name,{name,physical,skills:[]})
}
for(const [hero,printedSkill,cards] of recipes) {
  for(const [mode,roster] of [['身份',heroes],['国战',kingdomHeroes]] as const) {
    const owner=roster.find(h=>h.name===hero)??(mode==='身份'&&['马钧','刘晔','张奋','骥乐进','魔曹植'].includes(hero)?mobileHeroes.find(h=>h.name===hero):undefined)
    const text=owner?.skills.find(s=>s.name===printedSkill)?.description
    if(!text)continue
    const skill=printedSkill==='凿险'?'急袭（凿险觉醒）':printedSkill
    const description=text+(printedSkill==='八阵'?' 判定为红色时视为打出一张闪。':'')
    for(const name of cards) {
      const sources=origins.get(name)?.skills
      if(!sources)continue
      const same=sources.find(s=>s.hero===hero&&s.skill===skill&&s.description===description)
      if(same)same.modes.push(mode)
      else sources.push({hero,skill,description,modes:[mode]})
    }
  }
}
export const cardOrigins=[...origins.values()]
export function cardOrigin(name:string,edition?:GodZhaoyunEdition) {
  const row=origins.get(name)
  if(!row||edition!=='mountain')return row
  return {...row,skills:row.skills.map(s=>s.hero==='神赵云'?{...s,description:godSkillText({name:s.skill,description:s.description},edition).description}:s)}
}
const cardAliases:Record<string,string[]>={白银狮子:['白鹰狮子']}
export function matchesCard(card:CardOrigin,query:string) {
  return [card.name,cardMeta[card.name].type,...(cardAliases[card.name]??[]),...card.skills.flatMap(s=>[s.hero,s.skill])]
    .some(value=>value.includes(query.trim()))
}
