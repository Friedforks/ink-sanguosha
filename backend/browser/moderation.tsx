import { useState, useEffect, useCallback, type FormEvent } from 'react'
import { api } from './platform-request'
import { PlatformShell } from './platform-shell'

function data(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}
type Sanction = { id: number; kind: string; reason: string; until: number; appeal: string }

export function Inbox() {
  const [mail, setMail] = useState<{ text: string; at: number }[]>([]),
    [sanctions, setSanctions] = useState<Sanction[]>([]),
    [status, setStatus] = useState('')
  const refresh = useCallback(
    () =>
      Promise.all([
        api<{ text: string; at: number }[]>('inbox'),
        api<Sanction[]>('sanctions'),
      ]).then(([m, s]) => {
        setMail(m)
        setSanctions(s)
      }),
    [],
  )
  useEffect(() => {
    void refresh().catch((e) => setStatus(e.message))
  }, [refresh])
  return (
    <>
      <section>
        <h2>站内信</h2>
        {mail.length ? (
          mail.map((m, i) => (
            <article key={i}>
              {m.text}
              <small>{new Date(m.at).toLocaleString()}</small>
            </article>
          ))
        ) : (
          <p>暂无站内信。</p>
        )}
      </section>
      <section>
        <h2>处罚与申诉</h2>
        {sanctions.length ? (
          sanctions.map((s) => (
            <article key={s.id}>
              <div>
                {s.reason}
                <small>
                  {s.until ? new Date(s.until).toLocaleString() : '长期'} · {s.appeal || '可申诉'}
                </small>
              </div>
              {!s.appeal && (
                <form
                  onSubmit={(e) => {
                    const f = data(e)
                    void api('appeals', { id: s.id, detail: f.detail })
                      .then(refresh)
                      .catch((e) => setStatus(e.message))
                  }}
                >
                  <label>
                    申诉说明
                    <input name="detail" required maxLength={1000} />
                  </label>
                  <button>提交申诉</button>
                </form>
              )}
            </article>
          ))
        ) : (
          <p>当前没有处罚记录。</p>
        )}
      </section>
      <section>
        <h2>举报对局事件</h2>
        <form
          onSubmit={(e) => {
            const f = data(e)
            void api<{ id: number }>('reports', {
              code: f.code.toUpperCase(),
              match: Number(f.match),
              rev: Number(f.rev),
              seat: Number(f.seat) - 1,
              category: f.category,
              detail: f.detail,
            })
              .then((v) => setStatus('已提交举报 #' + v.id))
              .catch((e) => setStatus(e.message))
          }}
        >
          <label>
            房号
            <input name="code" required maxLength={6} />
          </label>
          <label>
            第几局
            <input type="number" name="match" min={1} defaultValue={1} />
          </label>
          <label>
            录像帧号
            <input type="number" name="rev" min={0} required />
          </label>
          <label>
            被举报席位
            <input type="number" min={1} max={8} name="seat" required />
          </label>
          <label>
            类别
            <select name="category">
              <option value="afk">挂机</option>
              <option value="grief">消极对局</option>
              <option value="collusion">串通</option>
              <option value="abuse">辱骂</option>
              <option value="name">昵称违规</option>
              <option value="cheat">作弊</option>
            </select>
          </label>
          <label>
            经过
            <input name="detail" maxLength={1000} required />
          </label>
          <button>提交举报</button>
        </form>
      </section>
      <p role="status">{status}</p>
    </>
  )
}

