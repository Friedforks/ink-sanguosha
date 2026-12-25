import {rememberLook} from '../match-memory'
import {reveal} from '../reveals'
import { identityHero } from '../catalog'
import { inAttackRange } from '../cards'
import {
  ask,
  discard,
  draw,
  emit,
  label,
  opt,
  order,
  push,
  reduceMaxHp,
  skill,
} from '../shared'
import type { Game, Task, Option } from '../types'
import { chooseSeats, handTo, others } from './picks'
import { slots, disabled, closeSlot } from './thunder'

export function godThunderOptions(g: Game, s: number): Option[] {
  if (!skill(g, s, '魄袭') || g.turn.poxi) return []
  const seats = others(g, s).filter((i) => g.players[i].hand.length)
  return seats.length
    ? [opt('skill:魄袭', '魄袭', { k: 'tgPoxi', seat: s, seats })]
    : []
}
function announce(g: Game, s: number, name: string, to?: number) {
  emit(g, { type: 'skill', from: s, to, label: name })
}
export function campStart(g: Game) {
  for (const s of order(g, g.active))
    if (skill(g, s, '劫营')) g.players[s].flags.campOwner = s
}
export function collectCamp(g: Game, s: number) {
  const p = g.players[s],
    owner = p.flags.campOwner
  if (owner == null || owner === s) return
  delete p.flags.campOwner
  if (skill(g, owner, '劫营')) {
    for (const id of [...p.hand]) handTo(g, id, owner)
    g.players[owner].flags.campOwner = owner
    announce(g, owner, '劫营', s)
  }
}
export function campEnd(g: Game, s: number) {
  if (skill(g, s, '劫营') && g.players[s].flags.campOwner === s)
    push(g, { k: 'tgCamp', seat: s })
}
export function stealAfterDamage(g: Game, s: number | null, to: number) {
  if (
    s == null ||
    s === to ||
    !skill(g, s, '夺锐') ||
    g.phase !== '出牌阶段' ||
    g.active !== s ||
    g.players[s].flags.lastStealRound === g.round ||
    !slots.some((x) => !disabled(g, s, x))
  )
    return
  const eligible = identityHero(g.players[to].hero,g.edition,g.players[to].heroId)
    ?.skills.filter(
      (x) =>
        /出牌阶段.{0,4}限一次|每个出牌阶段限一次/.test(x.description) &&
        !x.description.includes('主公技') && skill(g,to,x.name,true),
    )
  if (eligible?.length)
    push(g, { k: 'tgOffer', seat: s, to, names: eligible.map((x) => x.name) })
}
export function clearSteal(g: Game, seat: number) {
  const p = g.players[seat]
  if (p.flags.releaseAfterTurn != null && p.flags.releaseAfterTurn < g.turns) {
    delete p.flags.releaseAfterTurn
    delete p.flags.stolenSilence
  }
}
export function recoverEquipment(g: Game, winner: number, loser: number) {
  if (winner == null || loser == null || !skill(g, winner, '止啼')) return
  const p = g.players[loser],
    closed = g.players[winner].flags.closedSlots
  if (
    p.hp < p.maxHp &&
    inAttackRange(g, winner, loser) &&
    closed?.length
  )
    push(g, { k: 'tgRestore', seat: winner, to: loser })
}
export function handleGodThunder(g: Game, t: Task): boolean {
  const s: number = t.seat,
    p = g.players[s],
    to: number = t.to
  switch (t.k) {
    case 'tgCamp':
      chooseSeats(g, s, '劫营', others(g, s), { k: 'tgGive', seat: s })
      break
    case 'tgGive':
      delete p.flags.campOwner
      g.players[to].flags.campOwner = s
      announce(g, s, '劫营', to)
      break
    case 'tgPoxi':
      chooseSeats(g, s, '魄袭', t.seats, { k: 'tgPoxiSee', seat: s })
      break
    case 'tgPoxiSee':
      g.turn.poxi = true
      announce(g, s, '魄袭', to)
      rememberLook(g,s,g.players[to].hand,'魄袭 · '+g.players[to].name)
      push(g, { k: 'tgPickSuit', seat: s, to, picked: [] })
      break
    case 'tgPickSuit': {
      const enemy = g.players[to],
        picked: number[] = t.picked
      if (picked.length === 4) {
        const owned = picked.filter((id) => p.hand.includes(id)).length
        reveal(g,'discard','魄袭',picked,{seat:s,captions:picked.map(id=>p.hand.includes(id)?p.name:enemy.name),note:'四种花色的牌一并弃置'})
        for (const id of picked) discard(g, id)
        if (owned === 0) reduceMaxHp(g, s)
        if (owned === 1) {
          g.turn.poxiEnd = true
          g.turn.extraHand = (g.turn.extraHand ?? 0) - 1
        }
        if (owned === 3) push(g, { k: 'heal', from: s, to: s, n: 1 })
        if (owned === 4) draw(g, s, 4)
        break
      }
      const suits = picked.map((id) => g.cards[id].suit)
      const opts = [...p.hand, ...enemy.hand]
        .filter((id) => !suits.includes(g.cards[id].suit))
        .map((card) =>
          opt(
            'card:' + card,
            (p.hand.includes(card) ? '你的牌' : '对方的牌') +
              ' · ' +
              label(g, card),
            { ...t, picked: [...picked, card] },
          ),
        )
      ask(
        g,
        s,
        '魄袭 · 查看手牌并选择四种花色',
        [opt('done', '结束观看'), ...opts],
        { skill: '魄袭', selectedCards: picked, revealed: enemy.hand },
      )
      g.decision!.privateToActor = true
      break
    }
    case 'tgOffer': {
      // Nested effects can retire a skill before a queued offer or a saved choice resumes.
      const names: string[] = t.names.filter((name:string) => skill(g,to,name,true))
      if (names.length)
        ask(
          g,
          s,
          '夺锐 · 选择本回合要获得的技能',
          [
            opt('pass', '放弃发动'),
            ...names.map((name: string) =>
              opt('steal:' + name, name, { k: 'tgSlot', seat: s, to, name }),
            ),
          ],
          { skill: '夺锐' },
        )
      break
    }
    case 'tgSlot':
      if (!skill(g,to,t.name,true)) break
      ask(
        g,
        s,
        '夺锐 · 选择要废除的装备栏',
        [
          opt('pass', '取消'),
          ...slots
            .filter((slot) => !disabled(g, s, slot))
            .map((slot) =>
              opt('slot:' + slot, slot, { ...t, k: 'tgSteal', slot }),
            ),
        ],
        { skill: '夺锐' },
      )
      break
    case 'tgSteal':
      if (!skill(g,to,t.name,true)) break
      closeSlot(g, s, t.slot)
      announce(g, s, '夺锐', to)
      p.flags.lastStealRound = g.round
      if (g.edition==='mobile' && !g.turn.granted?.includes(t.name)) {
        const source = identityHero(g.players[to].hero,g.edition,g.players[to].heroId)
        if (source?.heroId && source.skills.some(s=>s.name===t.name))
          (g.turn.grantedSources ??= {})[t.name] = source.heroId
      }
      ;(g.turn.granted ??= []).push(t.name)
      ;(g.players[to].flags.stolenSilence ??= []).push(t.name)
      g.players[to].flags.releaseAfterTurn = g.turns
      break
    case 'tgRestore': {
      const closed: string[] = p.flags.closedSlots ?? []
      if (closed.length)
        ask(
          g,
          s,
          '止啼 · 恢复一个装备栏',
          closed.map((slot) =>
            opt('slot:' + slot, slot, { k: 'tgRestored', seat: s, slot }),
          ),
          { skill: '止啼' },
        )
      break
    }
    case 'tgRestored':
      p.flags.closedSlots = p.flags.closedSlots.filter(
        (x: string) => x !== t.slot,
      )
      announce(g, s, '止啼')
      break
    default:
      return false
  }
  return true
}
