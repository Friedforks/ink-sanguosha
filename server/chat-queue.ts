import { inverseProvider } from '../lib/inverse-model'
import type { ChatMessage } from '../lib/table-chat'
import type { Room } from './room'

type State = 'queued' | 'thinking' | 'failed'
export interface ReplyStatus {
  seq: number
  seat: number
  state: State
  reason?: string
}
export interface ChatJob extends ReplyStatus {
  trigger: ChatMessage | null
  generation: string
  lease?: string
  expires?: number
}
const leaseMs = 45000
const minGapMs = 1200
const maxActive = 100
const accepting = (r: Room) => r.phase === 'lobby' || r.phase === 'playing'
const usable = (r: Room, i: number) => {
  const ai = r.seats[i]?.ai
  return !!ai?.cipher && ai.calls < ai.limit && ai.provider !== inverseProvider && ai.provider !== 'localrl' && ai.provider !== 'matchbot'
}

function rotating(r: Room, ids: number[]) {
  if (!ids.length) return
  const from = (r.chatCursor ?? 0) % r.size
  const index = [...ids].sort(
    (a, b) => ((a - from + r.size) % r.size) - ((b - from + r.size) % r.size),
  )[0]
  r.chatCursor = (index + 1) % r.size
  return index
}
function choose(r: Room, msg: ChatMessage | null): number[] {
  const models = r.seats.flatMap((s, i) => (s.kind === 'model' && s.ai?.provider !== inverseProvider && s.ai?.provider !== 'localrl' && s.ai?.provider !== 'matchbot' ? [i] : []))
  if (!models.length) return []
  if (msg?.mentionNames.length || msg?.mentions.length) {
    const modelTargets = msg.mentions.filter((i) => models.includes(i))
    const numbers = new Set(
      Array.from(
        msg.text.matchAll(/(?<![A-Za-z0-9_.-])[@＠]([1-8])号/gu),
        (m) => Number(m[1]) - 1,
      ),
    )
    const result = new Set(modelTargets.filter((i) => numbers.has(i)))
    for (const name of new Set(modelTargets.map((i) => r.seats[i].name))) {
      const candidates = modelTargets.filter((i) => r.seats[i].name === name)
      if (candidates.some((i) => numbers.has(i))) continue
      if (
        r.seats.some((s) => s.kind === 'human' && s.name === name) ||
        Object.entries(r.members).some(
          ([owner, n]) =>
            n === name &&
            !r.seats.some((s) => s.kind === 'human' && s.owner === owner),
        )
      )
        continue
      const online = candidates.filter((i) => usable(r, i))
      const seat = rotating(r, online.length ? online : candidates)
      if (seat !== undefined) result.add(seat)
    }
    return [...result]
  }
  if (msg && /^\s*[@＠]/u.test(msg.text)) return []
  const online = models.filter((i) => usable(r, i))
  const next = rotating(r, online.length ? online : models)
  return next === undefined ? [] : [next]
}

