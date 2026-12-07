import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import type { Player, Room } from './types'
import './role-notes.css'

const identities = ['忠臣', '反贼', '内奸'] as const
const factions = ['魏', '蜀', '吴', '群', '野心家'] as const
type Guess = typeof identities[number] | typeof factions[number]
type Marks = Partial<Record<number, Guess>>
const empty: Marks = {}
const Notes = createContext<{ marks: Marks; write: (seat: number, value?: Guess) => void }>({ marks: empty, write() {} })

const memory = new Map<string, string>()
const noteChange = 'ink-role-notes-changed'
function subscribe(listener: () => void) {
  window.addEventListener(noteChange, listener)
  return () => window.removeEventListener(noteChange, listener)
}
function read(key: string) {
  if (!key) return null
  if (memory.has(key)) return memory.get(key)!
  try { return sessionStorage.getItem(key) } catch { return null }
}
function save(key: string, value: string | null) {
  memory.delete(key)
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch {
    if (value !== null) memory.set(key, value)
  }
  window.dispatchEvent(new Event(noteChange))
}
function decode(raw: string | null): { match: number; marks: Marks } | null {
  if (!raw) return null
  try {
    const item = JSON.parse(raw)
    if (!Number.isInteger(item?.match) || !item.marks || typeof item.marks !== 'object') return null
    const marks: Marks = {}
    for (const [seat, value] of Object.entries(item.marks)) {
      if (/^[0-7]$/.test(seat) && [...identities, ...factions].some(role => role === value)) marks[Number(seat)] = value as Guess
    }
    return {match: item.match, marks}
  } catch { return null }
}

export function canMarkRole(room: Room, player: Player) {
  return room.phase === 'playing' && room.game?.phase !== '选将' && player.alive && !player.role &&
    !room.seats.some(s => s.index === player.seat && s.kind === 'human' && s.mine)
}

export function RoleNotesProvider({room, children}: {room: Room | null; children: ReactNode}) {
  // Keep only the current match for this room/member in this tab. No network or model state.
  const key = room?.me ? 'ink.role-notes.' + JSON.stringify([room.code, room.me]) : ''
  const match = room?.matchNumber ?? 1
  const active = room?.phase === 'playing'
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null)
  const saved = useMemo(() => decode(raw), [raw])
  const marks = active && saved?.match === match ? saved.marks : empty
  useEffect(() => {
    if (key && raw && (!active || saved?.match !== match)) save(key, null)
  }, [key, raw, saved, match, active])
  function write(seat: number, value?: Guess) {
    const player = room?.game?.players.find(p => p.seat === seat)
    if (!key || !room || !player || !canMarkRole(room, player)) return
    const next = { ...marks }
    if (value) next[seat] = value
    else delete next[seat]
    save(key, Object.keys(next).length ? JSON.stringify({ match, marks: next }) : null)
  }
  return <Notes.Provider value={{ marks, write }}>{children}</Notes.Provider>
}

export function useRoleMarks() { return useContext(Notes).marks }

export function RoleNoteEditor({ room, player }: {room: Room; player: Player}) {
  const {marks, write} = useContext(Notes)
  if (!canMarkRole(room, player)) return null
  const choices = room.mode === 'kingdoms' ? factions : identities
  const label = room.mode === 'kingdoms' ? '私人势力标记' : '私人身份标记'
  const current = marks[player.seat]
  return <section className="read-section private-role-editor" aria-label={label}>
    <h3>{label}<small>仅自己可见</small></h3>
    <div className="role-note-choices">
      {choices.map(role => <button type="button" key={role} aria-pressed={current === role}
        onClick={() => write(player.seat, role)}>{role}</button>)}
      <button type="button" className="clear-role-note" disabled={!current} onClick={() => write(player.seat)}>清除标记</button>
    </div>
  </section>
}
