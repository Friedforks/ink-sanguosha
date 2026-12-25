import { addToDiscard, reduceMaxHp } from '../shared'
import { offeredCards } from './choices'
import {rememberLook} from '../match-memory'
import {reveal} from '../reveals'
import { cardMeta } from '../catalog'
import { ruleFor } from '../military'
import {addToHand,
  ask,
  discard,
  draw,
  emit,
  label,
  opt,
  order,
  push,
  remove,
  skill,
} from '../shared'
import type { Game, Option, Task } from '../types'
import {
  adjustHand,
  chooseCards,
  chooseSeats,
  chooseZone,
  handTo,
  others,
} from './picks'

export const slots = ['武器', '防具', '+1马', '-1马', '宝物']
const equips = (g: Game, id: number) =>
  slots.includes(cardMeta[g.cards[id].name]?.type)
const hasFieldCard = (g: Game, i: number) =>
  g.players[i].equip.length + g.players[i].judge.length > 0
export function disabled(g: Game, seat: number, type: string) {
  return !!g.players[seat]?.flags.closedSlots?.includes(type)
}
export function closeSlot(g: Game, seat: number, type: string) {
  const p = g.players[seat],
    closed: string[] = (p.flags.closedSlots ??= [])
  if (closed.includes(type)) return
  closed.push(type)
  for (const id of [...p.equip])
    if (cardMeta[g.cards[id].name].type === type) discard(g, id)
}
export function looseRange(
  g: Game,
  seat: number,
  to: number,
  costs: number[] = [],
) {
  if (g.active !== seat || g.phase !== '出牌阶段') return false
  return !!(
    g.turn.mountedFreedom ||
    g.turn.xiongluanTo === to ||
    (skill(g, seat, '往烈') && !g.turn.cardsInPlay) ||
    (g.turn.dragonMode === 'fire' &&
      costs.length &&
      costs.every((id) => ['红桃', '方块'].includes(g.cards[id].suit)))
  )
}
export function legalThunderTarget(
  g: Game,
  seat: number,
  to: number,
  name: string,
) {
  const p = g.players[to],
    isDelayed = ['闪电', '乐不思蜀', '兵粮寸断'].includes(name)
  if (isDelayed && (skill(g, to, '谦节') || p.flags.noJudge)) return false
  if (
    seat !== to &&
    skill(g, to, '父荫') &&
    ['杀', '决斗', '火攻'].includes(name) &&
    !p.equip.some((i) => cardMeta[g.cards[i].name].type === '防具') &&
    g.players[seat].hand.length >= p.hand.length
  )
    return false
  return true
}
export function noResponse(g: Game, t: Task) {
  const id = t.playId ?? t.req?.playId
  return id !== undefined && g.turn.unanswerable?.includes(id)
}
export function thunderOptions(g: Game, s: number): Option[] {
  const p = g.players[s],
    result: Option[] = [],
    o = others(g, s)
  const add = (n: string, next: Task, ok = true) => {
    if (ok && skill(g, s, n)) result.push(opt('skill:' + n, n, next))
  }
  add(
    '罪论',
    { k: 'tZonePick', seat: s },
    o.some(
      (i) =>
        (!g.turn.zuiHand && g.players[i].hand.length) ||
        (!g.turn.zuiEquip && g.players[i].equip.length),
    ),
  )
  add(
    '决堰',
    { k: 'tRemoveSlot', seat: s },
    !p.flags.poshi && !g.turn.jueyan && slots.some((a) => !disabled(g, s, a)),
  )
  add('雄乱', { k: 'tPickXiong', seat: s }, !p.flags.xiong)
  if (
    skill(g, s, '清侧') &&
    p.flags.rong?.length &&
    order(g, s).some((i) => hasFieldCard(g, i))
  )
    result.push(opt('skill:清侧', '清侧', { k: 'tQing', seat: s }))
  if (skill(g, s, '怀柔'))
    for (const card of p.hand.filter((id) => equips(g, id)))
      result.push(
        opt('recast:' + card, '怀柔 · 重铸 ' + label(g, card), {
          k: 'tRecast',
          seat: s,
          card,
        }),
      )
  return result
}
function on(g: Game, seat: number, name: string, to?: number) {
  emit(g, { type: 'skill', from: seat, to, label: name })
}

