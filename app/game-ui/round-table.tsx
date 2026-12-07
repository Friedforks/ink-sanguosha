import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { heroes } from '../../game/catalog'
import { KingdomPair } from './kingdom-table'
import { Icon, Portrait, type IconName } from './visuals'
import CardArt from './card-art'
import {RevealTray} from './reveal-tray'
import {
  resolutionView,
  seatMark,
  ResolutionHeader,
  ResolutionProgress,
  TargetArrows,
  type SeatMark,
} from './targeting-view'
import { advanceHistory, snapshotHistory } from './target-history'
import { canMarkRole, useRoleMarks } from './role-notes'
import { elementalImpact } from './elemental-impact'
import type { PublicResolution } from '../../game/types'
import type { Action, Game, Player, Room } from './types'
import { EmoteFlight, EmoteTools, useSeatEmote } from './table-emotes'
import { SeatZoneButtons, TableCards, ZoneSheet, type SeatZone } from './seat-zones'
import './round-table.css'
import './seat-extras.css'

type TableEvent = NonNullable<Game['events']>[number]
type Frame = TableEvent & {
  targets?: number[]
  resolutionAtEvent?: PublicResolution
  parentAtEvent?: PublicResolution
}
type Point = { x: number; y: number }
const middle: Point = { x: 50, y: 50 }
const seatNumerals = '一二三四五六七八'
const markers: Record<TableEvent['type'], { icon: IconName; title: string }> = {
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

export function useDecisionSeconds(room: Room) {
  const now = room.serverNow,
    deadline = room.decisionDeadline
  const [seconds, setSeconds] = useState<number | null>(null)
  useEffect(() => {
    if (
      !deadline ||
      !Number.isFinite(now) ||
      room.paused ||
      room.phase !== 'playing'
    ) {
      setSeconds(null)
      return
    }
    const at = performance.now()
    const update = () =>
      setSeconds(
        Math.max(
          0,
          Math.ceil((deadline - now - (performance.now() - at)) / 1000),
        ),
      )
    update()
    const interval = setInterval(update, 200)
    return () => clearInterval(interval)
  }, [now, deadline, room.paused, room.phase])
  return seconds
}
export function Timer({ seconds }: { seconds: number | null }) {
  if (seconds === null) return null
  const label = seconds > 0 ? seconds + ' 秒' : '等待结算'
  return (
    <span
      className={'table-timer' + (seconds <= 5 ? ' urgent' : '')}
      aria-label={'剩余' + label}
    >
      <Icon name="time" size={14} />
      {label}
    </span>
  )
}
function useTableEffects(game: Game, viewKey: string, priorityChoice: boolean) {
  const [frame, setFrame] = useState<Frame | null>(null)
  const feed = useRef<{
    seq: number | null
    lastArrival: number
    waiting: Frame[]
    timer: ReturnType<typeof setTimeout> | null
    view: string
    skip: boolean
    history: Map<number, PublicResolution>
  }>({
    seq: null,
    lastArrival: 0,
    waiting: [],
    timer: null,
    view: viewKey,
    skip: false,
    history: new Map(),
  })
  useEffect(() => {
    const state = feed.current
    function cancel() {
      state.waiting = []
      if (state.timer !== null) clearTimeout(state.timer)
      state.timer = null
      setFrame(null)
    }
    function visibility() {
      state.skip = true
      cancel()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      state.waiting = []
      if (state.timer !== null) clearTimeout(state.timer)
      state.timer = null
    }
  }, [])
  useEffect(() => {
    const state = feed.current,
      events = game.events || []
    const head = events.at(-1)?.seq ?? 0
    const time = performance.now()
    const stale =
      time - state.lastArrival > 6000 ||
      state.view !== viewKey ||
      state.skip ||
      document.hidden
    state.lastArrival = time
    state.view = viewKey
    state.skip = document.hidden
    if (priorityChoice)
      state.waiting = state.waiting.filter(
        (frame) => !!elementalImpact(frame) || !frame.stage && !frame.resolutionAtEvent,
      )
    const prev = state.seq
    if (prev === null || stale || (events[0]?.seq ?? 0) > prev + 1) {
      state.seq = head
      state.history = snapshotHistory(game)
      state.waiting = []
      if (state.timer !== null) clearTimeout(state.timer)
      state.timer = null
      setFrame(null)
      return
    }
    if (head <= prev) return
    state.seq = head
    const fresh = events.filter((e) => e.seq > prev)
    const lastCard = fresh.findLast((e) => e.type === 'card')
    for (const e of fresh) {
      const play = game.lastPlay
      const usePlay =
        !e.stage &&
        e === lastCard &&
        e.to === undefined &&
        play &&
        play.from === e.from &&
        (e.label === play.name || e.label.includes(play.name))
      const at =
        advanceHistory(state.history, e) ??
        (e.playId !== undefined
          ? state.history.get(e.playId)
          : [...state.history.values()].at(-1))
      const parent =
        at?.parentId == null ? undefined : state.history.get(at.parentId)
      if (!priorityChoice || !e.stage)
        state.waiting.push({
          ...e,
          ...(usePlay ? { targets: play.targets } : {}),
          resolutionAtEvent: priorityChoice ? undefined : at,
          parentAtEvent: parent,
        })
    }
    state.history = snapshotHistory(game)
    // Shorten a burst of repeated movement while preserving every skill and life-state change.
    if (state.waiting.length > 12) {
      const recentMovement = state.waiting
        .filter((e) => !e.stage && (e.type === 'draw' || e.type === 'card'))
        .slice(-3)
      state.waiting = state.waiting.filter(
        (e) =>
          !!e.stage ||
          (e.type !== 'draw' && e.type !== 'card') ||
          recentMovement.includes(e),
      )
    }
    function playNext() {
      const next = state.waiting.shift()
      if (!next) {
        state.timer = null
        setFrame(null)
        return
      }
      setFrame(next)
      state.timer = setTimeout(
        playNext,
        elementalImpact(next) ? 760 : state.waiting.length > 8 ? 215 : state.waiting.length > 3 ? 360 : 650,
      )
    }
    if (state.timer === null) playNext()
  }, [game.events, game.lastPlay, viewKey, priorityChoice])
  return frame
}
function seatPoint(index: number, anchor: number, count: number): Point {
  const angle = (((index - anchor + count) % count) * Math.PI * 2) / count
  return { x: 50 - Math.sin(angle) * 37.5, y: 50 + Math.cos(angle) * 34 }
}
function eventFace(e: Frame) {
  if (e.type === 'damage') return (e.nature === 'fire' ? '火 ' : e.nature === 'thunder' ? '雷 ' : '') + '−' + (e.amount ?? 1)
  if (e.type === 'heal') return '+' + (e.amount ?? 1)
  if (e.type === 'draw') return '摸 ' + (e.amount ?? 1)
  if (e.type === 'dying') return '濒死'
  if (e.type === 'death') return '阵亡'
  return e.label
}
function EventFlights({ event, points }: { event: Frame; points: Point[] }) {
  const to = event.to === undefined ? undefined : points[event.to]
  const from = event.from === undefined ? undefined : points[event.from]
  let origin = from || middle,
    destinations: Point[] = [],
    text = eventFace(event)
  switch (event.type) {
    case 'skill': {
      const motif = motifFor(event.label)
      if (!from || !to || event.from === event.to) break
      if (motif === 'cards') {
        const take = event.label === '突袭' || event.label === '反馈'
        origin = take ? to : from
        destinations = [take ? from : to]
        text = '牌'
      } else if (motif === 'charge' || motif === 'blade') {
        destinations = [to]
        text = motif === 'charge' ? '骑' : '斩'
      } else if (motif === 'herbs') {
        destinations = [to]
        text = '✚'
      }
      break
    }
    case 'draw':
      origin = { x: 46, y: 51 }
      destinations = [to || from || middle]
      text = '牌'
      break
    case 'equip':
      origin = middle
      destinations = [from || to || middle]
      break
    case 'judge':
      origin = middle
      destinations = [to || from || middle]
      break
    case 'card':
      destinations =
        event.stage === 'start' && (event.targets?.length ?? 0) > 1
          ? [middle]
          : event.targets?.length
            ? event.targets.map((i) => points[i]).filter(Boolean)
            : [to || middle]
      break
    case 'damage':
      if (event.nature) break // The measured elemental arrow reaches the edge of the struck seat.
      if (from && to && event.from !== event.to) {
        destinations = [to]
        text = '击'
      }
      break
    default:
      break
  }
  return (
    <>
      {destinations.map((end, i) => (
        <span
          key={event.seq + '-' + i}
          className={
            'fx-flight fx-' +
            event.type +
            (event.type === 'skill' ? ' fx-motif-' + motifFor(event.label) : '')
          }
          aria-hidden="true"
          style={
            {
              left: origin.x + '%',
              top: origin.y + '%',
              '--dx': end.x - origin.x + 'cqw',
              '--dy': end.y - origin.y + 'cqh',
              '--i': i,
            } as CSSProperties
          }
        >
          {text}
        </span>
      ))}
    </>
  )
}
function PlayerSeat({
  player,
  roleGuess,
  point,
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
  point: Point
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
  openZone: (zone:SeatZone) => void
}) {
  const h = heroes.find((hero) => hero.name === player.hero)
  const performer =
    event?.type === 'skill' || event?.type === 'equip' || event?.type === 'card'
  const seat = performer
    ? (event?.from ?? event?.to)
    : (event?.to ?? event?.from)
  const effect = seat === player.seat ? event : null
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
      <div className="seat-position" style={{left:point.x+'%',top:point.y+'%'}}>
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
        data-mark={mark?.ink}
        data-targetable={pickable ? 'true' : undefined}
        data-face={player.flipped?'down':'up'}
        title={
          pickable
            ? '选择' + (player.hero || player.name) + '为目标'
            : h
              ? '查看' + h.name + '的状态、技能与牌区'
              : '查看' + player.name + '的牌区'
        }
        aria-label={
          '第' +
          seatNumerals[player.seat] +
          '席 ' +
          player.name +
          ' ' +
          (h ? h.name + (pickable ? '，选择为目标' : '，查看技能') : '待选武将') +
          (player.flipped?'，已翻面':'') + (roleGuess ? '，私人标记：疑似' + roleGuess : '')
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
          <span className="seat-faces"><span className="seat-portrait">
            {player.kingdom?<KingdomPair pair={player.kingdom}/>:h ? (
              <Portrait index={h.portrait} />
            ) : (
              <Icon name="fan" size={30} />
            )}
          </span><span className="seat-card-back" aria-hidden="true"><i>令</i><b>已翻面</b></span></span>
          <span className={'round-role' + (roleGuess ? ' private-role-badge' : '')} title={roleGuess ? '私人标记 · 疑似' + roleGuess : undefined}>
            {player.role || (roleGuess ? '疑·' + roleGuess : seatNumerals[player.seat] + '席')}
          </span>
          {me && <span className="seat-self">我</span>}
          <span className="round-name">{player.kingdom?[player.kingdom.head??'暗将',player.kingdom.deputy??'暗将'].join(' · '):player.hero || '待选武将'}</span>
        </span>
        <span className="seat-strip">
          <span title={'体力 ' + player.hp + ' / ' + player.maxHp}>
            <Icon name="heart" size={12} />
            {player.maxHp ? player.hp + '/' + player.maxHp : '–'}
          </span>
          <span title={'手牌 ' + player.handCount + ' 张'}>
            <Icon name="cards" size={12} />
            {player.handCount}
          </span>
        </span>
        <span className="seat-owner">{player.name}</span>
        {(mark || phase) && (
          <span
            className={
              'seat-phase' + (mark ? ' target-phase ink-' + mark.ink : '')
            }
          >
            {mark?.label || phase}
          </span>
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
      <SeatZoneButtons player={player} open={openZone}/>
      </div>
      {picking && inspect && (
        <button
          type="button"
          className="inspect-seat"
          aria-label={
            h ? '查看' + h.name + '技能' : '查看' + player.name + '的席位详情'
          }
          title={'查看' + (h?.name || player.name) + '的状态、技能和装备'}
          style={{ left: point.x + '%', top: point.y + '%' }}
          onClick={inspect}
        >
          <span>详</span>
        </button>
      )}
    </>
  )
}
export function RoundTable({
  room,
  send,
  anchor,
  personal,
  focused,
  choose,
  inspect,
  targetOptions,
  seconds,
  viewKey,
}: {
  room: Room
  send: Action
  anchor: number
  personal: number | undefined
  focused: number
  choose: (p: Player) => void
  inspect?: (p: Player) => void
  targetOptions?: Record<number, string>
  seconds: number | null
  viewKey: string
}) {
  const g = room.game!
  const roleMarks = useRoleMarks()
  const [openZone,setOpenZone]=useState<{seat:number;zone:SeatZone;cardId?:number}|null>(null)
  const emote=useSeatEmote(room,viewKey)
  const watchingLiveChoice =
    personal !== undefined &&
    room.pendingSeat === personal &&
    room.phase === 'playing'
  const e = useTableEffects(g, viewKey, watchingLiveChoice)
  const picking = !!targetOptions && Object.keys(targetOptions).length > 0
  const pickSource = picking ? (room.decision?.seat ?? personal ?? null) : null
  const selectionId = viewKey + '/' + (room.decision?.id ?? '')
  const [hover, setHover] = useState<{ seat: number; id: string } | null>(null)
  const candidate =
    hover &&
    hover.id === selectionId &&
    targetOptions?.[hover.seat] !== undefined
      ? hover.seat
      : null
  const impact = elementalImpact(e)
  const shownEvent =
    impact ? e : picking ||
    (watchingLiveChoice && (e?.playId !== undefined || e?.resolutionAtEvent))
      ? null
      : e
  const resolution = picking ? null : resolutionView(g, shownEvent)
  const positions = g.players.map((p) =>
    seatPoint(p.seat, anchor, g.players.length),
  )
  const pending =
    room.pendingSeat === null ? null : room.seats[room.pendingSeat]
  const pendingPlayer = g.players.find((p) => p.seat === room.pendingSeat)
  const last = g.lastCard,
    played = g.lastPlay?.name || last?.name
  const suit = last
    ? { 黑桃: '♠', 红桃: '♥', 梅花: '♣', 方块: '♦' }[last.suit] || ''
    : ''
  const rank = last
    ? { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[last.rank] || last.rank
    : ''
  const heading =
    g.winner ||
    (room.paused ? '牌局暂停' : pendingPlayer?.hero || pending?.name || '牌桌')
  const eventLabel = e?.label || g.log.at(-1)
  return (
    <section className="round-board" aria-label={room.size + '人圆桌'}>
      <header className="round-header">
        <span>
          <i />
          {g.phase} {g.round > 0 && <b>第 {g.round} 轮</b>}
        </span>
        <span>
          <Icon name="stack" size={14} />
          牌堆 {g.deckCount}
          <em />
          弃牌 {g.discardCount}
        </span>
      </header>
      <div className="round-stage" data-seat-count={g.players.length}>
        <div className="table-rim" aria-hidden="true">
          <div className="table-felt">
            <div className="felt-rule" />
          </div>
        </div>
        <TargetArrows
          v={resolution}
          source={pickSource}
          preview={candidate}
          pulse={!!shownEvent && shownEvent.playId === resolution?.id}
          layout={viewKey + '/' + anchor + '/' + g.players.length}
          impact={picking ? null : impact}
        />
        <div className="table-center">
          {picking ? (
            <div className="resolution-heading pick-heading">
              <small>指定席位</small>
              <strong>选择目标</strong>
              <span>
                {candidate === null
                  ? '点击高亮武将'
                  : g.players.find((p) => p.seat === candidate)?.hero ||
                    g.players.find((p) => p.seat === candidate)?.name}
              </span>
              <Timer seconds={seconds} />
            </div>
          ) : impact ? (
            <div className={'resolution-heading elemental-heading ink-' + impact.nature} role="status" data-impact={impact.nature}>
              <small>{impact.route}</small>
              <strong>{impact.title}</strong>
              <span>{impact.to + 1}号席受到 {impact.amount} 点伤害</span>
              <Timer seconds={seconds} />
            </div>
          ) : resolution ? (
            <>
              <ResolutionHeader v={resolution} players={g.players} />
              <Timer seconds={seconds} />
              {g.winner && <strong className="felt-title">{g.winner}</strong>}
              {room.paused && <span className="felt-turn">牌局暂停</span>}
            </>
          ) : (
            <>
              <div
                className="felt-piles"
                aria-label={'桌面出牌 ' + (played || '暂无')}
              >
                <span className="stock-card">
                  <Icon name="fan" size={22} />
                </span>
                <span
                  className={
                    'discard-card' +
                    (!played ? ' blank' : ' illustrated-discard')
                  }
                >
                  <small
                    className={
                      last?.suit === '红桃' || last?.suit === '方块'
                        ? 'red'
                        : ''
                    }
                  >
                    {rank}
                    {suit}
                  </small>
                  {played && <CardArt name={played} className="discard-art" />}
                  <strong>{played || '弃'}</strong>
                </span>
              </div>
              <strong className="felt-title">{heading}</strong>
              <span className="felt-turn">
                {g.winner
                  ? '战局已定'
                  : room.paused
                    ? '等待恢复'
                    : pending
                      ? '正在行动'
                      : '结算中'}{' '}
                <Timer seconds={seconds} />
              </span>
              {eventLabel && (
                <span
                  key={e?.seq ?? 'current'}
                  className={
                    'felt-event' + (e ? ' playing kind-' + e.type : '')
                  }
                  title={eventLabel}
                >
                  {e && <Icon name={markers[e.type].icon} size={12} />}
                  <span>{eventLabel}</span>
                </span>
              )}
            </>
          )}
        </div>
        {g.players.map((p) => {
          const pickable = picking && targetOptions?.[p.seat] !== undefined
          const mark: SeatMark | undefined = pickable
            ? { ink: 'select', label: '可选目标' }
            : picking && pickSource === p.seat
              ? { ink: 'source', label: '选目标' }
              : impact && !picking ? p.seat === impact.to
                ? {ink:impact.nature,label:impact.element + '受击'}
                : p.seat === impact.from && impact.propagated ? {ink:impact.nature,label:'连环起点'} : undefined
              : seatMark(resolution, p.seat)
          return (
            <PlayerSeat
              key={p.seat}
              player={p}
              roleGuess={canMarkRole(room, p) ? roleMarks[p.seat] : undefined}
              point={positions[p.seat]}
              me={personal === p.seat}
              turn={g.active === p.seat && !g.winner}
              pending={room.pendingSeat === p.seat}
              selected={focused === p.seat}
              event={shownEvent}
              mark={mark}
              picking={picking}
              pickable={pickable}
              preview={(show) => {
                if (show) setHover({ seat: p.seat, id: selectionId })
                else setHover((old) => (old?.seat === p.seat ? null : old))
              }}
              inspect={inspect ? () => inspect(p) : undefined}
              openZone={zone=>setOpenZone({seat:p.seat,zone})}
              choose={() =>
                picking && !pickable && inspect ? inspect(p) : choose(p)
              }
            />
          )
        })}
        {emote && <EmoteFlight key={emote.seq} row={emote} points={positions}/>}
        {shownEvent && (
          <EventFlights
            key={shownEvent.seq}
            event={shownEvent}
            points={positions}
          />
        )}
      </div>
      {resolution && <ResolutionProgress v={resolution} players={g.players} />}
      <RevealTray key={viewKey} rows={g.reveals ?? []} players={g.players}/>
      <EmoteTools room={room} personal={personal} send={send} frame={emote}/>
      <TableCards players={g.players} open={(seat,zone,cardId)=>setOpenZone({seat,zone,cardId})}/>
      {openZone && g.players[openZone.seat] && <ZoneSheet player={g.players[openZone.seat]} zone={openZone.zone} cardId={openZone.cardId} close={()=>setOpenZone(null)}/>}
      <footer className="round-footer">
        <Icon name="info" size={13} />
        {picking
          ? '点击高亮席位选定目标，点「详」查看角色详情'
          : '点击武将查看角色状态、技能与牌区'}
      </footer>
    </section>
  )
}
