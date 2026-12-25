import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { kingdomHeroes } from '../game/kingdoms-catalog'
import { mythologyNames, mythologyHeroes, heroes, mobileHeroes } from '../game/catalog'
import { FAME_2015_PACK, fame2015CandidateEnabled, fame2015HeroAsset } from '../game/expansions/fame-2015-candidate'
import { createPortraitResolver, heroImage, portraitByIndex } from '../app/game-ui/public-portrait'

const base = new URL('../', import.meta.url)
const manifest = new URL('art/portrait-atlases.json', base)
const strict = process.env.INK_REQUIRE_PORTRAITS === '1'
const xiahou = '夏侯氏'
const xiahouFile = '/assets/heroes/590f-4faf-6c0f.webp'
const hasXiahou = existsSync(new URL('public' + xiahouFile, base))

function atlasNames() {
  const sheets = JSON.parse(readFileSync(manifest, 'utf8')) as {
    file: string
    names: string[]
    rows: number
    columns: number
  }[]
  return sheets.flatMap((sheet) => {
    assert.ok(existsSync(new URL(sheet.file, base)), sheet.file)
    assert.equal(sheet.names.length, sheet.rows * sheet.columns, sheet.file)
    return sheet.names
  })
}

test('夏侯氏的独立立绘在两种名录中使用相同编号，缺图时只显示本人的姓名势力印', () => {
  const classic = heroes.filter(h => h.pack === FAME_2015_PACK)
  assert.deepEqual(classic.map(h => [h.name, h.portrait]), fame2015CandidateEnabled() ? [[xiahou, 600]] : [])
  const mobile = mobileHeroes.find(h => h.heroId === 'mobile:identity:189')
  assert.equal(mobile?.name, xiahou)
  assert.equal(mobile?.portrait, 600)
  assert.equal(portraitByIndex(600)?.name, xiahou)
  assert.equal(fame2015HeroAsset(xiahou), xiahouFile)
  const seal = createPortraitResolver([])(xiahou)
  assert.ok(seal.startsWith('data:image/svg+xml'))
  for (const letter of xiahou + '蜀') assert.ok(decodeURIComponent(seal).includes('>' + letter + '</text>'))
  if (strict) assert.ok(hasXiahou, xiahouFile)
  assert.equal(heroImage(xiahou).split('?')[0], hasXiahou ? xiahouFile : seal)
})

test('旧图集的 121 幅原稿与原编号保持一致，追加立绘也使用独立单帧 WebP', () => {
  assert.equal(mythologyHeroes.length, 85)
  const versions = [...heroes.filter(h => h.pack !== FAME_2015_PACK), ...kingdomHeroes]
  const names = new Set(versions.map(h => h.name.replace(/^(?:界|SP)/, '')))
  assert.equal(names.size, 121)
  assert.ok(!names.has(xiahou))
  // Freeze the name-to-index mapping, independent of the draft order and the candidate switch.
  const ids = versions.map(h => [h.name, h.portrait]).sort()
  assert.equal(createHash('sha256').update(JSON.stringify(ids)).digest('hex'),
    '6d3c3ede43ccbce31c0b2a733c828e6e38415e81b026d09a3079e741d85e85cc')
  assert.equal(heroes.filter((h) => h.pack === 'standard').length, 25)
  for (const pack of Object.keys(mythologyNames)) {
    const group = heroes.filter((h) => h.pack === pack)
    assert.equal(group.length, 10, pack)
    assert.equal(group.filter((h) => h.faction === '神').length, 2, pack)
  }
  // A source-only publication omits both the manifest and its original sheets.
  const sourceOnly = !strict && !existsSync(manifest) && !existsSync(new URL('art/hero-sheets/', base))
  const painted = sourceOnly
    ? [...names].filter(name => !heroImage(name).startsWith('data:image/svg+xml'))
    : atlasNames()
  if (!sourceOnly) {
    assert.equal(painted.length, names.size)
    assert.deepEqual(new Set(painted), names)
  }
  if (hasXiahou) painted.push(xiahou)
  const hashes = new Set<string>()
  for (const name of painted) {
    const stem = Array.from(name, (ch) =>
      ch.codePointAt(0)!.toString(16),
    ).join('-')
    const file = '/assets/heroes/' + stem + '.webp'
    assert.equal(heroImage(name).split('?')[0], file, name)
    const bytes = readFileSync(new URL('public' + file, base))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', name)
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, name)
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', name)
    let frames = 0
    for (let offset = 12; offset < bytes.length;) {
      const chunk = bytes.toString('ascii', offset, offset + 4)
      const size = bytes.readUInt32LE(offset + 4)
      assert.ok(size > 0 && offset + 8 + size <= bytes.length, name)
      assert.ok(chunk !== 'ANIM' && chunk !== 'ANMF', name)
      if (chunk === 'VP8 ' || chunk === 'VP8L') frames++
      offset += 8 + size + (size % 2)
    }
    assert.equal(frames, 1, name)
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size, painted.length)
})
