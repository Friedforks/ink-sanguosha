import type { PublicEvent, PublicResolution } from '../../game/types'
import { advanceHistory } from './target-history'
import type { Game } from './types'

export type TableFrame = PublicEvent & {
  resolutionAtEvent?: PublicResolution
  parentAtEvent?: PublicResolution
  duration?: number
}

// Consume every public transition so replayed arrows have the correct historical targets.
// Only consequential actions occupy a beat; routine completion is already in the live summary.
export function tableFrames(game: Pick<Game, 'lastPlay'>, fresh: PublicEvent[], history: Map<number, PublicResolution>) {
  const frames: TableFrame[] = []
  const lastCard = fresh.findLast(e => e.type === 'card')
  for (const e of fresh) {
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
    if (e.type === 'draw' && previous?.type === 'draw' && previous.to === e.to && previous.playId === e.playId) {
      previous.amount = (previous.amount ?? 1) + (e.amount ?? 1)
    } else frames.push(frame)
  }
  return frames
}

export function beatDuration(frame: PublicEvent, queued: number) {
  if (frame.type === 'damage' && frame.nature) return 760
  if (frame.stage === 'target' || frame.stage === 'result') return queued > 3 ? 190 : 320
  if (frame.type === 'draw' || frame.type === 'status') return queued > 3 ? 320 : 490
  return queued > 5 ? 410 : queued > 2 ? 510 : 690
}
