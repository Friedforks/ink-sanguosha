import type { Game, Option, Task } from '../types'
import { ask, discard, draw, emit, label, moveToHand, opt, order, push, red, skill } from '../shared'
import { chooseSeats } from './picks'
import { reveal } from '../reveals'
import { fame2015FieldOptions, fame2015FieldTrigger, handleFame2015Field } from './fame-2015-field'
import { fame2015CourtOptions, handleFame2015Court } from './fame-2015-court'

export function fame2015Options(g: Game, seat: number): Option[] {
  if (g.mode === 'kingdoms' || g.active !== seat || g.phase !== '出牌阶段' || !g.players[seat]?.alive) return []
  const options: Option[] = fame2015FieldOptions(g, seat)
  options.push(...fame2015CourtOptions(g,seat))
  const p = g.players[seat]
  if (skill(g, seat, '燕语')) {
    for (const id of p.hand) {
      const name = g.cards[id].name
      if (name === '杀' || name === '火杀' || name === '雷杀') {
        options.push({
          id: `skill:燕语:${id}`,
          label: `燕语 · 重铸 ${label(g, id)}`,
          next: [{ k: 'fameYanyuRecast', seat, card: id }]
        })
      }
    }
  }
  if (
    skill(g, seat, '明鉴') &&
    !g.turn.mobileUsed?.['明鉴'] &&
    p.hand.length > 0 &&
    g.players.some((pl, i) => i !== seat && pl.alive)
  ) {
    options.push({
      id: 'skill:明鉴',
      label: '明鉴 · 将所有手牌交给一名其他角色',
      next: [{ k: 'fameMingjian', seat }]
    })
  }
  return options
}

export function fame2015EndTasks(g: Game, seat: number): Task[] {
  if (!skill(g, seat, '燕语')) {
    return []
  }
  return [{ k: 'fameYanyuEnd', seat }]
}

export function fame2015Intercept(g: Game, t: Task): boolean {
  if (t.fame2015Checked === t.k) return false
  if (fame2015FieldTrigger(g, t)) return true
  const steps: Task[] = []
  switch (t.k) {
    case 'play':
      if (!g.turn.fameYanyuActive) {
        delete g.turn.fameYanyuReforged
        g.turn.fameYanyuActive = true
      }
      break
    case 'playPhase':
      delete g.turn.fameYanyuReforged
      delete g.turn.fameJigongCounting
      delete g.turn.fameZhanjueCount
      delete g.turn.famePhaseDamaged
      g.turn.fameYanyuActive = true
      break
    case 'endPhase': {
      const ender = t.seat as number
      if (!g.players[ender]?.alive) break
      if (skill(g,ender,'兴学')) steps.push({ k:'fameXingxue',seat:ender,targets:[] })
      for (const seat of order(g, ender)) {
        if (seat === ender) continue
        if (
          skill(g, seat, '樵拾') &&
          g.players[seat].hand.length === g.players[ender].hand.length
        ) {
          steps.push({ k: 'fameQiaoshi', seat, ender })
        }
      }
      if (steps.length) g.phase = '结束阶段'
      break
    }
    case 'forestBurial':
      delete g.players[t.to].flags.fameMingjian
      delete g.players[t.to].flags.fameMingjianFrom
      delete g.players[t.to].flags.fameMingjianGrants
      break
    case 'discardPhase':
      g.turn.fameYanyuActive = false
      break
    case 'afterDamage': {
      const seat = t.to as number
      const n = Math.max(0, Number(t.n ?? 1))
      if (skill(g, seat, '恢拓') && g.players[seat]?.alive && n > 0) {
        steps.push({ k: 'fameHuituo', seat, n })
      }
      break
    }
    case 'dying': {
      const seat = t.to as number
      const p = g.players[seat]
      if (!p?.alive || p.hp > 0 || p.role !== '主公' || g.mode === 'kingdoms') break
      if (!skill(g, seat, '兴衰') || p.flags.fameXingshuaiUsed || t.xingshuaiHandled) break
      const wei = order(g, seat).filter(i => i !== seat && g.players[i].faction === '魏')
      if (!wei.length) break
      push(g,
        { k: 'fameXingshuaiOwnerAsk', owner: seat },
        { ...t, fame2015Checked: t.k, xingshuaiHandled: true },
        { k: 'fameXingshuaiDamage', owner: seat })
      return true
    }
  }
  if (!steps.length) return false
  push(g, ...steps, { ...t, fame2015Checked: t.k })
  return true
}