function failJob(job: ChatJob, reason: string) {
  job.state = 'failed'
  job.reason = reason
  delete job.lease
  delete job.expires
  job.trigger = null
}
function prune(r: Room) {
  if (!r.chatJobs) return
  const visible = new Set((r.chat ?? []).map((m) => m.seq))
  r.chatJobs = r.chatJobs.filter(
    (j) => j.state !== 'failed' || j.seq === 0 || visible.has(j.seq),
  )
}
export function queueReplies(r: Room, trigger: ChatMessage | null) {
  if (!accepting(r)) return
  const seats = choose(r, trigger)
  if (!seats.length) return
  prune(r)
  const jobs = (r.chatJobs ??= [])
  if (
    jobs.filter((j) => j.state !== 'failed').length + seats.length >
    maxActive
  )
    return false
  for (const seat of seats) {
    const s = r.seats[seat]
    const job: ChatJob = {
      seq: trigger?.seq ?? 0,
      seat,
      state: 'queued',
      trigger,
      generation: (s.chatGeneration ??= crypto.randomUUID()),
    }
    if (!usable(r, seat))
      failJob(job, s.ai?.cipher ? '此模型已到调用上限。' : '此席未连接模型。')
    jobs.push(job)
  }
}
export function ambientAfterDeal(r: Room) {
  if (
    r.chatAmbient !== 'armed' ||
    !r.game ||
    r.game.round < 1 ||
    r.game.phase === '选将' ||
    !r.game.players.every((p) => p.hero)
  )
    return
  r.chatAmbient = 'done'
  if (
    accepting(r) &&
    r.seats.every((s) => s.kind === 'model') &&
    !r.chatJobs?.some((j) => j.state !== 'failed')
  )
    queueReplies(r, null)
}
export function invalidateChat(r: Room, reason: string, seat?: number) {
  for (const j of r.chatJobs ?? [])
    if (j.state !== 'failed' && (seat === undefined || seat === j.seat))
      failJob(j, reason)
}
export function chatStatuses(r: Room) {
  const visible = new Set((r.chat ?? []).map((m) => m.seq))
  const chatReplies = (r.chatJobs ?? [])
    .filter((j) => j.state !== 'failed' || j.seq === 0 || visible.has(j.seq))
    .map(({ seq, seat, state, reason }) => ({
      seq,
      seat,
      state,
      ...(reason ? { reason } : {}),
    }))
  return {
    chatReplyPending:
      accepting(r) && chatReplies.some((j) => j.state !== 'failed'),
    chatReplies,
  }
}
export function claimChat(r: Room, now: number) {
  const jobs = r.chatJobs ?? []
  let changed = false
  if (!accepting(r)) return { changed }
  for (const j of jobs) {
    if (j.state === 'failed') continue
    const s = r.seats[j.seat]
    if (
      s.kind !== 'model' ||
      s.chatGeneration !== j.generation ||
      !s.ai?.cipher
    ) {
      failJob(j, '模型席位已更换或撤销。')
      changed = true
    } else if (j.state === 'thinking' && now >= (j.expires ?? 0)) {
      failJob(j, '回复超时，可重新提及。')
      changed = true
    } else if (j.state === 'queued' && s.ai.calls >= s.ai.limit) {
      failJob(j, '此模型已到调用上限。')
      changed = true
    }
  }
  const thinking = jobs.filter((j) => j.state === 'thinking')
  if (thinking.length >= 2) return { changed }
  const job = jobs.find(
    (j) =>
      j.state === 'queued' &&
      !thinking.some((active) => active.seat === j.seat) &&
      now >= (r.nextChatAt?.[j.seat] ?? 0),
  )
  if (!job) return { changed }
  const ai = r.seats[job.seat].ai!
  job.state = 'thinking'
  job.lease = crypto.randomUUID()
  job.expires = now + leaseMs
  ;(r.nextChatAt ??= {})[job.seat] = now + minGapMs
  ai.calls++
  return { changed: true, job }
}
export function finishChat(
  r: Room,
  lease: string,
  now: number,
  result:
    | { type: 'speech'; text: string }
    | { type: 'silent' }
    | { type: 'error'; reason: string },
  publish: (seat: number, text: string) => boolean,
) {
  const j = r.chatJobs?.find(
    (job) => job.state === 'thinking' && job.lease === lease,
  )
  if (!j) return false
  const s = r.seats[j.seat]
  if (
    !accepting(r) ||
    s.chatGeneration !== j.generation ||
    s.kind !== 'model' ||
    !s.ai?.cipher
  ) {
    failJob(j, '模型席位或房间状态已更改。')
    return true
  }
  if (now >= (j.expires ?? 0)) {
    failJob(j, '回复超时，可重新提及。')
    return true
  }
  if (result.type === 'error') {
    failJob(j, result.reason)
    return true
  }
  if (
    (result.type === 'speech' && publish(j.seat, result.text)) ||
    (result.type === 'silent' && j.seq === 0)
  ) {
    r.chatJobs = r.chatJobs!.filter((other) => other !== j)
    return true
  }
  failJob(j, '模型未返回可公开的回复，可重新提及。')
  return true
}
