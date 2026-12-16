import assert from 'node:assert/strict'
import test from 'node:test'
import { table, give, run, pick, conserved, find } from '../card-test-support'
import { act, getDecision } from '../engine'
import { identityStartTurn } from './identity-mobile'
import { fireHandLimit } from '../fire'
import { playable } from '../cards'
import { remove, skill } from '../shared'
import type { Game } from '../types'

function grant(g: Game, seat: number, hero: string, skills: string[]) {
  g.players[seat].hero = hero
  g.players[seat].flags.gainedSkills = [...new Set([...(g.players[seat].flags.gainedSkills ?? []), ...skills])]
}

function top(g: Game, id: number) {
  remove(g, id)
  g.pile.push(id)
}

function ids(g: Game) {
  return getDecision(g)?.options.map(o => o.id) ?? []
}

test('人工授技夹具兼容未注册与正式注册', () => {
  const g = table()
  assert.equal(skill(g, 0, '樵拾'), false)
  assert.equal(skill(g, 0, '燕语'), false)
  assert.equal(skill(g, 0, '恢拓'), false)
  assert.equal(skill(g, 0, '兴衰'), false)

  grant(g, 0, '夏侯氏', ['樵拾', '燕语'])
  grant(g, 0, '曹叡', ['恢拓', '兴衰', '明鉴'])
  assert.equal(skill(g, 0, '樵拾'), true)
  assert.equal(skill(g, 0, '燕语'), true)
  assert.equal(skill(g, 0, '恢拓'), true)
  assert.equal(skill(g, 0, '兴衰'), true)
})

test('樵拾：其他角色结束阶段且双方手牌相等时，夏侯氏与其各摸一张', () => {
  const g = table()
  grant(g, 0, '夏侯氏', ['樵拾', '燕语'])
  g.players[0].gender = '女'

  give(g, 0, '杀')
  give(g, 0, '闪')
  give(g, 1, '杀')
  give(g, 1, '闪')

  run(g, { k: 'endPhase', seat: 1 })

  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')

  assert.equal(g.players[0].hand.length, 3)
  assert.equal(g.players[1].hand.length, 3)
  conserved(g)
  assert.ok(g.events?.some(e => e.type === 'skill' && e.label === '樵拾'))
})

test('樵拾：双方手牌数不等时没有发动入口', () => {
  const g = table()
  grant(g, 0, '夏侯氏', ['樵拾', '燕语'])

  give(g, 0, '杀')
  give(g, 1, '杀')
  give(g, 1, '闪')

  run(g, { k: 'endPhase', seat: 1 })

  assert.equal(getDecision(g), null)
  assert.equal(g.players[0].hand.length, 1)
  assert.equal(g.players[1].hand.length, 2)
  conserved(g)
})

test('燕语：重铸两张杀后可在出牌阶段结束令男性角色摸两张', () => {
  const g = table()
  grant(g, 0, '夏侯氏', ['樵拾', '燕语'])
  g.players[0].gender = '女'
  g.players[1].gender = '男'
  g.players[2].gender = '女'

  const s1 = give(g, 0, '杀')
  const s2 = give(g, 0, '杀')
  give(g, 0, '闪')

  run(g, { k: 'play', seat: 0 })

  assert.ok(ids(g).includes('skill:燕语:' + s1))
  pick(g, 'skill:燕语:' + s1)

  assert.equal(g.turn.fameYanyuReforged, 1)
  assert.equal(g.players[0].hand.length, 3)
  assert.ok(g.discard.includes(s1))

  pick(g, 'skill:燕语:' + s2)

  assert.equal(g.turn.fameYanyuReforged, 2)
  assert.ok(g.discard.includes(s2))
  assert.equal(g.turn.slashes, 0)
  assert.ok(!g.events?.some(e => e.type === 'card' && e.label === '杀'))

  pick(g, 'end')
  assert.equal(g.phase, '出牌阶段')
  assert.deepEqual(ids(g), ['invoke', 'pass'])
  pick(g, 'invoke')

  assert.ok(ids(g).includes('target:1'))
  assert.ok(!ids(g).includes('target:2'))
  pick(g, 'target:1')

  assert.equal(g.players[1].hand.length, 2)
  conserved(g)
})

