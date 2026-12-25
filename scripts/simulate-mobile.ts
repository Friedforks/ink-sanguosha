/**
 * Offline engine regression. No room, credentials or model connection is needed.
 *   node --import tsx scripts/simulate-mobile.ts --matches 20000 --write
 *   node --import tsx scripts/simulate-mobile.ts --edition mobile --matches 10000
 *   node --import tsx scripts/simulate-mobile.ts --case 417
 *
 * A case number fixes mode, player count, policy, engine seed and policy RNG.
 * It is independent of worker count and completion order.
 */
import {catalogueSkills} from '../game/skill-references'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { engineFingerprint, stateHash } from '../backend/rule-journal'
import { ruleFor } from '../game/military'
import { heroesForRuleset } from '../game/catalog'
import { ruleVersion, type Edition } from '../game/editions'
import { act, createGame, getDecision, view } from '../game/engine'
import { isKingdomPair, kingdomHero, kingdomHeroesForEdition } from '../game/kingdoms-catalog'
import { kingdomSkills } from '../game/kingdoms'
import { seatHero } from '../game/seat-skills'
import type { Game } from '../game/types'
import type { DecisionView } from '../game/skill-ui'

const modes = [
  ['identity', 5], ['identity', 6], ['identity', 7], ['identity', 8],
  ['military8', 8], ['military8', 8], ['military8', 8],
  ['standard', 5], ['standard', 6], ['standard', 7], ['standard', 8],
  ['kingdoms', 4], ['kingdoms', 5], ['kingdoms', 6], ['kingdoms', 7], ['kingdoms', 8],
] as const
const casesPerEdition = 10_000
const fullSuiteSize = 2 * casesPerEdition
const minimumGames = 10
const maxActions = 22_000
const maxTurnActions = 1_000
const script = fileURLToPath(import.meta.url)
const output = new URL('../docs/expansions/mobile-simulation.json', import.meta.url)
const equipSlots = new Set(['武器','防具','+1马','-1马','宝物'])
const stores = [
  'stars', 'fields', 'windWounds', 'rong', 'kong', 'kgLuoshenReserve',
  'mobilePower', 'mobileScepter', 'mobileArmy', 'mobileBrews', 'mobileGrain', 'btHidden', 'btReserve',
  'mobileFeng', 'mobileKuangbi', 'mobileBooks', 'eastMemorial', 'eastBells', 'eastMercy', 'northRemoved',
]

/** Card indexes in commands, reveal records and history are references, never owners. */
export function checkCardOwnership(g: Game, counts = new Uint8Array(g.cards.length)) {
  if (counts.length !== g.cards.length) counts = new Uint8Array(g.cards.length)
  counts.fill(0)
  function own(id: number) {
    if (!Number.isInteger(id) || id < 0 || id >= counts.length) throw Error('牌区含无效实体牌 ' + id)
    if (counts[id]++) throw Error('实体牌重复 ' + id)
  }
  function zone(ids: number[]) {
    for (const id of ids) own(id)
  }
  zone(g.pile)
  zone(g.discard)
  zone(g.table)
  for (const player of g.players) {
    if (!Number.isInteger(player.hp) || !Number.isInteger(player.maxHp) || player.hp > player.maxHp) {
      throw Error('体力或体力上限异常 ' + player.hero)
    }
    zone(player.hand)
    zone(player.equip)
    if(player.equip.length){
      const occupied=new Set<string>()
      for(const id of player.equip){
        const card=g.cards[id],slot=ruleFor(card.name)?.type
        if(!slot||!equipSlots.has(slot))throw Error(player.hero+' 装备区含无效装备 '+id+':'+card.name)
        if(occupied.has(slot))throw Error(player.hero+' 装备栏重复 '+slot+':'+player.equip.join(','))
        if(card.name.startsWith('陷坚·')&&!player.flags.farTraps?.[id])throw Error('陷坚装备缺少来源 '+id)
        occupied.add(slot)
      }
    }
    if(player.flags.farTraps)for(const key of Object.keys(player.flags.farTraps)){
      if(!player.equip.includes(+key)||!g.cards[+key].name.startsWith('陷坚·'))throw Error('陷坚标记未清理 '+key)
    }
    zone(player.judge)
    const flags = player.flags
    if (flags.westPiles) for(const cards of Object.values(flags.westPiles) as number[][])zone(cards)
    for (const key of stores) if (flags[key]) zone(flags[key])
    if (flags.mobileBrush) own(flags.mobileBrush.card)
    if (flags.zhoufu) own(flags.zhoufu.card)
    if (flags.shefu) zone(Object.values(flags.shefu))
    if (flags.ren != null) own(flags.ren)
  }
  const missing = counts.indexOf(0)
  if (missing !== -1) throw Error('实体牌丢失 ' + missing)
}

