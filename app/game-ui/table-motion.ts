import type { PublicEvent, PublicResolution } from '../../game/types'
import type { PublicReveal } from '../../game/reveals'
import { advanceHistory } from './target-history'
import type { Game, Player } from './types'

export type TableFrame = PublicEvent & {
  resolutionAtEvent?: PublicResolution
  parentAtEvent?: PublicResolution
  duration?: number
}

export type PlaybackSpeed = 'quick' | 'full'
export type PlaybackItem = { frame: TableFrame } | { reveal: PublicReveal }

/** Compare visible snapshots only. The public action log cannot reveal a hidden pile or an unshown general. */
export function seatStatusChanges(before: Player[], after: Player[]) {
  const changes: Record<number,string> = {}
  for (const p of after) {
    const previous=before.find(old=>old.seat===p.seat)
    if(!previous)continue
    const old=new Map((previous.statuses ?? []).map(s=>[s.id,s]))
    const text:string[]=[]
    for(const next of p.statuses ?? []) {
      const prior=old.get(next.id)
      old.delete(next.id)
      if(!prior)text.push('获得'+next.label+(next.value==null?'':' '+next.value))
      else if(prior.value!==next.value && next.value!=null)text.push(next.label+' '+(prior.value==null?'':prior.value+'→')+next.value)
    }
    for(const expired of old.values())text.push(expired.label+'解除')
    if(text.length)changes[p.seat]=text.join('、')
  }
  return changes
}

/** Old snapshots have separate cursors and cannot establish an order across streams. */
export function playbackItems(frames: TableFrame[], reveals: PublicReveal[]): PlaybackItem[] {
  const result: PlaybackItem[] = []
  let f = 0, r = 0
  while (f < frames.length || r < reveals.length) {
    const frame = frames[f], reveal = reveals[r]
    if (reveal && (!frame || reveal.publicOrder === undefined ||
        frame.publicOrder !== undefined && reveal.publicOrder < frame.publicOrder)) {
      result.push({reveal})
      r++
    } else {
      result.push({frame})
      f++
    }
  }
  return result
}

/** A burst from an automated room must not leave the board minutes behind its controls. */
export function boundPlayback(queue: PlaybackItem[], mode: PlaybackSpeed) {
  const limit = mode === 'full' ? 64 : 24
  if (queue.length <= limit) return 0
  // Compact repeated draws first, preserving attacks, their targets, skills and
  // revealed cards. Keep the newest draw with the combined amount for that seat.
  const latestDraw = new Map<string,TableFrame>()
  for (let i=queue.length-1; i>=0 && queue.length>limit; i--) {
    const item=queue[i]
    if (!('frame' in item) || item.frame.type!=='draw') continue
    const frame=item.frame, key=[frame.playId,frame.from,frame.to,frame.label].join('/')
    const later=latestDraw.get(key)
    if (!later) latestDraw.set(key,frame)
    else {
      later.amount=(later.amount ?? 1)+(frame.amount ?? 1)
      queue.splice(i,1)
    }
  }
  if (queue.length<=limit) return 0
  const omitted = queue.splice(0, queue.length - limit)
  return omitted.reduce((seq,item)=>'reveal' in item ? Math.max(seq,item.reveal.seq) : seq, 0)
}

// Consume every public transition so replayed arrows have the correct historical targets.
// Only consequential actions occupy a beat; routine completion is already in the live summary.
export function tableFrames(game: Pick<Game, 'lastPlay'>, fresh: PublicEvent[], history: Map<number, PublicResolution>) {
  const frames: TableFrame[] = []
  const lastCard = fresh.findLast(e => e.type === 'card')
  for (const [index, e] of fresh.entries()) {
    const resolution = advanceHistory(history, e) ??
      (e.playId !== undefined ? history.get(e.playId) : [...history.values()].at(-1))
    if (e.stage === 'finish') continue
    if (e.stage === 'result' && e.result !== 'prevented' && e.result !== 'skipped') continue
    const frame: TableFrame = {
      ...e,
      resolutionAtEvent: resolution,
      parentAtEvent: resolution?.parentId == null ? undefined : history.get(resolution.parentId),
    }
    const play = game.lastPlay
    if (!e.stage && e === lastCard && e.to === undefined && play && play.from === e.from &&
        (e.label === play.name || e.label.includes(play.name))) frame.targets = play.targets

    const previous = frames.at(-1)
    if (e.type === 'draw' && previous?.type === 'draw' && previous.to === e.to && previous.playId === e.playId &&
        (e.publicOrder === undefined || fresh[index-1]?.type === 'draw' && e.publicOrder === (fresh[index-1].publicOrder ?? -2) + 1)) {
      previous.amount = (previous.amount ?? 1) + (e.amount ?? 1)
    } else frames.push(frame)
  }
  return frames
}

export function beatDuration(frame: PublicEvent, queued: number, speed: PlaybackSpeed = 'full') {
  // Let the last draw be read after a skill such as 制衡. Quick playback may
  // yield the extra hold when a new public action arrives.
  if (frame.type === 'draw' && queued === 0) return speed === 'quick' ? 650 : 850
  // Keep the flight and impact legible even when a poll delivered an entire
  // attack at once. Target advances can be shorter than the actions they join.
  const busy = queued > 3
  if (frame.type === 'card' || frame.type === 'skill' || frame.type === 'damage' ||
      frame.type === 'heal' || frame.type === 'dying' || frame.type === 'death') {
    if (speed === 'full') return busy ? 850 : 1050
    return busy ? 570 : 730
  }
  if (speed === 'quick') {
    return busy ? 210 : 340
  }
  if (frame.stage === 'target' || frame.stage === 'result') return busy ? 260 : 400
  if (frame.type === 'draw' || frame.type === 'status') return busy ? 360 : 490
  return queued > 5 ? 410 : queued > 2 ? 510 : 690
}