test('燕语：仅重铸一张不触发摸牌；重铸两张后放弃亦不摸牌', () => {
  {
    const g = table()
    grant(g, 0, '夏侯氏', ['樵拾', '燕语'])
    g.players[0].gender = '女'
    g.players[1].gender = '男'

    const kill = give(g, 0, '杀')
    give(g, 0, '闪')

    run(g, { k: 'play', seat: 0 })
    pick(g, 'skill:燕语:' + kill)
    pick(g, 'end')

    assert.equal(getDecision(g), null)
    assert.equal(g.players[1].hand.length, 0)
    conserved(g)
  }

  {
    const g = table()
    grant(g, 0, '夏侯氏', ['樵拾', '燕语'])
    g.players[0].gender = '女'
    g.players[1].gender = '男'

    const s1 = give(g, 0, '杀')
    const s2 = give(g, 0, '杀')

    run(g, { k: 'play', seat: 0 })
    pick(g, 'skill:燕语:' + s1)
    pick(g, 'skill:燕语:' + s2)
    pick(g, 'end')
    assert.deepEqual(ids(g), ['invoke', 'pass'])
    pick(g, 'pass')

    assert.equal(g.players[1].hand.length, 0)
    conserved(g)
  }
})

test('燕语：当先额外出牌阶段结束也触发，且下一段出牌阶段计数重置不重复', () => {
  const g = table()
  grant(g, 0, '夏侯氏', ['燕语', '当先'])
  g.players[0].gender = '女'
  g.players[1].gender = '男'

  const s1 = give(g, 0, '杀')
  const s2 = give(g, 0, '杀')

  g.active = 0
  g.turn = { slashes: 0 }
  identityStartTurn(g, 0)
  run(g)

  assert.ok(ids(g).includes('skill:燕语:' + s1))
  pick(g, 'skill:燕语:' + s1)
  pick(g, 'skill:燕语:' + s2)

  pick(g, 'end')
  assert.equal(g.phase, '出牌阶段')
  assert.deepEqual(ids(g), ['invoke', 'pass'])
  pick(g, 'pass')
  assert.equal(g.players[1].hand.length, 0)

  g.phase = '出牌阶段'
  run(g, { k: 'play', seat: 0 })
  assert.equal(g.turn.fameYanyuReforged, undefined)
  pick(g, 'end')
  assert.equal(getDecision(g), null)
  conserved(g)
})

test('明鉴：移交全部手牌、本阶段限一次，目标下回合手牌上限加一并可多用一张杀，旧决定不可重复提交', () => {
  const g = table()
  grant(g, 0, '曹叡', ['明鉴'])

  const a = give(g, 0, '杀')
  const b = give(g, 0, '闪')
  give(g, 1, '桃')

  run(g, { k: 'play', seat: 0 })

  assert.ok(ids(g).includes('skill:明鉴'))
  pick(g, 'skill:明鉴')

  const targetDecision = getDecision(g)!
  pick(g, 'target:1')

  assert.equal(g.players[0].hand.length, 0)
  assert.equal(g.players[1].hand.length, 3)
  assert.ok(g.players[1].hand.includes(a))
  assert.ok(g.players[1].hand.includes(b))
  assert.ok(!ids(g).includes('skill:明鉴'))

  assert.throws(
    () => act(g, 1, targetDecision.id, 'target:1'),
    /选择已过期或未轮到该座位/,
  )

  g.active = 1
  g.turn = { slashes: 0 }
  identityStartTurn(g, 1)

  assert.equal(g.turn.moreSlashes, 1)
  assert.equal(g.turn.extraHand, 1)
  assert.equal(fireHandLimit(g, 1), g.players[1].hp + 1)

  const slash = give(g, 1, '杀')
  g.turn.slashes = 1
  g.phase = '出牌阶段'

  assert.equal(playable(g, 1, '杀', [slash]), true)
  g.turn.moreSlashes = 0
  assert.equal(playable(g, 1, '杀', [slash]), false)

  conserved(g)
})

