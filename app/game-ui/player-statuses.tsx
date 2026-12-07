import type { SeatStatus } from '../../game/status-types'
import type { Player } from './types'
import './player-statuses.css'

function visibleStatuses(player: Player): SeatStatus[] {
  if (player.statuses) return player.statuses
  return (player.skillState ?? []).map((text) => {
    const [label, ...rest] = text.split(' · ')
    const id = label === '武将牌背面朝上' ? 'flipped' : label === '连环' ? 'chained' : label
    return { id, label, detail: rest.join(' · ') }
  })
}

function statusName(status: SeatStatus) {
  return status.value == null ? status.label : status.label + ' ' + status.value
}

function badgePriority(status: SeatStatus) {
  if (status.tone === 'negative') return 0
  if (status.tone === 'positive' || status.sourceSeat != null) return 1
  return status.value == null ? 2 : 3
}

export function SeatStatusBadge({ player, inspect }: { player: Player; inspect: () => void }) {
  const statuses = visibleStatuses(player).filter((s) => s.id !== 'flipped' && s.id !== 'chained')
  if (!statuses.length) return null
  const first = statuses.reduce((top, s) => badgePriority(s) < badgePriority(top) ? s : top)
  const names = statuses.map(statusName).join('、')
  return (
    <button type="button" className="seat-status-badge" data-tone={first.tone}
      data-status-seat={player.seat} onClick={inspect}
      aria-label={'查看' + (player.seat + 1) + '号席状态：' + names}
      title={names + ' · 查看状态详情'}>
      <span>{statusName(first)}</span>
      {statuses.length > 1 && <b>+{statuses.length - 1}</b>}
    </button>
  )
}

export function PersonalStatuses({ player, inspect }: { player: Player; inspect: () => void }) {
  const statuses = visibleStatuses(player)
  if (!statuses.length) return null
  return (
    <div className="personal-statuses" role="group" aria-label="我的状态标记">
      {statuses.map((status) => (
        <button type="button" key={status.id} className="player-status-chip" data-tone={status.tone}
          onClick={inspect} title={status.detail} aria-label={'查看状态：' + statusName(status)}>
          {statusName(status)}
        </button>
      ))}
    </div>
  )
}

export function StatusDetails({ player }: { player: Player }) {
  const statuses = visibleStatuses(player)
  if (!statuses.length) return null
  return (
    <section className="read-section dossier-statuses" aria-label="当前状态">
      <h3>当前状态 <small>{statuses.length} 项</small></h3>
      <dl>
        {statuses.map((status) => (
          <div key={status.id}>
            <dt>
              <span className="player-status-chip" data-tone={status.tone}>{statusName(status)}</span>
              {status.sourceSeat != null && <small>来自 {status.sourceSeat + 1} 号席</small>}
            </dt>
            {status.detail && <dd>{status.detail}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}
