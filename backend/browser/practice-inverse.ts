import {getDecision, type Game} from '../../game/engine'
import {chooseInverse, type InverseState} from '../../server/inverse'

// A batch discard can replace the Game instance. Practice retains a single
// per-run key through those copies. A new run always starts with an empty map.
const games = new WeakMap<object, Map<number, {decision:string; id:string; state:InverseState}>>()

export function inverseChoice(game: Game, runKey: object = game): string {
  const d = getDecision(game)
  if (!d || game.winner) throw Error('演武局没有待决操作。')
  let seats = games.get(runKey)
  if (!seats) games.set(runKey, seats = new Map())
  const previous = seats.get(d.seat)
  if (previous?.decision === d.id) return previous.id
  const move = chooseInverse(game, previous?.state)
  seats.set(d.seat, {decision:d.id, ...move})
  return move.id
}