export function caseSpec(index: number) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= 2 ** 31) throw Error('无效的对局编号')
  // Pair ten thousand mobile seeds with exactly the same classic seeds.
  const sample = Math.floor(index / fullSuiteSize) * casesPerEdition + index % casesPerEdition
  const [mode, size] = modes[sample % modes.length]
  const run = Math.floor(sample / modes.length)
  const seed = (Math.imul(sample, 2654435761) + 20261212) >>> 0
  const draft = mode === 'kingdoms' || run % 3 === 0 ? 'random' as const : 'free' as const
  const edition = index % fullSuiteSize < casesPerEdition ? 'mobile' as const : 'classic' as const
  return { index, mode, size, seed, draft, edition }
}

type EditionFilter = Edition | 'both'
/** Filtering an edition preserves global case numbers, including beyond the first paired suite. */
export function caseIndex(offset: number, edition: EditionFilter) {
  if (edition === 'both') return offset
  return Math.floor(offset / casesPerEdition) * fullSuiteSize + offset % casesPerEdition +
    (edition === 'classic' ? casesPerEdition : 0)
}

// The policy has its own stream. Consuming a policy draw cannot affect shuffling or judgments.
function choicePolicy(seed: number) {
  let state = seed ^ 0xa7c53141
  function roll() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  return (d: DecisionView) => {
    let choices = d.options
    if (choices.length > 1 && roll() < 0.8) {
      const actions = choices.filter(o => !['pass', 'end', 'cancel', 'keep', 'decline'].includes(o.id))
      if (actions.length) choices = actions
      const skills = choices.filter(o => o.id === 'invoke' || o.id.startsWith('skill:'))
      if (skills.length && roll() < 0.55) choices = skills
    }
    return choices[Math.floor(roll() * choices.length)].id
  }
}

function reconnect(g: Game, d: DecisionView) {
  const restored: Game = JSON.parse(JSON.stringify(g))
  if (JSON.stringify(getDecision(restored)) !== JSON.stringify(d)) throw Error('重连后合法动作改变')
  const spectator = view(restored, null)
  const self = view(restored, d.seat)
  if (spectator.kingdomCandidates || spectator.edition !== g.edition || self.ruleVersion !== g.ruleVersion) {
    throw Error('投影视角或规则版本异常')
  }
  for (const [i, p] of spectator.players.entries()) {
    if (p.hand || Boolean(self.players[i].hand) !== (i === d.seat)) throw Error('重连后手牌隔离失效')
    if (p.kingdom) {
      if ((!p.kingdom.headShown && (p.kingdom.head || p.kingdom.headId)) ||
          (!p.kingdom.deputyShown && (p.kingdom.deputy || p.kingdom.deputyId))) {
        throw Error('暗置武将泄露')
      }
      const pair = self.players[i].kingdom
      if (g.edition === 'mobile') {
        const original=restored.players[i]
        if (!original.kingdom || !pair) throw Error('重连后国战槽位缺失')
        for (const slot of ['head','deputy'] as const) {
          const id=slot==='head'?'headId':'deputyId'
          const hero=kingdomHero(original.kingdom[slot],g.edition)
          if (!hero?.heroId) throw Error('原选将编号缺失')
          if (original.flags.kgRemovedSlots?.includes(slot)) {
            if (!original.flags.kgDisabledSlots?.includes(slot) || p.kingdom[slot] || p.kingdom[id] || pair[slot] || pair[id])
              throw Error('已移除国战武将仍被投影')
            const active=[...kingdomSkills(original,false),...seatHero(p)?.skills??[],...seatHero(self.players[i])?.skills??[]]
            if (active.some(s=>s.skillId?.startsWith(hero.heroId+':'))) throw Error('已移除国战技能仍生效')
          } else if (i===d.seat && (pair[id]!==hero.heroId || pair[slot]!==hero.name)) throw Error('本席双将编号缺失或错误')
        }
      }
    } else if (p.alive && p.role && p.role !== '主公') throw Error('未公开身份泄露')
  }
  return restored
}

// Model a client retrying the most recent action because its acknowledgement was lost.
function verifyRetry(g: Game, d: DecisionView, action: string) {
  const snapshot = JSON.stringify(g)
  try {
    act(g, d.seat, d.id, action)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('过期')) throw error
    if (JSON.stringify(g) !== snapshot) throw Error('拒绝过期选择时修改了牌局')
    return
  }
  throw Error('重复提交被二次结算')
}

