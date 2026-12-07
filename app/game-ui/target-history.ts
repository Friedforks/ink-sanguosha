import type { PublicEvent, PublicResolution } from '../../game/types'
import type { Game } from './types'

type History = Map<number, PublicResolution>
export function snapshotHistory(game: Game): History {
  const history = new Map((game.resolutionStack || []).map((r) => [r.id, r]))
  if (game.resolution?.phase === 'resolving')
    history.set(game.resolution.id, game.resolution)
  return history
}
// Build only from public facts known at this sequence. Later polling snapshots may already show another card.
export function advanceHistory(
  history: History,
  event: PublicEvent,
): PublicResolution | undefined {
  const { playId, stage } = event
  if (playId === undefined || !stage) return
  if (stage === 'start') {
    const seats = event.targets || (event.to !== undefined ? [event.to] : [])
    const single = seats.length === 1
    const r: PublicResolution = {
      id: playId,
      parentId: [...history.values()].at(-1)?.id ?? null,
      source: event.from ?? null,
      name: event.label,
      phase: 'resolving',
      targets: seats.map((i, key) => ({
        key,
        seat: i,
        originalSeat: i,
        state: single ? 'active' : 'pending',
      })),
      currentKey: single ? 0 : null,
      currentTarget: single ? seats[0] : null,
      secondary:
        event.label === '借刀杀人' && seats.length >= 2 ? seats[1] : null,
      responder: null,
      required: 0,
      remaining: 0,
      counter: null,
    }
    history.set(playId, r)
    return r
  }
  const old = history.get(playId)
  if (!old) return
  const r: PublicResolution = {
    ...old,
    targets: old.targets.map((t) => ({ ...t })),
  }
  const t = r.targets.find((t) => t.key === (event.targetKey ?? r.currentKey))
  switch (stage) {
    case 'target':
      if (t) {
        t.state = 'active'
        r.currentKey = t.key
        r.currentTarget = t.seat
      }
      r.required = 0
      r.remaining = 0
      r.responder = null
      r.counter = null
      break
    case 'counter':
      if (event.from !== undefined) {
        r.counter = {
          seat: event.from,
          depth: event.counterDepth ?? (r.counter?.depth ?? 0) + 1,
        }
        if (t) t.counterSeats = [...(t.counterSeats || []), event.from]
      }
      break
    case 'response':
      r.responder = event.from ?? null
      r.remaining = event.remaining ?? 0
      r.required = Math.max(old.required, r.remaining + 1)
      r.counter = null
      break
    case 'redirect':
      if (t && event.to !== undefined) {
        t.seat = event.to
        if (r.currentKey === t.key) r.currentTarget = t.seat
      }
      if (event.order) r.order = [...event.order]
      r.counter = null
      break
    case 'result':
      if (t) {
        t.state = event.result === 'skipped' ? 'skipped' : 'done'
        t.result = event.result
        t.resultSeat = event.to ?? t.seat
        t.resultFrom = event.from ?? null
        t.label = event.label
      }
      r.responder = null
      r.counter = null
      r.required = r.remaining = 0
      break
    case 'finish':
      r.phase = 'finished'
      r.counter = null
      r.currentTarget = null
      r.currentKey = null
      r.responder = null
      r.required = r.remaining = 0
      history.delete(playId)
      return r
  }
  history.set(playId, r)
  return r
}
