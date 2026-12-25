import { canDiscardZone } from '../cards'
import type { Game, Task, Option } from '../types'
import {moveToHand,
  ask,
  label,
  opt,
  order,
  nextSeat,
  push,
  random,
  remove,
  discard,
  draw,
} from '../shared'

/** Sealed server-side selections. Only public labels and opaque legal option IDs are projected. */
export function chooseSeats(
  g: Game,
  seat: number,
  name: string,
  seats: number[],
  next: Task,
  optional = true,
) {
  const opts = seats.map((to) =>
    opt('target:' + to, g.players[to].name + ' · ' + g.players[to].hero, {
      ...next,
      to,
    }),
  )
  if (optional) opts.push(opt('pass', '放弃发动'))
  if (opts.length) ask(g, seat, name + ' · 选择角色', opts, { skill: name })
}
export function chooseCards(
  g: Game,
  seat: number,
  name: string,
  ids: number[],
  next: Task,
  optional = true,
) {
  const opts = ids.map((card) =>
    opt('card:' + card, label(g, card), { ...next, card }),
  )
  if (optional) opts.push(opt('pass', '放弃发动'))
  if (opts.length) ask(g, seat, name + ' · 选牌', opts, { skill: name })
}
export function chooseZone(
  g: Game,
  seat: number,
  to: number,
  name: string,
  next: Task,
  zones = 'hej',
  optional = false,
) {
  const p = g.players[to],
    options: Option[] = []
  if (zones.includes('h') && p.hand.length)
    options.push(
      opt('hand', '一张随机手牌', {
        ...next,
        k: 'packBlindPick',
        after: next,
        to,
      }),
    )
  for (const id of [
    ...(zones.includes('e') ? p.equip.filter(id=>!(next.k==='discard'||/弃|丢/.test(next.name??'')||['闪袭','鞬出','讥谀','击虚','寝情','忠鉴','贞烈'].includes(name))||canDiscardZone(g,seat,to,id)) : []),
    ...(zones.includes('j') ? p.judge : []),
  ])
    options.push(opt('card:' + id, label(g, id), { ...next, card: id, to }))
  if (optional) options.push(opt('pass', '放弃发动'))
  if (options.length)
    ask(g, seat, name + ' · 选择牌区', options, { skill: name })
}
export const others = (g: Game, seat: number) =>
  order(g,nextSeat(g,seat)).filter((i) => i !== seat)
export function handTo(g: Game, id: number, to: number) {
  moveToHand(g,to,id)
}
export function adjustHand(g: Game, to: number, n: number, name: string, batchRest?:number[]) {
  const p = g.players[to]
  if (!p.alive) return
  if (p.hand.length < n) draw(g, to, n - p.hand.length)
  if(p.hand.length>n&&batchRest?.length&&p.hand.includes(batchRest[0])){
    push(g,{k:'packAdjust',seat:to,n,name,card:batchRest[0],batchRest:batchRest.slice(1)});return
  }
  if (p.hand.length > n)
    chooseCards(
      g,
      to,
      name,
      p.hand,
      { k: 'packAdjust', seat: to, n, name },
      false,
    )
}
export function handlePicks(g: Game, t: Task) {
  if (t.k === 'packBlindPick') {
    const h = g.players[t.to].hand
    if (h.length)
      push(g, {
        ...t.after,
        to: t.to,
        card: h[Math.floor(random(g) * h.length)],
      })
    return true
  }
  if (t.k === 'packAdjust') {
    discard(g, t.card)
    adjustHand(g, t.seat, t.n, t.name, t.batchRest)
    return true
  }
  return false
}
