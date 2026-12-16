// Local Claude Code dual-route adapter.
//
// Every model call is a fresh, non-interactive Claude Code process:
//   * the native `claude.exe` is launched directly (never through a shell),
//   * the model is always passed explicitly with `--model`,
//   * user/project configuration is bypassed (--bare, temp cwd,
//     temp CLAUDE_CONFIG_DIR/HOME, empty --setting-sources, --strict-mcp-config),
//   * the child only receives a whitelist of environment variables, so tokens
//     such as GITHUB_TOKEN/GH_TOKEN never reach the model or its tools,
//   * the gateway must be a credential-free loopback URL taken from this
//     process's environment, and the only credential used is the one already
//     present in this process's environment.
//
// Routing honesty: `--output-format stream-json --verbose` exposes the model id
// on each assistant message (the model the gateway says it served). We use that
// as the routing evidence, cross-check it against the final result's
// `modelUsage`, and refuse any missing, extra, or mismatched model instead of
// guessing. Optional `canonicalModel`/`provider` fields are not required because
// older/newer CLI result shapes may omit them. Raw stream events are never
// logged or included in errors; errors carry only a non-sensitive category and
// redacted model names.
import {spawn} from 'node:child_process'
import {closeSync, mkdirSync, mkdtempSync, openSync, readSync, rmSync, statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'

export const ROLE_MODELS = Object.freeze({
  main: 'gpt-6.2-astra',
  code: 'deepseek-v4-pro',
  documentation: 'deepseek-flash',
  review: 'deepseek-flash',
  tester: 'deepseek-flash',
  visual: 'deepseek-flash',
  monitor: 'deepseek-flash',
  maintenance: 'deepseek-flash',
  feedback: 'deepseek-flash',
})

const DEFAULT_TIMEOUT_MS = 120_000
const MIN_TIMEOUT_MS = 100
const MAX_TIMEOUT_MS = 600_000
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024
const KILL_GRACE_MS = 2_000

// Values copied from the parent process. Everything else is dropped, notably
// tokens (GITHUB_TOKEN, GH_TOKEN, AWS_*), proxy settings, ANTHROPIC_* model
// overrides, Claude Code session variables, and NODE_OPTIONS.
const PASSTHROUGH_ENV = [
  'SystemRoot',
  'windir',
  'PATH',
  'PATHEXT',
  'TEMP',
  'TMP',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'PROCESSOR_ARCHITEW6432',
]

const DISABLED_TELEMETRY_ENV = Object.freeze({
  DISABLE_TELEMETRY: '1',
  DISABLE_ERROR_REPORTING: '1',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_BUG_COMMAND: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  CLAUDE_CODE_MAX_RETRIES: '0',
  NO_COLOR: '1',
})

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

export function validateGatewayUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw providerError('gateway_url', 'ANTHROPIC_BASE_URL must be a loopback http(s) URL')
  }
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw providerError('gateway_url', 'ANTHROPIC_BASE_URL must be a loopback http(s) URL')
  }
  // Never echo the raw value: it may itself contain a credential.
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw providerError('gateway_url', 'ANTHROPIC_BASE_URL must use http or https')
  }
  if (url.username || url.password) {
    throw providerError('gateway_url', 'gateway URL must not contain credentials')
  }
  if (url.search || url.hash) {
    throw providerError('gateway_url', 'gateway URL must not contain a query or fragment')
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw providerError('gateway_url', 'gateway URL must point at a fixed loopback host')
  }
  return url.href
}

export function resolveGatewayConfig(sourceEnv = process.env) {
  const baseUrl = validateGatewayUrl(sourceEnv.ANTHROPIC_BASE_URL)
  const authToken = sourceEnv.ANTHROPIC_AUTH_TOKEN?.trim()
  const apiKey = sourceEnv.ANTHROPIC_API_KEY?.trim()
  // Prefer the bearer token used by this project's gateway. Only one credential
  // is forwarded, under its original variable name.
  if (authToken) return {baseUrl, credentialName: 'ANTHROPIC_AUTH_TOKEN', credential: authToken}
  if (apiKey) return {baseUrl, credentialName: 'ANTHROPIC_API_KEY', credential: apiKey}
  throw providerError('config', 'ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY is required')
}

