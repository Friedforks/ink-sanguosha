import { useEffect, useState } from 'react'
import { SeatCard, markers } from '../../components/battle/SeatCard'
import { CenterPlayStage } from '../../components/battle/CenterPlayStage'
import { ringOffset } from '../../game/seat-order'
import { useHandRangePreview, useSeatDistances } from './hooks/use-seat-distances'
import { BattleCanvas } from '../../components/battle/BattleCanvas'
import { Icon } from './visuals'
import { BoardTools } from './board-tools'
import { RevealTray } from './reveal-tray'
import {
  resolutionView,
  seatMark,
  ResolutionHeader,
  ResolutionProgress,
  tableLinks,
  TargetArrows,
  type SeatMark,
} from './targeting-view'
import { useTablePlayback } from './table-playback'
import './table-motion.css'
import { canMarkRole, RoleNoteEditor, useRoleMarks } from './role-notes'
import { InkSheet } from './ink-sheet'
import { elementalImpact } from './elemental-impact'
import { TableChains } from './table-chains'
import { seatPercentages, useTableGeometry } from './table-geometry'
import { useMotionPreference } from './motion-preference'
import { useCombatDirector } from './hooks/use-combat-director'
import { visibleActor } from './public-portrait'
import { signatureFor, skillCaption } from './event-routes'
import type { Action, Player, Room } from './types'
import { EmoteFlight, useSeatEmote } from './table-emotes'
import { ZoneSheet, type SeatZone } from './seat-zones'
import './round-table.css'
import './seat-extras.css'
import '../../components/battle/battle-seats.css'