export function handleFame2015(g: Game, t: Task): boolean {
  switch (t.k) {
    case 'fameQiaoshi': {
      const seat = t.seat as number
      const ender = t.ender as number
      if (
        !skill(g, seat, '樵拾') ||
        !g.players[ender].alive ||
        g.players[seat].hand.length !== g.players[ender].hand.length
      ) {
        break
      }
      ask(
        g,
        seat,
        '是否发动樵拾？',
        [
          opt('invoke', '发动樵拾',
            { k: 'skillEvent', seat, to: ender, name: '樵拾' },
            { k: 'draw', seat, n: 1 },
            { k: 'draw', seat: ender, n: 1 }),
          opt('pass', '放弃发动')
        ],
        { skill: '樵拾' }
      )
      break
    }
    case 'fameYanyuRecast': {
      const seat = t.seat as number
      const p = g.players[seat]
      const card = t.card as number
      if (
        g.active !== seat || g.phase !== '出牌阶段' || !skill(g, seat, '燕语') ||
        !Number.isInteger(card) ||
        !p.hand.includes(card) ||
        !['杀', '火杀', '雷杀'].includes(g.cards[card]?.name)
      ) {
        break
      }
      emit(g, { type: 'skill', from: seat, label: '燕语' })
      reveal(g, 'discard', '燕语', [card], { seat, note:'重铸' })
      discard(g, card, 'move')
      draw(g, seat, 1)
      g.turn.fameYanyuReforged = (g.turn.fameYanyuReforged ?? 0) + 1
      break
    }
    case 'fameYanyuEnd': {
      const seat = t.seat as number
      g.turn.fameYanyuActive = false
      const count = (g.turn.fameYanyuReforged ?? 0)
      delete g.turn.fameYanyuReforged
      if (
        count < 2 ||
        !skill(g, seat, '燕语') ||
        !order(g, seat).some(i => g.players[i].gender === '男' && g.players[i].alive)
      ) {
        break
      }
      ask(
        g,
        seat,
        '是否发动燕语？',
        [
          opt('invoke', '发动燕语 · 令一名男性角色摸两张牌', { k: 'fameYanyuTarget', seat }),
          opt('pass', '放弃发动')
        ],
        { skill: '燕语' }
      )
      break
    }
    case 'fameYanyuTarget': {
      const seat = t.seat as number
      const targets = order(g, seat).filter(i => g.players[i].gender === '男')
      if (targets.length) {
        chooseSeats(g, seat, '燕语', targets, { k: 'fameYanyuDraw', seat })
      }
      break
    }
    case 'fameYanyuDraw': {
      const seat = t.seat as number
      const to = t.to as number
      if (g.players[to]?.alive) {
        emit(g, { type: 'skill', from: seat, to, label: '燕语' })
        draw(g, to, 2)
      }
      break
    }
    case 'fameMingjian': {
      const seat = t.seat as number
      chooseSeats(
        g,
        seat,
        '明鉴',
        order(g, seat).filter(i => i !== seat),
        { k: 'fameMingjianGive', seat }
      )
      break
    }
    case 'fameMingjianGive': {
      const seat = t.seat as number
      const to = t.to as number
      if (seat === to || g.active !== seat || g.phase !== '出牌阶段' || !skill(g, seat, '明鉴')
        || !g.players[to]?.alive || !g.players[seat].hand.length || g.turn.mobileUsed?.['明鉴']) break
      ;(g.turn.mobileUsed ??= {})['明鉴'] = true
      for (const id of [...g.players[seat].hand]) {
        moveToHand(g, to, id)
      }
      const flags = g.players[to].flags
      const grants: number[] = flags.fameMingjianGrants ??= []
      grants.push(seat)
      flags.fameMingjian = true
      flags.fameMingjianFrom = seat
      emit(g, { type: 'skill', from: seat, to, label: '明鉴' })
      break
    }
    case 'fameHuituo': {
      const seat = t.seat as number
      const n = t.n as number
      if (!skill(g, seat, '恢拓') || !g.players[seat]?.alive) break
      ask(g, seat, '是否发动恢拓？', [
        opt('invoke', '发动恢拓 · 令一名角色判定', { k: 'fameHuituoTarget', seat, n }),
        opt('pass', '放弃发动')
      ], { skill: '恢拓' })
      break
    }
    case 'fameHuituoTarget': {
      const seat = t.seat as number
      chooseSeats(g, seat, '恢拓', order(g, seat), { k: 'fameHuituoJudge', seat, n: t.n }, false)
      break
    }
    case 'fameHuituoJudge': {
      const seat = t.seat as number
      const to = t.to as number
      if (!g.players[to]?.alive) break
      push(g, { k: 'judge', seat: to, then: { k: 'fameHuituoResult', seat, to, n: t.n } })
      break
    }
    case 'fameHuituoResult': {
      const seat = t.seat as number
      const to = t.to as number
      const n = Math.max(1, Number(t.n ?? 1))
      if (!g.players[to]?.alive) break
      emit(g, { type: 'skill', from: seat, to, label: '恢拓' })
      if (red(g, t.card, to)) push(g, { k: 'heal', from: seat, to, n: 1 })
      else push(g, { k: 'draw', seat: to, n })
      break
    }
    case 'fameXingshuaiOwnerAsk': {
      const owner = t.owner as number
      const p = g.players[owner]
      if (!p?.alive || p.hp > 0 || !skill(g, owner, '兴衰') || p.flags.fameXingshuaiUsed) break
      ask(g, owner, '是否发动兴衰？', [
        opt('invoke', '发动兴衰 · 令其他魏势力角色依次选择', { k: 'fameXingshuaiStart', owner }),
        opt('pass', '放弃发动')
      ], { skill: '兴衰' })
      break
    }
    case 'fameXingshuaiStart': {
      const owner = t.owner as number
      const p = g.players[owner]
      if (!p?.alive || p.hp > 0 || !skill(g, owner, '兴衰') || p.flags.fameXingshuaiUsed) break
      const wei = order(g, owner).filter(i => i !== owner && g.players[i].faction === '魏')
      if (!wei.length) break
      p.flags.fameXingshuaiUsed = true
      p.flags.fameXingshuaiAgreed = []
      emit(g, { type: 'skill', from: owner, label: '兴衰' })
      push(g, { k: 'fameXingshuaiAsk', owner, queue: wei })
      break
    }
    case 'fameXingshuaiAsk': {
      const owner = t.owner as number
      const queue = (t.queue as number[]).filter(i => g.players[i]?.alive)
      if (!g.players[owner]?.alive || !queue.length) break
      const who = queue[0]
      ask(g, who, '兴衰 · 是否令' + g.players[owner].name + '回复1点体力？', [
        opt('invoke', '发动兴衰 · 回复1点体力', { k: 'fameXingshuaiAgree', owner, queue, who }),
        opt('pass', '放弃发动', { k: 'fameXingshuaiNext', owner, queue })
      ], { skill: '兴衰' })
      break
    }
    case 'fameXingshuaiAgree': {
      const owner = t.owner as number
      const who = t.who as number
      const queue = t.queue as number[]
      const p = g.players[owner]
      ;(p.flags.fameXingshuaiAgreed ??= []).push(who)
      push(g, { k: 'heal', from: who, to: owner, n: 1 }, { k: 'fameXingshuaiNext', owner, queue })
      break
    }
    case 'fameXingshuaiNext': {
      const queue = (t.queue as number[]).slice(1)
      if (queue.length) push(g, { k: 'fameXingshuaiAsk', owner: t.owner, queue })
      break
    }
    case 'fameXingshuaiDamage': {
      const owner = t.owner as number
      const agreed: number[] = g.players[owner]?.flags.fameXingshuaiAgreed ?? []
      if (g.players[owner]) delete g.players[owner].flags.fameXingshuaiAgreed
      push(g, ...agreed.filter(i => g.players[i]?.alive).map(i => ({ k: 'damage', to: i, n: 1, name: '兴衰' })))
      break
    }
    default:
      return handleFame2015Field(g, t) || handleFame2015Court(g,t)
  }
  return true
}

export function fame2015StartTurn(g: Game, seat: number): void {
  const p = g.players[seat]
  if (p.flags.fameMingjian) {
    // Older saved games have just the boolean and apply a single grant.
    const grants = p.flags.fameMingjianGrants ?? [p.flags.fameMingjianFrom]
    const count = grants.length
    g.turn.fameMingjian = { from: p.flags.fameMingjianFrom, grants }
    delete p.flags.fameMingjian
    delete p.flags.fameMingjianFrom
    delete p.flags.fameMingjianGrants
    g.turn.moreSlashes = (g.turn.moreSlashes ?? 0) + count
    g.turn.extraHand = (g.turn.extraHand ?? 0) + count
    emit(g, { type: 'status', to: seat, label: '明鉴 · 手牌上限和出杀次数各增加'+count })
  }
}
