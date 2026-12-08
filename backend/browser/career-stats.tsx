import { useEffect, useState } from 'react'
import { api } from './platform-request'

type CareerReport = {
  rows: {
    label: string
    games: number
    scored: number
    wins: number
    mvp: number
    damage: number
    kills: number
    healed: number
  }[]
  curve: { queue: string; season: number; at: number; rp: number }[]
}
export default function CareerStats() {
  const [group, setGroup] = useState('mode'),
    [subject, setSubject] = useState(''),
    [report, setReport] = useState<CareerReport | null>(null),
    [error, setError] = useState('')
  useEffect(() => {
    let live = true
    void api<CareerReport>('career/stats?group=' + group + '&handle=' + encodeURIComponent(subject))
      .then((v) => {
        if (live) {
          setReport(v)
          setError('')
        }
      })
      .catch((e) => {
        if (live) {
          setError(e.message)
          setReport(null)
        }
      })
    return () => {
      live = false
    }
  }, [group, subject])
  return (
    <section>
      <h2>生涯统计</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setSubject(String(new FormData(e.currentTarget).get('handle') || '').trim())
        }}
      >
        <label>
          玩家昵称
          <input name="handle" placeholder="自己的生涯" />
        </label>
        <button>查看</button>
        <label>
          分组
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="mode">玩法</option>
            <option value="role">身份</option>
            <option value="hero">武将</option>
          </select>
        </label>
      </form>
      {error && <p role="alert">{error}</p>}
      {report?.rows.map((row) => (
        <article key={row.label}>
          <strong>{row.label}</strong>
          <span>
            {row.games} 场 ·{' '}
            {row.scored ? Math.round((100 * row.wins) / row.scored) + '% 胜率' : '暂无胜率'}
          </span>
          <small>
            场均伤害 {row.damage} · 击杀 {row.kills} · 回复 {row.healed}
          </small>
        </article>
      ))}
      {!!report?.curve.length && (
        <details>
          <summary>排位积分记录</summary>
          {report.curve.map((point, i) => (
            <p key={i}>
              {new Date(point.at).toLocaleDateString()} · {point.queue} · {point.rp} RP
            </p>
          ))}
        </details>
      )}
    </section>
  )
}
