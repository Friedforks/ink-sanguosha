import type { CSSProperties } from 'react'
import { identityHero } from '../../game/catalog'
import { KingdomPair } from '../../app/game-ui/kingdom-table'
import { Icon, Portrait, type IconName } from '../../app/game-ui/visuals'
import type { SeatMark } from '../../app/game-ui/targeting-view'
import type { TableFrame as Frame } from '../../app/game-ui/table-motion'
import { ChainBand } from '../../app/game-ui/table-chains'
import { SeatStatusBadge } from '../../app/game-ui/player-statuses'
import type { Game, Player } from '../../app/game-ui/types'
import { SeatZoneButtons, type SeatZone } from '../../app/game-ui/seat-zones'
import { HpMagatama } from './HpMagatama'
import type { SeatDistance } from '../../app/game-ui/hooks/use-seat-distances'

type TableEvent = NonNullable<Game['events']>[number]
type Point = { x: number; y: number }
const seatNumerals = '一二三四五六七八'
export const markers: Record<TableEvent['type'], { icon: IconName; title: string }> = {
  skill: { icon: 'fan', title: '发动技能' },
  damage: { icon: 'swords', title: '受到伤害' },
  heal: { icon: 'heart', title: '回复体力' },
  draw: { icon: 'cards', title: '摸牌' },
  judge: { icon: 'scroll', title: '判定' },
  dying: { icon: 'heart', title: '濒死求救' },
  death: { icon: 'flag', title: '阵亡' },
  equip: { icon: 'swords', title: '装备' },
  card: { icon: 'cards', title: '出牌' },
  status: { icon: 'flag', title: '状态变化' },
}

const motifs = {
  stars: ['观星', '洛神', '鬼才', '天妒', '闭月'],
  blade: ['武圣', '无双', '裸衣', '刚烈', '咆哮', '激将', '龙胆', '离间'],
  charge: ['马术', '铁骑'],
  cards: [
    '仁德',
    '制衡',
    '突袭',
    '遗计',
    '反间',
    '奇袭',
    '奸雄',
    '反馈',
    '英姿',
    '集智',
    '枭姬',
    '连营',
  ],
  herbs: ['急救', '青囊', '救援', '结姻'],
  ward: ['空城', '克己', '护驾', '谦逊', '倾国'],
  thread: ['奇才', '流离', '国色'],
  blood: ['苦肉'],
}
type Motif = keyof typeof motifs
function motifFor(name: string): Motif {
  return (
    (Object.keys(motifs) as Motif[]).find((m) => motifs[m].includes(name)) ??
    'thread'
  )
}
const motifIcons: Record<Motif, IconName> = {
  stars: 'eye',
  blade: 'swords',
  charge: 'bolt',
  cards: 'cards',
  herbs: 'heart',
  ward: 'flag',
  thread: 'fan',
  blood: 'heart',
}

