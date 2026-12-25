import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame, getDecision, view } from '../game/engine'
import { give, pick, play, run, table } from '../game/card-test-support'
import { mobileDuelHeroes, playableMobileHeroes } from '../game/catalog'
import { isKingdomPair, kingdomHeroesForEdition, kingdomSkillAt } from '../game/kingdoms-catalog'
import type { DecisionView } from '../game/skill-ui'
import type { TableMode } from '../game/room-rules'
import { chooseInverseWith, type InverseState } from '../server/inverse'
import { actRows, actFeatureNames, draftRows, draftFeatureNames, type MobileRow } from '../server/inverse/mobile-features'
import { allowAction, guardAction, makeAdapter, type MobileWeights } from '../server/inverse/mobile-policy'
import type { V8Context } from '../server/inverse/v8-core'
import { heroToId } from '../server/inverse/vocab'
import { board } from './mobile-identity-fixture'

function game(mode: TableMode, size: number, free = false) {
  return createGame(Array.from({ length: size }, (_, i) => 'private-player-' + i), 9372, 'all',
    free ? 'free' : 'random', mode, 0, undefined, mode === 'team2v2' ? 'classic' : 'mobile')
}

function checkRows(rows: MobileRow[], d: DecisionView, oldId: string, names: readonly string[]) {
  assert.equal(names[0], 'old')
  assert.equal(new Set(names).size, names.length)
  assert.equal(rows.filter(r => r.x[0]).length, 1)
  for (const row of rows) {
    assert.ok(d.options.some(o => o.id === row.id))
    assert.equal(row.x.length, names.length)
    assert.equal(row.x[0], Number(row.id === oldId))
    assert.ok(row.x.every(Number.isFinite), row.tag)
    assert.doesNotMatch(row.hero + row.tag, /private-player-|暗将/)
  }
}

const modes = [
  ['standard', 5], ['military8', 8], ['identity', 6], ['kingdoms', 4],
  ['duel1v1', 2], ['team2v2', 4], ['team3v3', 6],
] as const

for (const [mode, size] of modes) test('V16 incremental hook uses seat-safe menus before committing action memory · ' + mode, () => {
  const g = game(mode, size)
  const memory: Record<number, InverseState> = {}
  let drafts = 0, actions = 0
  for (let i = 0; i < 120 && actions < 8 && !g.winner; i++) {
    const d = getDecision(g)!
    const saved = memory[d.seat]
    const before = JSON.stringify(g)
    const legacy = chooseInverseWith(g, saved)
    const previousActions = actions
    const result = chooseInverseWith(g, saved, {
      draft(b, menu, old) {
        assert.equal(old, legacy.id)
        assert.deepEqual(menu, d)
        assert.ok(menu.options.every(o => !('next' in o)))
        const rows = draftRows(b, menu, old)
        if (rows.length) {
          drafts++
          checkRows(rows, menu, old, draftFeatureNames)
        } else assert.equal(mode, 'duel1v1')
        return 'not-in-the-menu'
      },
      act(c, old) {
        assert.equal(old, legacy.id)
        assert.ok(c.d.options.every(o => !('next' in o)))
        assert.ok(!('stack' in c.b) && !('pile' in c.b))
        assert.deepEqual(c.b.players.map(p => p.hand), view(g, d.seat, false).players.map(p => p.hand))
        checkRows(actRows(c, old), c.d, old, actFeatureNames)
        actions++
        return 'not-in-the-menu'
      },
    })
    assert.deepEqual(result, legacy)
    if (actions === 1 && !previousActions) {
      const alternate = d.options.find(o => o.id !== legacy.id)!
      const changed = chooseInverseWith(g, saved, { act: () => alternate.id })
      assert.equal(changed.id, alternate.id)
      assert.equal(changed.state.menu?.answer, alternate.id)
      const restored = chooseInverseWith(structuredClone(g), structuredClone(changed.state), {
        act() { throw Error('Duplicate callback after reconnect') },
      })
      assert.equal(restored.id, alternate.id)
    }
    assert.equal(JSON.stringify(g), before)
    memory[d.seat] = structuredClone(result.state)
    act(g, d.seat, d.id, result.id)
  }
  assert.ok(drafts > 0 && actions >= 8)
})

