import assert from 'node:assert/strict'
import test from 'node:test'
import { standardHeroes as heroes } from '../game/catalog'
import { conserved, give, pick, run, table } from '../game/card-test-support'
import { arrangeStargaze, getDecision, view } from '../game/engine'
import { humanDecision, skillClasses, validStargaze } from '../game/skill-ui'
import { moveStar } from '../app/game-ui/skill-layout'
import { makeRoom, project, syncTimer, type Room } from '../server/room'
import { handleTable, type Store } from '../server/table'

function ui(g: ReturnType<typeof table>) {
  return humanDecision(g, getDecision(g)!)
}
function stars() {
  const g = table()
  g.players[0].hero = '诸葛亮'
  const ids = g.pile.slice(-5).reverse()
  run(g, { k: 'stargazeOffer', seat: 0 })
  pick(g, 'invoke')
  const r = makeRoom('STARAA', 'u0', { size: 5 }, 1000)
  r.phase = 'playing'
  r.game = g
  r.members.watch = '观众'
  r.seats = g.players.map((p, i) => {
    r.members['u' + i] = p.name
    return { kind: 'human', owner: 'u' + i, name: p.name }
  })
  syncTimer(r, 1000)
  return { g, ids, r }
}
function store(initial: Room) {
  let rev = 0,
    room = structuredClone(initial)
  const db: Store = {
    async load() {
      return { room: structuredClone(room), rev }
    },
    async insert() {
      return false
    },
    async save(r, v) {
      if (v !== rev) return false
      room = structuredClone(r)
      rev++
      return true
    },
  }
  return { db, read: () => room }
}