test('恢拓：受伤后令自己判定红色，回复一点体力并弃置判定牌', () => {
  const g = table()
  grant(g, 0, '曹叡', ['恢拓'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 3, maxHp: 3 })

  const red = find(g, '桃', '红桃')
  top(g, red)

  run(g, { k: 'damage', from: 1, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 2)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')
  assert.ok(ids(g).includes('target:0'))
  pick(g, 'target:0')

  assert.equal(g.players[0].hp, 3)
  assert.ok(g.discard.includes(red))
  assert.ok(g.events?.some(e => e.type === 'judge' && e.to === 0))
  assert.ok(g.events?.some(e => e.type === 'skill' && e.label === '恢拓'))
  conserved(g)
})

test('恢拓：受伤后判定黑色，按伤害点数摸牌', () => {
  const g = table()
  grant(g, 0, '曹叡', ['恢拓'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 3, maxHp: 3 })

  give(g, 0, '杀')
  give(g, 0, '闪')

  const black = find(g, '杀', '黑桃')
  top(g, black)

  run(g, { k: 'damage', from: 1, to: 0, n: 2, name: '测试' })

  assert.equal(g.players[0].hp, 1)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')
  assert.ok(ids(g).includes('target:0'))
  pick(g, 'target:0')

  assert.equal(g.players[0].hp, 1)
  assert.equal(g.players[0].hand.length, 4)
  assert.ok(g.discard.includes(black))
  conserved(g)
})

test('恢拓：令其他角色判定红色时由该角色回复体力', () => {
  const g = table()
  grant(g, 0, '曹叡', ['恢拓'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 3, maxHp: 3 })
  Object.assign(g.players[1], { hp: 3, maxHp: 4 })

  const red = find(g, '桃', '红桃')
  top(g, red)

  run(g, { k: 'damage', from: 1, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 2)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')
  assert.ok(ids(g).includes('target:1'))
  pick(g, 'target:1')

  assert.equal(g.players[1].hp, 4)
  assert.equal(g.players[0].hp, 2)
  conserved(g)
})

test('恢拓：放弃发动时不判定且判定牌不进入弃牌堆', () => {
  const g = table()
  grant(g, 0, '曹叡', ['恢拓'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 3, maxHp: 3 })

  const red = find(g, '桃', '红桃')
  top(g, red)

  run(g, { k: 'damage', from: 1, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 2)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'pass')

  assert.equal(g.players[0].hp, 2)
  assert.ok(!g.events?.some(e => e.type === 'judge'))
  assert.ok(!g.discard.includes(red))
  conserved(g)
})

test('恢拓：共享判定可被鬼才改判，按改判后的黑色结果摸牌', () => {
  const g = table()
  grant(g, 0, '曹叡', ['恢拓'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 3, maxHp: 3 })

  g.players[1].hero = '司马懿'
  g.players[1].flags.gainedSkills = ['鬼才']

  const black = give(g, 1, '杀', 'hand', '黑桃')
  const red = find(g, '桃', '红桃')
  top(g, red)

  run(g, { k: 'damage', from: 1, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 2)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')
  assert.ok(ids(g).includes('target:0'))
  pick(g, 'target:0')

  assert.equal(getDecision(g)?.seat, 1)
  assert.ok(ids(g).includes('card:' + black))
  pick(g, 'card:' + black)

  assert.equal(g.players[0].hp, 2)
  assert.equal(g.players[0].hand.length, 1)
  conserved(g)
})

test('兴衰：主公先选择，发动后魏将依次选择，同意者回复并在濒死结算后受伤', () => {
  const g = table()
  grant(g, 0, '曹叡', ['兴衰'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 1, maxHp: 3, role: '主公' })
  g.players[1].faction = '魏'
  g.players[2].faction = '魏'
  g.players[3].faction = '蜀'
  g.players[4].faction = '蜀'

  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 0)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')

  assert.equal(getDecision(g)?.seat, 1)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'invoke')

  assert.equal(g.players[0].hp, 1)
  assert.equal(getDecision(g)?.seat, 2)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'pass')

  assert.equal(g.players[0].hp, 1)
  assert.equal(g.players[1].hp, 3)
  assert.equal(g.players[2].hp, 4)
  assert.equal(g.players[0].flags.fameXingshuaiUsed, true)
  assert.ok(g.events?.some(e => e.type === 'heal' && e.to === 0))
  assert.ok(g.events?.some(e => e.type === 'damage' && e.to === 1))
  conserved(g)
})

