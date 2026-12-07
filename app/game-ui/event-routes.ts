import type { TableFrame } from './table-motion'
import type { Point, TableGeometry } from './table-geometry'

const signatures = {
  '观星':'stargaze', '甘露':'exchange', '雷击':'lightning', '鬼才':'rejudge',
  '铁骑':'cavalry', '遗礼':'orange', '破军':'raid',
} as const
export function signatureFor(label: string) {
  return signatures[label.split(' · ')[0] as keyof typeof signatures]
}

type Zone = 'seat' | 'hand' | 'equip' | 'judge' | 'deck' | 'center'
type Anchor = {zone:Zone; seat?:number}
type Route = { from:Anchor; to:Anchor; visual:string; label:string }
const point = (zone:Zone, seat?:number):Anchor => ({zone,seat})

export function anchorPoint(g:TableGeometry, a:Anchor):Point | undefined {
  if (a.zone === 'center' || a.zone === 'deck') return g[a.zone]
  if (a.seat === undefined) return
  const zones = {seat:g.seats,hand:g.hands,equip:g.equips,judge:g.judgments}
  return zones[a.zone][a.seat] ?? g.seats[a.seat]
}

export function routesFor(e:TableFrame):Route[] {
  const route = (from:Anchor, to:Anchor, visual:string, label:string):Route => ({from,to,visual,label})
  const source = point('seat', e.from), target = point('seat', e.to)
  const hand = point('hand',e.from), deck = point('deck'), middle = point('center')
  const dest = e.to ?? e.from
  switch (e.type) {
    case 'card': {
      const recipients = e.targets?.length ? e.targets : e.to !== undefined ? [e.to] : []
      const visual = e.label === '火杀' ? 'fire-card' : e.label === '雷杀' ? 'thunder-card' : 'card'
      const start = e.from === undefined ? deck : hand
      if (recipients.length > 1 || !recipients.length) return [route(start,middle,visual,e.label)]
      return [route(start,point('seat',recipients[0]),visual,e.label)]
    }
    case 'skill': {
      switch (signatureFor(e.label)) {
        case 'stargaze': return [route(deck,source,'stargaze','观星')]
        case 'exchange': {
          const [a,b] = e.targets ?? []
          if (a === undefined || b === undefined) return []
          // Only move equipment known to have crossed. Older games know the participants but not the counts.
          if (!e.swapCounts) return [route(point('equip',a),point('equip',b),'exchange-link','甘露')]
          return [a,b].flatMap((from,i) => e.swapCounts![i] ?
            [route(point('equip',from),point('equip',i===0?b:a),'exchange',e.swapCounts![i]+' 装')] : [])
        }
        case 'lightning':return [route(source,target,'lightning','雷击')]
        case 'rejudge':return [route(hand,point('judge',e.to),'rejudge','改判')]
        case 'cavalry':return [route(source,target,'cavalry','铁骑')]
        case 'orange':return [route(source,target,'orange','橘')]
        case 'raid':return [route(source,target,'raid','破军')]
      }
      if (e.from === undefined || e.to === undefined || e.from === e.to) return []
      if (e.label === '直谏') return [route(hand,point('equip',e.to),'equipment','置入装备区')]
      if (e.label === '固政') return [route(middle,point('hand',e.to),'gift','取回弃牌')]
      if (['仁德','遗计','明策','密诏'].includes(e.label)) return [route(hand,point('hand',e.to),'gift','交牌')]
      if (['突袭','反馈'].includes(e.label)) return [route(point('hand',e.to),hand,'gift','取牌')]
      return [route(source,target,'skill',e.label)]
    }
    case 'draw': return [route(deck,point('hand',dest),'draw','')]
    case 'equip': return [route(e.from === e.to ? hand : point('equip',e.from),point('equip',dest),'equipment',e.label)]
    case 'judge': return [route(deck,point('judge',dest),'judgment','判')]
    case 'heal': return e.from !== undefined && e.from !== e.to ? [route(source,target,'heal','✚')] : []
    case 'status': {
      if (e.label.endsWith('置入判定区')) return [route(hand,point('judge',e.to),'judgment','判')]
      if (e.stage === 'target' && e.from !== undefined && e.to !== undefined)
        return [route(middle,target,'resolve','结')]
      return []
    }
    default: return []
  }
}

export function skillCaption(e:TableFrame) {
  const target = [...new Set(e.targets?.length ? e.targets : e.to == null ? [] : [e.to])]
  const name = (i:number) => (i + 1) + '号席'
  const from = e.from == null ? '' : name(e.from)
  const targetNames = target.map(name).join('、')
  const results:Record<string,string> = {
    stargaze:'查看并排列牌堆',exchange:'交换装备区',lightning:'进行雷击判定',
    rejudge:'替换判定牌',cavalry:'发动铁骑',orange:'获得一枚橘',
    raid:e.amount ? '扣置 '+e.amount+' 张牌' : '发动破军',
  }
  const signature = signatureFor(e.label)
  const commonResults:Record<string,string> = {
    '离间':'两席进行决斗','直谏':'置入装备区','固政':'取回一张弃牌','断肠':'失去技能',
    '悲歌':'受伤者判定','挑衅':'请求出杀','奋威':'锦囊对所选席位无效','神愤':'依次结算伤害和弃牌',
    '狂风':'获得狂风','大雾':'获得大雾','业炎':'结算火焰伤害',
  }
  return { source:from, targets:targetNames, result:signature ? results[signature] : commonResults[e.label] ?? e.label }
}
