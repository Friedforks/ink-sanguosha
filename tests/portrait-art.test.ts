import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { kingdomHeroes } from '../game/kingdoms-catalog'
import { mythologyNames, mythologyHeroes, heroes } from '../game/catalog'

test('武将名录与绘制原稿逐人对应，牌桌使用单帧 WebP', () => {
  const base = new URL('../', import.meta.url)
  const json = readFileSync(new URL('art/portrait-atlases.json', base), 'utf8')
  const sheets = JSON.parse(json) as {
    file: string
    names: string[]
    rows: number
    columns: number
  }[]
  const painted = sheets.flatMap((sheet) => {
    assert.ok(existsSync(new URL(sheet.file, base)), sheet.file)
    assert.equal(sheet.names.length, sheet.rows * sheet.columns, sheet.file)
    return sheet.names
  })
  assert.equal(mythologyHeroes.length,85)
  const versions=[...heroes,...kingdomHeroes]
  const reference=(name:string)=>name.replace(/^(?:界|SP)/,'')
  assert.deepEqual(new Set(painted), new Set(versions.map(h=>reference(h.name))))
  assert.equal(heroes.filter((h) => h.pack === 'standard').length, 25)
  for (const pack of Object.keys(mythologyNames)) {
    const group = heroes.filter((h) => h.pack === pack)
    assert.equal(group.length, 10, pack)
    assert.equal(group.filter((h) => h.faction === '神').length, 2, pack)
  }
  const hashes = new Set<string>()
  for (const name of painted) {
    const stem = Array.from(name, (ch) =>
      ch.codePointAt(0)!.toString(16),
    ).join('-')
    const bytes = readFileSync(new URL('public/assets/heroes/' + stem + '.webp', base))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', name)
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', name)
    let frames = 0
    for (let offset = 12; offset < bytes.length;) {
      const chunk = bytes.toString('ascii', offset, offset + 4)
      const size = bytes.readUInt32LE(offset + 4)
      assert.ok(offset + 8 + size <= bytes.length, name)
      assert.ok(chunk !== 'ANIM' && chunk !== 'ANMF', name)
      if (chunk === 'VP8 ' || chunk === 'VP8L') frames++
      offset += 8 + size + (size % 2)
    }
    assert.equal(frames, 1, name)
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size, painted.length)
})