function eventFace(e: Frame) {
  if (e.type === 'damage') return (e.nature === 'fire' ? '火 ' : e.nature === 'thunder' ? '雷 ' : '') + '−' + (e.amount ?? 1)
  if (e.type === 'heal') return '+' + (e.amount ?? 1)
  if (e.type === 'draw') return '摸 ' + (e.amount ?? 1)
  if (e.type === 'dying') return '濒死'
  if (e.type === 'death') return '阵亡'
  return e.label
}
export function SeatCard({
  player,
  roleGuess,
  distance,
  previewRange,
  editRole,
  statusChange,
  point,
  ringIndex,
  me,
  turn,
  pending,
  selected,
  event,
  choose,
  mark,
  pickable,
  picking,
  preview,
  inspect,
  openZone,
}: {
  player: Player
  roleGuess?: string
  distance?: SeatDistance
  previewRange?: boolean
  editRole?: () => void
  statusChange?: string
  point: Point
  ringIndex: number
  me: boolean
  turn: boolean
  pending: boolean
  selected: boolean
  event: Frame | null
  choose: () => void
  mark?: SeatMark
  picking: boolean
  pickable: boolean
  preview: (show: boolean) => void
  inspect?: () => void
  openZone: (zone:SeatZone, id?:number) => void
}) {
  // The projected slots are the only source for a dual-general caption. An
  // identity printing or a previously visible name may belong to a hidden slot.
  const pair = player.kingdom
  const h = !pair && player.hero ? identityHero(player.hero, player.edition, player.heroId) : undefined
  const names = pair ? [pair.head ?? '暗将', pair.deputy ?? '暗将'] : [player.hero || '待选武将']
  const general = pair
    ? pair.head || pair.deputy ? names.join(' · ') : '双将暗置'
    : player.hero
  const performer =
    event?.type === 'skill' || event?.type === 'equip' || event?.type === 'card'
  const seat = performer
    ? (event?.from ?? event?.to)
    : (event?.to ?? event?.from)
  const effect = seat === player.seat ? event : null
  const guard = effect?.stage === 'response' || effect?.stage === 'counter'
  const accent = guard ? 'guard' : effect?.type === 'damage' || effect?.type === 'heal' ? effect.type : null
  const linked = player.alive && !!player.chained
  const motif = effect?.type === 'skill' ? motifFor(effect.label) : undefined
  const phase = !player.alive
    ? '阵亡'
    : pending
      ? '待响应'
      : turn
        ? '回合中'
        : ''
  return (
    <>
      <div className="seat-position" data-ring-index={ringIndex} style={{left:point.x+'%',top:point.y+'%'}}>
      <button
        type="button"
        className={[
          'round-seat',
          me ? 'personal' : '',
          turn ? 'turn' : '',
          pending ? 'awaiting' : '',
          selected ? 'chosen' : '',
          !player.alive ? 'fallen' : '',
          mark ? 'marked ink-' + mark.ink : '',
          pickable ? 'can-target' : '',
          player.flipped ? 'face-down' : '',
        ].join(' ')}
        data-seat={player.seat}
        data-distance={distance?.distance}
        data-range-preview={previewRange === undefined ? undefined : previewRange ? 'in' : 'out'}
        data-mark={mark?.ink}
        data-targetable={pickable ? 'true' : undefined}
        data-face={player.flipped?'down':'up'}
        data-chained={linked || undefined}
        title={
          pickable
            ? '选择' + (general || player.name) + '为目标'
            : general
              ? '查看' + general + '的状态、技能与牌区'
              : '查看' + player.name + '的牌区'
        }
        aria-label={
          '第' +
          seatNumerals[player.seat] +
          '席 ' +
          player.name +
          ' ' +
          (general ? general + (pickable ? '，选择为目标' : '，查看技能') : '待选武将') +
          (player.flipped?'，已翻面':'') + (linked ? '，铁索横置' : '') + (roleGuess ? '，私人标记：疑似' + roleGuess : '')
        }
        onPointerEnter={(ev) => {
          if (ev.pointerType !== 'touch' && pickable) preview(true)
        }}
        onPointerLeave={() => preview(false)}
        onFocus={() => {
          if (pickable) preview(true)
        }}
        onBlur={() => preview(false)}
        onClick={choose}
      >
        <span className="seat-frame">
          {player.faction && <span className="seat-faction" data-faction={player.faction}>{player.faction}</span>}
          <span className="seat-faces"><span className="seat-portrait">
            {pair?<KingdomPair pair={pair}/>:h ? (
              <Portrait index={h.portrait} style={{backgroundPosition:'center top'}} />
            ) : (
              <Icon name="fan" size={30} />
            )}
          </span><span className="seat-card-back" aria-hidden="true"><i>令</i><b>已翻面</b></span></span>
          <ChainBand linked={linked} event={effect} />
          <span className={'round-role' + (roleGuess ? ' private-role-badge' : '')} title={roleGuess ? '私人标记 · 疑似' + roleGuess : undefined}>
            {player.role || (roleGuess ? '疑·' + roleGuess : seatNumerals[player.seat] + '席')}
          </span>
          <span className="round-name" data-pair={pair ? '' : undefined}>
            {names.map((name,slot)=><span key={slot} style={{'--name-units':Array.from(name).length} as CSSProperties}>{name}</span>)}
          </span>
        </span>
        <span className="seat-strip">
          <HpMagatama hp={player.hp} maxHp={player.maxHp} />
          <span data-hand-anchor={player.seat} title={'手牌 ' + player.handCount + ' 张'}>
            <Icon name="cards" size={12} />
            {player.handCount}
          </span>
        </span>
        <span className="seat-owner"><span>{player.name}</span>
          {me && <span className="seat-self">我</span>}
          {distance && !me && distance.distance > 0 && <span className="seat-distance" title={'座次和装备距离 ' + distance.distance}>距 {distance.distance}</span>}
        </span>
        {(mark || phase) && (
          <span
            className={
              'seat-phase' + (mark ? ' target-phase ink-' + mark.ink : '')
            }
          >
            {mark?.label || phase}
          </span>
        )}
        {accent && effect && (
          <span key={'accent-' + effect.seq} aria-hidden="true"
            className={'motion-accent accent-' + accent + (effect.nature ? ' accent-' + effect.nature : '')}
            style={{ '--motion-duration': effect.duration + 'ms' } as CSSProperties} />
        )}
        {motif && (
          <span
            key={'art-' + effect!.seq}
            className={'skill-art motif-' + motif}
            aria-hidden="true"
          >
            <i />
            <i />
            <i />
          </span>
        )}
        {effect && (
          <span
            key={effect.seq}
            data-motion={effect.stage || effect.type}
            style={{ '--motion-duration': effect.duration + 'ms' } as CSSProperties}
            className={
              'seat-effect effect-' +
              effect.type +
              (effect.nature ? ' impact-' + effect.nature : '') +
              (motif ? ' skill-' + motif : '')
            }
            aria-hidden="true"
          >
            <Icon
              name={motif ? motifIcons[motif] : markers[effect.type].icon}
              size={14}
            />
            {eventFace(effect)}
          </span>
        )}
      </button>
      {editRole && <button type="button" className="seat-mark-trigger"
        aria-label={'标记' + player.name + '的' + (player.kingdom ? '势力' : '身份')}
        title="设置私人标记" onClick={editRole}>疑</button>}
      {inspect && <SeatStatusBadge player={player} inspect={inspect} />}
      {statusChange && <span key={statusChange} className="seat-status-change"
        data-status-change={player.seat} role="status">{statusChange}</span>}
      <SeatZoneButtons player={player} open={openZone}/>
      </div>
      {picking && inspect && (
        <button
          type="button"
          className="inspect-seat"
          data-ring-index={ringIndex}
          aria-label={
            general ? '查看' + general + '技能' : '查看' + player.name + '的席位详情'
          }
          title={'查看' + (general || player.name) + '的状态、技能和装备'}
          style={{ left: point.x + '%', top: point.y + '%' }}
          onClick={inspect}
        >
          <span>详</span>
        </button>
      )}
    </>
  )
}
