import { cardMeta, type CardType, type Hero } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'

const campInk: Record<Hero['faction'], string> = {
  魏: '#405f70', 蜀: '#81483c', 吴: '#405f51', 群: '#685746', 神: '#76612e',
}
const cardInk: Record<CardType, string> = {
  基本: '#934b37', 锦囊: '#49624e', 延时: '#685b75', 武器: '#495b63',
  防具: '#816232', '+1马': '#786149', '-1马': '#894f39',
}
const elementalInk: Record<string, string> = { 火杀: '#b34425', 雷杀: '#344e83' }

function xml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
function image(width: number, height: number, body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

const serif = "KaiTi,STKaiti,Noto Serif CJK SC,serif"
const typeMark: Record<CardType, string> = {
  基本: 'M-22 0 0-22 22 0 0 22Z M-13 0 0-13 13 0 0 13Z',
  锦囊: 'M-28 -8Q0 -34 28 -8L0 24Z M-18 -15 0 24 18 -15 M0 -19V24',
  延时: 'M-20 -20H20M-20 20H20M-15 -19Q-15 -8 0 0Q15 8 15 19M15 -19Q15 -8 0 0Q-15 8 -15 19',
  武器: 'M-18 17 13 -17 21 -23 18 -13 -13 21Z M-23 9 -7 25 M-17 18 -26 27',
  防具: 'M0 -24Q11 -17 23 -15Q23 10 0 25Q-23 10 -23 -15Q-11 -17 0 -24Z M0 -15V16',
  '+1马': 'M-21 17 -13 -7 4 -15 12 -24 15 -13 23 -5 15 2 6 -1 -1 10 9 22 M-19 23H17',
  '-1马': 'M-21 17 -13 -7 4 -15 12 -24 15 -13 23 -5 15 2 6 -1 -1 10 9 22 M-19 23H17',
}

// Paths share a small seal-sized coordinate system and stay legible on the hand rail.
const cardMark: Record<string, string> = {
  杀: 'M-17 17 11 -17 23 -23 16 -10 -12 22Z M-24 9 -7 24 M-17 17 -25 27',
  火杀: 'M-13 15Q7 5 26 -20Q21 0 9 11Q0 19 -10 21Z M-19 11 -6 24 M-13 18 -20 24 M-19 26A3 3 0 1 1 -25 26A3 3 0 1 1 -19 26 M-19 5Q-27 -4 -18 -15Q-20 -5 -14 -3Q-15 -14 -4 -28Q-6 -16 2 -11Q7 -7 5 -3',
  雷杀: 'M-12 -9 -8 -13 12 11 17 23 5 15Z M-8 -8 12 15 M-17 -7 -7 -16 M-12 -13 -20 -23 M-23 -23 -20 -26 -18 -23 M-27 -18 -22 -7 -16 -10 -12 1 M18 -21 10 -5 19 -11 17 -3 28 12 M9 24 14 22 20 25 27 21',
  闪: 'M-25 8Q-4 6 9 -19L29 -21Q14 1 -5 13L-19 18 M-29 0 -13 -4 M-17 -12 -3 -16',
  桃: 'M0 -10C-15 -23 -31 -4 -19 10Q-14 20 0 25Q24 11 23 -2Q22 -17 5 -13 M1 -9Q1 -24 18 -26Q15 -15 1 -13',
  酒: 'M-8 -21H8L6 -14V-8Q22 0 17 17Q10 25 0 24Q-11 25 -17 17Q-22 0 -6 -8V-14Z M-14 4H13',
  闪电: 'M1 -26 -15 1H-2L-9 25 18 -7H3L12 -26Z',
  麒麟弓: 'M-14 -25Q25 -13 21 3Q14 18 -21 22 M-14 -25 -21 22 M-26 5 24 -4 M16 -9 25 -4 19 3',
  诸葛连弩: 'M-21 -13Q0 -26 22 -13L0 0Z M-2 -24H3V22H-2Z M-9 9H9 M-11 -8 12 -9',
  丈八蛇矛: 'M-15 25 9 -9 M5 -7Q6 -16 21 -24Q15 -16 19 -15Q23 -9 6 -4Z',
  方天画戟: 'M-13 26 10 -16 16 -25 15 -14 -7 26 M1 1Q13 -1 18 -12Q24 -2 12 5L-2 9',
  贯石斧: 'M-9 25 7 -18 12 -15 -4 27Z M4 -14Q-6 -17 -17 -17Q-20 1 -6 7L1 -6 M10 -12 17 -9',
  青龙偃月刀: 'M-19 26 6 -9 M1 -7Q9 -10 18 -26Q27 -5 9 3L0 1',
  雌雄双股剑: 'M-16 18 11 -19 17 -24 14 -15 -11 21Z M-22 12 -6 25 M-1 19 20 -10 24 -12 23 -5 3 23Z',
  八卦阵: 'M0 -25 18 -18 25 0 18 18 0 25 -18 18 -25 0 -18 -18Z M0 -12A12 12 0 1 0 0 12A12 12 0 1 0 0 -12 M0 -12C13 -12 -13 12 0 12',
  决斗: 'M-21 -23 17 16 12 20 -23 -14Z M23 -23 -15 17 -19 13 14 -22Z M6 22 22 6 M-23 6 -7 22',
  万箭齐发: 'M-27 13 2 -16 -8 -13 M2 -16 -1 -7 M-12 21 17 -8 8 -6 M17 -8 15 1 M-2 26 26 -2 18 0 M26 -2 24 7',
  南蛮入侵: 'M-22 25V-18L-4 -12 -22 -4 M-3 22V-25L21 -17 -3 -7 M14 24V-5L27 0 14 6',
  火攻: 'M-1 24Q-29 17 -14 -7Q-12 -1 -8 1Q-4 -8 2 -26Q21 -11 11 3Q17 2 21 -4Q29 19 0 24Z',
  铁索连环: 'M-6 2 -15 11A7 7 0 1 0 -5 21L5 11A7 7 0 0 0 3 0 M5 -2 14 -12A7 7 0 1 0 4 -22L-6 -12A7 7 0 0 0 -4 -1 M-7 9 7 -8',
  五谷丰登: 'M-4 25 3 -21 M0 -5Q-16 -6 -19 -18Q-4 -17 0 -5Z M1 3Q18 1 21 -12Q6 -10 1 3Z M-3 12Q-16 11 -21 -2Q-8 -1 -3 12Z',
}

export function paperCardImage(name: string): string | undefined {
  const info = Object.hasOwn(cardMeta, name) ? cardMeta[name] :
    Object.hasOwn(militaryRules, name) ? militaryRules[name] : undefined
  if (!info) return undefined
  const ink = elementalInk[name] ?? cardInk[info.type]
  return image(160, 224, `
    <title>${xml(name)}</title>
    <rect width="160" height="224" fill="#ece2c7"/>
    <path d="M0 143 57 119 90 132 160 91V224H0Z" fill="${ink}" opacity=".08"/>
    <path d="M0 164 54 145 91 153 160 130V224H0Z" fill="${ink}" opacity=".11"/>
    <g fill="none" stroke="${ink}">
      <rect x="7" y="7" width="146" height="210" rx="2" opacity=".4"/>
      <path d="M12 30V12H30 M130 12H148V30 M12 194V212H30 M130 212H148V194" stroke-width="2"/>
      <circle cx="80" cy="88" r="38" opacity=".28"/>
      <path d="${cardMark[name] ?? typeMark[info.type]}" transform="translate(80 88)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M47 143H69 M76 143l4 -4 4 4 -4 4Z M91 143h22" opacity=".65"/>
    </g>
  `)
}

export function heroSealImage(hero: Pick<Hero, 'name' | 'faction'>): string {
  const ink = campInk[hero.faction]
  const glyphs = Array.from(hero.name)
  const size = Math.min(35, Math.floor(95 / glyphs.length))
  const firstY = 78 - (glyphs.length - 1) * (size + 4) / 2
  const lettering = glyphs.map((glyph, i) =>
    `<text x="80" y="${firstY + i * (size + 4)}">${xml(glyph)}</text>`).join('')
  return image(160, 192, `
    <rect width="160" height="192" fill="${ink}"/>
    <path d="M0 147 38 127 60 137 95 111 113 123 160 93V192H0Z" fill="#172c2a" opacity=".34"/>
    <path d="M0 170 42 146 70 155 118 134 160 144V192H0Z" fill="#172c2a" opacity=".39"/>
    <g fill="none" stroke="#ebdaa5" opacity=".64">
      <rect x="7" y="7" width="146" height="178"/>
      <path d="M12 28V12H28 M132 12H148V28 M12 164V180H28 M132 180H148V164"/>
      <path d="M52 22H108V133L80 145 52 133Z"/>
    </g>
    <g fill="#fbefd2" text-anchor="middle" dominant-baseline="middle" font-family="${serif}" font-weight="bold" font-size="${size}">${lettering}</g>
    <rect x="116" y="105" width="21" height="24" rx="2" fill="#3a3028" stroke="#ddbc7b"/>
    <text x="126.5" y="121.5" fill="#f2dcaf" text-anchor="middle" font-family="${serif}" font-size="14">${hero.faction}</text>
  `)
}
