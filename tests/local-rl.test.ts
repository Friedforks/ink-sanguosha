import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame } from '../game/engine'
import { callLocalRL, DEFAULT_LOCAL_RL_URL, localEndpointURL, resetLocalRLGuards } from '../server/local-rl'
import type { ModelSeat } from '../server/models'

const baseSeat: ModelSeat = {
  provider: 'localrl',
  model: 'ink-rl-v3',
  endpoint: DEFAULT_LOCAL_RL_URL,
  cipher: '',
  limit: 200,
  calls: 0,
}

type SeenPayload = {
  table?: { mode?: string; players?: unknown[] }
  decision?: { options?: { id: string }[] }
}

test('localEndpointURL normalizes localhost/127.0.0.1 URLs and blocks external hosts', () => {
  assert.equal(localEndpointURL(''), DEFAULT_LOCAL_RL_URL)
  assert.equal(localEndpointURL('http://127.0.0.1:8788'), 'http://127.0.0.1:8788/decide')
  assert.equal(localEndpointURL('http://localhost:8788/decide/'), 'http://localhost:8788/decide')
  assert.throws(() => localEndpointURL('https://127.0.0.1:8788/decide'), /仅允许连接本机/)
  assert.throws(() => localEndpointURL('http://example.com:8788/decide'), /仅允许连接本机/)
  assert.throws(() => localEndpointURL('http://user:pass@127.0.0.1:8788/decide'), /仅允许连接本机/)
  assert.throws(() => localEndpointURL('not-a-url'), /有效的本地推理地址/)
})

test('callLocalRL sends {table, decision} across standard, military8 free-draft, and kingdoms modes', async () => {
  resetLocalRLGuards()
  const cases = [
    { name: 'standard-5p', names: ['甲', '乙', '丙', '丁', '戊'], ruleset: 'standard' as const, draft: 'random' as const, mode: 'identity' as const },
    { name: 'military8-free', names: ['一', '二', '三', '四', '五', '六', '七', '八'], ruleset: 'all' as const, draft: 'free' as const, mode: 'identity' as const },
    { name: 'kingdoms-6p', names: ['魏甲', '蜀乙', '吴丙', '群丁', '魏戊', '蜀己'], ruleset: 'standard' as const, draft: 'random' as const, mode: 'kingdoms' as const },
  ]

  for (const tc of cases) {
    const g = createGame(tc.names, 42, tc.ruleset, tc.draft, tc.mode)
    assert.ok(g.decision && g.decision.options.length > 1, `${tc.name} should start with multi-option decision`)
    let seenUrl = ''
    let seenBody: SeenPayload | undefined

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input)
      const parsed = JSON.parse(String(init?.body || '{}')) as SeenPayload
      seenBody = parsed
      const firstId = parsed.decision?.options?.[0]?.id ?? ''
      return new Response(JSON.stringify({ choice: firstId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch

    const res = await callLocalRL(baseSeat, `ROOM_${tc.name}`, g, mockFetch)
    assert.equal(seenUrl, DEFAULT_LOCAL_RL_URL)
    assert.ok(seenBody?.table, `${tc.name} payload must include table`)
    assert.ok(seenBody?.decision, `${tc.name} payload must include decision`)
    assert.equal(seenBody.table.players?.length, tc.names.length)
    assert.equal(res.type, 'choice')
    if (res.type === 'choice') {
      assert.ok(g.decision.options.some((o) => o.id === res.choice))
    }
  }
})

test('callLocalRL fast-paths single option without hitting network', async () => {
  resetLocalRLGuards()
  const g = createGame(['甲', '乙', '丙', '丁', '戊'], 7, 'standard', 'random', 'identity')
  g.decision = {
    id: 'single-1',
    seat: 0,
    prompt: '单选测试',
    options: [{ id: 'only-opt', label: '唯一选项', next: [] }],
  }
  let called = 0
  const mockFetch = (async () => {
    called++
    throw new Error('should not be called')
  }) as typeof fetch

  const res = await callLocalRL(baseSeat, 'SINGLE1', g, mockFetch)
  assert.deepEqual(res, { type: 'choice', choice: 'only-opt' })
  assert.equal(called, 0)
})

test('callLocalRL enforces anti-loop guard after cancel/pass/done and handles HTTP/network errors', async () => {
  resetLocalRLGuards()
  const g = createGame(['甲', '乙', '丙', '丁', '戊'], 9, 'standard', 'random', 'identity')
  while (g.decision && g.phase === '选将') {
    act(g, g.decision.seat, g.decision.id, g.decision.options[0].id)
  }
  assert.ok(g.decision, 'game should reach active play decision')
  const playSeat = g.decision.seat

  g.decision = {
    id: 'play-1',
    seat: playSeat,
    prompt: '出牌阶段',
    options: [
      { id: 'skill:test', label: '发动测试技能', next: [] },
      { id: 'end', label: '结束出牌', next: [] },
    ],
  }
  const pickSkill = (async () =>
    new Response(JSON.stringify({ choice: 'skill:test' }), { status: 200 })) as typeof fetch
  const r1 = await callLocalRL(baseSeat, 'LOOP01', g, pickSkill)
  assert.deepEqual(r1, { type: 'choice', choice: 'skill:test' })

  // Sub-decision aborts with 'done'
  g.decision = {
    id: 'sub-1',
    seat: playSeat,
    prompt: '选择目标',
    options: [
      { id: 'seat:1', label: '乙', next: [] },
      { id: 'done', label: '完成', next: [] },
    ],
  }
  const pickDone = (async () =>
    new Response(JSON.stringify({ choice: 'done' }), { status: 200 })) as typeof fetch
  const r2 = await callLocalRL(baseSeat, 'LOOP01', g, pickDone)
  assert.deepEqual(r2, { type: 'choice', choice: 'done' })

  // Back to play menu with unchanged state: guard blocks repeating skill:test and returns 'end'
  g.decision = {
    id: 'play-2',
    seat: playSeat,
    prompt: '出牌阶段',
    options: [
      { id: 'skill:test', label: '发动测试技能', next: [] },
      { id: 'end', label: '结束出牌', next: [] },
    ],
  }
  const r3 = await callLocalRL(baseSeat, 'LOOP01', g, pickSkill)
  assert.deepEqual(r3, { type: 'choice', choice: 'end' })

  // HTTP 502 -> pause
  const fail502 = (async () => new Response('bad gateway', { status: 502 })) as typeof fetch
  const r502 = await callLocalRL(baseSeat, 'ERR01', g, fail502)
  assert.equal(r502.type, 'pause')
  if (r502.type === 'pause') assert.match(r502.reason, /502/)

  // Invalid choice -> invalid
  const badChoice = (async () =>
    new Response(JSON.stringify({ choice: 'nonexistent:99' }), { status: 200 })) as typeof fetch
  const rBad = await callLocalRL(baseSeat, 'ERR02', g, badChoice)
  assert.equal(rBad.type, 'invalid')

  // TimeoutError -> timeout
  const failTimeout = (async () => {
    const err = new Error('timed out')
    err.name = 'TimeoutError'
    throw err
  }) as typeof fetch
  const rTo = await callLocalRL(baseSeat, 'ERR03', g, failTimeout)
  assert.equal(rTo.type, 'timeout')

  // Network error -> pause
  const failNet = (async () => {
    throw new Error('ECONNREFUSED')
  }) as typeof fetch
  const rNet = await callLocalRL(baseSeat, 'ERR04', g, failNet)
  assert.equal(rNet.type, 'pause')
})
