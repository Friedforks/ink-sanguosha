import assert from 'node:assert/strict'
import test from 'node:test'
import {give, pick, play, run, table} from '../game/card-test-support'
import {createGame, getDecision} from '../game/engine'
import {showKingdom} from '../game/kingdoms'
import {journal} from '../game/match-memory'
import {pendingJudgment} from '../game/reveals'
import {remove} from '../game/shared'
import type {Game} from '../game/types'
import {modelTable} from '../server/model-context'
import {modelDecision} from '../server/model-decision'

function payload(g: Game) {
  const d = getDecision(g)!
  const board = modelTable(g, d.seat, false)
  return modelDecision(d, board, undefined, pendingJudgment(g, d.seat))
}

test('张角闪开一号席的杀后雷击三号席，四号席鬼才能分清同名角色与实际改判后果', () => {
  const g = table()
  g.ruleset = 'expansion'
  const lineup = ['张飞','张角','马超','司马懿','关羽']
  lineup.forEach((hero,i) => {g.players[i].hero = hero})
  g.players[1].name = g.players[2].name = '同名'
  const attack = give(g, 0, '杀')
  const dodge = give(g, 1, '闪')
  const spade = give(g, 3, '杀', 'hand', '黑桃')
  const kept = give(g, 3, '无中生有')
  const equipment = give(g, 3, '八卦阵', 'equip')
  const original = give(g, 4, '桃', 'hand', '红桃')
  remove(g, original)
  g.pile.push(original)
  play(g, attack)
  assert.equal(payload(g).judgment, undefined)
  pick(g, 'seat:1')
  pick(g, 'card:' + dodge)
  pick(g, 'target:2')
  const decision = payload(g)
  const judge = decision.judgment!
  assert.equal(decision.seat, 3)
  assert.deepEqual([judge.seat, judge.seatLabel, judge.reason, judge.card, judge.effectiveSuit],
    [2, '3号席', '雷击', g.cards[original], '红桃'])
  assert.match(judge.ifUnchanged, /未命中/)
  assert.deepEqual(decision.skillFocus.map(s => s.roles), [
    ['外层出牌者'], ['外层牌目标'], ['判定角色'], ['本席','改判者'], undefined,
  ])
  assert.deepEqual(decision.skillFocus[2].skills, ['马术','铁骑'])
  assert.deepEqual(judge.alternatives.map(a => a.optionId), ['card:' + spade, 'card:' + kept])
  assert.ok(!decision.options.some(o => o.id === 'card:' + equipment))
  assert.match(judge.alternatives[0].outcome, /两点雷电伤害/)
  assert.equal(pendingJudgment(g, 2), undefined)
  const outsider = modelTable(g, 2, false)
  assert.equal(outsider.players[3].hand, undefined)
  assert.equal(outsider.currentSkill, undefined)
  const passGame: Game = JSON.parse(JSON.stringify(g))
  delete passGame.decision!.skillContext
  assert.deepEqual(payload(passGame).judgment, judge)
  pick(passGame, 'pass')
  assert.equal(passGame.players[2].hp, 4)
  assert.equal(passGame.reveals!.findLast(r => r.step === 'result')!.note, judge.ifUnchanged)
  pick(g, 'card:' + spade)
  assert.deepEqual(g.players.map(p => p.hp), [4,4,2,4,4])
  assert.equal(g.reveals!.findLast(r => r.step === 'result')!.note, judge.alternatives[0].outcome)
})

test('界司马懿可用装备改判，下一位鬼道看到已替换的现判定牌和自己的合法黑牌', () => {
  const g = table()
  g.ruleset = 'all'
  g.players[1].hero = '界司马懿'
  g.players[2].hero = '张角'
  const equipment = give(g, 1, '八卦阵', 'equip')
  const black = give(g, 2, '杀', 'hand', '黑桃')
  give(g, 2, '桃', 'hand', '红桃')
  run(g, {k:'judge', seat:0, then:{k:'windLightningResult', seat:2, to:0}})
  const first = payload(g)
  assert.equal(first.seat, 1)
  assert.deepEqual(first.judgment!.alternatives.map(a => a.optionId), ['card:' + equipment])
  pick(g, 'card:' + equipment)
  const second = payload(g)
  assert.equal(second.seat, 2)
  assert.deepEqual(second.judgment!.card, g.cards[equipment])
  assert.deepEqual(second.judgment!.alternatives.map(a => a.optionId), ['card:' + black])
  pick(g, 'card:' + black)
  assert.equal(g.players[0].hp, 2)
  assert.ok(g.players[2].hand.includes(equipment))
})

test('国战暗置司马懿能按被判定者红颜预判，其他席位看不到新暗将、手牌与改判选项', () => {
  const g = createGame(['甲','乙','丙','丁','戊'], 42, 'standard', 'random', 'kingdoms')
  g.phase = '出牌阶段'; g.active = 0; g.stack = []; g.decision = null; journal(g).rows = []
  const pairs = [['张飞','关羽'],['刘备','甘夫人'],['小乔','周瑜'],['司马懿','曹仁'],['貂蝉','吕布']]
  for (const [i, [head, deputy]] of pairs.entries()) {
    Object.assign(g.players[i], {hero:'', faction:'', role:'', flags:{}, hp:4, maxHp:4,
      kingdom:{head, deputy, headShown:false, deputyShown:false}})
  }
  showKingdom(g, 2, ['head'], true)
  const spade = give(g, 3, '杀', 'hand', '黑桃')
  run(g, {k:'judge', seat:2, then:{k:'windLightningResult', seat:1, to:2}})
  const decision = payload(g)
  assert.deepEqual(decision.skillFocus[2].skills, ['天香','红颜'])
  assert.deepEqual(decision.skillFocus[4].skills, [])
  assert.equal(decision.judgment!.alternatives[0].effectiveSuit, '红桃')
  assert.match(decision.judgment!.alternatives[0].outcome, /红颜视为红桃.*未命中/)
  assert.equal(g.decision!.privateToActor, true)
  assert.equal(pendingJudgment(g, 4), undefined)
  const before = modelTable(g, 4, true)
  assert.deepEqual(before.players[3].skills, [])
  assert.equal(before.players[3].hand, undefined)
  assert.equal(before.currentSkill, undefined)
  assert.doesNotMatch(JSON.stringify(before), /司马懿|鬼才/)
  const passGame: Game = JSON.parse(JSON.stringify(g))
  pick(passGame, 'pass')
  assert.equal(passGame.players[3].kingdom!.headShown, false)
  pick(g, 'card:' + spade)
  assert.equal(g.players[3].kingdom!.headShown, true)
  assert.equal(g.players[2].hp, 4)
  assert.ok(modelTable(g, 4, false).players[3].skills.some(s => s.name === '鬼才'))
})
