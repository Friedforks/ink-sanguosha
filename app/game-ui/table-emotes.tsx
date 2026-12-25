import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  emoteCooldown,
  tableEmotes,
  type EmoteKind,
  type TableEmote,
} from '../../lib/table-emotes'
import type { Action, Room } from './types'

type Point = { x: number; y: number }
export function useSeatEmote(room: Room, viewKey: string) {
  const [frame, setFrame] = useState<TableEmote | null>(null)
  const state = useRef({
    head: -1,
    key: '',
    arrived: 0,
    skip: false,
    waiting: [] as { row: TableEmote; expires: number }[],
    timer: null as ReturnType<typeof setTimeout> | null,
  })
  useEffect(() => {
    const feed = state.current
    function clear() {
      feed.waiting = []
      if (feed.timer !== null) clearTimeout(feed.timer)
      feed.timer = null
      setFrame(null)
    }
    function visibility() {
      feed.skip = true
      clear()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      clear()
    }
  }, [])
  useEffect(() => {
    const data = state.current,
      time = performance.now(),
      rows = room.emotes || []
    const head = rows.at(-1)?.seq ?? 0,
      previous = data.head
    const reset =
      previous < 0 ||
      data.key !== viewKey ||
      time - data.arrived > 6000 ||
      data.skip ||
      document.hidden
    data.key = viewKey
    data.arrived = time
    data.skip = document.hidden
    if (reset) {
      data.head = head
      data.waiting = []
      if (data.timer !== null) clearTimeout(data.timer)
      data.timer = null
      setFrame(null)
      return
    }
    if (head <= previous) return
    data.head = head
    for (const row of rows.filter(
      (r) => r.seq > previous && Object.hasOwn(tableEmotes, r.kind),
    )) {
      const ttl = 4500 - (room.serverNow - row.at)
      if (ttl > 0) data.waiting.push({ row, expires: time + ttl })
    }
    function next() {
      while (data.waiting.length && data.waiting[0].expires < performance.now())
        data.waiting.shift()
      const item = data.waiting.shift()
      setFrame(item?.row ?? null)
      data.timer = item ? setTimeout(next, 820) : null
    }
    if (data.timer === null) next()
  }, [room.emotes, room.serverNow, viewKey])
  return frame
}

export function EmoteFlight({
  row,
  points,
}: {
  row: TableEmote
  points: Point[]
}) {
  const from = points[row.from],
    to = points[row.to]
  if (!from || !to) return null
  const e = tableEmotes[row.kind]
  return (
    <div
      className="emote-animation"
      aria-hidden="true"
      data-emote-kind={row.kind}
      data-emote-from={row.from}
      data-emote-to={row.to}
    >
      <span
        className="emote-sender"
        style={{ left: from.x + '%', top: from.y + '%' }}
      />
      <span
        className="emote-travel"
        style={
          {
            left: from.x + '%',
            top: from.y + '%',
            '--travel-x': to.x - from.x + 'cqw',
            '--travel-y': to.y - from.y + 'cqh',
          } as CSSProperties
        }
      >
        {e.glyph}
      </span>
      <span
        className="emote-arrival"
        style={{ left: to.x + '%', top: to.y + '%' }}
      >
        {e.glyph}
      </span>
    </div>
  )
}

export function EmoteTools({
  room,
  personal,
  send,
  frame,
}: {
  room: Room
  personal: number | undefined
  send: Action
  frame: TableEmote | null
}) {
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooling, setCooling] = useState(false)
  const [error, setError] = useState('')
  const [recent, setRecent] = useState<TableEmote | null>(null)
  const pending = useRef(false)
  const retry = useRef<{
    kind: EmoteKind
    to: number
    id: string
    at: number
  } | null>(null)
  useEffect(() => {
    if (cooling) {
      const timer = setTimeout(() => setCooling(false), emoteCooldown)
      return () => clearTimeout(timer)
    }
  }, [cooling])
  useEffect(() => {
    if (frame) {
      setRecent(frame)
      return
    }
    const timer = setTimeout(() => setRecent(null), 2400)
    return () => clearTimeout(timer)
  }, [frame])
  const canShowSeal = personal != null && room.game?.players[personal]?.statuses?.some(
    (status) => status.id === 'eastRoyalSeal',
  )
  const others = room.seats.filter(
    (s) => s.index !== personal && s.kind !== 'empty',
  )
  async function emit(kind: EmoteKind) {
    if (target === '' || pending.current || cooling) return
    const to = Number(target)
    if (
      !retry.current ||
      retry.current.kind !== kind ||
      retry.current.to !== to ||
      room.serverNow - retry.current.at > 22000
    )
      retry.current = {
        kind,
        to,
        at: room.serverNow,
        id:
          globalThis.crypto?.randomUUID?.() ||
          Date.now().toString(36) + Math.random().toString(36).slice(2),
      }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const ok = await send('emote', {
        kind,
        to,
        sentAt: retry.current.at,
        clientId: retry.current.id,
      })
      if (ok) {
        retry.current = null
        setCooling(true)
      } else setError('当前席位已变更。')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '表情暂未送达，请再试一次。',
      )
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return (
    <div className="emote-bar">
      {personal !== undefined && others.length > 0 && (
        <details className="emote-tools">
          <summary>
            桌边表情 <span aria-hidden="true">✿</span>
          </summary>
          <div className="emote-choices">
            <select
              aria-label="表情目标席位"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setError('')
              }}
            >
              <option value="">选择对方席位</option>
              {others.map((s) => (
                <option key={s.index} value={s.index}>
                  {s.index + 1}号 ·{' '}
                  {room.game?.players[s.index]?.hero || s.name} · {s.name}
                </option>
              ))}
            </select>
            <div>
              {(Object.keys(tableEmotes) as EmoteKind[]).filter((k) => k !== 'seal' || canShowSeal).map((k) => (
                <button
                  type="button"
                  key={k}
                  disabled={!target || busy || cooling}
                  aria-label={'送出' + tableEmotes[k].label}
                  onClick={() => void emit(k)}
                >
                  <span aria-hidden="true">{tableEmotes[k].glyph}</span>
                  {tableEmotes[k].label}
                </button>
              ))}
            </div>
            {cooling && <small>表情已送出 · 稍后可再送</small>}
            {error && <small role="alert">{error}</small>}
          </div>
        </details>
      )}
      <span className="emote-record" role="status">
        {recent &&
          recent.from +
            1 +
            '号' +
            (room.game?.players[recent.from]?.hero || '') +
            '向' +
            (recent.to + 1) +
            '号' +
            (room.game?.players[recent.to]?.hero || '') +
            tableEmotes[recent.kind].action}
      </span>
    </div>
  )
}
