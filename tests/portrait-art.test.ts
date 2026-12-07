import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mythologyNames, mythologyHeroes, heroes } from '../game/catalog'
import { heroSealImage } from '../app/game-ui/paper-faces'

test('所有名册武将都可使用内置名号与势力标识', () => {
  assert.equal(mythologyHeroes.length, 85)
  assert.equal(heroes.filter(hero => hero.pack === 'standard').length, 25)
  for (const pack of Object.keys(mythologyNames)) {
    const group = heroes.filter(hero => hero.pack === pack)
    assert.equal(group.length, 10, pack)
    assert.equal(group.filter(hero => hero.faction === '神').length, 2, pack)
  }
  const faces = new Set<string>()
  for (const hero of heroes) {
    const image = heroSealImage(hero)
    assert.ok(image.startsWith('data:image/svg+xml,'))
    const glyphs = [...decodeURIComponent(image).matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
      .map(match => match[1]).join('')
    assert.equal(glyphs, hero.name + hero.faction)
    faces.add(image)
  }
  assert.equal(faces.size, heroes.length)
})