type Report = {
  id: number
  code: string
  match: number
  rev: number
  category: string
  detail: string
  state: string
  sanction: number
  appeal: string
}
export default function Moderation() {
  const [otp, setOTP] = useState(''),
    [reports, setReports] = useState<Report[]>([]),
    [pending, setPending] = useState(false),
    [note, setNote] = useState('')
  const [stats, setStats] = useState<{
      queued: number
      matches: number
      reports: number
      maintenance: boolean
    } | null>(null),
    [evidence, setEvidence] = useState('')
  async function rpc<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch('/api/admin/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Ink-Admin-Code': otp },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    const v = (await r.json()) as { error?: string }
    if (!r.ok) throw Error(v.error)
    return v as T
  }
  async function refresh() {
    const [s, r] = await Promise.all([
      rpc<NonNullable<typeof stats>>('status'),
      rpc<Report[]>('review'),
    ])
    setStats(s)
    setReports(r)
  }
  function run(work: () => Promise<void>) {
    setPending(true)
    setNote('')
    void work()
      .catch((e) => setNote(e.message))
      .finally(() => setPending(false))
  }
  return (
    <PlatformShell
      active="admin"
      section="运营后台"
      eyebrow="平台治理 · 举报审核与系统状态"
      title="运营后台"
      edition="管理后台"
    >
      <section>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              run(refresh)
            }}
          >
            <label>
              管理员动态口令
              <input
                value={otp}
                onChange={(e) => setOTP(e.target.value)}
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                autoComplete="one-time-code"
              />
            </label>
            <button disabled={pending}>读取工作台</button>
          </form>
        </section>
        {stats && (
          <>
            <p>
              排队 {stats.queued} · 进行中 {stats.matches} · 待审核 {stats.reports} ·{' '}
              {stats.maintenance ? '维护中' : '开放新局'}
            </p>
            <section>
              <h2>审核队列</h2>
              {reports.length ? (
                reports.map((r) => (
                  <article key={r.id}>
                    <div>
                      <strong>
                        #{r.id} · {r.category}
                      </strong>
                      <small>
                        {r.code} 第 {r.match} 局 · 帧 {r.rev}
                      </small>
                      <p>
                        {r.detail} {r.appeal}
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        run(async () => {
                          setEvidence(
                            JSON.stringify(await rpc('reports/' + r.id + '/evidence'), null, 2),
                          )
                        })
                      }
                    >
                      查看证据
                    </button>
                    <form
                      onSubmit={(e) => {
                        const f = data(e)
                        run(async () => {
                          await rpc('review', {
                            action: f.op,
                            id: f.op.includes('Appeal') ? r.sanction : r.id,
                            reason: f.reason,
                            kind: f.kind,
                            hours: Number(f.hours),
                          })
                          setEvidence('')
                          await refresh()
                        })
                      }}
                    >
                      <label>
                        处理
                        <select name="op">
                          {(r.appeal
                            ? ['approveAppeal', 'denyAppeal']
                            : ['dismiss', 'sanction']
                          ).map((op, i) => (
                            <option key={op} value={op}>
                              {(r.appeal ? ['通过申诉', '驳回申诉'] : ['驳回举报', '执行处罚'])[i]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        处罚
                        <select name="kind">
                          <option value="mute">禁言</option>
                          <option value="ranked">禁排位</option>
                          <option value="queue">禁匹配</option>
                          <option value="account">封号</option>
                        </select>
                      </label>
                      <label>
                        小时（0 为长期）
                        <input name="hours" type="number" min={0} defaultValue={24} />
                      </label>
                      <label>
                        处理理由
                        <input name="reason" required />
                      </label>
                      <button disabled={pending}>提交</button>
                    </form>
                  </article>
                ))
              ) : (
                <p>暂无待办举报。</p>
              )}
              {evidence && (
                <details open>
                  <summary>存档证据</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', maxHeight: '45vh', overflow: 'auto' }}>
                    {evidence}
                  </pre>
                </details>
              )}
            </section>
            <section>
              <h2>赛事导播</h2>
              <form
                onSubmit={(e) => {
                  const f = data(e)
                  run(async () =>
                    setEvidence(
                      JSON.stringify(
                        await rpc('watch/' + encodeURIComponent(f.code.toUpperCase())),
                        null,
                        2,
                      ),
                    ),
                  )
                }}
              >
                <label>
                  比赛房号
                  <input name="code" required maxLength={6} />
                </label>
                <button disabled={pending}>读取延迟 90 秒的全局帧</button>
              </form>
            </section>
            <section>
              <h2>运营操作</h2>
              <form
                onSubmit={(e) => {
                  const f = data(e)
                  run(async () => {
                    if (f.op === 'announce') await rpc('review', { action: f.op, reason: f.text })
                    else
                      await rpc('status', {
                        action: f.op,
                        handle: f.handle,
                        text: f.text,
                        enabled: f.enabled === 'on',
                      })
                    await refresh()
                    setNote('已保存并记入审计日志。')
                  })
                }}
              >
                <label>
                  操作
                  <select name="op">
                    <option value="announce">全服公告</option>
                    <option value="mail">站内信</option>
                    <option value="signout">下线该玩家设备</option>
                    <option value="rename">修改玩家昵称</option>
                    <option value="filter">更新附加敏感词</option>
                    <option value="maintenance">设置维护状态</option>
                  </select>
                </label>
                <label>
                  玩家昵称（站内信留空发全服）
                  <input name="handle" />
                </label>
                <label>
                  内容或新昵称
                  <input name="text" maxLength={2000} />
                </label>
                <label className="check">
                  <input type="checkbox" name="enabled" />
                  开启维护
                </label>
                <button disabled={pending}>执行</button>
              </form>
            </section>
          </>
        )}
        {note && <p role="status" className="notice">{note}</p>}
    </PlatformShell>
  )
}
