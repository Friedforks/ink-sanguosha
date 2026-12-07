import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from './card-test-support'
import { view } from './engine'
import { effectiveSuit, emit, remove } from './shared'
import { reveal, revealWindow, judgmentOutcome } from './reveals'
import { modelTable } from '../server/model-context'
import type { Game } from './types'

const rows = (g: Game) => view(g, null).reveals
const faces = (g: Game) => rows(g).map((r) => r.cards.map((c) => c.id))

test('判定先翻牌，两次真实改判后公布结果，红颜改变有效花色', () => {
  const g = table()
  g.ruleset = 'expansion'
  g.players[0].hero = '司马懿'
  g.players[1].hero = '张角'
  g.players[2].hero = '小乔'
  const one = give(g, 0, '桃'),
    two = give(g, 1, '杀', 'hand', '黑桃'),
    hidden = give(g, 0, '闪')
  const original = g.pile.at(-1)!
  run(g, {
    k: 'judge',
    seat: 2,
    then: { k: 'windLightningResult', seat: 1, to: 2 },
  })
  assert.deepEqual(faces(g), [[original]])
  pick(g, 'card:' + one)
  assert.deepEqual(faces(g), [[original], [original, one]])
  const loaded: Game = JSON.parse(JSON.stringify(g))
  pick(loaded, 'card:' + two)
  assert.deepEqual(faces(loaded), [
    [original],
    [original, one],
    [one, two],
    [two],
  ])
  const feed = rows(loaded)
  assert.deepEqual(
    feed.map((r) => r.step),
    ['judge', 'replace', 'replace', 'result'],
  )
  assert.ok(feed.every((r) => r.group === feed[0].seq && r.seat === 2))
  assert.match(feed.at(-1)!.note!, /红颜视为红桃.*未命中/)
  assert.equal(loaded.players[2].hp, 4)
  assert.ok(!feed.some((r) => r.cards.some((c) => c.id === hidden)))
  assert.deepEqual(view(loaded, 0).reveals, view(loaded, 2, true).reveals)
})

test('乐不思蜀先亮出延时锦囊，再翻判定牌，最终结果与真实跳过阶段一致', () => {
  const g = table(),
    delayed = give(g, 1, '乐不思蜀', 'judge')
  const miss = give(g, 2, '杀', 'hand', '黑桃')
  remove(g, miss)
  g.pile.push(miss)
  run(g, { k: 'delayed', seat: 1, card: delayed })
  assert.deepEqual(
    rows(g).map((r) => r.step),
    ['resolve', 'judge', 'result'],
  )
  assert.deepEqual(faces(g), [[delayed], [miss], [miss]])
  assert.match(rows(g).at(-1)!.note!, /跳过出牌阶段/)
  assert.equal(g.turn.skipPlay, true)
})

test('五谷初始牌不因后续选择突变，依席位记取牌，也记录无人领取的剩余牌', () => {
  const g = table(),
    card = give(g, 0, '五谷丰登')
  play(g, card)
  const frame = rows(g).at(-1)!
  assert.equal(frame.step, 'show')
  assert.equal(frame.cards.length, 5)
  for (let i = 0; i < 5; i++) pick(g, 'pick:' + frame.cards[i].id)
  const picks = rows(g).filter((r) => r.step === 'pick')
  assert.deepEqual(
    picks.map((r) => [r.seat, r.cards[0].id, r.group]),
    frame.cards.map((c, i) => [i, c.id, frame.seq]),
  )
  assert.equal(rows(g).find((r) => r.step === 'show')!.cards.length, 5)
  run(
    g,
    { k: 'cardHarvest', from: 0, card, count: 3 },
    { k: 'cardHarvestEnd', card },
  )
  const last = rows(g).at(-1)!
  assert.equal(last.step, 'discard')
  assert.equal(last.cards.length, 3)
  assert.ok(last.cards.every((c) => g.discard.includes(c.id)))
})

test('杀和对方打出的闪都保留，转化牌保留实际花色、点数与声明', () => {
  const g = table(),
    slash = give(g, 0, '杀'),
    evade = give(g, 1, '闪')
  run(g, { k: 'cardCommit', name: '杀', from: 0, chosen: [1], costs: [slash] })
  pick(g, 'card:' + evade)
  assert.deepEqual(
    rows(g).map((r) => [r.step, r.title, r.seat, r.cards[0].id]),
    [
      ['use', '杀', 0, slash],
      ['respond', '闪', 1, evade],
    ],
  )
  const peach = give(g, 0, '桃')
  run(g, {
    k: 'cardCommit',
    name: '杀',
    from: 0,
    chosen: [1],
    costs: [peach],
    conversion: '武圣',
  })
  const converted = rows(g).at(-1)!
  assert.equal(converted.cards[0].name, '桃')
  assert.match(converted.note!, /武圣.*作为「杀」/)
})

test('拼点在双方锁定前不亮首张，公开时同时展示席位和两张牌', () => {
  const g = table(),
    a = give(g, 0, '杀'),
    b = give(g, 1, '闪')
  run(g, { k: 'fireContestPick', seat: 0, picker: 0, to: 1, name: '天义' })
  pick(g, 'card:' + a)
  assert.deepEqual(rows(g), [])
  pick(g, 'card:' + b)
  assert.deepEqual(faces(g), [[a, b]])
  assert.deepEqual(rows(g)[0].captions, ['甲', '乙'])
})

