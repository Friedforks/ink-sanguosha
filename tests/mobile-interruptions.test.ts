import test from 'node:test'
import assert from 'node:assert/strict'
import { give, pick, run, table } from '../game/card-test-support'
import { applyCardBatch, createGame, getDecision } from '../game/engine'

test('国战 · 三尖两刃刀支付最后一张手牌后不再询问烈刃；仍有手牌时允许拼点', () => {
  for (const extra of [false, true]) {
    const game = createGame(['甲', '乙', '丙', '丁'], 77, 'standard', 'random', 'kingdoms')
    game.stack = []
    game.decision = null
    game.active = 0
    game.phase = '出牌阶段'
    const pairs = [['祝融', '刘备'], ['曹操', '张辽'], ['甘宁', '孙权'], ['袁绍', '吕布']]
    for (const [i, player] of game.players.entries()) {
      const [head, deputy] = pairs[i]
      Object.assign(player, {
        hero: head, hp: 4, maxHp: 4, flags: {},
        kingdom: { head, deputy, headShown: true, deputyShown: false },
      })
    }
    give(game, 0, '三尖两刃刀', 'equip')
    const price = give(game, 0, '闪')
    give(game, 1, '杀')
    if (extra) give(game, 0, '杀')
    run(game, { k: 'forestSourceDamage', name: '杀', from: 0, to: 1 })
    pick(game, 'seat:2')
    pick(game, 'card:' + price)
    assert.equal(game.players[2].hp, 3)
    if (extra) {
      pick(game, 'invoke')
      const decision = getDecision(game)
      assert.equal(decision?.options.length, 1)
      assert.match(decision!.prompt, /烈刃.*选择一张手牌/)
    } else {
      assert.equal(game.decision, null)
      assert.equal(game.stack.length, 0)
    }
  }
})

test('伤逝 · 逐张与批量弃牌都先完成同一次手牌上限检查，再补牌一次', () => {
  for (const batch of [false, true]) {
    let game = table()
    game.ruleset = 'all'
    Object.assign(game.players[0], { hero: '张春华', hp: 1, maxHp: 4 })
    const cards = [give(game, 0, '杀'), give(game, 0, '闪')]
    give(game, 0, '桃')
    run(game, { k: 'discardPhase', seat: 0 })
    if (batch) {
      const next = applyCardBatch(game, 0, game.decision!.id, cards)
      assert.ok(next)
      game = next
    } else {
      pick(game, 'card:' + cards[0])
      game = JSON.parse(JSON.stringify(game))
      assert.match(game.decision!.prompt, /还需弃 1 张/)
      pick(game, 'card:' + cards[1])
    }
    assert.match(game.decision!.prompt, /伤逝/)
    pick(game, 'invoke')
    assert.deepEqual(game.turn.phaseDiscards, cards)
    assert.equal(game.players[0].hand.length, 3)
    assert.equal(game.decision, null)
    assert.equal(game.stack.length, 0)
  }
})
