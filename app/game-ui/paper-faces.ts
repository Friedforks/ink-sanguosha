import { cardMeta, type CardType, type Hero } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'

const campInk: Record<Hero['faction'], string> = {
  魏: '#405f70', 蜀: '#81483c', 吴: '#405f51', 群: '#685746', 神: '#76612e',
}
const cardInk: Record<CardType, string> = {
  基本: '#934b37', 锦囊: '#49624e', 延时: '#685b75', 武器: '#495b63',
  防具: '#816232', '+1马': '#786149', '-1马': '#894f39',
}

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

export function paperCardImage(name: string): string | undefined {
  const info = Object.hasOwn(cardMeta, name) ? cardMeta[name] :
    Object.hasOwn(militaryRules, name) ? militaryRules[name] : undefined
  if (!info) return undefined
  const ink = cardInk[info.type]
  return image(160, 224, `
    <rect width="160" height="224" fill="#ece2c7"/>
    <path d="M0 143 57 119 90 132 160 91V224H0Z" fill="${ink}" opacity=".08"/>
    <path d="M0 164 54 145 91 153 160 130V224H0Z" fill="${ink}" opacity=".11"/>
    <g fill="none" stroke="${ink}">
      <rect x="7" y="7" width="146" height="210" rx="2" opacity=".4"/>
      <path d="M12 30V12H30 M130 12H148V30 M12 194V212H30 M130 212H148V194" stroke-width="2"/>
      <circle cx="80" cy="88" r="38" opacity=".28"/>
      <path d="${typeMark[info.type]}" transform="translate(80 88)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <text x="80" y="157" fill="${ink}" text-anchor="middle" font-family="${serif}" font-size="${name.length > 3 ? 23 : 28}" font-weight="bold">${xml(name)}</text>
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