for (const n of [5, 8]) test('incremental hook locks real response and partially selected menus but not optional skills · ' + n, () => {
  function fixture(hero: string) {
    const g = table(n, n === 8 ? 'military8' : 'identity')
    g.ruleset = 'all'
    g.edition = 'classic'
    g.players.forEach((p, i) => { p.hero = [hero, '关羽', '张飞', '曹操', '周瑜', '李典', '黄盖', '马超'][i] })
    return g
  }
  function check(g: ReturnType<typeof fixture>, locked: boolean) {
    const d = getDecision(g)!
    assert.ok(d.options.length > 1 && !d.skillUI)
    const baseline = chooseInverseWith(g)
    let called = 0
    const move = chooseInverseWith(g, undefined, {
      act(c, oldId) {
        called++
        assert.equal(guardAction(c, oldId), false, d.prompt)
        assert.ok(!('skillContext' in c.d) && c.d.options.every(o => !('next' in o)))
        return oldId
      },
    })
    assert.equal(called, locked ? 0 : 1, d.prompt)
    assert.deepEqual(move, baseline)
  }

  const arrows = fixture('袁绍')
  const first = give(arrows, 0, '杀', 'hand', '梅花')
  give(arrows, 0, '杀', 'hand', '梅花')
  run(arrows, { k: 'play', seat: 0 })
  pick(arrows, 'skill:乱击')
  check(arrows, false)
  pick(arrows, 'card:' + first)
  assert.deepEqual(arrows.decision?.skillContext?.selectedCards, [first])
  check(arrows, true)

  const exchange = fixture('鲁肃')
  give(exchange, 1, '杀')
  give(exchange, 0, '闪')
  run(exchange, { k: 'play', seat: 0 })
  pick(exchange, 'skill:缔盟')
  check(exchange, false)
  pick(exchange, 'target:1')
  assert.deepEqual(exchange.decision?.skillContext?.selectedSeats, [1])
  check(exchange, true)

  const borrow = fixture('袁绍')
  give(borrow, 1, '青龙偃月刀', 'equip')
  give(borrow, 1, '杀')
  play(borrow, give(borrow, 0, '借刀杀人'))
  pick(borrow, 'seat:1')
  pick(borrow, 'seat:2')
  const d = getDecision(borrow)!
  assert.match(d.prompt, /^借刀杀人/)
  assert.ok(d.options.some(o => o.id === 'pass' && o.label === '放弃响应'))
  check(borrow, true)
  const base = chooseInverseWith(borrow).id
  const raw: V8Context = { b: view(borrow, d.seat, false), d, base, rel: Array(n).fill(0), used: new Set(), repeats: 1 }
  assert.ok(guardAction(raw, base))

  const taunt = fixture('姜维')
  give(taunt, 1, '杀')
  run(taunt, { k: 'play', seat: 0 })
  pick(taunt, 'skill:挑衅')
  pick(taunt, 'target:1')
  check(taunt, true)

  const optional = fixture('陆逊')
  run(optional, { k: 'lianying', seat: 0 })
  assert.ok(getDecision(optional)?.options.some(o => o.id === 'pass' && o.label === '放弃发动'))
  check(optional, false)
})

test('all available mobile identity prints have distinct rows, including an ID-only menu', () => {
  const g = game('identity', 5, true), d = getDecision(g)!, b = view(g, d.seat, false)
  const rows = draftRows(b, d, d.options[0].id)
  checkRows(rows, d, d.options[0].id, draftFeatureNames)
  assert.equal(rows.length, playableMobileHeroes.length)
  assert.deepEqual(new Set(rows.map(r => r.hero)), new Set(playableMobileHeroes.map(h => h.heroId)))
  const options = mobileDuelHeroes.map(h => ({ id: 'hero:' + h.heroId, label: '同名' }))
  const idOnly = draftRows(b, { ...d, options }, options[0].id)
  assert.deepEqual(idOnly.map(r => r.hero), mobileDuelHeroes.map(h => h.heroId))
})

