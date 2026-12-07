import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardMeta, deck } from '../game/catalog'
import { kingdomDeck } from '../game/kingdoms-catalog'
import { militaryDeck } from '../game/military-deck'
import { militaryRules } from '../game/derived-card-rules'
import { paperCardImage } from '../app/game-ui/paper-faces'

test('每种实体牌和技能衍生牌自带可区分的纸面和独立效果说明', () => {
  const physicalNames = [...new Set([...deck,...militaryDeck,...kingdomDeck].map(card => card.name))]
  assert.deepEqual(new Set(physicalNames), new Set(Object.keys(cardMeta)))
  const all = {...cardMeta, ...militaryRules}
  const faces = new Set<string>()
  for (const [name, info] of Object.entries(all)) {
    const image = paperCardImage(name)
    assert.ok(image && image.startsWith('data:image/svg+xml,'), name)
    assert.ok(decodeURIComponent(image).includes('<title>'+name+'</title>'), name)
    assert.ok(info.description)
    faces.add(image)
  }
  assert.equal(faces.size, Object.keys(all).length)
  assert.equal(paperCardImage('__proto__'), undefined)
})

test('普通杀、火杀与雷杀在隐藏文字和颜色时仍有各自的轮廓', () => {
  const shapes = ['杀', '火杀', '雷杀'].map(name =>
    decodeURIComponent(paperCardImage(name)!).replace(/<title>.*?<\/title>/, '').replace(/#[a-f\d]{6}/gi, '#000000'))
  assert.equal(new Set(shapes).size, 3)
})
