import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { table, give, run, pick } from '../game/card-test-support'
import { describeCard, journal } from '../game/match-memory'
import { log, emit } from '../game/shared'
import { modelTable } from '../server/model-context'
import { compactHistory } from '../server/model-history'
import { compactModelTurn } from '../server/model-decision'
import { modelReference } from '../server/model-rulebook'
import { getDecision } from '../game/engine'
import { d1Store } from '../server/table'
import { change, makeRoom, project } from '../server/room'

function fixture() {
  const g = table()
  for (let i = 0; i < 146; i++) {
    log(g, '第' + i + '条全桌战报')
    emit(g, { type: 'skill', from: 2, to: 3, label: '其他席交互' + i })
  }
  const own = give(g, 0, '杀'),
    hidden = give(g, 1, '闪')
  journal(g).rows.push(
    [0, 'decision', '私下看牌', '保留', ['仅自己知道的代号']],
    [1, 'decision', '响应', '跳过', ['对方私有的代号']],
  )
  return { g, own, hidden }
}
test('每个模型看到超过旧100条和48个事件的整局，包括无关角色；个人获知不会跨席', () => {
  const { g } = fixture()
  const a = modelTable(g, 0, false),
    b = modelTable(g, 1, false)
  for (const board of [a, b]) {
    assert.ok(
      board.history.timeline.some(
        (r) => r[1] === 'log' && r[2] === '第0条全桌战报',
      ),
    )
    assert.ok(
      board.history.timeline.some(
        (r) => r[1] === 'event' && r[2].label === '其他席交互0',
      ),
    )
    assert.ok(
      board.history.timeline.some(
        (r) => r[1] === 'event' && r[2].label === '其他席交互145',
      ),
    )
    assert.equal(board.players.filter((x) => x.hand).length, 1)
    assert.ok(!('pile' in board))
    assert.equal(board.history.start, 'deal')
  }
  assert.ok(JSON.stringify(a.history).includes('仅自己知道的代号'))
  assert.ok(!JSON.stringify(a.history).includes('对方私有的代号'))
  const all = modelTable(g, 0, true)
  assert.equal(all.players.filter((x) => x.hand).length, 5)
  assert.ok(JSON.stringify(all.history).includes('对方私有的代号'))
  assert.equal(
    JSON.stringify(modelTable(JSON.parse(JSON.stringify(g)), 0, false)),
    JSON.stringify(a),
  )
})
test('决策按真人与模型共用提交路径记忆，牌面变化及观星的私人信息带到下次决策', () => {
  const g = table()
  g.players[0].hero = '诸葛亮'
  run(g, { k: 'stargazeOffer', seat: 0 })
  pick(g, 'invoke')
  const top = g.decision!.options.find((o) => o.id === 'keep')!.next[0].top[0]
  pick(g, 'keep')
  const me = modelTable(g, 0, false),
    other = modelTable(g, 1, false)
  assert.ok(
    me.history.timeline.some(
      (r) => r[1] === 'decision' && r[4]?.includes(describeCard(g, top)),
    ),
  )
  assert.ok(
    !other.history.timeline.some((r) => r[1] === 'decision' && r[0] === 0),
  )
})
test('旧存档明示可恢复记录的边界，并从本次起继续记录', () => {
  const g = table()
  delete g.memory
  g.log = ['旧房保留下来的末条']
  g.events = []
  log(g, '接续后的首条')
  const h = modelTable(g, 0, false).history
  assert.equal(h.start, 'retained')
  assert.deepEqual(
    h.timeline.map((r) => r[2]),
    ['旧房保留下来的末条', '接续后的首条'],
  )
})

test('压缩保留归档和新增事件的稳定前缀，包括零号席、铁索顺序和所有私看细节', () => {
  const {g} = fixture()
  const rows = journal(g).rows
  rows.push([-1,'event',{type:'damage',from:0,to:1,nature:'thunder',amount:2,chainOrigin:0,label:'铁索传导'}])
  rows.push([-1,'reveal','判定','第一次改判',['闪♣2']])
  rows.push([0,'look',['郭嘉'],'知己知彼',{seat:3,slot:'deputy'}])
  const before = compactHistory(modelTable(g,0,false).history.timeline)
  assert.deepEqual(before.slice(-3), [
    ['damage','铁索传导',0,1,undefined,undefined,{nature:'thunder',amount:2,chainOrigin:0}],
    ['reveal','判定','第一次改判',['闪♣2']],
    [0,'look',['郭嘉'],'知己知彼',{seat:3,slot:'deputy'}],
  ])
  const archived = rows.splice(0)
  log(g,'下一轮')
  const after = compactHistory(modelTable(g,0,false,archived).history.timeline)
  assert.deepEqual(after.slice(0,-1),before)
  assert.equal(after.at(-1),'下一轮')
  assert.ok(!JSON.stringify(compactHistory(modelTable(g,2,false,archived).history.timeline)).includes('郭嘉'))
})

