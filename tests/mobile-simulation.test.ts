import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../game/engine'
import { caseIndex, caseSpec, checkCardOwnership, simulateCase } from '../scripts/simulate-mobile'

test('单版筛选保留原局号，两个版本使用配对种子与选将方式', () => {
  for (const offset of [0, 16, 9999, 10000, 11111]) {
    const mobile = caseSpec(caseIndex(offset, 'mobile'))
    const classic = caseSpec(caseIndex(offset, 'classic'))
    assert.equal(mobile.edition, 'mobile')
    assert.equal(classic.edition, 'classic')
    assert.deepEqual(classic, { ...mobile, index: mobile.index + 10000, edition: 'classic' })
    assert.equal(caseIndex(offset, 'both'), offset)
  }
})

test('整局复现编号同时固定选将、操作与洗牌，断点复原保持终局一致', () => {
  for (const index of [0, 5, 8, 12, 26, 10012, 10026]) {
    const { mode, size } = caseSpec(index)
    const resumed = simulateCase(index)
    const direct = simulateCase(index, false)
    assert.ok(resumed.reloads > 0)
    assert.equal(resumed.digest, direct.digest)
    assert.equal(resumed.steps, direct.steps)
    assert.equal(resumed.players.length, mode === 'kingdoms' ? size * 2 : size)
    assert.deepEqual(resumed.players, direct.players)
    if (mode === 'kingdoms') {
      assert.equal(resumed.players.filter(p => p.slot === 'head').length, size)
      assert.equal(resumed.players.filter(p => p.slot === 'deputy').length, size)
    }
  }
})

test('守恒核验识别特殊牌区里的零号实体牌、重复、缺失和越界', () => {
  const game = createGame(['甲', '乙', '丙', '丁', '戊'], 71)
  const flags = game.players[0].flags
  game.pile.splice(game.pile.indexOf(0), 1)
  flags.ren = 0
  flags.mobileBrush = { card: game.pile.pop() }
  flags.kgLuoshenReserve = [game.pile.pop()]
  checkCardOwnership(game)
  game.players[1].hand.push(0)
  assert.throws(() => checkCardOwnership(game), /实体牌重复 0/)
  game.players[1].hand.pop()
  delete flags.ren
  assert.throws(() => checkCardOwnership(game), /实体牌丢失 0/)
  flags.ren = game.cards.length
  assert.throws(() => checkCardOwnership(game), /无效实体牌/)
})