test('兴衰：主公放弃后不消费限定、不问魏将，下一次濒死仍可发动', () => {
  const g = table()
  grant(g, 0, '曹叡', ['兴衰'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 1, maxHp: 3, role: '主公' })
  g.players[1].faction = '魏'
  g.players[2].faction = '魏'
  g.players[3].faction = '蜀'
  g.players[4].faction = '蜀'
  const peach = give(g, 0, '桃')

  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 0)
  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  pick(g, 'pass')

  assert.equal(g.players[0].flags.fameXingshuaiUsed, undefined)
  assert.equal(getDecision(g)?.seat, 0)
  assert.ok(!(getDecision(g)?.prompt ?? '').includes('兴衰'))

  pick(g, 'card:' + peach)

  assert.equal(g.players[0].hp, 1)
  assert.equal(g.players[1].hp, 4)
  assert.equal(g.players[2].hp, 4)

  g.players[0].hp = 1
  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.equal(getDecision(g)?.seat, 0)
  assert.deepEqual(ids(g), ['invoke', 'pass'])
  conserved(g)
})

test('兴衰：重连后原决定编号仍可继续，后续选择与基线一致', () => {
  const g = table()
  grant(g, 0, '曹叡', ['兴衰'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 1, maxHp: 3, role: '主公' })
  g.players[1].faction = '魏'
  g.players[2].faction = '魏'
  g.players[3].faction = '蜀'
  g.players[4].faction = '蜀'

  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 0)
  assert.equal(getDecision(g)?.seat, 0)
  pick(g, 'invoke')

  assert.equal(getDecision(g)?.seat, 1)
  assert.deepEqual(ids(g), ['invoke', 'pass'])
  pick(g, 'invoke')

  assert.equal(g.players[0].hp, 1)
  assert.equal(getDecision(g)?.seat, 2)
  assert.deepEqual(ids(g), ['invoke', 'pass'])

  const saved = JSON.parse(JSON.stringify(g))
  assert.deepEqual(getDecision(saved), getDecision(g))

  pick(saved, 'pass')

  assert.equal(saved.players[0].hp, 1)
  assert.equal(saved.players[1].hp, 3)
  assert.equal(saved.players[2].hp, 4)
  conserved(saved)
})

test('兴衰：限定一次，已发动并结算后再次濒死不出现兴衰询问', () => {
  const g = table()
  grant(g, 0, '曹叡', ['兴衰'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 1, maxHp: 3, role: '主公' })
  g.players[1].faction = '魏'
  g.players[2].faction = '魏'
  g.players[3].faction = '蜀'
  g.players[4].faction = '蜀'

  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })
  assert.equal(getDecision(g)?.seat, 0)
  pick(g, 'invoke')

  assert.equal(getDecision(g)?.seat, 1)
  pick(g, 'invoke')

  assert.equal(getDecision(g)?.seat, 2)
  pick(g, 'pass')

  assert.equal(g.players[0].flags.fameXingshuaiUsed, true)
  // A registered 曹叡 can still trigger 恢拓 after the rescuers resolve the first dying event.
  if (skill(g,0,'恢拓')) {
    assert.match(getDecision(g)!.prompt,/恢拓/)
    pick(g,'pass')
  }
  assert.equal(getDecision(g),null)

  const peach = give(g, 0, '桃')
  g.players[0].hp = 1
  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.ok(getDecision(g))
  assert.ok((getDecision(g)?.options ?? []).every(o => !o.label.includes('兴衰')))
  assert.ok(ids(g).includes('card:' + peach))
  conserved(g)
})

test('兴衰：主公以外的角色濒死不触发', () => {
  const g = table()
  grant(g, 0, '曹叡', ['兴衰'])
  Object.assign(g.players[0], { faction: '魏', gender: '男', hp: 1, maxHp: 3, role: '反贼' })
  g.players[1].faction = '魏'
  g.players[2].faction = '魏'
  g.players[3].faction = '蜀'
  g.players[4].faction = '蜀'

  const peach = give(g, 0, '桃')
  run(g, { k: 'damage', from: 3, to: 0, n: 1, name: '测试' })

  assert.equal(g.players[0].hp, 0)
  assert.equal(g.players[0].flags.fameXingshuaiUsed, undefined)
  assert.ok(getDecision(g))
  assert.ok((getDecision(g)?.options ?? []).every(o => !o.label.includes('兴衰')))
  assert.ok(ids(g).includes('card:' + peach))
  conserved(g)
})