test('选择牌的引用只指向本请求可见的同一牌面，批量要求和未收录的技能牌文保留', () => {
  const g=table()
  g.players[0].hero='刘备'
  const id=give(g,0,'闪')
  run(g,{k:'play',seat:0})
  const board=modelTable(g,0,false), d=getDecision(g)!
  const hand=g.cards[id]
  const card={...hand,zone:'手牌' as const,group:'赠牌'}
  const unseen={...hand,id:10000,zone:'星' as const}
  const batch={min:1,max:2,label:'交给',cards:[card,unseen],equalGroups:['赠牌','星'] as [string,string]}
  const ref=modelReference(board,d)
  const output=compactModelTurn(board,{...d,multiCards:batch},ref)
  assert.deepEqual(output.table.players[0].hand,[[id,hand.name,hand.suit,hand.rank]])
  assert.deepEqual(output.decision.multiCards,{...batch,cards:[{id,zone:'手牌',group:'赠牌'},unseen]})
  assert.ok(!('description' in output.table.players[0].skills[0]))
  const otherBook={...ref,skillRef:()=>undefined}
  assert.deepEqual(compactModelTurn(board,d,otherBook).table.players[0].skills,board.players[0].skills)
})
test('真实SQLite分段、旧版本竞争、读取及过期清理与房间事务一致', async () => {
  const sql = new DatabaseSync(':memory:')
  sql.exec('PRAGMA foreign_keys=ON')
  sql.exec(
    readFileSync(
      new URL('../drizzle/0000_clean_jack_murdock.sql', import.meta.url),
      'utf8',
    ),
  )
  sql.exec(
    readFileSync(
      new URL('../drizzle/0001_flashy_alex_wilder.sql', import.meta.url),
      'utf8',
    ),
  )
  class Statement {
    args: (string | number)[] = []
    constructor(readonly query: string) {}
    bind(...args: (string | number)[]) {
      this.args = args
      return this
    }
    async run() {
      const result = sql.prepare(this.query).run(...this.args)
      return { meta: { changes: result.changes } }
    }
    async all() {
      return { results: sql.prepare(this.query).all(...this.args) }
    }
    async first() {
      return sql.prepare(this.query).get(...this.args)
    }
  }
  const db = {
    prepare: (q: string) => new Statement(q),
    async batch(stmts: Statement[]) {
      sql.exec('begin')
      try {
        const out = []
        for (const stmt of stmts) out.push(await stmt.run())
        sql.exec('commit')
        return out
      } catch (e) {
        sql.exec('rollback')
        throw e
      }
    },
  }
  const store = d1Store(db as unknown as D1Database),
    room = makeRoom('QQQQQQ', 'owner', { size: 5 }, 10)
  assert.ok(await store.insert(room, 10))
  room.game = fixture().g
  const stale = structuredClone(room),
    expected = structuredClone(room.game.memory!.rows)
  assert.ok(await store.save(room, 0, 11))
  assert.ok(room.game.memory!.archived >= 192)
  assert.equal(await store.save(stale, 0, 12), false)
  assert.equal(stale.game!.memory!.archived, 0)
  const restored = (await store.load(room.code, 12))!.room
  const past = await store.history!(room.code, restored.game!.memory!.archived)
  assert.deepEqual([...past, ...restored.game!.memory!.rows], expected)
  assert.ok(!('memory' in project(restored, 'owner', null, 12).game!))
  // Both matches use local archive position zero. Their D1 ranges stay disjoint,
  // including reads by a model request that began before the rematch.
  restored.phase='ended'
  restored.game!.winner='反贼胜利'
  await change(restored,'owner',{op:'rematch',matchNumber:1},'',13)
  assert.equal(restored.historyBase,past.length)
  assert.equal(restored.lobbyHistory,undefined)
  const messages=Array.from({length:106},(_,i)=>[-1,'log','下一局准备 '+i] as const)
  restored.lobbyHistory={start:'deal',archived:0,rows:messages.map(row=>[...row])}
  assert.ok(await store.save(restored,1,14))
  const next=(await store.load(restored.code,15))!.room
  const second=await store.history!(next.code,next.lobbyHistory!.archived,next.historyBase)
  assert.deepEqual([...second,...next.lobbyHistory!.rows],messages)
  assert.deepEqual(await store.history!(room.code,past.length,0),past)
  assert.equal(
    await store.insert(
      makeRoom('ZZZZZZ', 'owner', { size: 6 }, 90000000),
      90000000,
    ),
    true,
  )
  assert.equal(
    sql.prepare('select count(*) as n from match_history').get()?.n,
    0,
  )
  sql.close()
})

test('正在做决定的模型即时看到观星顺序及牌面，其他席拿不到未公开牌堆', () => {
  const g = table()
  g.players[0].hero = '诸葛亮'
  run(g, { k: 'stargazeOffer', seat: 0 })
  pick(g, 'invoke')
  const mine = modelTable(g, 0, false).currentSkill!
  assert.equal(mine.name, '观星')
  assert.equal(mine.cards.length, 5)
  assert.deepEqual(mine.cards.map(c => c.id), [...mine.layout!.top, ...mine.layout!.bottom])
  assert.equal(modelTable(g, 1, false).currentSkill, undefined)
})