function isNativeClaudeFile(file) {
  try {
    if (!statSync(file).isFile()) return false
    if (process.platform !== 'win32') return true
    // Refuse shell shims or other non-PE files masquerading as claude.exe.
    const fd = openSync(file, 'r')
    try {
      const header = Buffer.alloc(2)
      const read = readSync(fd, header, 0, 2, 0)
      return read === 2 && header[0] === 0x4d && header[1] === 0x5a // "MZ"
    } finally {
      closeSync(fd)
    }
  } catch {
    return false
  }
}

function claudeFileName() {
  return process.platform === 'win32' ? 'claude.exe' : 'claude'
}

export function resolveClaudeExecutable(sourceEnv = process.env) {
  const explicit = sourceEnv.CLAUDE_CODE_EXECUTABLE?.trim()
  const expectedName = claudeFileName()
  const candidates = []

  if (explicit) {
    if (!path.isAbsolute(explicit)) {
      throw providerError('executable', 'CLAUDE_CODE_EXECUTABLE must be an absolute path')
    }
    candidates.push(explicit)
  } else {
    for (const dir of (sourceEnv.PATH ?? '').split(path.delimiter)) {
      if (dir) candidates.push(path.join(dir, expectedName))
    }
    if (process.platform === 'win32') {
      candidates.push('C:\\Program Files\\nodejs\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe')
      if (sourceEnv.USERPROFILE) candidates.push(path.join(sourceEnv.USERPROFILE, '.local', 'bin', 'claude.exe'))
    }
  }

  for (const candidate of candidates) {
    if (path.basename(candidate).toLowerCase() !== expectedName.toLowerCase()) continue
    if (!isNativeClaudeFile(candidate)) continue
    return path.resolve(candidate)
  }
  throw providerError('executable', 'native claude executable not found (set CLAUDE_CODE_EXECUTABLE to an absolute path)')
}

export function buildClaudeArgs(model) {
  if (typeof model !== 'string' || !model) throw providerError('config', 'model is required')
  // `--tools ''` and `--strict-mcp-config` (with no --mcp-config) mean no tools
  // and no MCP servers. `--setting-sources ''` plus a temporary config dir and
  // cwd keeps user/project settings, hooks, agents, and CLAUDE.md out of the run.
  return [
    '-p',
    '--model', model,
    '--bare',
    '--tools', '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--setting-sources', '',
    '--no-session-persistence',
    '--verbose',
    '--output-format', 'stream-json',
  ]
}

export function buildClaudeEnvironment({sourceEnv, gateway, workspace}) {
  if (!gateway?.baseUrl || !gateway.credentialName || !gateway.credential) {
    throw providerError('config', 'gateway configuration is incomplete')
  }
  if (typeof workspace !== 'string' || !workspace) throw providerError('config', 'workspace is required')

  const env = {}
  for (const name of PASSTHROUGH_ENV) {
    const value = sourceEnv?.[name]
    if (typeof value === 'string' && value !== '') env[name] = value
  }

  const home = path.join(workspace, 'home')
  const tmp = path.join(workspace, 'tmp')
  Object.assign(env, DISABLED_TELEMETRY_ENV, {
    ANTHROPIC_BASE_URL: gateway.baseUrl,
    [gateway.credentialName]: gateway.credential,
    CLAUDE_CONFIG_DIR: path.join(workspace, 'config'),
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(workspace, 'appdata'),
    LOCALAPPDATA: path.join(workspace, 'localappdata'),
    XDG_CONFIG_HOME: path.join(workspace, 'xdg-config'),
    XDG_CACHE_HOME: path.join(workspace, 'xdg-cache'),
    XDG_DATA_HOME: path.join(workspace, 'xdg-data'),
    TEMP: tmp,
    TMP: tmp,
    TMPDIR: tmp,
  })
  return env
}

