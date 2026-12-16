import { useRef, useState } from 'react'
import type { MultiCards } from '../../game/multi-cards'
import type { Action, Decision } from './types'
import './multi-card-picker.css'

type Candidate = MultiCards['cards'][number]
const suit = (card: Candidate) => card.effectiveSuit ?? card.suit
function fits(meta: MultiCards, cards: Candidate[]) {
  if (cards.length > meta.max) return false
  if (meta.rankLimit !== undefined) {
    const left = meta.rankLimit - cards.reduce((n, c) => n + c.rank, 0)
    if (left < 0) return false
    if (meta.exactRank) {
      let sums = 1
      for (const c of meta.cards) if (!cards.includes(c)) sums |= sums << c.rank
      if (!(sums & (1 << left))) return false
    }
  }
  const suits = new Set(cards.map(suit))
  if (meta.suitRule === 'sameColor' && new Set(cards.map(c => c.group)).size > 1) return false
  if (meta.suitRule === 'same' && suits.size > 1) return false
  if (meta.suitRule === 'different' && suits.size !== cards.length) return false
  if (meta.equalGroups) {
    const counts = meta.equalGroups.map(
      (group) => cards.filter((c) => c.group === group).length,
    )
    if (counts.some((n) => n > Math.floor(meta.max / 2))) return false
  }
  return true
}
function complete(meta: MultiCards, cards: Candidate[]) {
  if (cards.length < meta.min || !fits(meta, cards)) return false
  if (meta.exactRank && cards.reduce((n, c) => n + c.rank, 0) !== meta.rankLimit) return false
  if (!meta.equalGroups) return true
  const [a, b] = meta.equalGroups
  return (
    cards.filter((c) => c.group === a).length ===
    cards.filter((c) => c.group === b).length
  )
}

export type CardBatch = {
  meta: MultiCards
  selected: Candidate[]
  fixed: boolean
  locked: boolean
  sending: boolean
  expired: boolean
  ready: boolean
  allows: (id: number) => boolean
  contains: (id: number) => boolean
  toggle: (id: number) => void
  clear: () => void
  finish: () => void
  cancel?: () => void
}

/** Selection lives only in this browser and only for this room, perspective and decision. */
export function useCardBatch(
  scope: string,
  decision: Decision | null,
  busy: boolean,
  expired: boolean,
  run: Action,
): CardBatch | null {
  const meta = decision?.multiCards
  const key = meta
    ? scope +
      '/' +
      decision.id +
      '/' +
      decision.seat +
      (expired ? '/expired' : '')
    : null
  const [current, setCurrent] = useState<{ key: string | null; ids: number[] }>(
    { key, ids: [] },
  )
  const [pending, setPending] = useState<string | null>(null)
  const inFlight = useRef<string | null>(null)
  if (current.key !== key) setCurrent({ key, ids: [] })
  if (!meta || !decision || !key) return null
  const available = new Map(meta.cards.map((c) => [c.id, c]))
  const selected = (current.key === key ? current.ids : []).flatMap((id) => {
    const c = available.get(id)
    return c ? [c] : []
  })
  const fixed = meta.min === meta.max,
    locked = busy || expired || pending === key
  const ready = complete(meta, selected)
  const isSelected = (id: number) => selected.some((c) => c.id === id)
  const allows = (id: number) => {
    const c = available.get(id)
    return !!c && (isSelected(id) || fits(meta, [...selected, c]))
  }
  async function commit(cards: Candidate[]) {
    if (
      !decision ||
      !meta ||
      !key ||
      locked ||
      inFlight.current === key ||
      !complete(meta, cards)
    )
      return
    inFlight.current = key
    setPending(key)
    const ids = cards.map((c) => c.id)
    const previous = selected.map((c) => c.id)
    setCurrent({ key, ids })
    try {
      const sent = await run('act', {
        decisionId: decision.id,
        optionId: 'cards-batch',
        cardIds: JSON.stringify(ids),
      })
      if (!sent && fixed)
        setCurrent((old) => (old.key === key ? { key, ids: previous } : old))
    } finally {
      if (inFlight.current === key) inFlight.current = null
      setPending((old) => (old === key ? null : old))
    }
  }
  function toggle(id: number) {
    if (locked || inFlight.current === key || !allows(id)) return
    if (isSelected(id)) {
      setCurrent({
        key,
        ids: selected.filter((c) => c.id !== id).map((c) => c.id),
      })
      return
    }
    const next = [...selected, available.get(id)!]
    if (fixed && complete(meta!, next)) {
      // On a network error the player can retry the last card without reconstructing prior picks.
      void commit(next)
    } else setCurrent({ key, ids: next.map((c) => c.id) })
  }
  return {
    meta,
    selected,
    fixed,
    locked,
    sending: pending === key,
    expired,
    ready,
    allows,
    contains: (id) => available.has(id),
    toggle,
    clear: () => {
      if (!locked) setCurrent({ key, ids: [] })
    },
    finish: () => {
      void commit(selected)
    },
    ...(meta.cancelId
      ? {
          cancel: () => {
            if (!locked)
              void run('act', {
                decisionId: decision.id,
                optionId: meta.cancelId,
              })
          },
        }
      : {}),
  }
}

