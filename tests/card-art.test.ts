import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { kingdomDeck } from '../game/kingdoms-deck'
import { militaryDeck } from '../game/military-deck'
import { cardMeta, deck } from '../game/catalog'

test('每张实体牌的牌名都有独立的原画、缩略图和效果说明', () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL('../art/card-paintings.json', import.meta.url),
      'utf8',
    ),
  ) as {
    paintings: { name: string; file: string }[]
  }
  const names = manifest.paintings.map((p) => p.name)
  assert.deepEqual(new Set(names), new Set([...deck,...militaryDeck,...kingdomDeck].map((card) => card.name)))
  assert.equal(names.length, new Set(names).size)
  const hashes = new Set<string>()
  for (const { name, file } of manifest.paintings) {
    assert.ok(cardMeta[name].description)
    for (const directory of ['', 'thumbs/']) {
      const bytes = readFileSync(
        new URL(
          '../public/assets/cards/' + directory + file + '.webp',
          import.meta.url,
        ),
      )
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
      if (!directory)
        hashes.add(createHash('sha256').update(bytes).digest('hex'))
    }
  }
  assert.equal(hashes.size, names.length)
})