function redactDetail(value, secrets) {
  if (typeof value !== 'string' || value === '') return ''
  let text = value
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret !== '') text = text.split(secret).join('[redacted]')
  }
  return text
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

function providerError(category, message) {
  const error = new Error(`claude provider [${category}]: ${message}`)
  error.name = 'ProviderError'
  error.code = category
  return error
}

function cliFailureDetail(parsed, secrets) {
  const parts = []
  if (typeof parsed.subtype === 'string') parts.push(parsed.subtype)
  if (Array.isArray(parsed.errors)) parts.push(...parsed.errors.filter((item) => typeof item === 'string'))
  if (typeof parsed.result === 'string' && parsed.result !== '') parts.push(parsed.result)
  return redactDetail(parts.join(' · '), secrets)
}

function assistantText(messages) {
  const parts = []
  for (const event of messages) {
    const content = event.message?.content
    if (typeof content === 'string') {
      parts.push(content)
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
      }
    }
  }
  return parts.join('')
}

// The CLI emits one JSON object per line. We only retain the served model ids
// and the final result text; raw events never leave this function.
export function parseClaudeStream(stdout, expectedModel, secrets = []) {
  const events = []
  const lines = stdout.split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim()
    if (line === '') continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      throw providerError('invalid_stream', `non-JSON event at line ${index + 1}`)
    }
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw providerError('invalid_stream', `malformed event at line ${index + 1}`)
    }
    events.push(event)
  }
  if (events.length === 0) throw providerError('invalid_stream', 'CLI produced no JSON events')

  const assistantMessages = events.filter((event) => {
    if (event.type !== 'assistant') return false
    if (event.isSynthetic === true || event.isReplay === true || event.isMeta === true) return false
    const message = event.message
    return message && typeof message === 'object' && !Array.isArray(message)
  })
  const results = events.filter((event) => event.type === 'result')
  if (results.length !== 1) {
    throw providerError('invalid_stream', `expected exactly one result event, got ${results.length}`)
  }
  const result = results[0]
  if (result.is_error === true || result.subtype !== 'success') {
    const detail = cliFailureDetail(result, secrets)
    const subtype = typeof result.subtype === 'string' ? result.subtype : 'error'
    throw providerError('cli_error', `CLI reported ${subtype}${detail && detail !== subtype ? ': ' + detail : ''}`)
  }

  const servedModels = new Set()
  for (const event of assistantMessages) {
    const model = event.message.model
    if (typeof model === 'string' && model !== '') servedModels.add(model)
  }
  if (servedModels.size === 0) {
    throw providerError('upstream_model_unverified', 'no assistant message exposed the served model')
  }
  if (servedModels.size > 1) {
    throw providerError(
      'upstream_model_mismatch',
      `multiple served models observed (${[...servedModels].map((model) => redactDetail(model, secrets)).join(', ')})`,
    )
  }
  const servedModel = [...servedModels][0]
  if (servedModel !== expectedModel) {
    throw providerError(
      'upstream_model_mismatch',
      `requested ${expectedModel}, served ${redactDetail(servedModel, secrets)}`,
    )
  }

  if (typeof result.model === 'string' && result.model !== servedModel) {
    throw providerError(
      'upstream_model_mismatch',
      `result reported ${redactDetail(result.model, secrets)}, served ${redactDetail(servedModel, secrets)}`,
    )
  }

  const usage = result.modelUsage
  if (!usage || typeof usage !== 'object' || Array.isArray(usage) || Object.keys(usage).length === 0) {
    throw providerError('routing_metadata_missing', 'result event has no modelUsage metadata')
  }
  const usageModels = Object.keys(usage)
  if (usageModels.length !== 1) {
    throw providerError(
      'routing_fallback',
      `modelUsage lists ${usageModels.map((model) => redactDetail(model, secrets)).join(', ')}`,
    )
  }
  if (usageModels[0] !== servedModel) {
    throw providerError(
      'upstream_model_mismatch',
      `modelUsage reported ${redactDetail(usageModels[0], secrets)}, served ${redactDetail(servedModel, secrets)}`,
    )
  }

  const text = typeof result.result === 'string' ? result.result : assistantText(assistantMessages)
  return {text, model: servedModel}
}

