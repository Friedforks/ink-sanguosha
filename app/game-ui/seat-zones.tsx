import { useEffect, useId, useRef } from 'react'
import { cardMeta } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'
import CardArt from './card-art'
import { Icon } from './visuals'
import type { Player } from './types'

export type SeatZone = 'equip' | 'judge'
const zoneNames = { equip: '装备区', judge: '判定区' }
const signs: Record<string, string> = {
  黑桃: '♠',
  红桃: '♥',
  梅花: '♣',
  方块: '♦',
}
const rankNames: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const shortNames: Record<string, string> = {
  诸葛连弩: '连弩',
  青龙偃月刀: '偃月',
  雌雄双股剑: '双股',
  丈八蛇矛: '蛇矛',
  方天画戟: '画戟',
  贯石斧: '贯石',
  麒麟弓: '麒麟',
  乐不思蜀: '乐',
  兵粮寸断: '粮',
  闪电: '雷',
}

export function SeatZoneButtons({
  player,
  open,
}: {
  player: Player
  open: (zone: SeatZone) => void
}) {
  if (!player.equip.length && !player.judge.length) return null
  return (
    <div className="seat-zone-buttons">
      {(['equip', 'judge'] as const).map((zone) => {
        const cards = player[zone],
          names = cards.map((c) => c.name).join('、')
        if (!cards.length) return null
        return (
          <button
            type="button"
            key={zone}
            data-seat-zone={zone}
            data-owner-seat={player.seat}
            aria-label={
              (player.hero || player.name) +
              '的' +
              zoneNames[zone] +
              '，' +
              names
            }
            title={zoneNames[zone] + ' · ' + names}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })
              open(zone)
            }}
          >
            <span>{zone === 'judge' ? '判' : '装'}</span>
            <b>{shortNames[cards[0].name] || cards[0].name}</b>
            {cards.length > 1 && <i>+{cards.length - 1}</i>}
          </button>
        )
      })}
    </div>
  )
}

export function TableCards({
  players,
  open,
}: {
  players: Player[]
  open: (seat: number, zone: SeatZone, id: number) => void
}) {
  const rows = players.filter((p) => p.equip.length || p.judge.length)
  if (!rows.length) return null
  return (
    <section className="table-card-shelf" aria-label="各席装备与判定">
      <h3>桌面装备与判定</h3>
      {rows.map((player) => (
        <div
          className="table-card-row"
          key={player.seat}
          data-card-row={player.seat}
        >
          <b>
            {player.seat + 1}号 <span>{player.hero || player.name}</span>
          </b>
          <div>
            {(['equip', 'judge'] as const).flatMap((zone) =>
              player[zone].map((c) => (
                <button
                  type="button"
                  key={c.id}
                  data-table-card={c.id}
                  data-zone={zone}
                  aria-label={
                    player.seat +
                    1 +
                    '号' +
                    (player.hero || player.name) +
                    '，' +
                    zoneNames[zone] +
                    '，' +
                    c.name
                  }
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true })
                    open(player.seat, zone, c.id)
                  }}
                >
                  <CardArt
                    name={c.printedName ?? c.name}
                    sizes="34px"
                    className="table-card-thumb"
                  />
                  <span className="table-card-caption">
                    <b>{c.name}</b>
                    <small>
                      {zone === 'equip' ? '装' : '判'} · {signs[c.suit]}
                      {rankNames[c.rank] || c.rank}
                    </small>
                  </span>
                </button>
              )),
            )}
          </div>
        </div>
      ))}
    </section>
  )
}

export function ZoneSheet({
  player,
  zone,
  cardId,
  close,
}: {
  player: Player
  zone: SeatZone
  cardId?: number
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId()
  const cards = player[zone].filter(
    (c) => cardId === undefined || c.id === cardId,
  )
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true })
    }
  }, [])

  const owner =
    player.hero && player.hero !== player.name
      ? player.hero + '（' + player.name + '）'
      : player.hero || player.name
  const title =
    cardId !== undefined && cards[0] ? cards[0].name : zoneNames[zone]
  return (
    <dialog
      ref={ref}
      className="seat-zone-dialog"
      aria-labelledby={id}
      aria-describedby={id + '-owner'}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const box = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < box.left ||
          event.clientX >= box.right ||
          event.clientY < box.top ||
          event.clientY >= box.bottom
        )
          close()
      }}
    >
      <header className="zone-sheet-heading">
        <div>
          <div className="zone-sheet-owner" id={id + '-owner'}>
            {player.seat + 1}号席 · {owner}
            {cardId !== undefined ? ' · ' + zoneNames[zone] : ''}
          </div>
          <h2 id={id}>{title}</h2>
        </div>
        <button
          type="button"
          className="zone-sheet-close"
          autoFocus
          aria-label="关闭"
          title="关闭"
          onClick={close}
        >
          <Icon name="close" size={20} />
        </button>
      </header>
      <div
        className="zone-sheet-scroll"
        tabIndex={0}
        role="region"
        aria-label={zoneNames[zone] + '牌面与效果'}
      >
        {cards.length ? (
          cards.map((card) => {
            const info = cardMeta[card.name] || militaryRules[card.name]
            const suitRed = card.suit === '红桃' || card.suit === '方块'
            return (
              <article
                key={card.id}
                className="seat-zone-card"
                data-zone-card={card.id}
              >
                <CardArt
                  name={card.printedName ?? card.name}
                  sizes="(max-width: 440px) 74px, 126px"
                  className="seat-zone-art"
                />
                <div className="zone-card-heading">
                  <small className={suitRed ? 'red' : ''}>
                    {signs[card.suit]} {card.suit}{' '}
                    {rankNames[card.rank] || card.rank}
                  </small>
                  <h3>
                    {cardId === undefined
                      ? card.name
                      : info?.type || zoneNames[zone]}
                  </h3>
                  {(cardId === undefined || info?.range) && (
                    <span>
                      {cardId === undefined ? info?.type : ''}
                      {info?.range
                        ? (cardId === undefined ? ' · ' : '') +
                          '攻击范围 ' +
                          info.range
                        : ''}
                    </span>
                  )}
                </div>
                <div className="zone-card-rules">
                  {card.printedName && (
                    <p className="zone-card-converted">
                      原牌「{card.printedName}」，在判定区当「{card.name}
                      」结算。
                    </p>
                  )}
                  {info?.description && <p>{info.description}</p>}
                </div>
              </article>
            )
          })
        ) : (
          <p className="zone-sheet-empty">
            {cardId === undefined
              ? '这个牌区当前没有牌。'
              : '这张牌已离开这个牌区。'}
          </p>
        )}
      </div>
    </dialog>
  )
}
