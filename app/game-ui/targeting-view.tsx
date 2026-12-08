import { useId, useLayoutEffect, useRef } from 'react'
import type { PublicEvent, PublicResolution } from '../../game/types'
import type { Game, Player } from './types'
import { Icon } from './visuals'
import type { ElementalImpact } from './elemental-impact'
import type { Point, Bounds, TableGeometry } from './table-geometry'
import { signatureFor } from './event-routes'
import CardArt from './card-art'
import './targeting-view.css'

type Target = PublicResolution['targets'][number]
type Ink =
  | 'fire'
  | 'thunder'
  | 'source'
  | 'current'
  | 'queued'
  | 'cleared'
  | 'failed'
  | 'guard'
  | 'shift'
  | 'select'
type Link = {
  from: number
  to: number
  ink: Ink
  key: string
  description: string
}
export type SeatMark = { ink: Ink; label: string }
type ResolutionView = {
  name: string
  id: number
  source: number | null
  targets: Target[]
  current: Target | undefined
  responder: number | null
  counter: PublicResolution['counter']
  secondary: number | null
  required: number
  remaining: number
  finished: boolean
  legacy: boolean
  parent?: PublicResolution
  response?: { from?: number; to?: number; name: string }
}
export function resolutionView(
  game: Game,
  e:
    | (PublicEvent & {
        resolutionAtEvent?: PublicResolution
        parentAtEvent?: PublicResolution
      })
    | null,
): ResolutionView | null {
  const r = e?.resolutionAtEvent || game.resolution
  if (!r) {
    // Before target tracking existed, only the declared source and targets are known.
    const old = game.lastPlay
    if (!old?.targets.length) return null
    return {
      id: old.seq,
      name: old.name,
      source: old.from,
      targets: old.targets.map((seat, key) => ({
        key,
        seat,
        originalSeat: seat,
        state: 'done',
      })),
      current: undefined,
      responder: null,
      counter: null,
      secondary: null,
      required: 0,
      remaining: 0,
      finished: true,
      legacy: true,
    }
  }
  const parent =
    e?.parentAtEvent ||
    (game.resolutionStack || []).find((p) => p.id === r.parentId)
  const current = r.targets.find((t) => t.key === r.currentKey)
  const keys = new Set(r.order || [])
  const targets = keys.size
    ? [
        ...[...keys].flatMap((key) => r.targets.filter((t) => t.key === key)),
        ...r.targets.filter((t) => !keys.has(t.key)),
      ]
    : r.targets
  const response =
    e?.stage === 'response' && e.playId === r.id
      ? { from: e.from, to: e.to, name: e.label }
      : undefined
  return {
    id: r.id,
    name: r.name,
    source: r.source,
    targets,
    current,
    responder: r.responder,
    counter: r.counter,
    secondary: r.secondary,
    required: r.required,
    remaining: r.remaining,
    finished: r.phase === 'finished',
    legacy: false,
    parent,
    response,
  }
}
function nameOf(seat: number | null | undefined, players: Player[]) {
  if (seat == null) return '牌堆'
  const p = players.find((p) => p.seat === seat)
  return p?.hero || p?.name || '第 ' + (seat + 1) + ' 席'
}
function participant(seat: number | null, players: Player[]) {
  const p = players.find((p) => p.seat === seat)
  return p?.hero && p.name && p.name !== p.hero
    ? p.hero + '（' + p.name + '）'
    : nameOf(seat, players)
}
const resultNames: Record<string, string> = {
  hit: '命中',
  dodged: '已闪避',
  answered: '已响应',
  countered: '被无懈',
  resolved: '已结算',
  prevented: '已防止',
  skipped: '已跳过',
}
function stateText(t: Target) {
  if (t.result) return t.label || resultNames[t.result] || '已结算'
  return t.state === 'active'
    ? '结算中'
    : t.state === 'done'
      ? '已结算'
      : t.state === 'skipped'
        ? '已跳过'
        : '待结算'
}
function resultTag(t: Target) {
  return t.result ? resultNames[t.result] || '已结算' : stateText(t)
}
function stateInk(t: Target): Ink {
  if (t.result === 'hit') return 'failed'
  if (
    t.result === 'countered' ||
    t.result === 'dodged' ||
    t.result === 'prevented'
  )
    return 'guard'
  return t.state === 'active'
    ? 'current'
    : t.state === 'pending'
      ? 'queued'
      : 'cleared'
}
export function seatMark(
  v: ResolutionView | null,
  seat: number,
): SeatMark | undefined {
  if (!v) return
  const current = v.current
  const actual = v.targets.find(
    (t) => t.resultSeat === seat && t.resultSeat !== t.seat && t.result,
  )
  if (actual) return { ink: stateInk(actual), label: resultTag(actual) }
  if (v.counter?.seat === seat && !v.finished)
    return { ink: 'guard', label: v.counter.depth > 1 ? '反无懈' : '无懈' }
  if (current?.seat === seat && !v.finished) {
    return {
      ink: current.result ? stateInk(current) : 'current',
      label: current.result
        ? resultTag(current)
        : v.targets.length > 1
          ? '目标 ' + (v.targets.findIndex((t) => t.key === current.key) + 1)
          : '当前目标',
    }
  }
  if (v.responder === seat && !v.finished)
    return { ink: 'guard', label: '响应者' }
  const own = v.targets.filter((t) => t.seat === seat)
  const from = v.source === seat
  if (from)
    return {
      ink: 'source',
      label: v.name === '杀' ? '出杀' : v.finished ? '出牌者' : '来源',
    }
  const redirected = v.targets.some(
    (t) => t.originalSeat === seat && t.seat !== seat,
  )
  if (redirected && !own.length) return { ink: 'shift', label: '已转移' }
  if (v.secondary === seat && !v.finished)
    return { ink: 'queued', label: '攻击对象' }
  const t =
    own.find((t) => t.state === 'active') ||
    own.find((t) => t.state === 'pending') ||
    own.at(-1)
  if (t)
    return {
      ink: stateInk(t),
      label: v.legacy
        ? '目标'
        : t.state === 'pending'
          ? '待结算'
          : resultTag(t),
    }
}
function resultDetail(t: Target, players: Player[]) {
  const other = t.resultSeat != null && t.resultSeat !== t.seat
  if (other && t.result === 'hit' && t.resultFrom != null)
    return (
      nameOf(t.resultFrom, players) +
      ' 对 ' +
      nameOf(t.resultSeat, players) +
      ' 造成伤害'
    )
  const who = other ? nameOf(t.resultSeat, players) + ' · ' : ''
  return who + stateText(t)
}
type Props = { v: ResolutionView; players: Player[] }
export function ResolutionHeader({ v, players }: Props) {
  const target =
    v.current ?? (v.targets.length === 1 ? v.targets[0] : undefined)
  const index = target ? v.targets.findIndex((t) => t.key === target.key) : -1
  const caption = v.legacy
    ? '上次出牌'
    : v.finished
      ? '结算完毕'
      : v.counter
        ? '无懈连锁 ×' + v.counter.depth
        : index >= 0 && v.targets.length > 1
          ? '第 ' + (index + 1) + ' / ' + v.targets.length + ' 个目标'
          : '正在结算'
  const src = nameOf(v.source, players),
    dst = target ? nameOf(target.seat, players) : undefined
  const full =
    participant(v.source, players) +
    ' 使用 ' +
    v.name +
    (target ? '，目标 ' + participant(target.seat, players) : '')
  const actor = v.responder === null ? '' : nameOf(v.responder, players)
  let detail = target && target.result ? resultDetail(target, players) : ''
  if (v.response)
    detail =
      nameOf(v.response.from, players) +
      ' 打出' +
      v.response.name +
      (v.remaining > 0 ? ' · 还需 ' + v.remaining + ' 次' : '')
  else if (v.counter && !v.finished)
    detail = nameOf(v.counter.seat, players) + ' 使用无懈可击'
  else if (v.remaining > 0 && actor && !v.finished)
    detail =
      actor + ' 响应' + (v.required > 1 ? ' · 还需 ' + v.remaining + ' 次' : '')
  else if (v.secondary !== null && !v.finished)
    detail = '持刀者 → ' + nameOf(v.secondary, players)
  else if (!detail && target && target.originalSeat !== target.seat)
    detail = nameOf(target.originalSeat, players) + ' 转移目标'
  return (
    <div className="resolution-heading" data-resolution={v.id} title={full}>
      <small>{caption}</small>
      <strong className="resolution-card-name">
        <CardArt name={v.name} className="resolution-card-art" />
        {v.name}
      </strong>
      <span className="resolution-direction" aria-label={full}>
        <b>{src}</b>
        <i>→</i>
        <b>
          {dst || (v.targets.length ? v.targets.length + ' 个目标' : '桌面')}
        </b>
      </span>
      {detail && (
        <span className="resolution-detail" title={detail}>
          {detail}
        </span>
      )}
    </div>
  )
}
export function ResolutionProgress({ v, players }: Props) {
  const track = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const list = track.current
    const current = list?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!list || !current || list.scrollWidth <= list.clientWidth) return
    const box = list.getBoundingClientRect(), item = current.getBoundingClientRect()
    if (item.left < box.left) list.scrollLeft += item.left - box.left
    else if (item.right > box.right) list.scrollLeft += item.right - box.right
  }, [v.id, v.current?.key, v.finished])
  if (!v.targets.length) return null
  const parentHolder = v.parent?.targets.find((t) => t.key === 0)?.seat
  const sequence = (
    <>
      {v.parent && (
        <p className="parent-play">
          <Icon name="cards" size={13} />
          {v.parent.name} · {nameOf(v.parent.source, players)}
          {v.parent.secondary !== null
            ? ' 指令 ' +
              nameOf(parentHolder, players) +
              ' 攻击 ' +
              nameOf(v.parent.secondary, players)
            : ''}
        </p>
      )}
      <ol ref={track} tabIndex={v.targets.length > 3 ? 0 : undefined} aria-label={v.name + '的目标结算顺序'}>
        {v.targets.map((t, i) => (
          <li
            key={t.key}
            className={
              'ink-' +
              stateInk(t) +
              (v.current?.key === t.key ? ' is-current' : '')
            }
            data-target-seat={t.seat}
            data-target-state={t.state}
            aria-current={!v.finished && v.current?.key === t.key ? 'step' : undefined}
            title={
              participant(t.seat, players) + ' · ' + resultDetail(t, players)
            }
          >
            <i>{i + 1}</i>
            <strong>{nameOf(t.seat, players)}</strong>
            <span>
              {t.originalSeat !== t.seat ? '转入 · ' : ''}
              {v.legacy ? '目标' : resultDetail(t, players)}
            </span>
            {!!t.counterSeats?.length && (
              <small className="counter-order">
                无懈 ·{' '}
                {t.counterSeats.map((s) => nameOf(s, players)).join(' → ')}
              </small>
            )}
          </li>
        ))}
      </ol>
      {v.targets
        .filter((t) => t.seat !== t.originalSeat)
        .map((t) => (
          <p key={t.key} className="redirect-note">
            流离 · {nameOf(t.originalSeat, players)} → {nameOf(t.seat, players)}
          </p>
        ))}
    </>
  )
  if (v.finished) return (
    <details key={v.id} className="resolution-progress settled-track" aria-label="公开结算进度" data-resolution={v.id}>
      <summary>{v.name} · {v.targets.length} 个目标<span>查看结算</span></summary>
      {sequence}
    </details>
  )
  return <div className="resolution-progress live-track" aria-label="公开结算进度" data-resolution={v.id}>{sequence}</div>
}
function linksFor(
  v: ResolutionView | null,
  source: number | null,
  preview: number | null,
): Link[] {
  if (source !== null && preview !== null)
    return [
      {
        from: source,
        to: preview,
        key: 'preview',
        ink: 'select',
        description: '选择目标预览',
      },
    ]
  if (!v) return []
  const links: Link[] = []
  const holder = v.targets.find((t) => t.key === 0)?.seat
  const area = ['南蛮入侵', '万箭齐发', '五谷丰登', '桃园结义'].includes(v.name)
  for (const t of v.targets) {
    if (area && v.current?.key !== t.key) continue
    if (v.source !== null) {
      const borrowed =
        v.name === '借刀杀人' &&
        v.secondary === t.seat &&
        holder !== undefined &&
        holder !== t.seat
      const from = borrowed ? holder! : v.source
      links.push({
        from,
        to: t.seat,
        key: 'target-' + t.key,
        ink: v.current?.key === t.key && !v.finished ? 'current' : stateInk(t),
        description: borrowed ? '借刀指定攻击对象' : v.name + '的目标',
      })
    }
    if (
      t.seat !== t.originalSeat &&
      (v.current?.key === t.key || v.targets.length === 1)
    )
      links.push({
        from: t.originalSeat,
        to: t.seat,
        key: 'redirect-' + t.key,
        ink: 'shift',
        description: '流离转移',
      })
  }
  if (
    v.response?.from !== undefined &&
    v.response.to !== undefined &&
    v.response.from !== v.response.to
  )
    links.push({
      from: v.response.from,
      to: v.response.to,
      key: 'response',
      ink: 'guard',
      description: '代为响应',
    })
  if (v.counter && v.current && !v.finished)
    links.push({
      from: v.counter.seat,
      to:
        (v.counter.depth > 1 ? v.current.counterSeats?.at(-2) : undefined) ??
        v.current.seat,
      key: 'counter',
      ink: 'guard',
      description: '无懈可击作用目标',
    })
  const parentHolder = v.parent?.targets.find((t) => t.key === 0)?.seat
  if (v.parent?.secondary != null && parentHolder !== undefined)
    links.unshift({
      from: parentHolder,
      to: v.parent.secondary,
      key: 'borrowed-parent',
      ink: 'queued',
      description: '借刀指定攻击对象',
    })
  return links
}
function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(v, max))
}
function boundary(box: Bounds, towards: Point, pad: number): Point {
  const x = towards.x - box.x,
    y = towards.y - box.y
  const factor =
    1 /
    Math.max(
      Math.abs(x) / (box.w * 0.5 + pad),
      Math.abs(y) / (box.h * 0.5 + pad),
      0.001,
    )
  return { x: box.x + x * factor, y: box.y + y * factor }
}
function pathFor(l: Link, stage: TableGeometry) {
  const a = stage.seats[l.from],
    b = stage.seats[l.to]
  if (!a || !b) return ''
  const mid = { x: stage.w / 2, y: stage.h / 2 }
  if (l.from === l.to) {
    const dx = mid.x - a.x,
      dy = mid.y - a.y,
      k = Math.hypot(dx, dy) || 1,
      n = { x: dx / k, y: dy / k },
      t = { x: -n.y, y: n.x }
    const p = boundary(
        a,
        { x: a.x + n.x + t.x * 0.62, y: a.y + n.y + t.y * 0.62 },
        3,
      ),
      q = boundary(
        a,
        { x: a.x + n.x - t.x * 0.62, y: a.y + n.y - t.y * 0.62 },
        5,
      )
    const d = clamp(a.w * 0.65, 20, 45)
    return (
      'M' +
      p.x +
      ',' +
      p.y +
      ' C' +
      (p.x + n.x * d + t.x * d * 0.3) +
      ',' +
      (p.y + n.y * d + t.y * d * 0.3) +
      ' ' +
      (q.x + n.x * d - t.x * d * 0.3) +
      ',' +
      (q.y + n.y * d - t.y * d * 0.3) +
      ' ' +
      q.x +
      ',' +
      q.y
    )
  }
  const x = b.x - a.x,
    y = b.y - a.y,
    len = Math.hypot(x, y) || 1,
    m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    normal = { x: -y / len, y: x / len }
  const sign = (m.x - mid.x) * normal.x + (m.y - mid.y) * normal.y >= 0 ? 1 : -1
  const bend = clamp(len * 0.2, 12, Math.min(stage.h, stage.w) * 0.22)
  const c = {
    x: clamp(m.x + normal.x * sign * bend, 12, stage.w - 12),
    y: clamp(m.y + normal.y * sign * bend, 12, stage.h - 12),
  }
  const p = boundary(a, c, 3),
    q = boundary(b, c, 6)
  return 'M' + p.x + ',' + p.y + ' Q' + c.x + ',' + c.y + ' ' + q.x + ',' + q.y
}
export function tableLinks(v: ResolutionView | null, source: number | null, preview: number | null,
  skillEvent?: PublicEvent | null, impact?: ElementalImpact | null): Link[] {
  const skillLinks: Link[] = []
  if (skillEvent?.type === 'skill' && skillEvent.from !== undefined) {
    const kind = signatureFor(skillEvent.label)
    const targets = skillEvent.targets ?? (skillEvent.to === undefined ? [] : [skillEvent.to])
    if (kind === 'exchange' && targets.length === 2) {
      const [a,b] = targets
      skillLinks.push({from:a,to:b,key:'skill-exchange',ink:'shift',description:'甘露 · 两席交换装备'})
    } else if (kind === 'stargaze') {
      skillLinks.push({from:-1,to:skillEvent.from,key:'skill-stargaze',ink:'source',description:'观星 · 查看牌堆并排列'})
    } else {
      for (const target of targets) skillLinks.push({from:skillEvent.from,to:target,key:'skill-'+target,
        ink:kind==='lightning'?'thunder':kind==='rejudge'?'shift':'source',description:skillEvent.label+'的目标'})
    }
  }
  return impact
    ? impact.from !== null && impact.from !== impact.to ? [{
      from: impact.from, to: impact.to, key: 'impact-' + impact.nature + '-' + impact.to,
      ink: impact.nature, description: impact.title + ' · ' + impact.route,
    }] : []
    : skillEvent ? skillLinks : linksFor(v, source, preview)
}