test('an unrevealed draft slot is never a training example, even when it was the original decision', () => {
  const g = game('duel1v1', 2)
  for (let i = 0; i < 8; i++) {
    const d = getDecision(g)!
    const visible = d.options.filter(o => o.id.startsWith('pick-general:') && !o.label.startsWith('暗将'))
    const hidden = d.options.filter(o => o.label.startsWith('暗将'))
    if (visible.length >= 2 && hidden.length >= 2) {
      const b = view(g, d.seat, false), old = visible[0].id
      const rows = draftRows(b, d, old)
      assert.deepEqual(rows.map(r => r.id), visible.map(o => o.id))
      assert.deepEqual(draftRows(b, d, hidden[0].id), [])
      const [i, j] = hidden.map(o => Number(o.id.split(':')[1]))
      const pool = g.competition!.pool
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
      assert.deepEqual(draftRows(view(g, d.seat, false), getDecision(g)!, old), rows)
      return
    }
    act(g, d.seat, d.id, d.options[0].id)
  }
  assert.fail('missing mixed duel draft')
})

test('mobile ability encoding uses the source print, respects national slots, and drops suppressed skills', () => {
  const g = game('identity', 5, true), b = view(g, 0, false)
  const me = b.players[0]
  const checkSkill = (name: string, expected: string, slot?: string) => {
    const id = (slot ? 'kg:' + slot + ':' : '') + 'skill:' + name
    const d = { seat: 0, id: '1', prompt: '出牌阶段 · 选择牌或技能',
      options: [{ id, label: name }, { id: 'end', label: '结束出牌' }] }
    const c: V8Context = { b, d, base: 'end', rel: [1, -1, -1, -1, -1], used: new Set(), repeats: 1 }
    const [row] = actRows(c, 'end')
    assert.equal(row.hero, expected)
    assert.equal(row.tag, name)
    assert.equal(row.x[actFeatureNames.indexOf('skill')], 1)
    me.disabledSkills = [name]
    assert.equal(actRows(c, 'end')[0].x[actFeatureNames.indexOf('skill')], 0)
    delete me.disabledSkills
  }
  // This is an encoder contract test, not an assertion that a locked skill
  // can appear in the engine's play menu.
  for (const h of [...playableMobileHeroes, ...mobileDuelHeroes]) {
    me.hero = h.name
    me.heroId = h.heroId
    for (const skill of h.skills) checkSkill(skill.name, h.heroId!)
  }
  b.mode = 'kingdoms'
  delete me.heroId
  const pool = kingdomHeroesForEdition('mobile')
  for (const h of pool) {
    const mate = pool.find(m => isKingdomPair(h.name, m.name))!
    for (const slot of ['head', 'deputy'] as const) {
      const [head, deputy] = slot === 'head' ? [h, mate] : [mate, h]
      me.kingdom = { head: head.name, deputy: deputy.name, headShown: false, deputyShown: false,
        headId: head.heroId, deputyId: deputy.heroId, edition: 'mobile' }
      for (const skill of h.skills) if (kingdomSkillAt(skill, slot)) checkSkill(skill.name, h.heroId!, slot)
    }
  }
})

test('the optional 2015 pack cannot shift V8 embeddings or produce nonfinite military8 predictions', () => {
  assert.equal(heroToId.get('黄盖'), 138)
  assert.equal(heroToId.get('夏侯氏'), undefined)
  const g = createGame(Array.from({ length: 8 }, (_, i) => 'P' + (i + 1)), 706000127,
    'all', 'random', 'military8', 0, undefined, 'classic')
  const memory: Record<number, InverseState> = {}
  for (let i = 0; i < 3000 && !g.winner; i++) {
    const d = getDecision(g)!
    const { id, state } = chooseInverseWith(g, memory[d.seat])
    memory[d.seat] = state
    act(g, d.seat, d.id, id)
  }
  assert.ok(g.winner)
})