type Appearance = {
  name: string
  seat: number
  role?: string
  slot?: 'head' | 'deputy'
  skillEvents: Counts
}

function appearances(g: Game): Appearance[] {
  const rows: Appearance[] = []
  for (const [seat, p] of g.players.entries()) {
    if (g.mode === 'kingdoms') {
      if (!p.kingdom || !isKingdomPair(p.kingdom.head, p.kingdom.deputy)) throw Error('国战双将组合无效')
      for (const slot of ['head', 'deputy'] as const) rows.push({ name: p.kingdom[slot], seat, slot, skillEvents: {} })
    } else {
      if (!p.hero) throw Error('身份席没有完成选将')
      rows.push({ name: p.hero, seat, role: p.role, skillEvents: {} })
    }
  }
  if (new Set(rows.map(row => row.name)).size !== rows.length) throw Error('同一武将重复登场')
  return rows
}

/** Count only exact printed skill labels with an unambiguous seat and slot.
 * Passive effects without public events still need their own deterministic tests. */
function observeSkills(players: Appearance[], spec: ReturnType<typeof caseSpec>) {
  const roster = spec.mode === 'kingdoms'
    ? kingdomHeroesForEdition(spec.edition)
    : heroesForRuleset('all', spec.edition)
  const sources = Array.from({ length: spec.size }, () => new Map<string, Appearance | null>())
  for (const appearance of players) {
    const hero = roster.find(h => h.name === appearance.name)
    if (!hero) throw Error('武将不在本版本将池 ' + appearance.name)
    const source = sources[appearance.seat]
    for (const skill of catalogueSkills(hero)) source.set(skill.name, source.has(skill.name) ? null : appearance)
  }
  let cursor = 0
  return (game: Game) => {
    const events = game.events ?? []
    for (let i = events.length - 1; i >= 0 && events[i].seq > cursor; i--) {
      const event = events[i]
      if (event.type !== 'skill' || event.from === undefined) continue
      const owner = sources[event.from]?.get(event.label)
      if (owner) increment(owner.skillEvents, event.label)
    }
    cursor = events.at(-1)?.seq ?? cursor
  }
}

type Trace = { step: number; seat: number; prompt: string; action: string }
export function simulateCase(index: number, reload = true, tail: Trace[] = []) {
  const spec = caseSpec(index)
  const { mode, size, seed, draft, edition } = spec
  const names = Array.from({ length: size }, (_, i) => '模拟席' + (i + 1))
  const choose = choicePolicy(seed)
  let g = createGame(names, seed, 'all', draft, mode, 0, undefined, edition)
  if (g.edition !== edition || g.ruleVersion !== ruleVersion(edition) ||
      g.draftMode !== draft || g.mode !== mode) throw Error('开局版本或玩法不一致')
  const counts = new Uint8Array(g.cards.length)
  let turn = g.turns, inTurn = 0, steps = 0, reloads = 0, previousDecision = 0
  let players: Appearance[] | undefined
  let recordSkills: ReturnType<typeof observeSkills> | undefined
  checkCardOwnership(g, counts)
  while (!g.winner) {
    if (turn !== g.turns) {
      turn = g.turns
      inTurn = 0
    }
    if (++steps > maxActions || ++inTurn > maxTurnActions) throw Error('决策循环超过上限')
    const d = getDecision(g)
    if (!d?.options.length || !g.players[d.seat]) throw Error('未结算且没有合法动作')
    if (d.id !== String(g.counter) || g.counter <= previousDecision) throw Error('决策编号重复或倒退')
    previousDecision = g.counter
    if (new Set(d.options.map(o => o.id)).size !== d.options.length) throw Error('合法动作编号冲突')
    if (edition === 'mobile' && g.phase === '选将' &&
        d.options.some(o => /^(?:hero|kgHero):/.test(o.id) && !o.heroId)) throw Error('选将缺少武将编号')
    const restore = reload && (steps === 1 || steps % 113 === 0)
    if (restore) {
      g = reconnect(g, d)
      reloads++
    }
    const action = choose(d)
    tail.push({ step: steps, seat: d.seat, prompt: d.prompt, action })
    if (tail.length > 5) tail.shift()
    act(g, d.seat, d.id, action)
    if (restore) verifyRetry(g, d, action)
    checkCardOwnership(g, counts)
    if (!players && g.phase !== '选将') {
      players = appearances(g)
      recordSkills = observeSkills(players, spec)
    }
    recordSkills?.(g)
    // Match the persistence layer's history chunking. The engine never reads archived rows.
    if (g.memory && g.memory.rows.length >= 96) {
      g.memory.archived += g.memory.rows.length
      g.memory.rows = []
    }
  }
  if (g.decision || g.stack.length || !players || !view(g, null).report) throw Error('终局未正确收束')
  return { players, steps, reloads, winner: g.winner, rounds: g.round, digest: stateHash(g) }
}

