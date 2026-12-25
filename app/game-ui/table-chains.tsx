import { useId } from 'react'
import type { PublicEvent } from '../../game/types'
import type { Player } from './types'
import './table-chains.css'

type Point = { x: number; y: number }
const xy = (p: Point) => p.x.toFixed(2) + ' ' + p.y.toFixed(2)

/** A ring inside the seats keeps a passive connection clear of both the centre and unrelated portraits. */
export function TableChains({players, positions, tableOrder}: {players: Player[]; positions: Point[]; tableOrder?:number[]}) {
  const seats = (tableOrder??players.map(p=>p.seat)).flatMap((s,i) => players[s]?.alive && players[s].chained ? [i] : [])
  if (seats.length < 2) return null

  const n = positions.length
  // Tuck the chain inward as it passes seats that aren't linked, including the viewer's own seat.
  const ring = (tableOrder?.map(s=>positions[s])??positions).map((point, seat) => seats.includes(seat) ? point : {
    x: 50 + (point.x - 50) * .56, y: 50 + (point.y - 50) * .56,
  })
  const gaps = seats.map((seat, i) => (seats[(i + 1) % seats.length] - seat + n) % n)
  // Show one continuous connection, omitting the largest empty stretch of the table.
  const omit = seats.length === n ? -1 : gaps.indexOf(Math.max(...gaps))
  const strokes: string[] = []
  for (const [index, seat] of seats.entries()) {
    if (index === omit) continue
    let curve = 'M' + xy(ring[seat])
    for (let step = 0; step < gaps[index]; step++) {
      const i = (seat + step) % n
      const start = ring[i], end = ring[(i + 1) % n]
      const prev = ring[(i + n - 1) % n], next = ring[(i + 2) % n]
      const c1 = {x: start.x + (end.x - prev.x) / 6, y: start.y + (end.y - prev.y) / 6}
      const c2 = {x: end.x - (next.x - start.x) / 6, y: end.y - (next.y - start.y) / 6}
      curve += 'C' + xy(c1) + ' ' + xy(c2) + ' ' + xy(end)
    }
    strokes.push(curve)
  }
  const path = strokes.join(' ')
  return <svg className="table-chains" data-linked-seats={seats.map(i=>tableOrder?.[i]??i).join(',')}
    viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d={path} className="table-chain-shadow" />
    <path d={path} className="table-chain-metal" />
    <path d={path} className="table-chain-joints" />
  </svg>
}

// Face-on oval links alternating with edge-on links, just as on a real chain.
const halfLinks = [0,1,2,3,4].map(i => {
  const x = i * 12
  return i % 2 === 0
    ? 'M'+x+' 9a4 4 0 0 1 4-4h9a4 4 0 0 1 0 8h-9a4 4 0 0 1-4-4z'
    : 'M'+x+' 9h16'
}).join(' ')

export function ChainBand({linked, event}: {linked: boolean; event: PublicEvent | null}) {
  const metal = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const released = !linked && event?.type === 'status' && event.label === '解除连环'
  const hit = event?.type === 'damage' && event.chainOrigin !== undefined && event.nature
  if (!linked && !released && !hit) return null
  const motion = hit || (released ? 'release' : event?.type === 'status' && event.label === '连环' ? 'bind' : '')
  return <span aria-hidden="true" className="seat-chain-band" data-chain-motion={motion || undefined}
    key={motion ? event?.seq : 'rest'}>
    <svg viewBox="0 0 124 18" preserveAspectRatio="none" focusable="false">
      <defs><linearGradient id={metal} x1="0" y1="0" x2="0.08" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#fff4cc" /><stop offset=".38" stopColor="#b8bbab" />
        <stop offset=".62" stopColor="#64716d" /><stop offset="1" stopColor="#d7c19a" />
      </linearGradient></defs>
      {[0, 1].map(side => <g key={side} className={'seat-chain-half half-' + side}>
        <g transform={'translate('+(side ? 61 : 0)+' 0)'}>
          <path d={halfLinks} stroke="#1c2726" strokeWidth="5.8" />
          <path d={halfLinks} stroke={'url(#' + metal + ')'} strokeWidth="2.9" />
        </g>
      </g>)}
    </svg>
  </span>
}
