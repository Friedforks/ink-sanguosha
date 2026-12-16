import assert from 'node:assert/strict'
import http from 'node:http'
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test, type TestContext} from 'node:test'
import {
  ROLE_MODELS,
  buildClaudeArgs,
  buildClaudeEnvironment,
  callRole,
  parseClaudeStream,
  resolveClaudeExecutable,
  resolveGatewayConfig,
  validateGatewayUrl,
} from '../scripts/agent-workflow/provider.mjs'

const FAKE_TOKEN = 'sk-fixture-provider-token'
const GITHUB_SENTINEL = 'gh-fixture-must-never-leak'

type GatewayRequest = {method: string; url: string; body: string; authorization: string | undefined; apiKey: string | undefined}

// The .mjs exports infer Node's ProcessEnv; these fixtures are plain objects.
function fakeEnv(values: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return values as unknown as NodeJS.ProcessEnv
}

function setEnv(t: TestContext, values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name]
    t.after(() => {
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
    })
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
}

async function startGateway(options: {text?: string; model?: string; hang?: boolean} = {}) {
  const requests: GatewayRequest[] = []
  const sockets = new Set<import('node:net').Socket>()
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      requests.push({
        method: request.method ?? '',
        url: request.url ?? '',
        body,
        authorization: typeof request.headers.authorization === 'string' ? request.headers.authorization : undefined,
        apiKey: typeof request.headers['x-api-key'] === 'string' ? request.headers['x-api-key'] : undefined,
      })
      if (options.hang) return
      if (request.method === 'HEAD') {
        response.writeHead(200)
        response.end()
        return
      }
      if (!(request.url ?? '').startsWith('/v1/messages')) {
        response.writeHead(200, {'content-type': 'application/json'})
        response.end('{}')
        return
      }
      const model = options.model ?? 'deepseek-flash'
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-cache'})
      const send = (event: string, data: unknown) => response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      send('message_start', {
        type: 'message_start',
        message: {
          id: 'msg_fixture', type: 'message', role: 'assistant', model, content: [],
          stop_reason: null, stop_sequence: null, usage: {input_tokens: 1, output_tokens: 1},
        },
      })
      send('content_block_start', {type: 'content_block_start', index: 0, content_block: {type: 'text', text: ''}})
      send('content_block_delta', {type: 'content_block_delta', index: 0, delta: {type: 'text_delta', text: options.text ?? 'ROUTE_OK'}})
      send('content_block_stop', {type: 'content_block_stop', index: 0})
      send('message_delta', {type: 'message_delta', delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 1}})
      send('message_stop', {type: 'message_stop'})
      response.end()
    })
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('fixture server did not bind')
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    close: () => new Promise<void>((resolve) => {
      for (const socket of sockets) socket.destroy()
      server.close(() => resolve())
    }),
  }
}

let claudeExecutable: string | undefined
try {
  claudeExecutable = resolveClaudeExecutable(process.env)
} catch {
  claudeExecutable = undefined
}

function streamJson(options: {
  servedModel?: string
  usageModels?: string[]
  text?: string
  resultOverrides?: Record<string, unknown>
  assistantOverrides?: Record<string, unknown>
} = {}) {
  const {
    servedModel = 'deepseek-flash',
    usageModels = ['deepseek-flash'],
    text = 'ROUTE_OK',
    resultOverrides = {},
    assistantOverrides = {},
  } = options
  const modelUsage = Object.fromEntries(usageModels.map((model) => [model, {inputTokens: 1, outputTokens: 1}]))
  return [
    {type: 'system', subtype: 'init', model: 'deepseek-flash'},
    {type: 'assistant', message: {role: 'assistant', model: servedModel, content: [{type: 'text', text}]}, ...assistantOverrides},
    {type: 'result', subtype: 'success', is_error: false, result: text, modelUsage, ...resultOverrides},
  ].map((event) => JSON.stringify(event)).join('\n')
}