test('技能操作分类按武将清单完整覆盖，并且锁定技没有可点击的发动选项', () => {
  const names = heroes.flatMap((h) => h.skills.map((s) => s.name)).sort()
  assert.equal(heroes.length, 25)
  assert.equal(names.length, 40)
  assert.ok(names.every(name=>Object.hasOwn(skillClasses,name)))
  for (const h of heroes) {
    const g = table()
    g.players[0].hero = h.name
    give(g, 0, '闪')
    run(g, { k: 'play', seat: 0 })
    for (const option of ui(g).options)
      if (option.skillName)
        assert.notEqual(skillClasses[option.skillName], '锁定')
  }
})
test('仁德追加牌和头像目标、离间双目标与已选成本只出现在操作者决策', () => {
  const { r } = stars(),
    g = table()
  r.game = g
  g.players[0].hero = '刘备'
  const first = give(g, 0, '闪'),
    second = give(g, 0, '桃')
  run(g, { k: 'play', seat: 0 })
  assert.equal(
    ui(g).options.find((o) => o.id === 'skill:仁德')?.skillName,
    '仁德',
  )
  pick(g, 'skill:仁德')
  pick(g, 'card:' + first)
  let d = project(r, 'u0', null).decision!
  assert.equal(d.skillUI?.mode, 'choose')
  assert.equal(d.skillUI.name, '仁德')
  assert.deepEqual(d.skillUI.selected, [first])
  assert.equal(d.options.find((o) => o.id === 'add:' + second)?.cardId, second)
  assert.deepEqual(
    d.options.flatMap((o) => o.targetSeat ?? []),
    [1, 2, 3, 4],
  )
  assert.equal(project(r, 'u1', 'all').decision, null)
  assert.equal(project(r, 'watch', 0).decision, null)
  pick(g, 'add:' + second)
  pick(g, 'target:3')
  assert.deepEqual(g.players[3].hand, [first, second])
  const h = table()
  h.players[0].hero = '貂蝉'
  const cost = give(h, 0, '的卢', 'equip')
  run(h, { k: 'play', seat: 0 })
  pick(h, 'skill:离间')
  pick(h, 'card:' + cost)
  pick(h, 'target:1')
  d = ui(h)
  assert.deepEqual(d.skillUI?.selected, [cost])
  assert.deepEqual(d.skillUI?.selectedSeats, [1])
  assert.equal(d.skillUI?.cards.find((c) => c.id === cost)?.zone, '装备')
  assert.ok(d.options.every((o) => o.targetSeat !== 1))
})
test('转化技在主动与响应菜单均标出实体牌；选目标时显示用途和付牌且模型协议不变', () => {
  const g = table()
  g.players[0].hero = '甘宁'
  const equip = give(g, 0, '绝影', 'equip')
  give(g, 1, '桃')
  run(g, { k: 'play', seat: 0 })
  const option = ui(g).options.find((o) => o.id === 'qixi:' + equip)
  assert.equal(option?.cardId, equip)
  assert.equal(option?.skillName, '奇袭')
  assert.equal(ui(g).skillUI?.cards.find((c) => c.id === equip)?.zone, '装备')
  assert.ok(
    getDecision(g)!.options.every(
      (o) => o.cardId === undefined && o.skillName === undefined,
    ),
  )
  pick(g, option!.id)
  assert.deepEqual(ui(g).skillUI?.selected, [equip])
  assert.equal(ui(g).skillUI?.name, '奇袭')
  assert.equal(ui(g).options.find((o) => o.id === 'seat:1')?.targetSeat, 1)
  const h = table()
  h.players[1].hero = '华佗'
  const peach = give(h, 1, '闪', 'hand', '红桃')
  run(h, { k: 'response', seat: 1, name: '桃', success: [], failure: [] })
  const help = ui(h)
  assert.equal(help.skillUI?.mode, 'menu')
  assert.equal(help.options.find((o) => o.cardId === peach)?.skillName, '急救')
  assert.equal(help.options.find((o) => o.id === 'pass')?.skillName, undefined)
})
test('反馈只给盲选和公开装备，鬼才只看到本次判定与可替换手牌', () => {
  const g = table()
  g.players[0].hero = '司马懿'
  const own = give(g, 0, '闪'),
    hidden = give(g, 1, '桃'),
    equipment = give(g, 1, '绝影', 'equip')
  run(g, { k: 'damage', from: 1, to: 0, n: 1, name: '杀' })
  const d = ui(g)
  assert.deepEqual(
    d.skillUI?.cards.map((c) => c.id),
    [equipment],
  )
  assert.equal(d.options.find((o) => o.id === 'hand')?.cardId, undefined)
  assert.ok(!d.options.some((o) => o.cardId === hidden))
  pick(g, 'pass')
  const judgment = g.pile.at(-1)!
  run(g, { k: 'judge', seat: 1, then: { k: 'message', text: '完毕' } })
  const judge = ui(g)
  assert.deepEqual(judge.skillUI?.revealed, [judgment])
  assert.deepEqual(
    judge.skillUI?.cards.map((c) => c.id),
    [own, judgment],
  )
  const { r } = stars()
  r.game = g
  r.seats.forEach((s) => { s.kind = 'model' })
  const allowed = project(r, 'watch', 0).decision!
  assert.equal(allowed.id, judge.id)
  assert.equal(allowed.skillUI, undefined)
  assert.ok(allowed.options.every((o) => o.cardId === undefined))
  assert.equal(project(r, 'watch', 1).decision, null)
})
test('观星的初始牌面、重连、分区、跨区插入和逐步模型动作', () => {
  const { g, ids, r } = stars(),
    d = project(r, 'u0', null).decision!
  assert.deepEqual(d.skillUI?.layout, { top: ids, bottom: [] })
  assert.deepEqual(
    d.skillUI?.cards.map((c) => c.id),
    ids,
  )
  assert.deepEqual(
    d.skillUI?.cards.map((c) => c.name),
    ids.map((i) => g.cards[i].name),
  )
  assert.deepEqual(
    project(JSON.parse(JSON.stringify(r)), 'u0', null).decision,
    d,
  )
  for (const as of [null, 0, 'all']) {
    assert.equal(project(r, 'watch', as).decision, null)
    assert.equal(project(r, 'u1', as).decision, null)
  }
  r.seats.forEach((s) => (s.kind = 'model'))
  for (const as of [null, 0, 1, 'all'])
    assert.equal(project(r, 'watch', as).decision, null)
  assert.ok(!JSON.stringify(view(g, null, true)).includes('"layout"'))
  assert.equal(getDecision(g)!.skillUI, undefined)
  pick(g, 'bottom:' + ids[1])
  assert.deepEqual(ui(g).skillUI?.layout, {
    top: ids.filter((i) => i !== ids[1]),
    bottom: [ids[1]],
  })
  pick(g, 'keep')
  assert.equal(g.pile[0], ids[1])
  conserved(g)
  let moved = moveStar(d.skillUI!.layout!, ids[3], 'bottom')
  moved = moveStar(moved, ids[0], 'bottom', ids[3])
  moved = moveStar(moved, ids[2], 'top', ids[4], true)
  assert.deepEqual(moved, {
    top: [ids[1], ids[4], ids[2]],
    bottom: [ids[0], ids[3]],
  })
  assert.deepEqual(moveStar(moved, ids[1], 'top', ids[1]), moved)
})
test('观星拒绝重复、遗漏、虚构牌、错席和过期提交，两个客户端同时确认只改一次', async () => {
  const { g, ids, r } = stars(),
    id = g.decision!.id,
    initial = structuredClone(g)
  const previous = structuredClone(g.pile),
    current = { top: ids, bottom: [] }
  const complete = { top: [ids[4], ids[2]], bottom: [ids[0], ids[3], ids[1]] }
  for (const bad of [
    null,
    {},
    { top: ids, bottom: [ids[1]] },
    { top: ids.slice(1), bottom: [ids[2]] },
    { top: ids.slice(1), bottom: [999] },
    { top: [...ids.slice(1), '1'], bottom: [] },
  ]) {
    assert.equal(validStargaze(current, bad), false)
    assert.equal(arrangeStargaze(g, 0, id, bad), false)
  }
  assert.equal(arrangeStargaze(g, 1, id, complete), false)
  assert.equal(arrangeStargaze(g, 0, 'old', complete), false)
  assert.deepEqual(g, initial)
  const { db, read } = store(r),
    fields = {
      op: 'act',
      code: r.code,
      decisionId: id,
      optionId: 'stargaze-layout',
      layout: JSON.stringify(complete),
    }
  const opts = { master: '', clock: () => 1000 }
  await assert.rejects(handleTable(db, 'watch', fields, opts), /观战席/)
  await assert.rejects(handleTable(db, 'u1', fields, opts), /失效/)
  await assert.rejects(
    handleTable(db, 'u0', { ...fields, layout: '{}' }, opts),
    /无效/,
  )
  const results = await Promise.allSettled([
    handleTable(db, 'u0', fields, opts),
    handleTable(db, 'u0', fields, opts),
  ])
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
  const done = read().game!
  assert.deepEqual(
    done.pile,
    [...complete.bottom]
      .reverse()
      .concat(previous, [...complete.top].reverse()),
  )
  conserved(done)
  assert.equal(done.log.filter((x) => /置于牌堆顶/.test(x)).length, 1)
  assert.equal(done.log.at(-1), '甲 观星，2 张置于牌堆顶，3 张置于牌堆底。')
  assert.ok(view(done, null).events.every((e) => e.type !== 'card'))
  assert.equal(view(done, null).lastCard, null)
})
test('观星超时采用原序且拒绝迟到提交，全部移顶或移底都保留预览的实际摸牌顺序', async () => {
  for (const bottom of [true, false]) {
    const { g, ids } = stars(),
      sorted = [...ids].reverse()
    const result = { top: bottom ? [] : sorted, bottom: bottom ? sorted : [] }
    assert.ok(arrangeStargaze(g, 0, g.decision!.id, result))
    const sequence = [...g.pile].reverse()
    assert.deepEqual(bottom ? sequence.slice(-5) : sequence.slice(0, 5), sorted)
    conserved(g)
  }
  const { g, ids, r } = stars(),
    { db, read } = store(r)
  await assert.rejects(
    handleTable(
      db,
      'u0',
      {
        op: 'act',
        code: r.code,
        decisionId: g.decision!.id,
        optionId: 'stargaze-layout',
        layout: JSON.stringify({ top: [], bottom: ids }),
      },
      { master: '', clock: () => 46000 },
    ),
    /超时/,
  )
  assert.deepEqual(read().game!.pile.slice(-ids.length).reverse(), ids)
  conserved(read().game!)
})
