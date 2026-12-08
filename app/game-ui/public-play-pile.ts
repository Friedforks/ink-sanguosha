import type { Card, Game } from './types'
import type { PublicReveal } from '../../game/reveals'

type Played = { key: string; name: string; face?: Card; conversion?: string; seat?: number; response?: boolean }

/** Only physical cards exposed by use/respond enter the pile. A virtual use has no printed suit or rank. */
export function releasedPlays(reveals: PublicReveal[] | undefined, released: number, lastCard: Game['lastCard'], lastPlay: Game['lastPlay']): Played[] {
  if (!reveals?.length) return lastPlay ? [{key:'legacy-' + lastPlay.seq, name:lastPlay.name, seat:lastPlay.from}] :
    lastCard ? [{key:'legacy-card-' + lastCard.id, name:lastCard.name, face:lastCard}] : []
  return reveals.filter(r => r.seq <= released && (r.step === 'use' || r.step === 'respond')).slice(-5).map(r => {
    const face = r.cards.length === 1 ? r.cards[0] : undefined
    const conversion = face?.name !== r.title && r.cards.length ? r.cards.map(c => c.name).join('、') + '作' + r.title : undefined
    return {key:String(r.seq), name:r.title, face, seat:r.seat, response:r.step === 'respond', conversion}
  })
}

