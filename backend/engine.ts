import {createHash, timingSafeEqual} from 'node:crypto'
import {createServer, type IncomingMessage} from 'node:http'
import {backendDatabase, roomWriter} from './database'
import {localModel} from './local-model'
import {TableError} from '../server/models'
import {project, type Data} from '../server/room'
import {d1Store} from '../server/table'
import {tableCommand} from '../server/table-command'
import {matchedLobby} from './match-lobby'
import {goRuleJournal} from './rule-journal'
import {verifyWeekly} from '../game/practice/challenges'
import {reviewObservation} from './review-observation'
import {checkedBans} from '../game/ranked-pool'
import {tableModes,type TableMode} from '../game/room-rules'
import {goEgress} from '../server/go-egress'

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}
const origin = new URL(required('INK_BACKEND_URL'))
if (origin.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(origin.hostname) || origin.username || origin.password) {
  throw new Error('INK_BACKEND_URL must be a loopback HTTP origin')
}
const token = required('INK_BRIDGE_TOKEN')
const master = required('ROOM_KEY_ENCRYPTION')
if (Buffer.from(master, 'base64').length !== 32) throw new Error('Invalid ROOM_KEY_ENCRYPTION')
const port = Number(required('INK_ENGINE_PORT'))
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid INK_ENGINE_PORT')
const digest = (value: string) => createHash('sha256').update(value).digest()
const expectedAuth = digest('Bearer ' + token)
const database = backendDatabase(origin, token)
const store = d1Store(database,reviewObservation,goRuleJournal())
const local = localModel(process.env.INK_LOCAL_RL_URL)
// Custom model endpoints go through the Go gateway's dial-time guard.
// INK_MODEL_EGRESS=direct restores the pre-proxy behavior (rollback switch).
const customRequest = process.env.INK_MODEL_EGRESS === 'direct' ? undefined : goEgress(origin.origin, token)

function object(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
async function payload(req: IncomingMessage): Promise<Data> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 80_000) throw new TableError('请求太长。', 413)
    chunks.push(chunk)
  }
  let value: unknown
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { /* Invalid envelope below. */ }
  if (!object(value)) throw new TableError('请求格式错误。')
  return value
}

async function view(uid: string, data: Data) {
  const code = typeof data.code === 'string' ? data.code.toUpperCase() : ''
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new TableError('房号无效。')
  const entry = await store.load(code, Date.now())
  if (!entry) throw new TableError('房间不存在或已过期。', 404)
  if (!entry.room.members[uid]) throw new TableError('请先输入昵称加入房间。', 403)
  if (entry.room.phase === 'closed') throw new TableError('房间已关闭。', 410)
  return {room: project(entry.room, uid, data.viewAs), rev: entry.rev}
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    if (!timingSafeEqual(expectedAuth, digest(req.headers.authorization ?? ''))) throw new TableError('内部接口拒绝访问。', 403)
    if (req.method !== 'POST') throw new TableError('请求方法无效。', 405)
    if (req.url === '/ready') { res.end('{"ok":true,"fencing":1}'); return }
    if (!['/command','/view','/match-lobby','/validate-puzzle','/validate-pool'].includes(req.url??'')) throw new TableError('接口不存在。', 404)
    const data = await payload(req)
    const uid = data.uid
    if (typeof uid !== 'string' || !/^[a-f0-9]{64}$/.test(uid)) throw new TableError('会话无效。', 403)
    const key=req.headers['x-ink-fence'], code=req.headers['x-ink-room']
    const scope=typeof key==='string' && typeof code==='string' ? {code,fence:key} : undefined
    await roomWriter.run(scope,async()=>{
    let result: unknown
    if (req.url === '/validate-pool') {
      if(typeof data.mode!=='string'||!Object.hasOwn(tableModes,data.mode))throw new TableError('无效的玩法。')
      try{result={heroes:checkedBans(data.mode as TableMode,data.heroes)}}catch(e){throw new TableError((e as Error).message)}
    } else if (req.url === '/validate-puzzle') {
      try {result=verifyWeekly(String(data.week),data.choices)}catch{throw new TableError('操作记录未通过本周规则校验。',422)}
    } else if (req.url === '/match-lobby') {
      result = await matchedLobby(data)
    } else if (req.url === '/command') {
      if (!object(data.data)) throw new TableError('请求格式错误。')
      result = await tableCommand(database, store, uid, local.seat(data.data), master, job => { void job }, local.request, customRequest)
    } else {
      result = await view(uid, data)
    }
    res.end(JSON.stringify(result))
    })
  } catch (error) {
    if (!(error instanceof TableError)) console.error('Table request failed', error instanceof Error ? error.name : 'unknown')
    res.statusCode = error instanceof TableError ? error.status : 500
    res.end(JSON.stringify({error: error instanceof TableError ? error.message : '牌桌暂时无法处理请求。'}))
  }
})
server.listen(port, '127.0.0.1', () => {
  const address = server.address()
  if (address && typeof address === 'object') console.log('READY ' + address.port)
})