test('角色矩阵固定为三种去重模型', () => {
  assert.deepEqual(ROLE_MODELS, {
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
  assert.ok(Object.isFrozen(ROLE_MODELS))
})

test('未知角色、空提示和缺失网关都在启动 CLI 之前拒绝', async (t) => {
  setEnv(t, {
    ANTHROPIC_BASE_URL: undefined,
    ANTHROPIC_AUTH_TOKEN: undefined,
    ANTHROPIC_API_KEY: undefined,
    CLAUDE_CODE_EXECUTABLE: undefined,
  })
  await assert.rejects(callRole('unknown', 'synthetic'), /unknown role/)
  await assert.rejects(callRole('main', ''), /prompt/)
  await assert.rejects(callRole('main', 'synthetic'), /ANTHROPIC_BASE_URL/)
})

test('网关 URL 仅允许无凭据的回环地址', () => {
  assert.equal(validateGatewayUrl('http://127.0.0.1:4000'), 'http://127.0.0.1:4000/')
  assert.equal(validateGatewayUrl('http://localhost:4000/'), 'http://localhost:4000/')
  assert.equal(validateGatewayUrl('http://[::1]:4000'), 'http://[::1]:4000/')
  for (const value of [
    'https://api.deepseek.com',
    'http://192.168.1.10:4000',
    'http://127.0.0.1.evil.example',
    'http://user:pass@127.0.0.1:4000',
    'http://127.0.0.1:4000/?key=secret',
    'http://127.0.0.1:4000/#fragment',
    'ftp://127.0.0.1:4000',
    '',
  ]) {
    assert.throws(() => validateGatewayUrl(value), /gateway URL|ANTHROPIC_BASE_URL/, value)
  }
})

test('凭据只从当前环境读取，且只转发一个原始变量名', () => {
  const gateway = resolveGatewayConfig(fakeEnv({
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:4000',
    ANTHROPIC_AUTH_TOKEN: '  token-from-env  ',
    ANTHROPIC_API_KEY: 'api-key-from-env',
  }))
  assert.deepEqual(gateway, {
    baseUrl: 'http://127.0.0.1:4000/',
    credentialName: 'ANTHROPIC_AUTH_TOKEN',
    credential: 'token-from-env',
  })

  const apiKeyOnly = resolveGatewayConfig(fakeEnv({
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:4000',
    ANTHROPIC_API_KEY: 'api-key-only',
  }))
  assert.equal(apiKeyOnly.credentialName, 'ANTHROPIC_API_KEY')

  assert.throws(
    () => resolveGatewayConfig(fakeEnv({ANTHROPIC_BASE_URL: 'http://127.0.0.1:4000'})),
    /ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY/,
  )
})

test('子进程 env 是白名单，隔离目录，禁用遥测与自动重试', () => {
  const workspace = path.join(tmpdir(), 'ink-provider-env-fixture')
  const sourceEnv = {
    SystemRoot: 'C:\\Windows',
    PATH: 'C:\\bin',
    TEMP: 'C:\\parent-temp',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:4000',
    ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN,
    ANTHROPIC_API_KEY: 'sk-other',
    ANTHROPIC_MODEL: 'evil-model',
    CLAUDE_CODE_SESSION_ID: 'parent-session',
    GITHUB_TOKEN: GITHUB_SENTINEL,
    GH_TOKEN: GITHUB_SENTINEL,
    HTTP_PROXY: 'http://proxy.invalid:8080',
    AWS_SECRET_ACCESS_KEY: 'aws-secret',
  }
  const gateway = resolveGatewayConfig(fakeEnv(sourceEnv))
  const env = buildClaudeEnvironment({sourceEnv, gateway, workspace}) as Record<string, string | undefined>
  assert.equal(env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:4000/')
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, FAKE_TOKEN)
  assert.equal(env.ANTHROPIC_API_KEY, undefined)
  for (const name of ['ANTHROPIC_MODEL', 'CLAUDE_CODE_SESSION_ID', 'GITHUB_TOKEN', 'GH_TOKEN', 'HTTP_PROXY', 'AWS_SECRET_ACCESS_KEY']) {
    assert.equal(env[name], undefined, `${name} must not reach the child`)
  }
  assert.equal(env.SystemRoot, 'C:\\Windows')
  assert.equal(env.PATH, 'C:\\bin')
  assert.equal(env.TEMP, path.join(workspace, 'tmp'))
  assert.equal(env.TMP, path.join(workspace, 'tmp'))
  assert.equal(env.CLAUDE_CONFIG_DIR, path.join(workspace, 'config'))
  assert.equal(env.HOME, path.join(workspace, 'home'))
  assert.equal(env.USERPROFILE, path.join(workspace, 'home'))
  assert.equal(env.DISABLE_TELEMETRY, '1')
  assert.equal(env.DISABLE_ERROR_REPORTING, '1')
  assert.equal(env.DISABLE_AUTOUPDATER, '1')
  assert.equal(env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, '1')
  assert.equal(env.CLAUDE_CODE_MAX_RETRIES, '0')
  assert.ok(!JSON.stringify(env).includes(GITHUB_SENTINEL))
})

test('CLI 参数显式指定模型并关闭工具、配置、MCP、技能与会话持久化', () => {
  const args = buildClaudeArgs('gpt-6.2-astra')
  const pairs = new Map<string, string>()
  for (let index = 0; index < args.length; index++) {
    if (args[index].startsWith('--')) pairs.set(args[index], args[index + 1] ?? '')
  }
  assert.equal(args[0], '-p')
  assert.equal(pairs.get('--model'), 'gpt-6.2-astra')
  assert.equal(pairs.get('--tools'), '')
  assert.equal(pairs.get('--setting-sources'), '')
  assert.equal(pairs.get('--output-format'), 'stream-json')
  for (const flag of ['--bare', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--verbose']) {
    assert.ok(args.includes(flag), flag)
  }
  assert.ok(!args.includes('--fallback-model'))
  assert.ok(!args.includes('--dangerously-skip-permissions'))
  assert.ok(!args.some((arg) => arg.includes('Synthetic')))
})

test('成功响应用 assistant.message.model 证实真实模型，modelUsage 可选字段不强制', () => {
  assert.deepEqual(parseClaudeStream(streamJson(), 'deepseek-flash', [FAKE_TOKEN]), {text: 'ROUTE_OK', model: 'deepseek-flash'})
  // canonicalModel/provider are optional in modelUsage and must not be required.
  const withOptional = streamJson({resultOverrides: {model: 'deepseek-flash'}})
  assert.deepEqual(parseClaudeStream(withOptional, 'deepseek-flash', []), {text: 'ROUTE_OK', model: 'deepseek-flash'})
})

test('真实上游模型不符、fallback 或元数据缺失都会被拒绝', () => {
  // The served model (assistant.message.model) disagrees with the requested one.
  assert.throws(
    () => parseClaudeStream(streamJson({servedModel: 'gpt-6.2-astra'}), 'deepseek-flash', []),
    /upstream_model_mismatch/,
  )

  // More than one assistant model is a silent fallback.
  const multipleServed = [
    {type: 'assistant', message: {role: 'assistant', model: 'deepseek-flash', content: [{type: 'text', text: 'a'}]}},
    {type: 'assistant', message: {role: 'assistant', model: 'gpt-6.2-astra', content: [{type: 'text', text: 'b'}]}},
    {type: 'result', subtype: 'success', is_error: false, result: 'ab', modelUsage: {'deepseek-flash': {}}},
  ].map((event) => JSON.stringify(event)).join('\n')
  assert.throws(() => parseClaudeStream(multipleServed, 'deepseek-flash', []), /upstream_model_mismatch/)

  // The final account lists a fallback model.
  assert.throws(
    () => parseClaudeStream(streamJson({usageModels: ['deepseek-flash', 'gpt-6.2-astra']}), 'deepseek-flash', []),
    /routing_fallback/,
  )
  assert.throws(
    () => parseClaudeStream(streamJson({usageModels: []}), 'deepseek-flash', []),
    /routing_metadata_missing/,
  )

  // No assistant model means the served model cannot be verified.
  const unverified = [
    {type: 'system', subtype: 'init', model: 'deepseek-flash'},
    {type: 'result', subtype: 'success', is_error: false, result: 'x', modelUsage: {'deepseek-flash': {}}},
  ].map((event) => JSON.stringify(event)).join('\n')
  assert.throws(() => parseClaudeStream(unverified, 'deepseek-flash', []), /upstream_model_unverified/)

  // result.model and modelUsage disagree with the served model.
  assert.throws(
    () => parseClaudeStream(streamJson({resultOverrides: {model: 'gpt-6.2-astra'}}), 'deepseek-flash', []),
    /upstream_model_mismatch/,
  )
  assert.throws(
    () => parseClaudeStream(streamJson({usageModels: ['gpt-6.2-astra']}), 'deepseek-flash', []),
    /upstream_model_mismatch/,
  )

  // Synthetic assistant records do not count as routing evidence.
  const syntheticOnly = [
    {type: 'assistant', isSynthetic: true, message: {role: 'assistant', model: 'gpt-6.2-astra', content: []}},
    {type: 'result', subtype: 'success', is_error: false, result: 'x', modelUsage: {'deepseek-flash': {}}},
  ].map((event) => JSON.stringify(event)).join('\n')
  assert.throws(() => parseClaudeStream(syntheticOnly, 'deepseek-flash', []), /upstream_model_unverified/)
})

test('错误响应不会泄露凭据或原始提示', () => {
  const prompt = 'SYNTHETIC-PROMPT-MUST-NOT-LEAK'
  const failure = [
    {type: 'assistant', message: {role: 'assistant', model: 'deepseek-flash', content: [{type: 'text', text: 'partial'}]}},
    {
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: `failed with ${FAKE_TOKEN} and ${prompt}`,
      errors: [`upstream said Bearer ${FAKE_TOKEN}`, `echo ${prompt}`],
    },
  ].map((event) => JSON.stringify(event)).join('\n')
  assert.throws(
    () => parseClaudeStream(failure, 'deepseek-flash', [FAKE_TOKEN, prompt]),
    (error: Error) => {
      assert.match(error.message, /cli_error/)
      assert.ok(!error.message.includes(FAKE_TOKEN), 'credential leaked')
      assert.ok(!error.message.includes(prompt), 'prompt leaked')
      assert.ok(!error.message.includes('Bearer sk-'), 'bearer credential leaked')
      return true
    },
  )
})

test('非法流会被拒绝；缺失 result 文本时只回退到 assistant 文本', () => {
  assert.throws(() => parseClaudeStream('not json', 'deepseek-flash', []), /invalid_stream/)
  assert.throws(() => parseClaudeStream(JSON.stringify({type: 'assistant'}), 'deepseek-flash', []), /invalid_stream/)
  const fallbackText = [
    {type: 'assistant', message: {role: 'assistant', model: 'deepseek-flash', content: [{type: 'text', text: 'FALLBACK'}]}},
    {type: 'result', subtype: 'success', is_error: false, modelUsage: {'deepseek-flash': {}}},
  ].map((event) => JSON.stringify(event)).join('\n')
  assert.deepEqual(parseClaudeStream(fallbackText, 'deepseek-flash', []), {text: 'FALLBACK', model: 'deepseek-flash'})
})

test('显式可执行文件必须是绝对路径下的原生 claude', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'ink-provider-exe-'))
  t.after(() => rmSync(root, {recursive: true, force: true}))
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude'
  assert.throws(() => resolveClaudeExecutable(fakeEnv({CLAUDE_CODE_EXECUTABLE: `relative/${name}`})), /absolute/)
  assert.throws(() => resolveClaudeExecutable(fakeEnv({CLAUDE_CODE_EXECUTABLE: path.join(root, 'other.exe')})), /native claude/)

  const badDir = path.join(root, 'bad')
  const goodDir = path.join(root, 'good')
  for (const dir of [badDir, goodDir]) mkdirSync(dir, {recursive: true})
  const bad = path.join(badDir, name)
  writeFileSync(bad, process.platform === 'win32' ? 'not-a-pe' : '#!/bin/sh\n')
  if (process.platform === 'win32') {
    assert.throws(() => resolveClaudeExecutable(fakeEnv({CLAUDE_CODE_EXECUTABLE: bad})), /native claude/)
  }
  const good = path.join(goodDir, name)
  writeFileSync(good, process.platform === 'win32' ? Buffer.from([0x4d, 0x5a, 0x00, 0x00]) : '#!/bin/sh\n')
  assert.equal(resolveClaudeExecutable(fakeEnv({CLAUDE_CODE_EXECUTABLE: good})), path.resolve(good))
})

