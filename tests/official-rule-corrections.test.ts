import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from '../game/card-test-support'
import { view } from '../game/engine'
import { cardMeta } from '../game/catalog'
import { skill } from '../game/shared'

test('雷包首印镇骨在五张以上仍按郝昭的实际手牌数补牌或弃牌', () => {
  for (const before of [2,5,6,7,8]) {
    const g = table()
    g.ruleset = 'all'
    g.players[0].hero = '郝昭'
    for (let i = 0; i < 7; i++) give(g, 0, '杀')
    for (let i = 0; i < before; i++) give(g, 1, '闪')
    run(g, { k:'tBalance', seat:0, to:1 })
    if (before > 7) pick(g, 'card:' + g.players[1].hand[0])
    assert.equal(g.players[1].hand.length, 7)
  }
})

test('界铁骑只封非锁定技，界法正与法正按同名恩怨的不同版次处理', () => {
  const g = table()
  g.ruleset = 'all'
  g.turn.btSilenced = {1:true}
  for (const [hero, name, active] of [
    ['卧龙诸葛亮','八阵',true], ['徐庶','无言',true], ['陈宫','智迟',true],
    ['法正','恩怨',true], ['界法正','恩怨',false], ['徐庶','举荐',false],
  ] as const) {
    g.players[1].hero = hero
    assert.equal(skill(g,1,name), active, hero + ' · ' + name)
  }
})

test('首印立军：吴将用诸葛连弩连续出杀，每张结算后都能交给主公孙亮', () => {
  const g = table()
  g.ruleset = 'all'
  g.players[0].hero = '孙亮'
  g.players[0].faction = '吴'
  g.players[1].faction = '吴'
  g.active = 1
  give(g, 1, '诸葛连弩', 'equip')
  const slashes = [give(g, 1, '杀'), give(g, 1, '杀')]
  for (const [index, id] of slashes.entries()) {
    play(g, id, 1)
    pick(g, 'seat:2')
    assert.equal(g.decision?.seat, 1)
    assert.equal(g.decision?.skillContext?.skill, '立军')
    pick(g, 'invoke')
    assert.equal(g.decision?.seat, 0)
    assert.ok(g.players[0].hand.includes(id))
    pick(g, index === 0 ? 'pass' : 'invoke')
  }
  assert.equal(g.players[1].hand.length, 1)
  assert.equal(g.players[2].hp, 2)
})

test('陆绩死亡移去全场橘，已获橘者随后正常受伤，旁观状态同步消失', () => {
  const g = table()
  g.ruleset = 'all'
  g.players[1].hero = '陆绩'
  g.players[1].flags.oranges = 2
  g.players[2].flags.oranges = 3
  g.players[4].flags.oranges = 1
  run(g, { k:'forestDeath', to:1, direct:true })
  assert.equal(g.players[1].alive, false)
  for (const p of g.players) assert.equal(p.flags.oranges, undefined)
  assert.ok(view(g, null).players.every(p => !p.statuses?.some(s => s.id === 'oranges')))
  run(g, { k:'damage', from:0, to:2, n:1, name:'杀' })
  assert.equal(g.players[2].hp, 3)
})

test('闪电牌文和实际伤害均为无来源的雷电，伤害会传导', () => {
  const g = table()
  g.players[0].flags.chained = true
  g.players[1].flags.chained = true
  const lightning = give(g, 0, '闪电', 'judge')
  const judgment = g.cards.find(c => c.suit === '黑桃' && c.rank === 2)!
  assert.match(cardMeta.闪电.description, /3点无来源的雷电伤害/)
  run(g, { k:'cardDelayedResult', seat:0, name:'闪电', delayCard:lightning, card:judgment.id })
  assert.deepEqual(g.players.slice(0,2).map(p => p.hp), [1,1])
})