test('攻心私看整手、只公开指定红桃，观星、审时、七星都不会写入公开亮牌', () => {
  const g = table(),
    red = give(g, 1, '桃', 'hand', '红桃'),
    secret = give(g, 1, '杀', 'hand', '黑桃')
  run(g, { k: 'windInspect', seat: 0, to: 1 })
  assert.deepEqual(rows(g), [])
  assert.ok(g.decision!.skillContext!.revealed?.includes(secret))
  pick(g, 'card:' + red)
  assert.deepEqual(faces(g), [[red]])
  const known = modelTable(g, 2, false)
  assert.deepEqual(
    known.history.timeline.filter((r) => r[1] === 'reveal').length,
    1,
  )
  assert.ok(!('reveals' in known))
  for (const task of [
    { k: 'stargaze', seat: 0 },
    { k: 'godsFirstStars', seat: 0 },
    { k: 'shadowSee', seat: 0, to: 1 },
  ]) {
    const hiddenGame = table()
    give(hiddenGame, 0, '闪')
    give(hiddenGame, 1, '桃')
    run(hiddenGame, task)
    assert.deepEqual(rows(hiddenGame), [])
    assert.ok(
      !modelTable(hiddenGame, 2, false).history.timeline.some(
        (r) => r[1] === 'look',
      ),
    )
    assert.ok(
      modelTable(hiddenGame, 0, false).history.timeline.some(
        (r) => r[1] === 'look',
      ),
    )
  }
})

test('火攻、反间、再起、涉猎、不屈、明任和化身展示实际确认的牌', () => {
  const g = table(),
    a = give(g, 0, '桃', 'hand', '红桃'),
    b = give(g, 1, '杀')
  g.ruleset = 'expansion'
  g.players[4].hero = '周泰'
  run(g, { k: 'militaryReveal', from: 2, to: 1 })
  assert.deepEqual(rows(g), [])
  pick(g, 'card:' + b)
  assert.deepEqual(faces(g), [[b]])
  run(g, { k: 'guessSuit', seat: 0, to: 1, suit: '红桃' })
  assert.equal(rows(g).at(-1)!.cards[0].id, a)
  g.players[2].hp = 2
  run(g, { k: 'forestRise', seat: 2 })
  assert.equal(rows(g).at(-1)!.cards.length, 2)
  run(g, { k: 'windHunt', seat: 3 })
  assert.equal(rows(g).at(-1)!.cards.length, 5)
  while (g.decision) pick(g, g.decision.options[0].id)
  assert.equal(rows(g).at(-1)!.step, 'pick')
  g.players[4].hp = 0
  run(g, { k: 'windWound', seat: 4 })
  assert.equal(rows(g).at(-1)!.title, '不屈')
  const ren = give(g, 0, '杀')
  run(g, { k: 'shadowPutRen', seat: 0, card: ren })
  assert.equal(rows(g).at(-1)!.cards[0].id, ren)
  run(g, { k: 'mountBecome', seat: 0, hero: '司马懿', name: '鬼才' })
  assert.equal(rows(g).at(-1)!.hero, '司马懿')
  assert.deepEqual(rows(g).at(-1)!.cards, [])
})

test('蛊惑扣牌时所有人只看到声明，逐席质疑结束才亮出实牌一次', () => {
  const g = table(),
    id = give(g, 0, '桃')
  run(g, {
    k: 'cardCommit',
    from: 0,
    name: '杀',
    chosen: [1],
    costs: [id],
    windBluff: true,
  })
  for (let i = 1; i < 5; i++) {
    assert.deepEqual(rows(g), [])
    pick(g, 'pass')
  }
  assert.equal(
    rows(g).filter((r) => r.cards.some((c) => c.id === id)).length,
    1,
  )
  assert.equal(rows(g)[0].title, '蛊惑')
  assert.match(rows(g)[0].note!, /声明杀/)
})

test('亮牌有界且编号单调，完整牌面已进入跨席公共记忆，旧房间空记录可继续', () => {
  const g = table(),
    id = g.pile[0]
  delete g.reveals
  assert.deepEqual(rows(g), [])
  for (let i = 0; i < revealWindow + 6; i++) reveal(g, 'show', '测试', [id])
  for (let i = 0; i < 52; i++) emit(g, { type: 'status', label: '其他动作' })
  assert.equal(rows(g).length, revealWindow)
  assert.equal(rows(g)[0].seq, 7)
  assert.equal(rows(g).at(-1)!.seq, revealWindow + 6)
  assert.equal(rows(g).at(-1)!.publicOrder! + 52,g.events!.at(-1)!.publicOrder)
  // A room saved before publicOrder was added keeps both original cursors.
  const restored: Game = JSON.parse(JSON.stringify(g))
  for(const row of restored.events!)delete row.publicOrder
  for(const row of restored.reveals!)delete row.publicOrder
  const nextOrder=restored.events!.at(-1)!.seq+restored.reveals!.at(-1)!.seq+1
  emit(restored,{type:'status',label:'公开状态'})
  reveal(restored,'show','公开牌',[id])
  assert.deepEqual([restored.events!.at(-1)!.publicOrder, restored.reveals!.at(-1)!.publicOrder],[nextOrder,nextOrder+1])
  assert.equal(
    modelTable(g, 1, false).history.timeline.filter((r) => r[1] === 'reveal')
      .length,
    revealWindow + 6,
  )
  assert.ok(
    judgmentOutcome(g, 0, id, { k: 'custom' }).includes(
      effectiveSuit(g, 0, id),
    ),
  )
})