test('Windows 上可从已知安装路径或 PATH 发现原生 CLI', (t) => {
  if (process.platform !== 'win32') {
    t.skip('Windows-only discovery')
    return
  }
  const known = 'C:\\Program Files\\nodejs\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe'
  if (existsSync(known)) {
    assert.equal(resolveClaudeExecutable(fakeEnv({PATH: ''})), known)
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'ink-provider-path-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  writeFileSync(path.join(dir, 'claude.exe'), Buffer.from([0x4d, 0x5a, 0x00, 0x00]))
  assert.equal(resolveClaudeExecutable(fakeEnv({PATH: dir})), path.join(dir, 'claude.exe'))
})

// The two tests below use the installed native CLI against a loopback mock. They
// are fully offline: the mock never forwards anything and uses a fake token.
test('真实 CLI 离线成功调用：模型参数、文本与上报模型', {skip: claudeExecutable === undefined}, async (t) => {
  const gateway = await startGateway()
  t.after(() => gateway.close())
  setEnv(t, {
    ANTHROPIC_BASE_URL: gateway.baseUrl,
    ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN,
    ANTHROPIC_API_KEY: undefined,
    CLAUDE_CODE_EXECUTABLE: claudeExecutable,
    CLAUDE_ROLE_TIMEOUT_MS: '30000',
    GITHUB_TOKEN: GITHUB_SENTINEL,
    GH_TOKEN: GITHUB_SENTINEL,
  })
  const result = await callRole('documentation', 'Synthetic connectivity check. Reply exactly ROUTE_OK.')
  assert.deepEqual(result, {text: 'ROUTE_OK', model: 'deepseek-flash'})
  const request = gateway.requests.find((item) => item.method === 'POST' && item.url.startsWith('/v1/messages'))
  assert.ok(request, 'CLI did not call the loopback gateway')
  assert.equal(JSON.parse(request.body).model, 'deepseek-flash')
  assert.ok(
    request.authorization === `Bearer ${FAKE_TOKEN}` || request.apiKey === FAKE_TOKEN,
    'expected the fixture credential to be used for the loopback gateway',
  )
  assert.ok(!request.body.includes(GITHUB_SENTINEL))
})

test('真实 CLI 离线超时：超过 deadline 会终止并拒绝', {skip: claudeExecutable === undefined}, async (t) => {
  const gateway = await startGateway({hang: true})
  t.after(() => gateway.close())
  setEnv(t, {
    ANTHROPIC_BASE_URL: gateway.baseUrl,
    ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN,
    ANTHROPIC_API_KEY: undefined,
    CLAUDE_CODE_EXECUTABLE: claudeExecutable,
    CLAUDE_ROLE_TIMEOUT_MS: '1500',
  })
  const started = Date.now()
  await assert.rejects(
    callRole('review', 'Synthetic deadline check. Reply exactly ROUTE_OK.'),
    /deadline exceeded/,
  )
  assert.ok(Date.now() - started < 15_000, 'deadline rejection must not hang')
})
