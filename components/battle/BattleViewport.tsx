import type { ReactNode } from 'react'

/** The foreground canvas projects both seat and private hand anchors into this viewport. */
export function BattleViewport({ children }: { children: ReactNode }) {
  return <div className="battle-page battle-viewport" data-battle-viewport>{children}</div>
}