test('target scoring distinguishes inferred relations, armor and chained fire without inspecting opposing hands', () => {
  const g = game('identity', 5, true), b = view(g, 0, false)
  const [me, ally, enemy] = b.players
  me.hero = '何进'
  me.heroId = 'mobile:identity:299'
  me.hand = [{ id: 42, name: '火杀', rank: 9, suit: '红桃' }]
  ally.chained = enemy.chained = true
  enemy.hp = 1
  enemy.equip = [{ id: 43, name: '藤甲', rank: 2, suit: '梅花' }]
  const d = { seat: 0, id: '2', prompt: '杀：选择目标', options: [
    { id: 'seat:1', label: ally.name, targetSeat: 1 }, { id: 'seat:2', label: enemy.name, targetSeat: 2 },
    { id: 'cancel', label: '取消' },
  ] }
  const c: V8Context = { b, d, base: 'seat:2', rel: [1, 1, -1, 0, 0], used: new Set(), lastCard: 42, repeats: 1 }
  const rows = actRows(c, c.base)
  const feature = (i: number, key: typeof actFeatureNames[number]) => rows[i].x[actFeatureNames.indexOf(key)]
  assert.equal(rows[0].tag, '火杀')
  assert.equal(feature(0, 'friendlyFire'), 1)
  assert.equal(allowAction(c, c.base, rows[0]), false)
  assert.equal(feature(1, 'fireVine'), 1)
  assert.equal(feature(1, 'finish'), 1)
  assert.ok(feature(1, 'chainNet') < 0)
  assert.equal(feature(2, 'harm'), 0)
  enemy.hand = [{ id: 99, name: '闪', rank: 8, suit: '方块' }]
  assert.deepEqual(actRows(c, c.base), rows)
})

function candidate() {
  const weights: MobileWeights = {
    version: 1, run: 'test-only', draftFeatures: draftFeatureNames, actFeatures: actFeatureNames, modes: {},
  }
  const draft = { w: draftFeatureNames.map(() => 0), h: {} as Record<string, number>,
    role: {} as Record<string, Record<string, number>>, margin: 1 }
  const action = { w: actFeatureNames.map(() => 0), tags: {} as Record<string, number>,
    skills: {} as Record<string, number>, margin: 1 }
  weights.modes.identity = { draft, act: action }
  return { weights, draft, action }
}

function contextual() {
  const { weights, action } = candidate()
  const heads = { play: structuredClone(action), target: structuredClone(action), choice: structuredClone(action) }
  weights.modes.identity!.act.context = { version: 1, heads }
  return { weights, action, heads }
}

function contextAt(g: ReturnType<typeof board>, base: string): V8Context {
  const d = getDecision(g)!
  return { b: view(g, d.seat, false), d, base, rel: g.players.map((_, i) => i === d.seat ? 1 : -1), used: new Set(), repeats: 1 }
}

test('contextual scoring keeps the original discard through both actual hand-limit payments', () => {
  const g = board(649)
  g.players[1].hp = 2
  const dodge = give(g, 1, '闪'), peach = give(g, 1, '桃')
  give(g, 1, '杀')
  give(g, 1, '闪电')
  run(g, { k: 'discardPhase', seat: 1 })
  const { weights, action, heads } = contextual()
  for (const head of [action, ...Object.values(heads)]) {
    head.tags['桃'] = 100
    head.tags['闪'] = 90
  }
  const oldWeights = structuredClone(weights)
  delete oldWeights.modes.identity!.act.context
  assert.equal(chooseInverseWith(g, undefined, makeAdapter(oldWeights)).id, 'card:' + peach)
  const adapter = makeAdapter(weights)
  let saved: InverseState | undefined
  for (let i = 0; i < 2; i++) {
    assert.match(getDecision(g)!.prompt, /^手牌上限/)
    const original = chooseInverseWith(g, saved)
    const current = chooseInverseWith(g, saved, adapter)
    assert.deepEqual(current, original)
    saved = current.state
    pick(g, current.id)
  }
  assert.deepEqual(g.players[1].hand, [dodge, peach])
})