function resolveTimeout(sourceEnv) {
  const raw = sourceEnv.CLAUDE_ROLE_TIMEOUT_MS
  if (raw === undefined || raw === '') return DEFAULT_TIMEOUT_MS
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < MIN_TIMEOUT_MS || value > MAX_TIMEOUT_MS) {
    throw providerError('config', `CLAUDE_ROLE_TIMEOUT_MS must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`)
  }
  return value
}

function runClaude({executable, args, cwd, env, input, timeoutMs}) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(executable, args, {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({spawnError: error, stdout: '', stderr: ''})
      return
    }

    let stdout = ''
    let stderr = ''
    let exceeded = false
    let timedOut = false
    let settled = false
    let timer = null
    let killTimer = null

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      resolve({...result, stdout, stderr, timedOut, exceeded})
    }

    const collect = (chunk, target) => {
      if (exceeded) return
      if (stdout.length + stderr.length + chunk.length > MAX_OUTPUT_BYTES) {
        exceeded = true
        try {
          child.kill()
        } catch {
          // Ignore: the run is already being rejected as oversized.
        }
        return
      }
      if (target === 'stdout') stdout += chunk
      else stderr += chunk
    }

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => collect(chunk, 'stdout'))
    child.stderr?.on('data', (chunk) => collect(chunk, 'stderr'))
    child.on('error', (error) => finish({spawnError: error}))
    child.on('close', (code, signal) => finish({code, signal}))

    timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill()
      } catch {
        // The close/error event still settles this promise.
      }
      killTimer = setTimeout(() => finish({code: null, signal: 'SIGKILL'}), KILL_GRACE_MS)
    }, timeoutMs)

    child.stdin?.on('error', () => {})
    try {
      child.stdin?.end(input)
    } catch {
      // A process that failed to start may have already destroyed stdin.
    }
  })
}

export async function callRole(role, prompt) {
  if (!Object.hasOwn(ROLE_MODELS, role)) {
    throw providerError('config', 'unknown role')
  }
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    throw providerError('config', 'prompt must be a non-empty string')
  }

  const model = ROLE_MODELS[role]
  const gateway = resolveGatewayConfig(process.env)
  const executable = resolveClaudeExecutable(process.env)
  const timeoutMs = resolveTimeout(process.env)
  const secrets = [gateway.credential, prompt]
  const workspace = mkdtempSync(path.join(tmpdir(), 'ink-claude-'))

  try {
    for (const dir of ['home', 'tmp', 'config', 'appdata', 'localappdata', 'xdg-config', 'xdg-cache', 'xdg-data']) {
      mkdirSync(path.join(workspace, dir), {recursive: true})
    }
    const env = buildClaudeEnvironment({sourceEnv: process.env, gateway, workspace})
    const run = await runClaude({
      executable,
      args: buildClaudeArgs(model),
      cwd: workspace,
      env,
      input: prompt,
      timeoutMs,
    })

    if (run.spawnError) {
      throw providerError('spawn_failed', 'failed to start the native CLI: ' + redactDetail(String(run.spawnError.message ?? run.spawnError), secrets))
    }
    if (run.exceeded) {
      throw providerError('output_limit', 'CLI output exceeded the safety limit')
    }
    if (run.timedOut) {
      throw providerError('timeout', `deadline exceeded after ${timeoutMs}ms`)
    }
    if (run.code !== 0) {
      const detail = redactDetail(run.stderr, secrets)
      throw providerError('cli_exit', `CLI exited with code ${run.code}${detail ? ': ' + detail : ''}`)
    }
    return parseClaudeStream(run.stdout, model, secrets)
  } finally {
    try {
      rmSync(workspace, {recursive: true, force: true, maxRetries: 3, retryDelay: 100})
    } catch {
      // Cleanup must never mask the real result or error.
    }
  }
}

// Exported for the offline tests only; not part of the public adapter contract.
export {DEFAULT_TIMEOUT_MS}
