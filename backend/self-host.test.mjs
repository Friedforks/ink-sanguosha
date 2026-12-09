import assert from 'node:assert/strict'
import {execFile, fork, spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import path from 'node:path'
import {createInterface} from 'node:readline'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const run = promisify(execFile)

test('Go gateway, WebSocket and SQLite unit tests', async () => {
  await run(process.env.INK_GO || 'go', ['test', '-count=1', './...'], {
    cwd: path.join(root, 'backend/go'), windowsHide: true, timeout: 5 * 60_000,
  }).catch(err=>{throw Error([err.message,err.stdout,err.stderr].join('\n'))})
})

async function launch(data, overrides = {}) {
  const env = {...process.env}
  // Only the test directory and the loopback client may configure this table.
  for (const key of Object.keys(env)) {
    if (key.startsWith('INK_') && key !== 'INK_GO' || key === 'ROOM_KEY_ENCRYPTION') delete env[key]
  }
  Object.assign(env, {INK_API_ONLY: '1', INK_LISTEN: '127.0.0.1:0', INK_DATA_DIR: data}, overrides)
  const child = fork(path.join(root, 'backend/start.mjs'), [], {
    cwd: root, env, execArgv: [], stdio: ['ignore', 'pipe', 'inherit', 'ipc'], windowsHide: true,
  })
  const exited = once(child, 'exit')
  async function stop() {
    if (child.connected) child.send('shutdown')
    await exited
  }
  const lines = createInterface({input: child.stdout})
  let timeout
  try {
    const origin = await Promise.race([
      (async () => {
        for await (const line of lines) if (/^READY http:\/\/127\.0\.0\.1:\d+$/.test(line)) return line.slice(6)
        throw new Error('Launcher closed before announcing its port')
      })(),
      exited.then(([code]) => { throw new Error('Launcher exited with status ' + code) }),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('Startup timed out')), 120_000) }),
    ])
    return {origin, stop}
  } catch (error) {
    await stop()
    throw error
  } finally {
    clearTimeout(timeout)
    lines.close()
    child.stdout.resume()
  }
}

async function command(origin, member, data, expected = 200) {
  const res = await fetch(origin + '/api/table', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(member.cookie ? {Cookie: member.cookie} : {})},
    body: JSON.stringify(data), signal: AbortSignal.timeout(15_000),
  })
  const payload = await res.json()
  assert.equal(res.status, expected, data.op + ' ' + (payload.error ?? ''))
  assert.equal(res.headers.get('X-Ink-Transport'), 'websocket')
  const cookie = res.headers.get('Set-Cookie')
  if (cookie) {
    assert.match(cookie, /HttpOnly/)
    member.cookie = cookie.split(';', 1)[0]
  }
  return payload
}

