import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {isolatedProcessEnv, nonEmptyLines, workflowWorkspace} from './workflow-monitors-fixture'

const HEARTBEAT = 'scripts/agent-heartbeat.ps1'
const GO_PORT = 43180
const AI_PORT = 48788
const windowsOnly = process.platform === 'win32' ? false : '仅 Windows PowerShell 5.1 可运行'

type HeartbeatScenario = {
  goPort: number
  aiPort: number
  goUp: boolean
  goReady: boolean | string
  goReadyThrow: boolean
  aiUp: boolean
  aiStatus: string
  aiExists: boolean
  mainHash: string
  aiHash: string
  freeGb: number
  requestLog: string
}

// 心跳脚本按 $PSScriptRoot 定位日志，因此复制到 临时根/scripts/ 后再 dot-source。
// wrapper 用同名函数遮住 Get-NetTCPConnection / Invoke-RestMethod / Get-PSDrive / git / Test-Path，
// 不触碰真实端口、网络或仓库。dot-source 里的 exit 只返回脚本，
// 通过 $LASTEXITCODE 把脚本退出码传回 powershell 进程。
const WRAPPER = `$cfg = $env:HB_SCENARIO | ConvertFrom-Json
$script:gitCalls = 0
function Get-NetTCPConnection {
  [CmdletBinding()]
  param([int]$LocalPort, [string]$State)
  if ($LocalPort -eq [int]$cfg.goPort -and [bool]$cfg.goUp) { [pscustomobject]@{ LocalPort = $LocalPort; State = $State } }
  elseif ($LocalPort -eq [int]$cfg.aiPort -and [bool]$cfg.aiUp) { [pscustomobject]@{ LocalPort = $LocalPort; State = $State } }
}
function Invoke-RestMethod {
  [CmdletBinding()]
  param([string]$Uri, [int]$TimeoutSec)
  if ($cfg.requestLog) { Add-Content -LiteralPath ([string]$cfg.requestLog) -Value $Uri }
  if ($Uri -match '/api/ready$') {
    if ([bool]$cfg.goReadyThrow) { throw '503 Service Unavailable' }
    [pscustomobject]@{ ready = $cfg.goReady }
    return
  }
  if ($Uri -match '/health$') {
    [pscustomobject]@{ status = [string]$cfg.aiStatus }
    return
  }
  throw "unexpected uri: $Uri"
}
function Get-PSDrive {
  [CmdletBinding()]
  param([string]$Name)
  [pscustomobject]@{ Free = [double]$cfg.freeGb * 1GB }
}
function git {
  param([Parameter(ValueFromRemainingArguments = $true)]$Rest)
  $script:gitCalls++
  if ($script:gitCalls -eq 1) { [string]$cfg.mainHash } else { [string]$cfg.aiHash }
}
function Test-Path {
  [CmdletBinding()]
  param([Parameter(Position = 0)][string]$Path)
  [bool]$cfg.aiExists
}
. (Join-Path $PSScriptRoot 'scripts/agent-heartbeat.ps1') -GoPort ([int]$cfg.goPort) -AiPort ([int]$cfg.aiPort)
exit $LASTEXITCODE
`

function runHeartbeat(overrides: Partial<HeartbeatScenario> = {}, options: {blockedLog?: boolean} = {}) {
  const workspace = workflowWorkspace([HEARTBEAT])
  const requestLog = workspace.at('requests.txt')
  const wrapper = workspace.at('run-heartbeat.ps1')
  const logFile = workspace.at('.agents/server-maintenance.md')
  const scenario: HeartbeatScenario = {
    goPort: GO_PORT,
    aiPort: AI_PORT,
    goUp: true,
    goReady: true,
    goReadyThrow: false,
    aiUp: true,
    aiStatus: 'ok',
    aiExists: false,
    mainHash: 'abc1234',
    aiHash: 'def5678',
    freeGb: 137.5,
    requestLog,
    ...overrides,
  }
  writeFileSync(wrapper, WRAPPER)
  if (options.blockedLog) mkdirSync(logFile, {recursive: true})
  try {
    const result = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', wrapper],
      {
        cwd: workspace.dir,
        encoding: 'utf8',
        env: isolatedProcessEnv({HB_SCENARIO: JSON.stringify(scenario)}),
        timeout: 60_000,
        windowsHide: true,
      },
    )
    if (result.error) throw result.error
    return {
      status: result.status ?? -1,
      stdout: result.stdout,
      stderr: result.stderr,
      requests: nonEmptyLines(requestLog),
      rows: options.blockedLog ? [] : nonEmptyLines(logFile),
    }
  } finally {
    workspace.cleanup()
  }
}