test('the play head can rerank ordinary paid cards but cannot introduce a recast', () => {
  const g = board(649)
  const draw = give(g, 1, '无中生有'), bow = give(g, 1, '诸葛连弩'), chain = give(g, 1, '铁索连环')
  run(g, { k: 'play', seat: 1 })
  const { weights, action, heads } = contextual()
  for (const head of [action, heads.choice, heads.target]) head.tags['无中生有'] = 99
  heads.play.tags.recast = 999
  heads.play.tags['诸葛连弩'] = 3
  assert.ok(getDecision(g)!.options.some(o => o.id === 'recast:' + chain))
  const oldId = chooseInverseWith(g).id
  assert.equal(oldId, 'card:' + draw)
  assert.equal(chooseInverseWith(g, undefined, makeAdapter(weights)).id, 'card:' + bow)
  const c = contextAt(g, oldId)
  c.d.options.push({ id: 'seat:3', targetSeat: 3, label: '第三席' })
  assert.equal(makeAdapter(weights).act(c, oldId), 'card:' + bow, 'play precedes target')
  c.d.prompt = '手牌上限 2（还需弃 1 张）'
  assert.equal(makeAdapter(weights).act(c, oldId), oldId, 'discard precedes play')
})

test('the target head respects prior recasts, excludes new ones and keeps existing target guards', () => {
  const g = board(649)
  g.players[3].hp = 1
  const chain = give(g, 1, '铁索连环')
  play(g, chain, 1)
  const { weights, heads } = contextual()
  const oldId = 'recast:' + chain
  assert.equal(chooseInverseWith(g).id, oldId)
  heads.target.w[actFeatureNames.indexOf('targetCritical')] = 8
  assert.equal(chooseInverseWith(g, undefined, makeAdapter(weights)).id, oldId)
  heads.target.tags.recast = 999
  const adapter = makeAdapter(weights)
  const c = contextAt(g, 'seat:2')
  assert.equal(adapter.act(c, c.base), 'seat:3')
  c.rel[3] = 1
  assert.equal(adapter.act(c, c.base), c.base)
})

test('the choice head keeps existing hand and equipment payments, blocks new costs and allows optional skills', () => {
  const g = board(649)
  const fire = give(g, 1, '火攻'), show = give(g, 2, '闪', 'hand', '方块'), peach = give(g, 1, '桃', 'hand', '方块')
  play(g, fire, 1)
  pick(g, 'seat:2')
  pick(g, 'card:' + show)
  const { weights, heads } = contextual()
  const pay = 'card:' + peach
  const c = contextAt(g, pay)
  assert.match(c.d.prompt, /^火攻/)
  heads.choice.tags.pass = 90
  assert.equal(makeAdapter(weights).act(c, pay), pay)
  heads.choice.tags['桃'] = 100
  assert.equal(makeAdapter(weights).act(c, 'pass'), 'pass')

  const armor = give(g, 1, '藤甲', 'equip')
  const equip = 'equip:' + armor
  const withEquip = contextAt(g, equip)
  withEquip.d.options.push({ id: equip, label: '藤甲' })
  const row = actRows(withEquip, equip).find(r => r.id === equip)!
  assert.equal(row.x[actFeatureNames.indexOf('payEquip')], 1)
  assert.equal(makeAdapter(weights).act(withEquip, equip), equip)
  heads.choice.w[actFeatureNames.indexOf('payEquip')] = 1000
  assert.equal(makeAdapter(weights).act(withEquip, 'pass'), 'pass')

  const optional = board(14)
  run(optional, { k: 'lianying', seat: 1 })
  const choice = contextAt(optional, 'pass')
  heads.choice.skills['mobile:identity:14|连营'] = 91
  assert.equal(makeAdapter(weights).act(choice, 'pass'), 'pass', 'a tie at the head margin is insufficient')
  heads.choice.skills['mobile:identity:14|连营']++
  assert.equal(makeAdapter(weights).act(choice, 'pass'), 'invoke')
  assert.equal(makeAdapter(weights).act({ ...choice, repeats: 2 }, 'pass'), 'pass')
})

