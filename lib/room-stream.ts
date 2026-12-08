import type { Room } from '../app/game-ui/types'

type Edit = {op: 'set' | 'remove'; path: string[]; value?: unknown}
type Frame = {type:'snapshot'; seq:number; room:Room} | {type:'delta'; base:number; seq:number; patch:Edit[]}
  | {type:'error'; status:number; error:string}

function edited(node: unknown, edit: Edit, depth: number): unknown {
  if (depth === edit.path.length) return edit.value
  const key = edit.path[depth]
  if (!node || typeof node !== 'object' || ['__proto__', 'prototype', 'constructor'].includes(key)) {
    throw Error('Invalid room update')
  }
  if (Array.isArray(node)) {
    const index = Number(key)
    if (!Number.isInteger(index) || index < 0 || index >= node.length || String(index) !== key) throw Error('Invalid list index')
    const copy = node.slice()
    if (depth + 1 === edit.path.length && edit.op === 'remove') copy.splice(index, 1)
    else copy[index] = edited(copy[index], edit, depth + 1)
    return copy
  }
  const copy = {...node} as Record<string, unknown>
  if (depth + 1 === edit.path.length && edit.op === 'remove') delete copy[key]
  else copy[key] = edited(copy[key], edit, depth + 1)
  return copy
}

/** Sequence numbers belong to one subscription. Reconnect with a fresh authorized snapshot. */
export function watchRoom(code: string, view: string, onRoom: (r:Room) => void,
  onOffline: () => void, onDenied: (message:string) => void) {
  let active = true, failures = 0, socket: WebSocket | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  function reconnect() {
    if (!active) return
    onOffline()
    clearTimeout(retry)
    retry = setTimeout(connect, Math.min(8000, 500 * 2 ** Math.min(failures++, 4)) + Math.random() * 200)
  }
  function connect() {
    if (!active || document.hidden) return
    const url = new URL('/api/table/ws', location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('code', code)
    if (view !== '') url.searchParams.set('viewAs', view)
    let ws: WebSocket
    try { ws = new WebSocket(url) }
    catch { reconnect(); return }
    socket = ws
    let room: Room | undefined, seq = -1
    ws.onmessage = event => {
      if (!active || ws !== socket || ws.readyState !== WebSocket.OPEN) return
      try {
        const f = JSON.parse(event.data) as Frame
        if (f.type === 'error') {
          if ([403,404,410].includes(f.status)) {active=false; onDenied(f.error)}
          ws.close()
          return
        }
        if (f.type === 'snapshot' && Number.isSafeInteger(f.seq) && f.room?.code === code) {
          room = f.room
        } else if (f.type === 'delta' && room && seq === f.base && f.seq === seq + 1) {
          for (const change of f.patch) room = edited(room, change, 0) as Room
        } else throw Error('Missing room update')
        seq = f.seq
        failures = 0
        onRoom(room)
      } catch { ws.close() }
    }
    ws.onclose = () => {
      if (!active || ws !== socket) return
      socket = undefined
      reconnect()
    }
  }
  function visibility() {
    clearTimeout(retry)
    const old = socket
    socket = undefined
    old?.close()
    onOffline()
    if (!document.hidden) connect()
  }
  // A socket's HTTP handshake keeps the old access cookie even after rotation.
  // Reconnect now with the fresh device cookie, including renewals in another tab.
  function refreshed(e:StorageEvent) {
    if (e.key === 'ink.platform.renewAt') visibility()
  }
  window.addEventListener('ink-auth-changed', visibility)
  window.addEventListener('storage', refreshed)
  document.addEventListener('visibilitychange', visibility)
  connect()
  return () => {
    active = false
    clearTimeout(retry)
    window.removeEventListener('ink-auth-changed', visibility)
    window.removeEventListener('storage', refreshed)
    document.removeEventListener('visibilitychange', visibility)
    socket?.close()
  }
}