export function BatchProgress({ batch, hint }: { batch: CardBatch; hint?:string }) {
  const { meta, selected, locked, ready, fixed } = batch
  const count = selected.length
  const groupCounts = meta.equalGroups?.map((group) => ({
    group,
    n: selected.filter((c) => c.group === group).length,
  }))
  const subject = meta.label
  const selectedRank = selected.reduce((n, card) => n + card.rank, 0)
  const keepPrevious = meta.min === 0 && count === 0
  const completeTip = batch.expired
    ? '本次选择已超时'
    : batch.sending
      ? '正在提交…'
      : fixed
        ? meta.max === 1
          ? '点牌即' + subject
          : '再选 ' + (meta.max - count) + ' 张，选满即' + subject
        : count < meta.min
          ? '还需 ' + (meta.min - count) + ' 张'
          : keepPrevious
            ? '可沿用此前选择，也可继续选牌'
            : ready
              ? '可以' + subject
              : meta.exactRank ? '点数之和须为 ' + meta.rankLimit : '两区数量须相等'
  return (
    <div className="batch-progress" data-card-batch>
      <div role="status" aria-live="polite">
        <strong>
          {subject}
          <span>
            {meta.rankLimit === undefined
              ? '已选 ' + count + ' / ' + meta.max
              : '共 ' + selectedRank + ' / ' + meta.rankLimit + ' 点'}
          </span>
        </strong>
        <p>
          {!fixed && meta.min + '–' + meta.max + ' 张 · '}
          {completeTip}
          {meta.suitRule === 'sameColor'
            ? ' · 同颜色'
            : meta.suitRule === 'same'
            ? ' · 同花色'
            : meta.suitRule === 'different'
              ? ' · 不同花色'
              : ''}
        </p>
        {hint && <p>{hint}</p>}
        {groupCounts && (
          <p>
            {groupCounts.map((g) => g.group + ' ' + g.n + ' 张').join(' ／ ')}
          </p>
        )}
      </div>
      <div className="batch-actions">
        {count > 0 && (
          <button type="button" onClick={batch.clear} disabled={locked}>
            清空选择
          </button>
        )}
        {batch.cancel && (
          <button type="button" disabled={locked} onClick={batch.cancel}>
            {meta.cancelId==='fire' ? '承受 2 点火焰伤害' : meta.label.startsWith('称象') ? '全部放弃' : meta.label.startsWith('屯储') ? '不储粮' : '取消操作'}
          </button>
        )}
        {!fixed && (
          <button
            type="button"
            className="batch-submit"
            data-batch-submit
            disabled={!ready || locked}
            onClick={batch.finish}
          >
            {keepPrevious ? '完成此前选择' : subject + ' ' + count + ' 张'}
          </button>
        )}
      </div>
    </div>
  )
}
