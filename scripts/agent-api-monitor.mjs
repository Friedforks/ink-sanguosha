// Local API-balance monitor for the DeepSeek gateway used by the agents.
// Prints ONE concise line; appends a history row to .agents/logs/api-usage.md
// (gitignored). Never prints the key and never reads ~/.claude/settings.json.
//
// Usage:  node scripts/agent-api-monitor.mjs [--quiet]
// Exit:   0 ok · 2 below warn threshold · 3 API/config error
import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const quiet = process.argv.includes('--quiet')
const warnThreshold = Number(process.env.AGENT_BALANCE_WARN_CNY || 20)
const stopThreshold = Number(process.env.AGENT_BALANCE_STOP_CNY || 5)

const key = process.env.DEEPSEEK_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || ''
if (!key) {
  console.error('agent-api-monitor: 未设置 DEEPSEEK_API_KEY 或 ANTHROPIC_AUTH_TOKEN')
  process.exit(3)
}

try {
  const resp = await fetch('https://api.deepseek.com/user/balance', {
    headers: { Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(15_000),
  })
  if (!resp.ok) {
    console.error(`agent-api-monitor: balance 接口 HTTP ${resp.status}`)
    process.exit(3)
  }
  const data = await resp.json()
  const cny = data.balance_infos?.find((b) => b.currency === 'CNY')
  const total = Number(cny?.total_balance ?? NaN)
  if (!Number.isFinite(total)) {
    console.error('agent-api-monitor: 响应缺少 CNY 余额')
    process.exit(3)
  }
  const available = data.is_available !== false
  const line = `[${new Date().toISOString()}] balance=${total.toFixed(2)} CNY available=${available}`
  const logDir = path.join(root, '.agents', 'logs')
  mkdirSync(logDir, { recursive: true })
  appendFileSync(path.join(logDir, 'api-usage.md'), line + '\n', 'utf8')
  if (!quiet) console.log(line)
  if (!available || total <= stopThreshold) process.exit(3)
  if (total <= warnThreshold) process.exit(2)
  process.exit(0)
} catch (error) {
  console.error('agent-api-monitor: ' + (error instanceof Error ? error.message : String(error)))
  process.exit(3)
}
