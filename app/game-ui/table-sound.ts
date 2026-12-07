import type { PublicEvent } from '../../game/types'

// The mixer lives in the global toolbar, while playback belongs to the mounted table.
type Listener = (frame: PublicEvent | null) => void
const listeners = new Set<Listener>()
export function subscribeTableSound(listener: Listener) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function tableSound(frame: PublicEvent | null) {
  for (const listener of listeners) listener(frame)
}