test('five human sessions deal, keep seat views private and resume the same game after restart', async t => {
  const data = await mkdtemp(path.join(tmpdir(), 'ink-backend-test-'))
  let service
  t.after(async () => {
    await service?.stop()
    await rm(data, {recursive: true, force: true})
  })
  service = await launch(data)
  const op = (member, request, status) => command(service.origin, member, request, status)
  const players = Array.from({length: 5}, (_, i) => ({name: '验收' + i}))
  const {room: lobby} = await op(players[0], {op: 'create', mode: 'identity', size: 5, name: players[0].name})
  const code = lobby.code
  const localSeat = {op: 'seat', kind: 'model', provider: 'localrl', index: 0, code}
  await op(players[0], {...localSeat, endpoint: 'http://127.0.0.1:8001/decide'}, 403)
  const configured = await op(players[0], {...localSeat, endpoint: 'http://localhost:8788/decide'})
  assert.equal(configured.room.seats[0].endpoint, 'http://127.0.0.1:8788/decide')
  await Promise.all(players.slice(1).map(member => op(member, {op: 'join', name: member.name, code})))
  await Promise.all(players.map((member, index) => op(member, {op: 'seat', kind: 'human', index, code})))
  const spectator = {}
  await op(spectator, {op: 'join', name: '旁观者', code})
  await op(players[0], {op: 'start', code})

  // Each choice comes from the acting player's real projection. The
  // spectator has no decision ID or private hero options.
  for (let i = 0; i < 5; i++) {
    const states = await Promise.all(players.map(member => op(member, {op: 'state', code})))
    const at = states.findIndex(state => state.room.decision)
    assert.ok(at >= 0)
    const decision = states[at].room.decision
    assert.equal(decision.seat, at)
    assert.ok(decision.options[0].id.startsWith('hero:'))
    assert.equal((await op(spectator, {op: 'state', viewAs: 'all', code})).room.decision, null)
    await op(players[at], {op: 'act', code, decisionId: decision.id, optionId: decision.options[0].id})
  }
  const state = {op: 'state', code}
  const {room: mine} = await op(players[0], state)
  assert.ok(mine.game.players[0].hand.length > 0)
  assert.ok(mine.game.players.slice(1).every(p => p.hand == null))
  const {room: watching} = await op(spectator, {...state, viewAs: 'all'})
  assert.ok(watching.game.players.every(p => p.hand == null))

  const message = {op: 'chat', code, clientId: 'duplicate-on-restart', text: '已入席。'}
  await op(players[0], message)
  const replay = {op: 'replay', code, scope: 'public'}
  const recorded = await op(spectator, replay)
  assert.ok(recorded.frames.length >= 6)
  assert.ok(recorded.frames.every(frame => !frame.choice && !frame.zones && frame.players.every(p => p.hand == null)))
  await op(spectator, {...replay, scope: 'full'}, 403)

  // Never start this separate model table. Filling empty seats after the
  // restart requires decrypting and resealing a credential without a network call,
  // so this seat explicitly opts into cross-restart persistence.
  const modelHost = {}
  const {room: modelLobby} = await op(modelHost, {op: 'create', size: 5, name: '模型提供者'})
  await op(modelHost, {op: 'seat', kind: 'model', provider: 'deepseek', code: modelLobby.code,
    index: 0, key: 'offline-test-credential', name: '测试模型1', keepForRematch: true})
  await service.stop()
  service = await launch(data)
  const {room: filled} = await op(modelHost, {op: 'fillModels', index: 0, code: modelLobby.code})
  assert.ok(filled.seats.every(seat => seat.kind === 'model' && seat.needsKey === false))
  assert.ok(!JSON.stringify(filled).includes('offline-test-credential'))
  const {room: recovered} = await op(players[0], message)
  assert.equal(recovered.code, code)
  assert.deepEqual(recovered.game.players[0].hand, mine.game.players[0].hand)
  assert.equal(recovered.chat.filter(m => m.text === message.text).length, 1)
  assert.deepEqual(await op(spectator, {...replay, until: recorded.until}), recorded)
  const denied = await fetch(service.origin + '/internal/db', {method: 'POST'})
  assert.equal(denied.status, 403)
})


test('default model credentials stay out of the database and vanish on restart', {timeout:120000}, async t => {
  const data = await mkdtemp(path.join(tmpdir(), 'ink-credential-test-'))
  t.after(() => rm(data, {recursive: true, force: true}))
  const member = {}
  const op = (body) => command(service.origin, member, body)
  let service = await launch(data)
  const {room: lobby} = await op({op: 'create', size: 5, name: '模型提供者'})
  await op({op: 'seat', kind: 'model', provider: 'deepseek', code: lobby.code,
    index: 0, key: 'offline-test-credential', name: '默认模型'})
  // In-memory vault by default: the room snapshot must not carry ciphertext.
  const db = new DatabaseSync(path.join(data, 'ink.sqlite'), {readOnly: true})
  const row = db.prepare('SELECT payload FROM rooms WHERE code=?').get(lobby.code)
  db.close()
  const persisted = JSON.parse(row.payload)
  assert.equal(persisted.seats[0].ai.cipher, '')
  assert.ok(!row.payload.includes('offline-test-credential'))
  // In-process the seat works (vault-backed): fill the empty seats.
  const {room: filled} = await op({op: 'fillModels', index: 0, code: lobby.code})
  assert.ok(filled.seats.every(seat => seat.kind === 'model' && seat.needsKey === false))
  await service.stop()
  // Restart empties the vault: every default seat needs its key again.
  service = await launch(data)
  const {room: after} = await op({op: 'state', code: lobby.code})
  assert.ok(after.seats.every(seat => seat.kind === 'model' && seat.needsKey === true))
  await assert.rejects(
    fetch(service.origin + '/api/table', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(member.cookie ? {Cookie: member.cookie} : {})},
      body: JSON.stringify({op: 'fillModels', index: 0, code: lobby.code}),
    }).then(async res => {
      const body = await res.json()
      if (!res.ok) throw Error(body.error ?? 'fillModels failed')
    }),
    /已连接/,
  )
  await service.stop()
})