type HeroCounts = {
  heroId?: string; example?: number; games: number; seats: number[]; roles: Counts
  head: number; deputy: number; skillEvents: Counts
}
type Failure = ReturnType<typeof caseSpec> & { message: string; tail: Trace[]; reproduce: string }
type Counts = Record<string, number>
const emptyPool = () => ({ identity: {} as Record<string, HeroCounts>, kingdoms: {} as Record<string, HeroCounts> })
function emptyReport() {
  return {
    fingerprint: engineFingerprint, hashes: [] as string[],
    attempted: 0, completed: 0, actions: 0, reloads: 0, replays: 0, longest: 0,
    byMode: {} as Counts, byEdition: {} as Counts, byDraft: {} as Counts,
    winners: {} as Counts, failures: [] as Failure[],
    byHero: emptyPool(), classicByHero: emptyPool(),
  }
}
type Report = ReturnType<typeof emptyReport>
function increment(counts: Counts, key: string, amount = 1) {
  counts[key] = (counts[key] ?? 0) + amount
}
function heroCount(entries: Record<string, HeroCounts>, name: string) {
  return entries[name] ??= { games: 0, seats: Array(8).fill(0), roles: {}, head: 0, deputy: 0, skillEvents: {} }
}
function partition(first: number, count: number, edition: EditionFilter = 'both') {
  const report = emptyReport()
  for (let i = first; i < first + count; i++) {
    const index = caseIndex(i, edition)
    const tail: Trace[] = []
    const spec = caseSpec(index)
    report.attempted++
    try {
      const game = simulateCase(index, true, tail)
      if (index % 101 === 0) {
        const fresh = simulateCase(index, false)
        if (game.digest !== fresh.digest || game.steps !== fresh.steps) throw Error('断点复原与无中断重演终局不同')
        report.replays++
      }
      report.completed++
      report.hashes.push(game.digest)
      report.actions += game.steps
      report.reloads += game.reloads
      report.longest = Math.max(report.longest, game.steps)
      increment(report.byMode, spec.mode + ':' + spec.size)
      increment(report.byEdition, spec.edition)
      increment(report.byDraft, [spec.edition, spec.mode, spec.draft].join(':'))
      increment(report.winners, game.winner)
      const entries = spec.edition === 'mobile' ? report.byHero : report.classicByHero
      for (const p of game.players) {
        const row = heroCount(p.slot ? entries.kingdoms : entries.identity, p.name)
        row.example ??= index
        row.games++
        row.seats[p.seat]++
        if (p.role) increment(row.roles, p.role)
        if (p.slot) row[p.slot]++
        for (const [skill, n] of Object.entries(p.skillEvents)) increment(row.skillEvents, skill, n)
      }
    } catch (error) {
      report.failures.push({ ...spec, message: String(error), tail,
        reproduce: 'node --import tsx scripts/simulate-mobile.ts --case ' + index })
    }
  }
  return report
}

function merge(out: Report, part: Report) {
  if (part.fingerprint !== out.fingerprint) throw Error('规则源码在分派任务期间变化，请重新运行')
  out.hashes.push(...part.hashes)
  for (const key of ['attempted', 'completed', 'actions', 'reloads', 'replays'] as const) out[key] += part[key]
  out.longest = Math.max(out.longest, part.longest)
  out.failures.push(...part.failures)
  for (const key of ['byMode', 'winners', 'byEdition', 'byDraft'] as const) {
    for (const [label, count] of Object.entries(part[key])) increment(out[key], label, count)
  }
  for (const edition of ['byHero', 'classicByHero'] as const) {
    for (const pool of ['identity', 'kingdoms'] as const) {
      for (const [name, counts] of Object.entries(part[edition][pool])) {
        const row = heroCount(out[edition][pool], name)
        row.example ??= counts.example
        row.games += counts.games
        row.head += counts.head
        row.deputy += counts.deputy
        counts.seats.forEach((n, i) => row.seats[i] += n)
        for (const [role, n] of Object.entries(counts.roles)) increment(row.roles, role, n)
        for (const [skill, n] of Object.entries(counts.skillEvents)) increment(row.skillEvents, skill, n)
      }
    }
  }
}