export function TargetArrows({links, pulse, stage, impact}: {
  links: Link[]
  pulse: boolean
  stage: TableGeometry | null
  impact?: ElementalImpact | null
}) {
  const uuid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const drawStage = stage && links.some(link=>link.from===-1) ?
    {...stage,seats:{...stage.seats,[-1]:{...stage.deck,w:12,h:12}}} : stage
  return (
    <svg
      viewBox={stage ? '0 0 ' + stage.w + ' ' + stage.h : undefined}
      className="ink-arrows"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {(
          [
            'source',
            'current',
            'queued',
            'cleared',
            'failed',
            'guard',
            'shift',
            'select',
              'fire',
              'thunder',
          ] as Ink[]
        ).map((ink) => (
          <marker
            key={ink}
            id={'arrow-' + uuid + '-' + ink}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path className={'ink-fill ink-' + ink} d="M0 0 10 5 0 10 3 5Z" />
          </marker>
        ))}
      </defs>
      {drawStage &&
        links.map((l) => {
          const d = pathFor(l, drawStage)
          return (
            d && (
              <g
                key={l.key + '-' + l.from + '-' + l.to}
                className={'ink-route ink-' + l.ink + (pulse ? ' fresh' : '')}
              >
                <path d={d} className="route-shadow" />
                <path
                  d={d}
                  className="route-line"
                  data-from={l.from}
                  data-to={l.to}
                  data-line={l.key}
                  aria-label={l.description}
                  markerEnd={'url(#arrow-' + uuid + '-' + l.ink + ')'}
                  markerStart={l.key==='skill-exchange' ? 'url(#arrow-'+uuid+'-'+l.ink+')' : undefined}
                />
                {l.ink === 'select' && <path d={d} pathLength="100" className="target-sweep" />}
                {impact?.propagated && <path d={d} pathLength="100" className="chain-discharge" />}
              </g>
            )
          )
        })}
    </svg>
  )
}
