import {test} from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {isolatedProcessEnv, nonEmptyLines, workflowWorkspace} from './workflow-monitors-fixture'

const MONITOR = 'scripts/agent-api-monitor.mjs'
const FAKE_KEY = 'sk-test-fake-deepseek-0000'
const ANTHROPIC_ONLY = 'sk-ant-fake-never-used'
const BALANCE_URL = 'https://api.deepseek.com/user/balance'

type FetchPlan = {status?: number; body?: unknown; error?: string}
type FetchCall = {url: string; authorization: string | null}

// 生产脚本不支持测试开关：运行时复制到临时目录，用 --import 预载一个假的全局 fetch。
// 预载还会把每次请求写入 FAKE_FETCH_LOG，测试据此断言「有没有真的发请求」。
const FAKE_FETCH = `import {appendFileSync} from 'node:fs'
const plan = JSON.parse(process.env.FAKE_FETCH_PLAN ?? '{}')
globalThis.fetch = async (input, init) => {
  if (process.env.FAKE_FETCH_LOG) appendFileSync(process.env.FAKE_FETCH_LOG, JSON.stringify({url: String(input), authorization: new Headers(init?.headers).get('authorization')}) + '\\n')
  if (plan.error) throw new Error(plan.error)
  return new Response(JSON.stringify(plan.body ?? {}), {status: plan.status ?? 200})
}
`

function runMonitor(plan: FetchPlan, env: Record<string, string | undefined> = {}, args: string[] = []) {
  const workspace = workflowWorkspace([MONITOR])
  const preload = workspace.at('fake-fetch.mjs')
  const fetchLog = workspace.at('fetch-calls.jsonl')
  writeFileSync(preload, FAKE_FETCH)
  try {
    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(preload).href, workspace.at(MONITOR), ...args],
      {
        cwd: workspace.dir,
        encoding: 'utf8',
        env: isolatedProcessEnv({
          DEEPSEEK_API_KEY: FAKE_KEY,
          ANTHROPIC_AUTH_TOKEN: undefined,
          AGENT_BALANCE_WARN_CNY: undefined,
          AGENT_BALANCE_STOP_CNY: undefined,
          FAKE_FETCH_PLAN: JSON.stringify(plan),
          FAKE_FETCH_LOG: fetchLog,
          ...env,
        }),
        timeout: 30_000,
        windowsHide: true,
      },
    )
    if (result.error) throw result.error
    return {
      status: result.status ?? -1,
      stdout: result.stdout,
      stderr: result.stderr,
      calls: nonEmptyLines(fetchLog).map((line) => JSON.parse(line) as FetchCall),
      rows: nonEmptyLines(workspace.at('.agents/logs/api-usage.md')),
    }
  } finally {
    workspace.cleanup()
  }
}

function cny(total: string, isAvailable = true) {
  return {body: {is_available: isAvailable, balance_infos: [{currency: 'CNY', total_balance: total}]}}
}

test('未设置可用的 DEEPSEEK_API_KEY 时退出 3 且不发起任何请求', () => {
  const cases: Record<string, string | undefined>[] = [
    {DEEPSEEK_API_KEY: undefined, ANTHROPIC_AUTH_TOKEN: ANTHROPIC_ONLY},
    {DEEPSEEK_API_KEY: '', ANTHROPIC_AUTH_TOKEN: ANTHROPIC_ONLY},
    {DEEPSEEK_API_KEY: '   ', ANTHROPIC_AUTH_TOKEN: ANTHROPIC_ONLY},
  ]
  for (const env of cases) {
    const result = runMonitor({}, env)
    assert.equal(result.status, 3, JSON.stringify(env))
    assert.match(result.stderr, /DEEPSEEK_API_KEY/)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.rows, [])
  }
})

test('正常 CNY 余额退出 0，stdout 与日志各一行且不泄露密钥', () => {
  const result = runMonitor(
    {
      body: {
        is_available: true,
        balance_infos: [
          {currency: 'USD', total_balance: '999.00'},
          {currency: 'CNY', total_balance: '123.456'},
        ],
      },
    },
    {DEEPSEEK_API_KEY: `  ${FAKE_KEY}  `},
  )
  const line = result.stdout.trim()
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  assert.match(line, /^\[.+\] balance=123\.46 CNY available=true$/)
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0], line)
  assert.deepEqual(result.calls, [{url: BALANCE_URL, authorization: `Bearer ${FAKE_KEY}`}])
  for (const text of [result.stdout, result.stderr, result.rows[0]]) {
    assert.ok(!text.includes(FAKE_KEY), '输出或日志不得包含密钥')
  }
})

test('CNY 余额达到告警 / 停止阈值时退出码为 2 / 3，并仍记录余额行', () => {
  const cases: [string, number][] = [
    ['20', 2],
    ['5.01', 2],
    ['5', 3],
    ['4.99', 3],
  ]
  for (const [total, expected] of cases) {
    const result = runMonitor(cny(total), {AGENT_BALANCE_WARN_CNY: '20', AGENT_BALANCE_STOP_CNY: '5'})
    assert.equal(result.status, expected, `CNY ${total}`)
    assert.equal(result.rows.length, 1)
    assert.match(result.rows[0], new RegExp(`balance=${Number(total).toFixed(2)} CNY available=true`))
  }
})

test('--quiet 抑制 stdout，但日志和退出码保持不变', () => {
  const ok = runMonitor(cny('100'), {}, ['--quiet'])
  assert.equal(ok.status, 0)
  assert.equal(ok.stdout, '')
  assert.equal(ok.rows.length, 1)

  const warn = runMonitor(cny('10'), {}, ['--quiet'])
  assert.equal(warn.status, 2)
  assert.equal(warn.stdout, '')
  assert.equal(warn.rows.length, 1)
})

test('is_available=false 按停止处理，退出 3 且日志记录 available=false', () => {
  const result = runMonitor(cny('1000', false))
  assert.equal(result.status, 3)
  assert.match(result.stdout, /balance=1000\.00 CNY available=false/)
  assert.equal(result.rows.length, 1)
})

test('HTTP 失败、缺少 CNY 余额或网络错误退出 3，且不写余额日志', () => {
  const http = runMonitor({status: 503, body: {error: 'down'}})
  assert.equal(http.status, 3)
  assert.match(http.stderr, /HTTP 503/)
  assert.equal(http.rows.length, 0)

  const missing = runMonitor({body: {balance_infos: [{currency: 'USD', total_balance: '1'}]}})
  assert.equal(missing.status, 3)
  assert.match(missing.stderr, /CNY/)
  assert.equal(missing.rows.length, 0)

  const network = runMonitor({error: 'ECONNREFUSED'})
  assert.equal(network.status, 3)
  assert.match(network.stderr, /ECONNREFUSED/)
  assert.equal(network.rows.length, 0)
})
