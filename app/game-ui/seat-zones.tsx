import { useId } from 'react'
import { InkSheet } from './ink-sheet'
import { cardMeta } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'
import CardArt from './card-art'
import { Icon } from './visuals'
import type { Player } from './types'

export type SeatZone = 'equip' | 'judge'
const zoneNames = { equip: '装备区', judge: '判定区', hand: '观战手牌' }
const signs: Record<string, string> = {
  黑桃: '♠',
  红桃: '♥',
  梅花: '♣',
  方块: '♦',
}
const rankNames: Record<number, string> = { 0: '—', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const shortNames: Record<string, string> = {
  诸葛连弩: '连弩',
  '大攻车·守御': '守御',
  '大攻车·进击': '进击',
  青龙偃月刀: '偃月',
  雌雄双股剑: '双股',
  青釭剑: '青釭',
  丈八蛇矛: '蛇矛',
  贯石斧: '贯石',
  方天画戟: '画戟',
  麒麟弓: '麒麟',
  寒冰剑: '寒冰',
  古锭刀: '古锭',
  朱雀羽扇: '羽扇',
  吴六剑: '吴六',
  三尖两刃刀: '三尖',
  八卦阵: '八卦',
  仁王盾: '仁王',
  藤甲: '藤甲',
  白银狮子: '银狮',
  乐不思蜀: '乐',
  兵粮寸断: '粮',
  闪电: '雷',
}

const gearSlots = [
  {type:'武器', short:'兵'}, {type:'防具', short:'甲'},
  {type:'+1马', short:'+马'}, {type:'-1马', short:'−马'},
] as const

export function SeatZoneButtons({ player, open }: {
  player: Player
  open: (zone: SeatZone, id?: number) => void
}) {
  const owner = player.hero || player.name
  const equip = player.equip
  return <>
    <div className="seat-gear" aria-label={owner + '的装备槽'}>
      {equip.length > 1 && <button className="gear-all" type="button"
        data-seat-zone="equip" data-owner-seat={player.seat} title="查看全部装备"
        onClick={() => open('equip')}>装</button>}
      {gearSlots.map(slot => {
        const card = equip.find(c => cardMeta[c.name]?.type === slot.type)
        if (!card) return <span key={slot.type} data-equipment-slot={slot.type}
          className="gear-empty" title={slot.type + '空槽'}>{slot.short}</span>
        const meta = cardMeta[card.name]
        const name = shortNames[card.name] || card.name.slice(0, 2)
        const rules = card.name + (meta.range ? ' · 攻击范围 ' + meta.range : '') + ' · ' + meta.description
        return <button key={slot.type} type="button" data-equipment-slot={slot.type} data-equipment-card={card.id}
          data-seat-zone={equip.length === 1 ? 'equip' : undefined} data-owner-seat={player.seat}
          aria-label={owner + '的' + slot.type + '，' + rules} title={rules}
          onClick={() => open('equip',card.id)}>
          <span className="gear-label">{name}{meta.range && '·' + meta.range}</span>
          <span className="gear-compact" aria-hidden="true">{name.slice(0,1)}{meta.range ?? ''}</span>
        </button>
      })}
    </div>
    {player.judge.length > 0 && <div className="seat-judgments">
      {player.judge.length > 1 && <button type="button" data-seat-zone="judge" data-owner-seat={player.seat}
        title={owner+'的全部判定牌'} onClick={() => open('judge')}>判</button>}
      {player.judge.map(c => <button key={c.id} type="button" data-judge-card={c.id}
        data-seat-zone={player.judge.length === 1 ? 'judge' : undefined} data-owner-seat={player.seat}
        title={c.name + ' · ' + (cardMeta[c.name]?.description ?? '判定牌')}
        aria-label={owner + '的判定牌，' + c.name} onClick={() => open('judge', c.id)}>
        {c.name === '兵粮寸断' ? '兵' : c.name === '闪电' ? '电' : c.name.slice(0,1)}
      </button>)}
    </div>}
  </>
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
  zone: SeatZone | 'hand'
  cardId?: number
  close: () => void
}) {
  const id = useId()
  const cards = (player[zone] ?? []).filter(
    (c) => cardId === undefined || c.id === cardId,
  )
  const owner =
    player.hero && player.hero !== player.name
      ? player.hero + '（' + player.name + '）'
      : player.hero || player.name
  const title =
    cardId !== undefined && cards[0] ? cards[0].name : zoneNames[zone]
  return (
    <InkSheet title={title} className="seat-zone-dialog" description={id+'-owner'} close={close}>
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
          data-initial-focus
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
                    {card.rank ? rankNames[card.rank] || card.rank : ''}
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
                      原牌「{card.printedName}」{zone === 'judge' ? '，在判定区当「' + card.name + '」结算。' : '。'}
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
    </InkSheet>
  )
}
