import { distance } from './cards'
import { rememberLook } from './match-memory'
import { currentPlay, targetResult } from './resolution'
import { reveal } from './reveals'
import { ask, discard, draw, emit, label, log, opt, order, push } from './shared'
import type { Game, Option, Task } from './types'

export function knownSide(g: Game, seat: number) {
  const p = g.players[seat]
  return p?.kingdom && (p.kingdom.headShown || p.kingdom.deputyShown) ? p.role : ''
}

export function kingdomAlly(g: Game, seat: number, other: number) {
  const side = knownSide(g, seat)
  return !!side && side === knownSide(g, other)
}

export function kingdomSwordBonus(g: Game, seat: number) {
  if (g.mode !== 'kingdoms') return 0
  return g.players.filter((p, i) => p.alive && i !== seat && kingdomAlly(g, seat, i)
    && p.equip.some(id => g.cards[id].name === '吴六剑')).length
}

export function isKingdomTrickTarget(g: Game, seat: number, to: number, name: string) {
  if (seat === to || !g.players[to].alive) return false
  const p = g.players[to]
  if (name === '知己知彼') return !!(p.hand.length || p.kingdom && (!p.kingdom.headShown || !p.kingdom.deputyShown))
  return !!knownSide(g, seat) && !!knownSide(g, to) && !kingdomAlly(g, seat, to)
}

function surveyOptions(g: Game, from: number, to: number) {
  const p = g.players[to], k = p.kingdom
  const options: Option[] = []
  function add(zone: string, title: string) {
    options.push(opt(zone, title, { k: 'kingdomSurvey', from, to, zone }))
  }
  if (p.hand.length) add('hand', '查看全部手牌')
  if (k && !k.headShown) add('head', '查看暗置主将')
  if (k && !k.deputyShown) add('deputy', '查看暗置副将')
  return options
}

export function kingdomTrickEffect(g: Game, t: Task) {
  const { from, to } = t
  switch (t.name) {
    case '知己知彼': {
      const choices = surveyOptions(g, from, to)
      if (choices.length) {
        ask(g, from, '知己知彼 · 选择要观看的信息', choices)
        g.decision!.privateToActor = true
      }
      return true
    }
    case '以逸待劳': {
      draw(g, to, 2)
      // The official FAQ draws for all targets before the first target discards.
      const rest = g.turn.kingdomRest ??= {}
      const recipients = rest[t.playId] ??= []
      recipients.push(to)
      return true
    }
    case '远交近攻':
      draw(g, to, 1)
      if (g.players[from].alive) draw(g, from, 3)
      return true
    default: return false
  }
}

/** Capture the public faction when the counter is played. Later reveals cannot gain protection. */
export function kingdomCounterOptions(g: Game, t: Task, id: number): Option[] {
  if (t.name !== '无懈可击' || g.cards[id].name !== '无懈可击·国') return []
  const single = opt('card:' + id, label(g, id) + ' · 抵消当前效果', { k: 'payResponse', req: t, ids: [id] })
  const parent: Task | undefined = t.success.find((step: Task) => step.k === 'cardCounter')
  const play = currentPlay(g, t.playId)
  if (!parent || !play || (parent.counterDepth ?? 0) !== 1) return [single]
  const allies = play.targets.filter(r => r.key !== t.targetKey && r.state === 'pending' && kingdomAlly(g, parent.to, r.seat)).map(r => r.key)
  if (!allies.length) return [single]
  const req = { ...t, success: t.success.map((a: Task) => a === parent ? { ...a, kingdomProtection: allies } : a) }
  return [single, opt('faction:' + id, label(g, id) + ' · 抵消当前及同势力目标的效果', { k: 'payResponse', req, ids: [id] })]
}

export function resolveKingdomCounter(g: Game, t: Task) {
  if (g.turn.kingdomProtected?.[t.playId]?.includes(t.targetKey)) {
    targetResult(g, t.playId, t.targetKey, 'countered', '同势力无懈')
    return true
  }
  if (t.negated && t.kingdomProtection && !t.queue.some((seat: number) => g.players[seat].alive)) {
    const protectedByPlay = g.turn.kingdomProtected ??= {}
    protectedByPlay[t.playId] = [...(protectedByPlay[t.playId] ?? []), ...t.kingdomProtection]
  }
  return false
}

export function handleKingdomCard(g: Game, t: Task) {
  switch (t.k) {
    case 'kingdomSurvey': {
      const p = g.players[t.to]
      const seen: (number | string)[] = t.zone === 'hand' ? p.hand :
        t.zone === 'head' && !p.kingdom?.headShown ? [p.kingdom!.head] :
        t.zone === 'deputy' && !p.kingdom?.deputyShown ? [p.kingdom!.deputy] : []
      if (!seen.length) return true
      const text = seen.map(s => typeof s === 'number' ? label(g, s) : s).join('、')
      const survey = t.zone === 'head' || t.zone === 'deputy' ? {seat: t.to, slot: t.zone} : undefined
      rememberLook(g, t.from, seen, '知己知彼 · ' + p.name, survey)
      ask(g, t.from, '知己知彼 · ' + p.name + '：' + text, [opt('ok', '已查看')])
      g.decision!.privateToActor = true
      return true
    }
    case 'kingdomRestFinish': {
      const seats: number[] = g.turn.kingdomRest?.[t.playId] ?? []
      if (g.turn.kingdomRest) delete g.turn.kingdomRest[t.playId]
      push(g, ...seats.filter(i => g.players[i].alive).map(seat => ({ k: 'packDiscard', name: '以逸待劳', seat, n: 2 })))
      return true
    }
    case 'kingdomRecast':
      reveal(g, 'discard', '知己知彼', [t.card], {seat: t.seat, note: '重铸'})
      log(g, g.players[t.seat].name + ' 重铸了知己知彼。')
      discard(g, t.card, 'move')
      draw(g, t.seat, 1)
      return true
    case 'kingdomTrident': {
      const { from, to } = t, p = g.players[from]
      if (!p?.alive || !g.players[to].alive || !p.equip.some(id => g.cards[id].name === '三尖两刃刀') || !p.hand.length) return true
      const targets = order(g, to).filter(i => i !== to && distance(g, to, i) === 1)
      if (!targets.length) return true
      ask(g, from, '三尖两刃刀 · 选择一名与受伤角色距离为1的角色', [
        ...targets.map(i => opt('seat:' + i, g.players[i].name, { k: 'kingdomTridentCost', from, to: i })),
        opt('pass', '放弃发动'),
      ])
      return true
    }
    case 'kingdomTridentCost':
      ask(g, t.from, '三尖两刃刀 · 弃一张手牌', [
        ...g.players[t.from].hand.map(id => opt('card:' + id, label(g, id), { k: 'kingdomTridentPay', from: t.from, to: t.to, card: id })),
        opt('pass', '放弃发动'),
      ])
      return true
    case 'kingdomTridentPay':
      if (!g.players[t.from].hand.includes(t.card) || !g.players[t.to].alive) return true
      emit(g, { type: 'equip', from: t.from, to: t.to, label: '三尖两刃刀' })
      discard(g, t.card)
      push(g, { k: 'damage', from: t.from, to: t.to, n: 1, name: '三尖两刃刀' })
      return true
    default: return false
  }
}