type Point = { x: number; y: number }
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
function seatPoint(index: number, anchor: number, count: number): Point {
  const angle = (((index - anchor + count) % count) * Math.PI * 2) / count
  return { x: 50 - Math.sin(angle) * 37.5, y: 50 + Math.cos(angle) * 34 }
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
  viewAs,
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
  viewAs: string
}) {
  const g = room.game!
  const roleMarks = useRoleMarks()
  const [markingSeat, setMarkingSeat] = useState<number | null>(null)
  const marking = g.players.find(p => p.seat === markingSeat && canMarkRole(room, p))
  const [openZone,setOpenZone]=useState<{seat:number;zone:SeatZone;cardId?:number}|null>(null)
  const emote=useSeatEmote(room,viewKey)
  const watchingLiveChoice =
    personal !== undefined &&
    room.pendingSeat === personal &&
    room.phase === 'playing'
  const playback = useTablePlayback(g, viewKey, personal === undefined)
  const e = playback.frame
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
  const liveResponse = watchingLiveChoice && g.resolutionStack?.some(play => play.phase === 'resolving')
  const showSkill = e?.type === 'skill' && !picking && !liveResponse
  const impact = liveResponse ? null : elementalImpact(e)
  // Controls use the current decision while the table finishes showing each confirmed action.
  const resolution = picking ? null : resolutionView(g, liveResponse ? null : e)
  const offset = (s:number) => ringOffset(s,anchor,g.players.length,g.tableOrder)
  const positions = g.players.map((p) =>
    seatPoint(offset(p.seat), 0, g.players.length),
  )
  const seatLayout = g.players.map(p=>[p.statuses?.length ?? p.skillState?.length ?? 0,p.equip.length,p.judge.length].join(':')).join('/')
  const {stageRef,geometry} = useTableGeometry(viewKey+'/'+anchor+'/'+seatLayout+'/'+(g.tableOrder?.join(',')??''))
  const previewCard = useHandRangePreview(stageRef, g.players.find(p => p.seat === personal)?.hand, viewKey)
  const distances = useSeatDistances(g.players, personal, previewCard, g.tableOrder)
  const {reduced} = useMotionPreference()
  const director = useCombatDirector({scope:viewKey+'/'+playback.jump, frame:e, reveals:g.reveals,
    quick:playback.speed==='quick', actor:e?.type==='skill' ? visibleActor(g.players.find(p=>p.seat===e.from),e.label) : undefined})
  const measuredSeats = geometry && g.players.every(p=>geometry.seats[p.seat])
    ? seatPercentages(geometry,g.players) : null
  const skill = showSkill ? skillCaption(e) : null
  const links = tableLinks(resolution, pickSource, candidate, skill ? e : null, picking ? null : impact)
  const arrows = links.map(link => ({
    from:link.from, to:link.to,
    kind:link.ink === 'fire' || link.ink === 'thunder' ? link.ink :
      link.ink === 'guard' ? 'aid' as const : link.ink === 'select' ? 'aim' as const : 'ink' as const,
  }))
  const pending =
    room.pendingSeat === null ? null : room.seats[room.pendingSeat]
  const pendingPlayer = g.players.find((p) => p.seat === room.pendingSeat)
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
          <span data-deck-anchor>牌堆 {g.deckCount}</span>
          <em />
          弃牌 {g.discardCount}
        </span>
      </header>
      <div ref={stageRef} className="round-stage" data-seat-count={g.players.length} data-picking={picking || undefined}>
        <div className="table-rim" aria-hidden="true">
          <div className="table-felt">
            <div className="felt-rule" />
          </div>
        </div>
        {measuredSeats && <TableChains players={g.players} tableOrder={g.tableOrder} positions={measuredSeats} />}
        <BattleCanvas key={viewKey} currentSeat={g.winner ? null : g.active}
          chainedSeats={(g.tableOrder?.map(i=>g.players[i])??g.players).filter(p => p.alive && p.chained).map(p => p.seat)}
          arrows={arrows} reduced={reduced} onHostChange={director}/>
        <TargetArrows links={links} pulse={!!e && e.playId === resolution?.id}
          stage={geometry} impact={picking ? null : impact}/>
        <CenterPlayStage game={g} released={playback.revealSeq}
          progress={resolution && <ResolutionProgress v={resolution} players={g.players} />}>
          <RevealTray key={viewKey} rows={g.reveals ?? []} players={g.players}
            surface="center" releasedSeq={playback.revealSeq} jump={playback.jump}/>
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
          ) : skill && e ? (
            <div className="resolution-heading skill-resolution" role="status" data-skill-cue={signatureFor(e.label) ?? 'skill'}>
              <small>{skill.source} 发动</small>
              <strong>{e.label}</strong>
              {skill.targets && <span className="skill-direction">作用于 {skill.targets}</span>}
              {skill.result !== e.label && <span className="resolution-detail">{skill.result}</span>}
              <Timer seconds={seconds}/>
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
        </CenterPlayStage>
        {g.players.map((p) => {
          const pickable = picking && targetOptions?.[p.seat] !== undefined
          const mark: SeatMark | undefined = pickable
            ? { ink: 'select', label: '可选目标' }
            : picking && pickSource === p.seat
              ? { ink: 'source', label: '选目标' }
              : impact && !picking ? p.seat === impact.to
                ? {ink:impact.nature,label:impact.element + '受击'}
                : p.seat === impact.from && impact.propagated ? {ink:impact.nature,label:'连环起点'} : undefined
              : skill && e && (e.from===p.seat || e.to===p.seat || e.targets?.includes(p.seat))
                ? {ink:e.from===p.seat?'source':'current',label:e.from===p.seat?'发动技能':'技能目标'}
                : seatMark(resolution, p.seat)
          return (
            <SeatCard
              key={p.seat}
              player={p}
              editRole={canMarkRole(room, p) ? () => setMarkingSeat(p.seat) : undefined}
              distance={distances[p.seat]}
              previewRange={p.seat === personal || !p.alive ? undefined : picking ? pickable : previewCard ? distances[p.seat]?.inRange : undefined}
              statusChange={playback.changes[p.seat]}
              roleGuess={canMarkRole(room, p) ? roleMarks[p.seat] : undefined}
              point={positions[p.seat]}
              ringIndex={offset(p.seat)}
              me={personal === p.seat}
              turn={g.active === p.seat && !g.winner}
              pending={room.pendingSeat === p.seat}
              selected={focused === p.seat}
              event={e}
              mark={mark}
              picking={picking}
              pickable={pickable}
              preview={(show) => {
                if (show) setHover({ seat: p.seat, id: selectionId })
                else setHover((old) => (old?.seat === p.seat ? null : old))
              }}
              inspect={inspect ? () => inspect(p) : undefined}
              openZone={(zone,cardId)=>setOpenZone({seat:p.seat,zone,cardId})}
              choose={() =>
                picking && !pickable && inspect ? inspect(p) : choose(p)
              }
            />
          )
        })}
        {emote && measuredSeats && <EmoteFlight key={emote.seq} row={emote} points={measuredSeats}/>}
      </div>
      <BoardTools key={viewKey} room={room} personal={personal} viewAs={viewAs} playback={playback}
        emote={emote} send={send} inspect={inspect} openZone={(seat,zone,cardId)=>setOpenZone({seat,zone,cardId})}/>
      {openZone && g.players[openZone.seat] && <ZoneSheet player={g.players[openZone.seat]} zone={openZone.zone} cardId={openZone.cardId} close={()=>setOpenZone(null)}/>}
      {marking && <InkSheet title={'标记' + marking.name} className="seat-mark-sheet" close={() => setMarkingSeat(null)}>
        <button type="button" data-initial-focus className="sheet-x" aria-label="关闭" onClick={() => setMarkingSeat(null)}><Icon name="close" /></button>
        <RoleNoteEditor room={room} player={marking} />
      </InkSheet>}
      <footer className="round-footer">
        <Icon name="info" size={13} />
        {picking
          ? '点击高亮席位选定目标，点「详」查看角色详情'
          : '点击武将查看角色状态、技能与牌区'}
      </footer>
    </section>
  )
}
