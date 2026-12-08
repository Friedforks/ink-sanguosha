import {uiVersion} from './ui-version.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const env = process.env
const data = path.resolve(root, env.INK_DATA_DIR || '.ink-server')
const windows = process.platform === 'win32'
const children = new Set()
let stopping = false
let runningGo
let drainEndpoint

async function stop(code) {
  if (stopping) return
  stopping = true
  if (drainEndpoint && runningGo?.exitCode === null) {
    let timeout
    const exited = new Promise(resolve => runningGo.once('exit', resolve))
    try {
      const result = await fetch(drainEndpoint.url, {method:'POST', headers:{Authorization:'Bearer ' + drainEndpoint.token}, signal:AbortSignal.timeout(2000)})
      await result.body?.cancel()
      if (result.ok) await Promise.race([exited, new Promise(resolve => {timeout = setTimeout(resolve, 9500)})])
    } catch { /* A failed child may already have closed its listener. */ }
    finally {clearTimeout(timeout)}
  }
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue
    if (windows) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {stdio:'ignore', windowsHide:true})
    else {
      // Stop descendants in the same group as the child we started.
      try { process.kill(-child.pid, 'SIGTERM') } catch {}
    }
  }
  process.exit(code)
}
process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
// Also let a supervisor stop the complete process tree on Windows.
process.on('message', msg => { if (msg === 'shutdown') stop(0) })

function start(name, program, args, extra, ready) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      cwd:root, env:{...env, ...extra}, stdio:['ignore', 'pipe', 'inherit'],
      detached:!windows, windowsHide:true,
    })
    children.add(child)
    if (name === 'go') runningGo = child
    const timer = setTimeout(() => reject(Error(name + ' startup timed out')), 60_000)
    child.once('error', err => { clearTimeout(timer); reject(err) })
    let running = false
    createInterface({input:child.stdout}).on('line', line => {
      if (!running && ready.test(line)) {
        running = true
        clearTimeout(timer)
        resolve(line)
      } else console.log('[' + name + '] ' + line)
    })
    child.once('exit', code => {
      clearTimeout(timer)
      children.delete(child)
      if (stopping) return
      const msg = name + ' exited (' + code + ')'
      if (!running) reject(Error(msg))
      else if (name === 'rules' && env.INK_RULES_POOL?.trim() && runningGo?.exitCode === null) {
        console.error(msg + '; Go 将使用其余可用的规则进程。')
      }
      else { console.error(msg); stop(1) }
    })
  })
}

function roomKey() {
  const file = path.join(data, 'room-key')
  if (!env.ROOM_KEY_ENCRYPTION && !existsSync(file)) {
    const temp = file + '.' + randomBytes(8).toString('hex')
    writeFileSync(temp, randomBytes(32).toString('base64'), {flag:'wx', mode:0o600})
    try { linkSync(temp, file) }
    catch (err) { if (err.code !== 'EEXIST') throw err }
    finally { unlinkSync(temp) }
  }
  const key = env.ROOM_KEY_ENCRYPTION || readFileSync(file, 'utf8').trim()
  if (!/^[A-Za-z0-9+/]{43}=$/.test(key) || Buffer.from(key, 'base64').length !== 32)
    throw Error('ROOM_KEY_ENCRYPTION must be a Base64-encoded 32-byte key')
  return key
}
async function freePort(host) {
  const probe = createServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, host, resolve))
  const {port} = probe.address()
  await new Promise((resolve, reject) => probe.close(err => err ? reject(err) : resolve()))
  return port
}

async function main() {
  mkdirSync(data, {recursive:true, mode:0o700})
  const bind = /^(\[[\da-fA-F:]+\]|[^:]*):(\d+)$/.exec(env.INK_LISTEN || '127.0.0.1:3180')
  if (!bind || Number(bind[2]) > 65535) throw Error('INK_LISTEN must be host:port')
  const ipv6 = bind[1].startsWith('[')
  const local = ipv6 ? '[::1]' : '127.0.0.1'
  const host = bind[1].replace(/^\[|\]$/g,'')
  if (!['','localhost','0.0.0.0','::','127.0.0.1','::1'].includes(host))
    throw Error('Bind to 0.0.0.0 or [::] for LAN access. The rules bridge also needs loopback access.')
  const port = Number(bind[2]) || await freePort(ipv6 ? '::1' : '127.0.0.1')
  const backend = 'http://' + local + ':' + port
  const binary = env.INK_GO_BINARY ? path.resolve(env.INK_GO_BINARY) : path.join(data, windows ? 'ink-server.exe' : 'ink-server')
  if (!env.INK_GO_BINARY) {
    const source = path.join(root, 'backend/go')
    const build = spawnSync(env.INK_GO || 'go', ['build', '-o', binary, '.'], {
      cwd:source, stdio:'inherit', windowsHide:true,
    })
    if (build.error) {
      const reusable = build.error.code === 'ENOENT' && !env.INK_GO && existsSync(binary)
        && readdirSync(source).filter(name => /\.go$|^go\.(mod|sum)$/.test(name) && !name.endsWith('_test.go'))
          .every(name => statSync(path.join(source, name)).mtimeMs <= statSync(binary).mtimeMs)
      if (!reusable) throw Error('Cannot start Go compiler. Install Go or set INK_GO to its full path. ' + build.error.message)
      console.log('使用已在本机编译的 Go 服务。')
    } else if (build.status !== 0) throw Error('Go build failed')
  }
  const ui = env.INK_API_ONLY === '1' ? '' : env.INK_UI_URL || ''
  const uiDir = ui || env.INK_API_ONLY === '1' ? '' : path.resolve(root, env.INK_UI_DIR || path.join(data, 'ui'))
  const stamp=path.join(data,'ui-version')
  const stale=uiDir&&!env.INK_UI_DIR&&(!existsSync(stamp)||readFileSync(stamp,'utf8')!==uiVersion(root))
  if (uiDir && (!existsSync(path.join(uiDir, 'index.html')) || stale)) {
    if (env.INK_UI_DIR) throw Error('INK_UI_DIR must contain the built index.html')
    const build = spawnSync(process.execPath, ['backend/build-ui.mjs'], {cwd:root, stdio:'inherit', windowsHide:true})
    if (build.error) throw build.error
    if (build.status !== 0) throw Error('Browser build failed')
  }
  const secret = env.INK_BRIDGE_TOKEN || randomBytes(32).toString('hex')
  const engine = await start('rules', process.execPath, ['--import','tsx','backend/engine.ts'], {
    INK_ENGINE_PORT:env.INK_ENGINE_PORT || '0', INK_BACKEND_URL:backend,
    INK_BRIDGE_TOKEN:secret, ROOM_KEY_ENCRYPTION:roomKey(),
  }, /^READY \d+$/)
  await start('go', binary, [], {INK_LISTEN:bind[1] + ':' + port, INK_ENGINE_URL:'http://127.0.0.1:' + engine.slice(6),
    INK_DATABASE:env.INK_DATABASE || path.join(data,'ink.sqlite'), INK_MIGRATIONS_DIR:env.INK_MIGRATIONS_DIR || path.join(root,'drizzle'),
    INK_BRIDGE_TOKEN:secret, ROOM_KEY_ENCRYPTION:'', INK_UI_URL:ui, INK_UI_DIR:uiDir}, /^READY http:/)
  drainEndpoint = {url:backend + '/internal/drain', token:secret}
  console.log('READY ' + backend)
}
try { await main() } catch (err) { console.error(err.message); stop(1) }
