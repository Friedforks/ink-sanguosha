import assert from 'node:assert/strict'
import {execFile, fork, spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import path from 'node:path'
import {createInterface} from 'node:readline'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {tsImport} from 'tsx/esm/api'

const root = fileURLToPath(new URL('../', import.meta.url))
const run = promisify(execFile)
// Windows can briefly retain a handle to the executable after its process exits.
const removeTestData = data => rm(data, {
  recursive: true, force: true, maxRetries: process.platform === 'win32' ? 5 : 0, retryDelay: 100,
})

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
    await removeTestData(data)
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
  // restart requires decrypting and resealing a credential without a network call.
  const modelHost = {}
  const {room: modelLobby} = await op(modelHost, {op: 'create', size: 5, name: '模型提供者'})
  await op(modelHost, {op: 'seat', kind: 'model', provider: 'deepseek', code: modelLobby.code,
    index: 0, key: 'offline-test-credential', name: '测试模型1'})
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


async function mobileTable(t, mode, size) {
  const data = await mkdtemp(path.join(tmpdir(), 'ink-mobile-test-'))
  let service
  const sockets = []
  t.after(async () => {
    for (const ws of sockets) ws.close()
    await service?.stop()
    await removeTestData(data)
  })
  service = await launch(data)
  const op = (member, request, status) => command(service.origin, member, request, status)
  const players = Array.from({length: size}, (_, i) => ({name: '移动版' + i}))
  const spectator = {}
  const {room: lobby} = await op(players[0], {op: 'create', mode, size, name: players[0].name,
    draftMode: mode === 'kingdoms' ? 'random' : 'free', ruleset: 'all'})
  assert.equal(lobby.edition, 'mobile')
  const code = lobby.code
  await Promise.all(players.slice(1).map(member => op(member, {op: 'join', name: member.name, code})))
  await Promise.all(players.map((member, index) => op(member, {op: 'seat', kind: 'human', index, code})))
  await op(spectator, {op: 'join', name: '观战席', code})
  const state = member => op(member, {op: 'state', code}).then(r => r.room)
  const play = (decision, optionId, status) => op(players[decision.seat], {
    op: 'act', code, decisionId: decision.id, optionId,
  }, status).then(r => r.room)
  const start = (await op(players[0], {op: 'start', code})).room
  // Use the Go subscription itself, including its per-connection sequence reset.
  const frame = async ws => {
    const [event] = await once(ws, 'message', {signal: AbortSignal.timeout(10_000)})
    return JSON.parse(event.data)
  }
  async function connect(member) {
    const url = service.origin.replace(/^http/, 'ws') + '/api/table/ws?code=' + code
    const ws = new WebSocket(url, {headers: {Cookie: member.cookie, Origin: service.origin}})
    sockets.push(ws)
    const first = await frame(ws)
    assert.equal(first.type, 'snapshot')
    assert.equal(first.seq, 0)
    assert.equal(first.room.game.ruleVersion, 'mobile-1')
    return {ws, room: first.room}
  }
  return {service, data, code, op, players, spectator, state, play, start, connect, frame, sockets}
}

// Some official national-war releases have a notice key instead of a numeric guide ID.
// Validate the registered print and the bound option together, not just the string shape.
const {kingdomHeroesForEdition} = await tsImport('../game/kingdoms-catalog.ts', import.meta.url)
const kingdomOptions = new Map(kingdomHeroesForEdition('mobile').map(h => [h.heroId, 'kgHero:' + h.name]))
function registeredKingdomOption({heroId, id}) {
  return typeof heroId === 'string' && kingdomOptions.has(heroId) && kingdomOptions.get(heroId) === id
}

test('mobile kingdoms allows registered numeric and notice prints only on their own options', () => {
  assert.ok(registeredKingdomOption({heroId:'mobile:kingdoms:notice-2368-caohong', id:'kgHero:曹洪'}))
  const [heroId,id] = [...kingdomOptions].find(([key]) => /^mobile:kingdoms:\d+$/.test(key))
  assert.ok(registeredKingdomOption({heroId,id}))
  for (const fake of ['mobile:kingdoms:notice-2368-fake','mobile:kingdoms:999999','mobile:identity:15',undefined])
    assert.equal(registeredKingdomOption({heroId:fake,id}),false)
  assert.equal(registeredKingdomOption({heroId,id:'kgHero:曹洪'}),false)
})

test('mobile kingdoms keeps both private print IDs through a WebSocket reconnect', {timeout: 150_000}, async t => {
  const {players, spectator, state, play, connect} = await mobileTable(t, 'kingdoms', 4)
  const seats = new Set()
  for (let i = 0; i < players.length; i++) {
    const actor = (await Promise.all(players.map(state))).find(r => r.decision)
    assert.ok(actor)
    const seat = actor.decision.seat
    seats.add(seat)
    const head = actor.decision.options[0]
    assert.ok(registeredKingdomOption(head), 'unregistered or mismatched head print ' + head.heroId)
    const before = await connect(players[seat])
    assert.deepEqual(before.room.decision, actor.decision)
    const pending = await play(actor.decision, head.id)
    const closed = once(before.ws, 'close')
    before.ws.close()
    await closed
    const {room, ws} = await connect(players[seat])
    assert.deepEqual(room.decision, pending.decision)
    const deputy = room.decision.options[0]
    assert.ok(registeredKingdomOption(deputy), 'unregistered or mismatched deputy print ' + deputy.heroId)
    assert.notEqual(head.heroId, deputy.heroId)
    const picked = await play(room.decision, deputy.id)
    const own = picked.game.players[seat].kingdom
    assert.equal(own.headId, head.heroId)
    assert.equal(own.deputyId, deputy.heroId)
    ws.close()
    const viewer = await state(spectator)
    assert.equal(viewer.decision, null)
    assert.equal(viewer.game.kingdomCandidates, undefined)
    const hidden = viewer.game.players[seat].kingdom
    assert.ok(!hidden.head && !hidden.deputy && !hidden.headId && !hidden.deputyId)
  }
  assert.equal(seats.size, 4)
  const {room} = await connect(spectator)
  assert.ok(room.game.players.every(p => !p.hand && !p.kingdom.headId && !p.kingdom.deputyId))
})

test('mobile free draft, 明鉴 WebSocket reconnect, private hands and completed rule replay', {timeout: 180_000}, async t => {
  const roster = [['曹叡', 185], ['丁奉', 87], ['潘凤', 88], ['乐进', 82], ['甘夫人', 314]]
  const {service, data, code, op, players, spectator, state, play, start, connect, frame, sockets} =
    await mobileTable(t, 'identity', roster.length)
  const lord = start.pendingSeat
  const to = (lord + 1) % players.length
  for (const [i, [name, id]] of roster.entries()) {
    const seat = (lord + i) % players.length
    const {decision} = await state(players[seat])
    assert.equal(decision.seat, seat)
    const pick = decision.options.find(o => o.id === 'hero:' + name)
    assert.equal(pick.heroId, 'mobile:identity:' + id)
    await play(decision, pick.id)
  }
  const before = await connect(players[lord])
  const hand = before.room.game.players[lord].hand
  assert.ok(hand.length > 0)
  const [update, pending] = await Promise.all([frame(before.ws), play(before.room.decision, 'skill:明鉴')])
  assert.equal(update.type, 'delta')
  assert.equal(update.base, 0)
  assert.equal(update.seq, 1)
  assert.ok(update.patch.some(p => p.path[0] === 'decision'))
  const closed = once(before.ws, 'close')
  before.ws.close()
  await closed
  const restored = await connect(players[lord])
  assert.deepEqual(restored.room.decision, pending.decision)
  assert.deepEqual(restored.room.game.players[lord].hand, hand)
  const received = await play(restored.room.decision, 'target:' + to)
  await play(restored.room.decision, 'target:' + to, 409)
  assert.equal(received.game.players[lord].hand.length, 0)
  const other = await connect(players[to])
  const cards = other.room.game.players[to].hand
  assert.equal(cards.length, hand.length + before.room.game.players[to].handCount)
  assert.ok(hand.every(c => cards.some(v => v.id === c.id)))
  assert.ok(other.room.game.players[to].statuses.some(s => s.id === 'mingjian-pending' && s.sourceSeat === lord))
  const watcher = await connect(spectator)
  assert.equal(watcher.room.decision, null)
  assert.ok(watcher.room.game.players.every(p => p.hand == null))
  assert.equal(watcher.room.game.players[lord].heroId, 'mobile:identity:185')
  for (const ws of sockets) ws.close()
  const replay = {op: 'replay', code, scope: 'public'}
  const live = await op(spectator, replay)
  assert.ok(live.frames.every(f => !f.choice && f.players.every(p => !p.hand)))
  assert.ok(live.frames.some(f => f.players[lord].skillIds?.includes('mobile:identity:185:明鉴')))
  await op(spectator, {...replay, scope: 'full'}, 403)

  // Drive to a natural victory via ordinary seat decisions. Hidden response
  // windows may withhold pendingSeat, so consult the individual sessions.
  let room = await play(received.decision, 'end')
  for (let i = 0; !room.game.winner && i < 2000; i++) {
    if (!room.decision && room.pendingSeat != null) room = await state(players[room.pendingSeat])
    if (!room.decision) room = (await Promise.all(players.map(state))).find(r => r.decision)
    assert.ok(room?.decision, 'no acting seat')
    const {decision} = room
    const options = decision.options
    const byId = id => options.find(o => o.id === id)
    const option = byId('target:' + lord) ?? options.find(o => o.id.startsWith('target:'))
      ?? byId('pass') ?? byId('decline')
      ?? options.find(o => o.id.startsWith('card:') && /^(火杀|雷杀|杀|决斗|南蛮入侵|万箭齐发)/.test(o.label))
      ?? byId('end') ?? options[0]
    room = await play(decision, option.id)
  }
  assert.equal(room.phase, 'ended')
  const record = await op(players[lord], {...replay, scope: 'full'})
  assert.equal(record.meta.complete, true)
  const journal = await fetch(service.origin + '/api/table/journal/' + code + '/1', {
    headers: {Cookie: players[lord].cookie}, signal: AbortSignal.timeout(15_000),
  })
  assert.equal(journal.status, 200)
  const file = path.join(data, 'rule-replay.json')
  await writeFile(file, await journal.text())
  const check = await run(process.execPath, ['--import', 'tsx', 'backend/verify-rules.ts', file], {cwd: root, windowsHide: true})
  const replayed = JSON.parse(check.stdout)
  assert.equal(replayed.winner, room.game.winner)
  const stats = await fetch(service.origin + '/api/balance?heroId=mobile:identity:185&ruleVersion=mobile-1',
    {signal: AbortSignal.timeout(15_000)})
  assert.equal(stats.status, 200)
  const {rows} = await stats.json()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].hero, '曹叡')
  assert.equal(rows[0].edition, 'mobile')
  assert.equal(rows[0].plays, 1)
  assert.equal(rows[0].wins, Number(replayed.winner === '主公与忠臣'))
  t.diagnostic('Verified mobile journal: ' + replayed.actions + ' actions, ' + replayed.rounds + ' rounds.')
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
    await removeTestData(data)
  }
})
