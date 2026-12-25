import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { PublicReveal } from '../../game/reveals'
import { revealStepName } from '../../game/reveal-steps'
import { identityHero } from '../../game/catalog'
import type { Player } from './types'
import { Icon, Portrait } from './visuals'
import CardArt from './card-art'
import './reveal-tray.css'

const signs = { 黑桃: '♠', 红桃: '♥', 梅花: '♣', 方块: '♦', 无花色:'衍生' }
const ranks: Record<number, string> = { 0:'', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
function seatName(players: Player[], i: number | undefined) {
  const p = i === undefined ? null : players[i]
  return p ? p.hero || p.name : ''
}

export function RevealTray({
  rows: allRows,
  players,
  surface = 'archive',
  releasedSeq = allRows.at(-1)?.seq ?? 0,
  jump = 0,
  catchUp,
}: {
  rows: PublicReveal[]
  players: Player[]
  surface?: 'archive' | 'center'
  releasedSeq?: number
  jump?: number
  catchUp?: () => void
}) {
  const center = surface === 'center'
  // Ordinary plays and responses already have a dedicated, sequenced pile at the centre.
  const rows = center ? allRows.filter(r => r.step !== 'use' && r.step !== 'respond') : allRows
  const latest = allRows.at(-1)?.seq ?? 0
  const [expired, setExpired] = useState(() => center && rows.at(-1)?.seq !== latest ? latest : 0)
  // Joining midgame starts at the latest public display. Subsequent polls queue all new rows.
  const [seq, setSeq] = useState<number | null>(() => rows.at(-1)?.seq ?? null)
  const [paused, setPaused] = useState(false)
  const retained = rows.findIndex((r) => r.seq === seq)
  const index =
    retained >= 0
      ? retained
      : seq === null && (center || rows[0]?.seq === 1)
        ? 0
        : Math.max(0, rows.length - 1)
  const row = rows[index]
  const initialSeq = useRef(row?.seq ?? 0)
  if (row && row.seq !== seq) setSeq(row.seq)
  const nextSeq = rows[index + 1]?.seq
  const [lastJump, setLastJump] = useState(jump)
  const newest = rows.at(-1)?.seq ?? null
  if (lastJump !== jump) {
    setLastJump(jump)
    setPaused(false)
    setSeq(newest)
    if (center && newest !== latest) setExpired(latest)
  }
  const dwell =
    row && (row.step === 'use' || row.step === 'respond')
      ? 1650
      : Math.min(4500, 2400 + (row?.cards.length ?? 0) * 180)
  const visibleSeq = row && row.seq <= releasedSeq ? row.seq : null
  const started = useRef(0)
  useEffect(() => {
    started.current = performance.now()
  }, [visibleSeq])
  useEffect(() => {
    if (paused || nextSeq === undefined || nextSeq > releasedSeq) return
    const timer = window.setTimeout(
      () => setSeq(nextSeq),
      Math.max(0, dwell - (performance.now() - started.current)),
    )
    return () => window.clearTimeout(timer)
  }, [paused, nextSeq, releasedSeq, row?.seq, dwell])
  useEffect(() => {
    if (!center || paused || visibleSeq === null || visibleSeq <= expired) return
    const timer = window.setTimeout(() => setExpired(visibleSeq), dwell)
    return () => window.clearTimeout(timer)
  }, [center, paused, visibleSeq, expired, dwell])
  if (!row || (!paused && row.seq > releasedSeq) || (center && row.seq <= expired)) return null
  const harvest = row.title === '五谷丰登' && ['show','pick','discard'].includes(row.step)
  const pool = harvest
    ? rows.find((r) => r.seq === row.group)?.cards
    : undefined
  const cards = pool?.length ? pool : row.cards
  const picks = new Map<number, string>()
  if (pool) {
    for (
      let i = rows.findIndex((r) => r.seq === row.group);
      i >= 0 && i <= index;
      i++
    ) {
      const change = rows[i]
      if (change.group !== row.group || change.step === 'show') continue
      for (const c of change.cards)
        picks.set(
          c.id,
          change.step === 'discard'
            ? '已弃置'
            : seatName(players, change.seat) + '取得',
        )
    }
  }
  const actor = row.seat === undefined ? undefined : players[row.seat]
  const hero = row.hero && identityHero(
    row.hero, actor?.edition, actor?.hero === row.hero ? actor.heroId : undefined,
  )
  const move = (n: number) => {
    setPaused(true)
    setSeq(rows[n].seq)
  }
  return (
    <section
      className="reveal-tray"
      data-reveal-seq={row.seq}
      data-public-order={row.publicOrder}
      data-reveal-step={row.step}
      data-fresh={!paused && row.seq > initialSeq.current ? '':undefined}
      data-reveal-surface={surface}
      aria-label={center ? '桌面亮牌' : '公共亮牌'}
    >
      <div className="reveal-top">
        <div className="reveal-heading" aria-live="polite" aria-atomic="true">
          <span className="reveal-stamp">{revealStepName[row.step]}</span>
          <strong>{row.title}</strong>
          {row.seat !== undefined && (
            <span className="reveal-seat">{seatName(players, row.seat)}</span>
          )}
        </div>
        {center ? <button className="reveal-hold" type="button" aria-pressed={paused}
          title={paused ? '继续桌面亮牌' : '暂停桌面亮牌'}
          aria-label={paused ? '继续桌面亮牌' : '暂停桌面亮牌'} onClick={() => setPaused(!paused)}>
          {paused ? <Icon name="play" size={12}/> : <span aria-hidden="true">Ⅱ</span>}
        </button> : <nav aria-label="亮牌记录">
          <button
            aria-label="上一条亮牌"
            title="上一条亮牌"
            disabled={index === 0}
            onClick={() => move(index - 1)}
          >
            ‹
          </button>
          <span>
            {index + 1} / {rows.length}
          </span>
          <button
            aria-label="下一条亮牌"
            title="下一条亮牌"
            disabled={nextSeq === undefined}
            onClick={() => move(index + 1)}
          >
            ›
          </button>
          <button
            aria-label={paused ? '继续自动展示' : '暂停自动展示'}
            aria-pressed={paused}
            onClick={() => setPaused(!paused)}
          >
            {paused ? '继续' : '暂停'}
          </button>
          {index + 1 < rows.length && (
            <button
              onClick={() => {
                setPaused(false)
                setSeq(rows[rows.length - 1].seq)
                catchUp?.()
              }}
            >
              最新
            </button>
          )}
        </nav>}
      </div>
      <div
        className="reveal-scroll"
        key={harvest ? row.group : row.seq}
        tabIndex={cards.length > 3 ? 0 : undefined}
        aria-label="公开的牌面"
      >
        {cards.map((c, i) => {
          const caption = picks.get(c.id) ?? row.captions?.[i]
          const active =
            pool &&
            row.step !== 'show' &&
            row.cards.some((card) => card.id === c.id)
          return (
            <div
              className={'reveal-tile' + (active ? ' just-picked' : '')}
              key={c.id}
              data-reveal-card={c.id}
              data-claimed={picks.has(c.id) ? '' : undefined}
              style={{ '--deal-delay': Math.min(i, 5) * 26 + 'ms' } as CSSProperties}
              aria-label={[c.suit, ranks[c.rank] ?? c.rank, c.name, caption]
                .filter(Boolean)
                .join(' ')}
            >
              <CardArt name={c.name} className="reveal-art" sizes="105px" />
              <small
                className={['红桃', '方块'].includes(c.suit) ? 'is-red' : ''}
              >
                {signs[c.suit]} {ranks[c.rank] ?? c.rank}
              </small>
              <b>{c.name}</b>
              {caption && <span className="reveal-caption">{caption}</span>}
            </div>
          )
        })}
        {hero && (
          <div className="reveal-tile reveal-general">
            <Portrait index={hero.portrait} />
            <b>{hero.name}</b>
          </div>
        )}
        {!cards.length && (row.step === 'use' || row.step === 'respond') && (
          <div className="reveal-tile">
            <CardArt name={row.title} className="reveal-art" />
            <small>视为</small>
            <b>{row.title}</b>
          </div>
        )}
      </div>
      {row.note && <p className="reveal-note">{row.note}</p>}
    </section>
  )
}

export function HarvestChoice({
  rows,
  id,
  label,
}: {
  rows: PublicReveal[]
  id: string
  label: string
}) {
  const cardId = Number(id.slice(5))
  const card = rows
    .findLast((r) => r.title === '五谷丰登' && r.step === 'show')
    ?.cards.find((c) => c.id === cardId)
  if (!card) return <span>{label}</span>
  return (
    <span className="reveal-tile harvest-choice">
      <CardArt name={card.name} className="reveal-art" sizes="105px" />
      <small className={['红桃', '方块'].includes(card.suit) ? 'is-red' : ''}>
        {signs[card.suit]} {ranks[card.rank] ?? card.rank}
      </small>
      <b>{card.name}</b>
    </span>
  )
}