function numberArg(raw: string, minimum: number) {
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n < minimum || n >= 2 ** 31) throw Error('无效的整数参数')
  return n
}

// A single compact row for each print keeps the audit diff readable.
function poolJson(rows: Report['byHero']) {
  const lines = (pool: keyof typeof rows) => Object.keys(rows[pool]).sort()
    .map(name => '      ' + JSON.stringify(name) + ': ' + JSON.stringify(rows[pool][name])).join(',\n')
  return '{\n    "identity": {\n' + lines('identity') + '\n    },\n    "kingdoms": {\n' + lines('kingdoms') + '\n    }\n  }'
}
async function main() {
  const { values } = parseArgs({ options: {
    matches: { type: 'string' }, workers: { type: 'string' }, case: { type: 'string' },
    edition: { type: 'string', default: 'both' }, partition: { type: 'string' }, write: { type: 'boolean' },
  } })
  const filter = values.edition
  if (filter !== 'both' && filter !== 'classic' && filter !== 'mobile') throw Error('版本请选择 both、classic 或 mobile')
  const target = filter === 'both' ? fullSuiteSize : casesPerEdition
  const count = numberArg(values.matches ?? String(target), 1)
  if (values.partition !== undefined) {
    process.stdout.write(JSON.stringify(partition(numberArg(values.partition, 0), count, filter)))
    return
  }
  if (values.case !== undefined) {
    const index = numberArg(values.case, 0)
    if (filter !== 'both' && filter !== caseSpec(index).edition) throw Error('对局编号与指定版本不符')
    const run = partition(index, 1)
    console.log(JSON.stringify({ spec: caseSpec(index), ...run }, null, 2))
    if (run.failures.length) process.exitCode = 1
    return
  }
  if (values.write && (filter !== 'both' || count < fullSuiteSize)) throw Error('正式报告需要每个版本至少 10,000 盘')
  const workers = Math.min(availableParallelism(), count, numberArg(values.workers ?? '10', 1))
  const children = Array.from({ length: workers }, async (_, i) => {
    const start = Math.floor(i * count / workers), end = Math.floor((i + 1) * count / workers)
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--import', 'tsx', script, '--partition', String(start), '--matches', String(end - start), '--edition', filter,
    ], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 })
    return JSON.parse(stdout) as Report
  })
  const report = emptyReport()
  for (const shard of await Promise.all(children)) merge(report, shard)
  const missing: string[] = []
  const rosterSize: Counts = {}
  const leastPlayed: Counts = {}
  for (const edition of ['mobile', 'classic'] as const) {
    if (filter !== 'both' && filter !== edition) continue
    const entries = edition === 'mobile' ? report.byHero : report.classicByHero
    const roster = { identity: heroesForRuleset('all', edition), kingdoms: kingdomHeroesForEdition(edition) }
    for (const pool of ['identity', 'kingdoms'] as const) {
      const label = edition + ':' + pool
      rosterSize[label] = roster[pool].length
      for (const hero of roster[pool]) {
        const row = heroCount(entries[pool], hero.name)
        if (hero.heroId) row.heroId = hero.heroId
        leastPlayed[label] = Math.min(leastPlayed[label] ?? Infinity, row.games)
        if (row.games < minimumGames || row.seats.filter(Boolean).length < 2 ||
          (pool === 'kingdoms' ? !row.head || !row.deputy : Object.keys(row.roles).length < 2)) {
          missing.push(edition + ':' + pool + ':' + hero.name)
        }
      }
    }
  }
  const { byHero, classicByHero, failures, hashes, fingerprint, ...counts } = report
  const finalStateDigest = createHash('sha256').update(hashes.join('')).digest('hex')
  const summary = { engineFingerprint: fingerprint, finalStateDigest, ...counts, rejectedRetries: counts.reloads,
    minimumGames, leastPlayed, rosterSize, missing, failed: failures.length }
  if (values.write) {
    const header = JSON.stringify({ ...summary, failures }, null, 2).slice(0, -2)
    writeFileSync(output, header + ',\n  "byHero": ' + poolJson(byHero) +
      ',\n  "classicByHero": ' + poolJson(classicByHero) + '\n}\n')
  }
  console.log(JSON.stringify({ ...summary, missing: missing.length, firstFailures: failures.slice(0, 5) }))
  if (report.completed !== count || count >= target && missing.length) process.exitCode = 1
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error); process.exitCode = 1 })
}