test('context schema rejects unknown versions, absent heads and malformed data in every head', () => {
  const { weights, heads } = contextual()
  const malformed = (value: unknown) => {
    const bad = structuredClone(weights)
    Object.assign(bad.modes.identity!.act, { context: value })
    assert.throws(() => makeAdapter(bad), /context weights/)
  }
  malformed(null)
  malformed({ version: 2, heads })
  malformed({ version: 1 })
  malformed({ version: 1, heads: { ...heads, other: heads.play } })
  for (const key of ['play', 'target', 'choice'] as const) {
    const partial: Partial<typeof heads> = { ...heads }
    delete partial[key]
    malformed({ version: 1, heads: partial })
    const head = heads[key]
    for (const fault of [
      { w: head.w.slice(1) }, { w: [NaN, ...head.w.slice(1)] }, { w: null }, { tags: [] }, { skills: undefined },
      { margin: -1 }, { margin: Infinity }, { tags: { bad: '4' } }, { skills: { bad: NaN } }, { context: {} },
    ]) malformed({ version: 1, heads: { ...heads, [key]: { ...head, ...fault } } })
  }
})

test('a military card renamed by 陷坚 cannot switch a new mobile identity room to the standard policy', () => {
  const g = board(649)
  const slash = give(g, 1, '雷杀')
  play(g, slash, 1)
  for (const id of ['seat:2', 'place', 'slot:防具']) pick(g, id)
  assert.equal(g.cards[slash].name, '陷坚·防具')
  assert.equal(g.mode, 'identity')
  assert.equal(view(g, 0, false).mode, 'standard', 'fixture must exercise the legacy save detector')
  give(g, 1, '无中生有')
  give(g, 1, '诸葛连弩')
  run(g, { k: 'play', seat: 1 })
  const baseline = chooseInverseWith(g)
  const observed = chooseInverseWith(g, undefined, { act(c, old) {
    assert.equal(c.b.mode, 'identity')
    return old
  } })
  assert.deepEqual(observed, baseline)

  const { weights, action } = candidate()
  const other = getDecision(g)!.options.find(o => o.id.startsWith('card:') && o.id !== baseline.id)!
  action.tags[other.label.split('（')[0]] = action.margin + 1
  const adapter = makeAdapter(weights)
  assert.equal(chooseInverseWith(g, undefined, adapter).id, other.id)
  assert.equal(view(g, 0, false).mode, 'standard')
  const archived = structuredClone(g)
  archived.poolRevision = 1
  assert.deepEqual(chooseInverseWith(archived, undefined, adapter), chooseInverseWith(archived))
})

test('military8 reads only the acting role at all eight draft seats, including after hidden roles swap', () => {
  const g = game('military8', 8)
  const roles = new Set<string>()
  let checked = 0
  for (let i = 0; i < 32 && g.phase === '选将'; i++) {
    const d = getDecision(g)!, old = chooseInverseWith(g).id
    if (!d.options[0].id.startsWith('hero:')) {
      act(g, d.seat, d.id, old)
      continue
    }
    const b = view(g, d.seat, false), role = b.players[d.seat].role!
    roles.add(role)
    assert.ok(b.players.every(p => p.seat === d.seat || p.role === '主公' || p.role === undefined))
    const next = draftRows(b, d, old).find(r => r.id !== old)!
    const { weights, draft } = candidate()
    weights.modes.military8 = weights.modes.identity
    draft.role[role] = { [next.hero]: draft.margin + 1 }
    const adapter = makeAdapter(weights)
    const choice = chooseInverseWith(g, undefined, adapter)
    assert.equal(choice.id, next.id)
    const altered = structuredClone(g)
    const hidden = b.players.filter(p => !p.role).map(p => altered.players[p.seat])
    const a = hidden[0], other = hidden.find(p => p.role !== a.role)!
    ;[a.role, other.role] = [other.role, a.role]
    for (const p of hidden) p.flags.draft?.reverse()
    assert.deepEqual(view(altered, d.seat, false), b)
    assert.deepEqual(chooseInverseWith(altered, undefined, adapter), choice)
    assert.deepEqual(choice.state, { version: 16, seat: d.seat })
    checked++
    act(g, d.seat, d.id, choice.id)
  }
  assert.equal(checked, 8)
  assert.equal(roles.size, 4)
})