const stamp = /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] /

test('Go /api/ready 为 boolean true 时写单行 ok 日志并退出 0', {skip: windowsOnly}, () => {
  const result = runHeartbeat({aiExists: true})
  assert.equal(result.status, 0)
  assert.equal(result.stdout.trim(), '')
  assert.equal(result.stderr, '')
  assert.equal(result.rows.length, 1)
  assert.match(result.rows[0], stamp)
  assert.match(
    result.rows[0],
    / ok go=ready ai=ok disk=137\.5GB g=abc1234 a=def5678$/,
  )
  assert.deepEqual(result.requests, [
    `http://127.0.0.1:${GO_PORT}/api/ready`,
    `http://127.0.0.1:${AI_PORT}/health`,
  ])
})

test('Go ready 为 false、字符串 true 或 HTTP 503 时均按未就绪 FAIL 并退出 1', {skip: windowsOnly}, () => {
  for (const scenario of [{goReady: false}, {goReady: 'true'}, {goReadyThrow: true}]) {
    const result = runHeartbeat(scenario)
    assert.equal(result.status, 1, JSON.stringify(scenario))
    assert.equal(result.stdout.trim(), `FAIL: go:${GO_PORT} not ready`)
    assert.equal(result.stdout.trim().split(/\r?\n/).length, 1)
    assert.equal(result.rows.length, 1)
    assert.match(result.rows[0], stamp)
    assert.match(result.rows[0], new RegExp(` FAIL go:${GO_PORT} not ready disk=137\\.5GB$`))
    assert.ok(result.requests.includes(`http://127.0.0.1:${GO_PORT}/api/ready`))
  }
})

test('Go 端口断开时不请求 /api/ready，日志记录 down 且退出 1', {skip: windowsOnly}, () => {
  const result = runHeartbeat({goUp: false})
  assert.equal(result.status, 1)
  assert.equal(result.stdout.trim(), `FAIL: go:${GO_PORT} down`)
  assert.equal(result.rows.length, 1)
  assert.match(result.rows[0], stamp)
  assert.match(result.rows[0], new RegExp(` FAIL go:${GO_PORT} down disk=137\\.5GB$`))
  assert.ok(!result.requests.some((url) => url.includes('/api/ready')))
  assert.deepEqual(result.requests, [`http://127.0.0.1:${AI_PORT}/health`])
})

test('AI 端口断开或 /health 无 status 时日志指明原因并退出 1', {skip: windowsOnly}, () => {
  const down = runHeartbeat({aiUp: false})
  assert.equal(down.status, 1)
  assert.equal(down.stdout.trim(), `FAIL: ai:${AI_PORT} down`)
  assert.match(down.rows[0], new RegExp(` FAIL ai:${AI_PORT} down disk=137\\.5GB$`))

  const noHttp = runHeartbeat({aiStatus: ''})
  assert.equal(noHttp.status, 1)
  assert.equal(noHttp.stdout.trim(), `FAIL: ai:${AI_PORT} no http`)
  assert.match(noHttp.rows[0], new RegExp(` FAIL ai:${AI_PORT} no http disk=137\\.5GB$`))
})

test('日志不可写时退出非零且不产生 stdout 告警行', {skip: windowsOnly}, () => {
  const result = runHeartbeat({}, {blockedLog: true})
  assert.notEqual(result.status, 0)
  assert.equal(result.stdout.trim(), '')
})