test('two real rules processes hand off an occupied room after a lost worker', {timeout:120000}, async () => {
  const data=await mkdtemp(path.join(tmpdir(),'ink-pool-test-'))
  const sock=createServer()
  await new Promise((resolve,reject)=>sock.once('error',reject).listen(0,'127.0.0.1',resolve))
  const port=sock.address().port
  await new Promise(resolve=>sock.close(resolve))
  const origin='http://127.0.0.1:'+port
  const shared={ROOM_KEY_ENCRYPTION:randomBytes(32).toString('base64'),INK_BRIDGE_TOKEN:randomBytes(32).toString('hex')}
  const extra=spawn(process.execPath,['--import','tsx','backend/engine.ts'],{
    cwd:root,windowsHide:true,env:{...process.env,...shared,INK_ENGINE_PORT:'0',INK_BACKEND_URL:origin},stdio:['ignore','pipe','inherit']})
  const exited=once(extra,'exit')
  let service, db
  try {
    const lines=createInterface({input:extra.stdout})
    const [line]=await Promise.race([once(lines,'line'),exited.then(()=>{throw Error('worker did not start')})])
    lines.close()
    assert.match(line,/^READY [0-9]+$/)
    const worker='http://127.0.0.1:'+line.slice(6)
    service=await launch(data,{...shared,INK_LISTEN:'127.0.0.1:'+port,INK_RULES_POOL:worker})
    db=new DatabaseSync(path.join(data,'ink.sqlite'),{readOnly:true})
    let room, owner, old
    for(let i=0;i<40;i++){
      owner={}
      room=(await command(origin,owner,{op:'create',size:5,name:'房主',mode:'identity'})).room
      await command(origin,owner,{op:'state',code:room.code})
      old=db.prepare('SELECT owner,fence FROM ink_rule_owners WHERE code=?').get(room.code)
      if(old?.owner===worker)break
    }
    assert.equal(old?.owner,worker)
    await command(origin,{}, {op:'join',code:room.code,name:'客席一'})
    extra.kill()
    await exited
    let recovered=false
    for(let i=0;i<25&&!recovered;i++){
      const res=await fetch(origin+'/api/table',{method:'POST',headers:{Cookie:owner.cookie,'Content-Type':'application/json'},body:JSON.stringify({op:'state',code:room.code})})
      if(res.ok){const v=await res.json();assert.equal(v.room.code,room.code);recovered=true}
      else await new Promise(resolve=>setTimeout(resolve,250))
    }
    assert.ok(recovered,'surviving rules process must resume the room')
    const lease=db.prepare('SELECT owner,fence FROM ink_rule_owners WHERE code=?').get(room.code)
    assert.notEqual(lease.owner,worker)
    assert.notEqual(lease.fence,old.fence)
    await command(origin,{}, {op:'join',code:room.code,name:'客席二'})
    const stale=await fetch(origin+'/internal/db',{method:'POST',headers:{Authorization:'Bearer '+shared.INK_BRIDGE_TOKEN,'Content-Type':'application/json','X-Ink-Room':room.code,'X-Ink-Fence':old.fence},body:JSON.stringify({mode:'run',statements:[{sql:'UPDATE rooms SET rev=rev+1 WHERE code=?',args:[room.code]}]})})
    assert.ok(!stale.ok,'old process must not commit a delayed operation')
  } finally {
    db?.close()
    if(extra.exitCode===null && extra.signalCode===null)extra.kill()
    await exited
    await service?.stop()
    await rm(data,{recursive:true,force:true})
  }
})