test('draft reranking uses the visible role, mode, raw features and a strict confidence margin', () => {
  const g = game('identity', 5)
  const d = getDecision(g)!, b = view(g, d.seat, false)
  const old = chooseInverseWith(g).id
  const next = draftRows(b, d, old).find(row => row.id !== old)!
  const { weights, draft } = candidate()
  draft.w[0] = 2
  draft.h[next.hero] = 1
  draft.role[b.players[d.seat].role!] = { [next.hero]: 2 }
  assert.equal(chooseInverseWith(g, undefined, makeAdapter(weights)).id, old)
  draft.h[next.hero]++
  const adapter = makeAdapter(weights)
  assert.equal(chooseInverseWith(g, undefined, adapter).id, next.id)
  assert.equal(adapter.draft({ ...b, mode: 'standard' }, d, old), old)
  draft.w.pop()
  assert.throws(() => makeAdapter(weights), /weights/)
  assert.throws(() => makeAdapter({ ...weights, draftFeatures: [...draftFeatureNames].reverse() }), /schema/)
})

test('skill residual can change a legal play, but cannot bypass emergency, repeated or committed choices', () => {
  const g = game('identity', 5)
  const b = view(g, 0, false)
  b.players.forEach(p => { p.hp = 4; p.maxHp = 4 })
  const me = b.players[0]
  me.hero = '何进'
  me.heroId = 'mobile:identity:299'
  me.hand = [{ id: 42, name: '杀', suit: '红桃', rank: 9 }]
  const options = [{ id: 'card:42', label: '杀' }, { id: 'skill:谋诛', label: '谋诛' }, { id: 'end', label: '结束出牌' }]
  const d = { seat: 0, id: '1', prompt: '出牌阶段 · 选择牌或技能', options }
  const c: V8Context = { b, d, base: options[0].id, rel: [1, -1, -1, -1, -1], used: new Set(), repeats: 1 }
  const { weights, action } = candidate()
  action.w[0] = 1
  action.tags['谋诛'] = 1
  action.skills['mobile:identity:299|谋诛'] = 1
  assert.equal(makeAdapter(weights).act(c, c.base), c.base)
  action.w[actFeatureNames.indexOf('skill')] = 1
  const adapter = makeAdapter(weights)
  assert.equal(adapter.act(c, c.base), options[1].id)
  assert.equal(adapter.act({ ...c, used: new Set([options[1].id]) }, c.base), c.base)
  assert.equal(adapter.act({ ...c, repeats: 2 }, c.base), c.base)
  for (const prompt of ['是否救 一名角色', '是否无懈决斗？', '响应南蛮入侵', '观星 · 排列', '准备阶段 · 是否明置武将']) {
    const menu = { ...c, d: { ...d, prompt } }
    assert.ok(guardAction(menu, c.base), prompt)
    assert.equal(adapter.act(menu, c.base), c.base)
  }
  for (const id of ['confirm', 'done', 'keep', 'direction:0']) {
    const menu = { ...c, d: { ...d, options: [...options, { id, label: '已选择' }] } }
    assert.ok(guardAction(menu, c.base), id)
    assert.equal(adapter.act(menu, c.base), c.base)
  }
  action.w[0] = NaN
  assert.throws(() => makeAdapter(weights), /weights/)
})
