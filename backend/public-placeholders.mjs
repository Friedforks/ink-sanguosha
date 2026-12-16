// The public checkout doesn't include these optional portrait originals.
// Build deterministic name cards without overwriting locally supplied art.
import { access, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const names = ["伏完","何太后","兀突骨","全琮","公孙渊","关平","凌操","刘焉","刘繇","刘谌","势邓艾","势魏延","SP孙尚香","吴懿","周仓","周鲂","夏侯氏","夏侯霸","孙休","孙登","张宝","张嶷","张翼","戏志才","曹休","曹冲","曹叡","曹婴","曹洪","朱治","李丰","李傕","李儒","李通","杨修","樊稠","沙摩柯","沮授","满宠","潘璋马忠","界孙权","留赞","神姜维","神郭嘉","秦宓","程昱","糜竺","臧霸","蔡邕","诸葛恪","诸葛瑾","诸葛诞","谋诸葛亮","郭图逢纪","郭淮","钟繇","陈群","陈震","顾雍","马云騄","马忠","马良","马钧","骆统","魔司马懿","魔吕布","魔孙权","魔貂蝉","麹义"]
const folder = fileURLToPath(new URL('../public/assets/heroes/', import.meta.url))
await mkdir(folder, { recursive: true })
let sharp
for (const name of names) {
  const stem = Array.from(name, c => c.codePointAt(0).toString(16)).join('-')
  const output = path.join(folder, stem + '.webp')
  try { await access(output); continue } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  sharp ??= (await import('sharp')).default
  const hue = ['#25463f','#343e55','#5d3632','#413749'][name.codePointAt(0) % 4]
  const glyphs = Array.from(name)
  const size = Math.min(72, 275 / glyphs.length)
  const letters = glyphs.map((char, i) =>
    `<text x="160" y="${235 + (i - (glyphs.length - 1) / 2) * size * 1.1}" text-anchor="middle">${char}</text>`
  ).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="432" viewBox="0 0 320 432">
    <rect width="320" height="432" fill="${hue}"/>
    <path d="M0 400L97 306L163 367L238 291L320 388V432H0Z" fill="#000" opacity=".15"/>
    <g fill="none" stroke="#c9aa70"><rect x="14" y="14" width="292" height="404" stroke-width="3"/>
      <rect x="21" y="21" width="278" height="390"/><path d="M134 49H186M134 383H186"/></g>
    <g fill="#fff1ce" font-family="serif" font-size="${size}">${letters}</g></svg>`
  const image = await sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer()
  try { await writeFile(output, image, {flag:'wx'}) } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
}
