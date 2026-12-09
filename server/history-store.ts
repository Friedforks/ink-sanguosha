import type { MemoryRow } from '../game/match-memory'
import type { Room } from './room'
import { credentialMode } from './credential-vault'

const batchSize = 96

/** In memory mode, never persist ciphertext for seats that did not opt into
 * cross-restart retention. Also sweeps legacy ciphertext left by rooms saved
 * before the vault was introduced. */
export function redactRoom(room: Room): Room {
  if (credentialMode() !== 'memory') return room
  let changed = false
  const seats = room.seats.map((seat) => {
    if (seat.kind === 'model' && seat.ai?.cipher && !seat.ai.keepForRematch) {
      changed = true
      return { ...seat, ai: { ...seat.ai, cipher: '' } }
    }
    return seat
  })
  return changed ? { ...room, seats } : room
}

/** Prepare immutable chunks plus the revision-guarded room snapshot. The caller advances
 * the in-memory cursor only when the entire D1 transaction commits successfully. */
export function historyWrite(
  room: Room,
  rev: number,
  db: D1Database,
  now: number,
) {
  const memory = room.game?.memory ?? room.lobbyHistory
  const chunks: D1PreparedStatement[] = []
  if (!memory || memory.rows.length < batchSize)
    return { payload: JSON.stringify(redactRoom(room)), chunks, committed: () => {} }
  const count = Math.floor(memory.rows.length / batchSize) * batchSize
  for (let i = 0; i < count; i += batchSize) {
    const values = JSON.stringify(memory.rows.slice(i, i + batchSize))
    chunks.push(
      db
        .prepare(
          'INSERT INTO match_history(room,start,payload) SELECT code,?,? FROM rooms WHERE code=? AND rev=? AND expires>?',
        )
        .bind((room.historyBase ?? 0) + memory.archived + i, values, room.code, rev, now),
    )
  }
  const next = {
    ...memory,
    archived: memory.archived + count,
    rows: memory.rows.slice(count),
  }
  const payload = JSON.stringify(redactRoom({
    ...room,
    ...(room.game ? {game:{...room.game,memory:next}} : {lobbyHistory:next}),
  }))
  return {
    chunks,
    payload,
    committed: () => {
      if(room.game)room.game.memory=next
      else room.lobbyHistory=next
    },
  }
}

/** Limit each D1 response to a small page; older chunks are immutable once committed. */
export async function readHistory(
  db: D1Database,
  code: string,
  until: number,
  base = 0,
): Promise<MemoryRow[]> {
  const full: MemoryRow[] = []
  while (full.length < until) {
    const result = await db
      .prepare(
        'SELECT start,payload FROM match_history WHERE room=? AND start>=? AND start<? ORDER BY start LIMIT 16',
      )
      .bind(code, base + full.length, base + until)
      .all<{ start: number; payload: string }>()
    if (!result.results.length) throw new Error('Missing match history page')
    for (const part of result.results) {
      if (part.start !== base + full.length)
        throw new Error('Discontinuous match history')
      full.push(...(JSON.parse(part.payload) as MemoryRow[]))
    }
  }
  if (full.length !== until) throw new Error('Unexpected match history length')
  return full
}