function awaken(g: Game, s: number, n: string) {
  on(g, s, n)
  return reduceMaxHp(g, s)
}
export function prepThunder(g: Game, seat: number) {
  const p = g.players[seat]
  if (
    skill(g, seat, '鸿举') &&
    !p.flags.hongju &&
    (p.flags.huishiReady==='鸿举'||p.flags.rong?.length >= 3 && g.players.some((x) => !x.alive))
  )
    push(g, { k: 'tAwakenRong', seat })
  if (
    skill(g, seat, '破势') &&
    !p.flags.poshi &&
    (p.flags.huishiReady==='破势'||p.hp === 1 || slots.every((x) => disabled(g, seat, x)))
  ) {
    p.flags.poshi = true
    if (!awaken(g, seat, '破势')) return
    draw(g, seat, Math.max(0, p.maxHp - p.hand.length))
  }
  if (skill(g, seat, '箜声') && offeredCards(g, seat).length)
    push(g, { k: 'tStore', seat })
}
export function extraEnd(g: Game, seat: number) {
  const p = g.players[seat]
  if (skill(g, seat, '镇骨')) push(g, { k: 'tZheng', seat })
  if (p.flags.kong?.length) push(g, { k: 'tUnstore', seat })
}
export function thunderDamage(
  g: Game,
  from: number | null,
  to: number,
  n: number,
) {
  if (from === g.active && g.phase === '出牌阶段')
    g.turn.dealtDuringPlay = (g.turn.dealtDuringPlay ?? 0) + n
  if (
    from != null &&
    from !== to &&
    skill(g, from, '征荣') &&
    g.players[to].alive &&
    g.players[to].hand.length > g.players[from].hand.length
  )
    push(g, { k: 'tRong', seat: from, to })
}
export function notifyReserve(g: Game, enter: boolean) {
  for (const seat of order(g, g.active).reverse())
    if (skill(g, seat, '良姻')) push(g, { k: 'tLiangyin', seat, enter })
}
export function beforeThunder(g: Game, t: Task): boolean {
  const s = t.seat ?? t.from,
    p = g.players[s]
  switch (t.k) {
    case 'cardCommit':
      if (!t.thunderReady && t.from === g.active && g.phase === '出牌阶段') {
        if (skill(g, s, '往烈')) {
          ask(
            g,
            s,
            '往烈 · 令此牌不能被响应？',
            [
              opt('pass', '正常使用', { ...t, thunderReady: true }),
              opt('invoke', '发动往烈', {
                ...t,
                thunderReady: true,
                wanglie: true,
              }),
            ],
            { skill: '往烈' },
          )
          return true
        }
      }
      break
    case 'drawPhase':
      if (p.alive && !g.turn.skipDraw && skill(g, s, '庸肆')) {
        g.phase = '摸牌阶段'
        on(g, s, '庸肆')
        draw(
          g,
          s,
          new Set(g.players.filter((x) => x.alive).map((x) => x.faction)).size +
            (p.flags.campOwner != null ? 1 : 0),
        )
        return true
      }
      break
    case 'discardPhase':
      if (
        p.alive &&
        !t.afterYongsi &&
        g.turn.enteredPlay &&
        skill(g, s, '庸肆')
      ) {
        if (!g.turn.dealtDuringPlay)
          draw(g, s, Math.max(0, p.hp - p.hand.length))
        if (g.turn.dealtDuringPlay > 1) g.turn.yongsiLimit = true
      }
      break
    case 'discardOne':
      if (skill(g, s, '伪帝') && p.hand.includes(t.card)) {
        const valid = others(g, s).filter(
          (i) => g.players[i].faction === '群' && !g.turn.weidi?.includes(i),
        )
        if (valid.length && !t.noWeidi) {
          const opts = valid.map((to) =>
            opt('target:' + to, g.players[to].name, {
              k: 'tWeidi',
              seat: s,
              to,
              card: t.card,
              batchRest: t.batchRest,
            }),
          )
          ask(
            g,
            s,
            '伪帝 · 将'+label(g,t.card)+'交给群势力角色？',
            [opt('pass', '正常弃置', { ...t, noWeidi: true }), ...opts],
            { skill: '伪帝', selectedCards:[t.card] },
          )
          return true
        }
      }
      break
    case 'nextTurn':
      if (!t.afterZheng) {
        const entries = order(g, s).filter((i) =>
          (g.players[i].flags.zhengPending ?? []).some(
            (e: { on: number }) => e.on === s,
          ),
        )
        if (entries.length) {
          push(
            g,
            ...entries.map((seat) => ({
              k: 'tBalancePending',
              seat,
              turnSeat: s,
            })),
            { ...t, afterZheng: true },
          )
          return true
        }
      }
      break
  }
  return false
}
export function committedThunder(
  g: Game,
  t: Task,
  playId: number,
  targets: number[],
) {
  if (t.from === g.active && g.phase === '出牌阶段')
    g.turn.cardsInPlay = (g.turn.cardsInPlay ?? 0) + 1
  if (t.wanglie) {
    ;(g.turn.unanswerable ??= []).push(playId)
    g.turn.wanglieStop = true
    on(g, t.from, '往烈')
  }
  if (ruleFor(t.name)?.type === '锦囊' && targets.length > 1)
    for (const s of [...targets].reverse()) {
      if (
        skill(g, s, '从谏') &&
        (g.players[s].hand.length || g.players[s].equip.length)
      )
        push(g, {
          k: 'tAdvise',
          seat: s,
          targets: targets.filter((i) => i !== s),
        })
    }
}
export function handleThunder(g: Game, t: Task): boolean {
  const s: number = t.seat,
    p = g.players[s],
    to: number = t.to
  switch (t.k) {
    case 'tZonePick':
      chooseSeats(
        g,
        s,
        '罪论',
        others(g, s).filter(
          (i) =>
            (!g.turn.zuiHand && g.players[i].hand.length) ||
            (!g.turn.zuiEquip && g.players[i].equip.length),
        ),
        { k: 'tZone', seat: s },
      )
      break
    case 'tZone':
      chooseZone(
        g,
        s,
        to,
        '罪论',
        { k: 'tTake', seat: s },
        (g.turn.zuiHand ? '' : 'h') + (g.turn.zuiEquip ? '' : 'e'),
      )
      break
    case 'tTake':
      g.turn[g.players[to].hand.includes(t.card) ? 'zuiHand' : 'zuiEquip'] =
        true
      handTo(g, t.card, s)
      draw(g, to, 1)
      on(g, s, '罪论', to)
      break
    case 'tRemoveSlot': {
      const opts = slots
        .filter((x) => !disabled(g, s, x))
        .map((x) =>
          opt('slot:' + x, '废除' + x, { k: 'tJue', seat: s, slot: x }),
        )
      ask(g, s, '决堰 · 选择装备栏', [...opts, opt('pass', '取消')], {
        skill: '决堰',
      })
      break
    }
    case 'tJue':
      closeSlot(g, s, t.slot)
      g.turn.jueyan = true
      on(g, s, '决堰')
      if (t.slot === '武器') g.turn.moreSlashes = (g.turn.moreSlashes ?? 0) + 3
      if (t.slot === '防具') {
        draw(g, s, 3)
        g.turn.extraHand = (g.turn.extraHand ?? 0) + 3
      }
      if (t.slot.includes('马')) g.turn.mountedFreedom = true
      if (t.slot === '宝物') (g.turn.granted ??= []).push('集智')
      break
    case 'tPickXiong':
      chooseSeats(g, s, '雄乱', others(g, s), { k: 'tXiong', seat: s })
      break
    case 'tXiong':
      p.flags.xiong = true
      p.flags.noJudge = true
      for (const slot of slots) closeSlot(g, s, slot)
      for (const id of [...p.judge]) discard(g, id)
      g.turn.xiongluanTo = to
      on(g, s, '雄乱', to)
      break
    case 'tRong':
      chooseZone(g, s, to, '征荣', { k: 'tSetRong', seat: s }, 'he', true)
      break
    case 'tSetRong':
      if (remove(g, t.card) === false) break
      ;(p.flags.rong ??= []).push(t.card)
      rememberLook(g,s,[t.card],'征荣')
      on(g, s, '征荣', to)
      notifyReserve(g, true)
      break
    case 'tAwakenRong':
      p.flags.hongju = true
      if (!awaken(g, s, '鸿举')) break
      if(p.flags.rong?.length)push(g, { k: 'tSwapRong', seat: s, used: [] })
      break
    case 'tSwapRong':
      if(t.batchPairs?.length){
        const [[out,card],...pairs]=t.batchPairs;
        if(p.flags.rong?.includes(out)&&p.hand.includes(card)&&!t.used.includes(out)&&!t.used.includes(card)){
          push(g,{k:'tSwapDo',seat:s,out,card,used:t.used,batchPairs:pairs});break
        }
      }
      chooseCards(
        g,
        s,
        '鸿举',
        (p.flags.rong as number[]).filter((id) => !t.used.includes(id)),
        { k: 'tSwapIn', seat: s, used: t.used },
      )
      break
    case 'tSwapIn':
      chooseCards(
        g,
        s,
        '鸿举',
        p.hand.filter((id) => !t.used.includes(id)),
        { k: 'tSwapDo', seat: s, out: t.card, used: t.used },
      )
      break
    case 'tSwapDo':
      remove(g, t.card)
      p.flags.rong.splice(p.flags.rong.indexOf(t.out), 1, t.card)
      addToHand(g,s,t.out)
      if(!t.batchPairs||t.batchPairs.length)push(g, { k: 'tSwapRong', seat: s, used: [...t.used, t.card, t.out],batchPairs:t.batchPairs })
      notifyReserve(g, false)
      notifyReserve(g, true)
      break
    case 'tQing':
      chooseCards(g, s, '清侧', p.flags.rong, { k: 'tQingWho', seat: s })
      break
    case 'tQingWho':
      chooseSeats(
        g,
        s,
        '清侧',
        order(g, s).filter((i) => hasFieldCard(g, i)),
        { k: 'tQingZone', seat: s, cost: t.card },
      )
      break
    case 'tQingZone':
      p.flags.rong.splice(p.flags.rong.indexOf(t.cost), 1)
      addToDiscard(g,undefined,t.cost)
      on(g, s, '清侧', to)
      chooseZone(g, s, to, '清侧', { k: 'tDiscard', seat: s }, 'ej')
      break
    case 'tDiscard':
      discard(g, t.card)
      break
    case 'tRecast':
      reveal(g,'discard','怀柔',[t.card],{seat:s,note:'重铸，摸一张牌'})
      discard(g, t.card)
      draw(g, s, 1)
      on(g, s, '怀柔')
      break
    case 'tZheng':
      chooseSeats(g, s, '镇骨', others(g, s), { k: 'tMarkBalance', seat: s })
      break
    case 'tMarkBalance':
      ;(p.flags.zhengPending ??= []).push({ on: s, to }, { on: to, to })
      on(g, s, '镇骨', to)
      break
    case 'tBalancePending': {
      const entries = p.flags.zhengPending as { on: number; to: number }[]
      const due = entries.filter((x) => x.on === t.turnSeat)
      p.flags.zhengPending = entries.filter((x) => x.on !== t.turnSeat)
      push(g, ...due.map((x) => ({ k: 'tBalance', seat: s, to: x.to })))
      break
    }
    case 'tBalance':
      adjustHand(g, to, p.hand.length, '镇骨')
      break
    case 'tStore':
      chooseCards(g, s, '箜声', offeredCards(g, s), {
        k: 'tStored',
        seat: s,
        first: true,
      })
      break
    case 'tStored':
      if (!offeredCards(g, s).includes(t.card) || remove(g, t.card) === false) break
      ;(p.flags.kong ??= []).push(t.card)
      if (t.first) on(g, s, '箜声')
      if (offeredCards(g, s).length)
        ask(
          g,
          s,
          '箜声 · 继续置牌或确定',
          [
            opt('done', '确定', { k: 'tReserveNotify' }),
            ...offeredCards(g, s).map((card) =>
              opt('card:' + card, label(g, card), {
                k: 'tStored',
                seat: s,
                card,
              }),
            ),
          ],
          { skill: '箜声', selectedCards: p.flags.kong },
        )
      else notifyReserve(g, true)
      break
    case 'tReserveNotify':
      notifyReserve(g, true)
      break
    case 'tUnstore': {
      const cards: number[] = p.flags.kong
      p.flags.kong = []
      let returned = false
      for (const id of cards) {
        if (!equips(g, id)) {
          addToHand(g,s,id)
          returned = true
        } else if (!disabled(g, s, cardMeta[g.cards[id].name].type)) {
          g.table.push(id)
          push(g, { k: 'cardEquip', from: s, card: id, name: g.cards[id].name, skill:'箜声' })
        } else addToDiscard(g,undefined,id)
      }
      if (returned) notifyReserve(g, false)
      break
    }
    case 'tLiangyin': {
      const targets = others(g, s).filter((i) =>
        t.enter
          ? g.players[i].hand.length > p.hand.length
          : g.players[i].hand.length < p.hand.length &&
            g.players[i].hand.length + g.players[i].equip.length > 0,
      )
      if (targets.length)
        chooseSeats(g, s, '良姻', targets, {
          k: 'tLiangDo',
          seat: s,
          enter: t.enter,
        })
      break
    }
    case 'tLiangDo':
      on(g, s, '良姻', to)
      if (t.enter) draw(g, to, 1)
      else
        chooseCards(
          g,
          to,
          '良姻',
          [...g.players[to].hand, ...g.players[to].equip],
          { k: 'tDiscard', seat: to },
          false,
        )
      break
    case 'tAdvise':
      chooseSeats(g, s, '从谏', t.targets, { k: 'tAdviseCard', seat: s })
      break
    case 'tAdviseCard':
      chooseCards(g, s, '从谏', [...p.hand, ...p.equip], {
        k: 'tAdviseGift',
        seat: s,
        to,
      })
      break
    case 'tAdviseGift':
      handTo(g, t.card, to)
      draw(g, s, equips(g, t.card) ? 2 : 1)
      on(g, s, '从谏', to)
      break
    case 'tWeidi':
      handTo(g, t.card, to)
      ;(g.turn.weidi ??= []).push(to)
      on(g, s, '伪帝', to)
      push(g, { k: 'discardLimit', seat: s, batchRest:t.batchRest })
      break
    default:
      return false
  }
  return true
}
