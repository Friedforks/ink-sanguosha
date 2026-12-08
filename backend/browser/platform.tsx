import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { PlatformShell } from './platform-shell'
import Community from './community'
import Watch from './watch'
import { Inbox } from './moderation'
import CareerStats from './career-stats'
import AccountSettings from './account-settings'
import Presence from './presence'
import { api } from './platform-request'
import { QueueDesk, CupDesk } from './match-desk'
import { rememberLogin, forgetLogin } from './session'

type Profile = { uid: string; handle: string; signature?: string }
type RoomRow = {
  code: string
  mode: string
  host: string
  size: number
  occupied: number
  access: string
  ruleset: string
}
type Contact = { uid: string; handle: string; kind: string; note?: string; code?: string }
type Match = {
  id: string
  code: string
  match: number
  mode: string
  hero: string
  winner: string
  favorite: boolean
  hasRuleJournal?: boolean
}
type Message = { id: number; sender: string; text: string }
const modes: Record<string, string> = {
  identity: '经典身份',
  identity5: '五人身份',
  identity8: '八人身份',
  standard: '纯标准身份',
  military8: '八人军争',
  kingdoms: '国战',
  duel1v1: '单挑',
  team2v2: '欢乐成双',
  team3v3: '统率三军',
}
const accessNames: Record<string, string> = {
  code: '房号加入',
  password: '密码房',
  friends: '仅限好友',
}
const pages = ['牌桌', '账号', '匹配', '好友', '战绩', '赛事', '观战', '社群', '通知'] as const
type Page = (typeof pages)[number]
type Do = (action: () => Promise<void>) => void

function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="stitch-card">
      <div className="stitch-card-head">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  )
}
function tableURL(code: string) {
  return '/?room=' + encodeURIComponent(code)
}
function Captcha({ siteKey }: { siteKey: string }) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!siteKey || !element.current) return
    type Widget = {
      render: (el: HTMLElement, options: { sitekey: string }) => string
      remove: (id: string) => void
    }
    const host = window as Window & { turnstile?: Widget }
    let id: string | undefined,
      live = true
    const render = () => {
      if (live && element.current && host.turnstile)
        id = host.turnstile.render(element.current, { sitekey: siteKey })
    }
    let script = document.querySelector<HTMLScriptElement>('script[data-ink-turnstile]')
    if (host.turnstile) render()
    else {
      if (!script) {
        script = document.createElement('script')
        script.dataset.inkTurnstile = 'true'
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        document.head.appendChild(script)
      }
      script.addEventListener('load', render)
    }
    return () => {
      live = false
      script?.removeEventListener('load', render)
      if (id) host.turnstile?.remove(id)
    }
  }, [siteKey])
  return <div ref={element} />
}
function Accounts({
  profile,
  run,
  setProfile,
}: {
  profile: Profile | null
  run: Do
  setProfile: (p: Profile | null) => void
}) {
  const [mode, setMode] = useState('登录'),
    [config, setConfig] = useState({ siteKey: '', mailConfigured: true }),
    [sent, setSent] = useState(''),
    [generation, setGeneration] = useState(0)
  useEffect(() => {
    void api<typeof config>('auth/config')
      .then(setConfig)
      .catch(() => {})
  }, [])
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = fields(e),
      clicked = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    run(async () => {
      const captchaToken = f['cf-turnstile-response'] || ''
      try {
        if (clicked === 'code') {
          await api('auth/' + (mode === '注册' ? 'register' : 'reset') + '/code', {
            email: f.email,
            captchaToken,
          })
          setSent('验证码已发送，请查收邮件。')
          return
        }
        if (mode === '找回密码') {
          await api('auth/reset', {
            email: f.email,
            code: f.code,
            password: f.password,
            captchaToken,
          })
          setMode('登录')
          setSent('密码已重置，可以登录。')
          return
        }
        const data =
          mode === '登录'
            ? { email: f.email, password: f.password, captchaToken }
            : { email: f.email, code: f.code, handle: f.handle, password: f.password, captchaToken }
        const result = await api<{ profile: Profile }>(
          'auth/' + (mode === '登录' ? 'login' : 'register'),
          data,
        )
        rememberLogin(result.profile.uid)
        setProfile(result.profile)
        setSent('')
      } finally {
        setGeneration((v) => v + 1)
      }
    })
  }
  if (profile)
    return (
      <Section title={profile.handle}>
        <form
          onSubmit={(e) => {
            const f = fields(e)
            run(async () => {
              const result = await api<{ profile: Profile }>(
                'profile',
                { handle: f.handle, signature: f.signature },
                'PATCH',
              )
              setProfile(result.profile)
              setSent('资料已保存。')
            })
          }}
        >
          <label>
            昵称
            <input name="handle" defaultValue={profile.handle} required />
          </label>
          <label>
            签名
            <input name="signature" maxLength={40} defaultValue={profile.signature} />
          </label>
          <button>保存资料</button>
        </form>
        <button
          className="plain"
          onClick={() =>
            run(async () => {
              await api('auth/logout', {})
              forgetLogin()
              setProfile(null)
              setSent('')
            })
          }
        >
          退出账号
        </button>
        <p role="status">{sent}</p>
      </Section>
    )
  return (
    <Section title="玩家账号">
      <div className="seg">
        {['登录', '注册', '找回密码'].map((t) => (
          <button
            key={t}
            aria-pressed={t === mode}
            onClick={() => {
              setMode(t)
              setSent('')
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <form onSubmit={submit}>
        <label>
          邮箱
          <input type="email" name="email" autoComplete="email" required />
        </label>
        {mode === '注册' && (
          <label>
            昵称
            <input name="handle" minLength={2} maxLength={12} />
          </label>
        )}
        <label>
          密码
          <input
            type="password"
            name="password"
            autoComplete={mode === '登录' ? 'current-password' : 'new-password'}
          />
        </label>
        {mode !== '登录' && (
          <label>
            邮箱验证码
            <input name="code" inputMode="numeric" maxLength={6} />
          </label>
        )}
        <Captcha key={generation} siteKey={config.siteKey} />
        {mode !== '登录' && (
          <button className="plain" value="code" disabled={!config.mailConfigured}>
            发送验证码
          </button>
        )}
        <button>{mode}</button>
      </form>
      {!config.mailConfigured && mode !== '登录' && <p>这台服务器尚未配置验证邮件。</p>}
      <p role="status">{sent}</p>
    </Section>
  )
}
function Rooms({ run, profile, goMatch }: { run: Do; profile: Profile | null; goMatch: () => void }) {
  const [list, setList] = useState<RoomRow[]>([]),
    [code, setCode] = useState(''),
    [filter, setFilter] = useState(''),
    [feedback, setFeedback] = useState('')
  const joinRef = useRef<HTMLInputElement>(null)
  const [activity, setActivity] = useState<{
    queued: number
    playing: number
    weekend: { title: string } | null
  } | null>(null)
  useEffect(() => {
    void api<NonNullable<typeof activity>>('lobby/state')
      .then(setActivity)
      .catch(() => {})
  }, [])
  const reload = useCallback(
    () =>
      api<{ rooms: RoomRow[] }>('lobby/rooms?mode=' + encodeURIComponent(filter)).then((v) =>
        setList(v.rooms),
      ),
    [filter],
  )
  useEffect(() => {
    run(reload)
  }, [run, reload])
  return (
    <>
      {activity?.weekend && (
        <Section title={'周末活动 · ' + activity.weekend.title}>
          <form
            onSubmit={(e) => {
              const f = fields(e)
              run(async () => {
                const v = await api<{ room: { code: string } }>('lobby/weekend', { name: f.name })
                location.href = tableURL(v.room.code)
              })
            }}
          >
            <label>
              入桌昵称
              <input name="name" required defaultValue={profile?.handle} />
            </label>
            <button>开活动桌</button>
          </form>
        </Section>
      )}
      <div className="stitch-bento">
        <section className="stitch-card">
          <div className="stitch-card-head">
            <h2>凭房号入桌</h2>
            <span className="stitch-hint">支持六位字母数字房号</span>
          </div>
          <form
            className="stitch-join"
            onSubmit={(e) => {
              const f = fields(e)
              run(async () => {
                const data = await api<{ room: { code: string } }>('table', {
                  op: 'join',
                  code: f.code.trim().toUpperCase(),
                  name: f.name,
                  password: f.password,
                })
                location.href = tableURL(data.room.code)
              })
            }}
          >
            <label>
              六位房号
              <input
                ref={joinRef}
                name="code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </label>
            <label>
              入桌昵称
              <input key={profile?.uid} name="name" defaultValue={profile?.handle} required />
            </label>
            <label>
              房间密码（可选）
              <input name="password" type="password" autoComplete="off" />
            </label>
            <button>加入牌桌</button>
          </form>
        </section>
        <section className="stitch-card">
          <div className="stitch-card-head">
            <h2>快速匹配与大厅状态</h2>
            <span className="stitch-badge gold">实时队列</span>
          </div>
          <div className="stitch-stats">
            <div>
              <b>{activity?.playing ?? '–'}</b>
              <small>桌进行中</small>
            </div>
            <i />
            <div>
              <b>{activity?.queued ?? '–'}</b>
              <small>人排队中</small>
            </div>
          </div>
          <button type="button" className="stitch-dark" onClick={goMatch}>
            排位匹配
          </button>
        </section>
      </div>
      <section className="stitch-card">
        <div className="stitch-card-head">
          <h2>
            公开牌桌 <span className="stitch-badge">{list.length} 桌可加入</span>
          </h2>
          <div className="row">
            <select aria-label="筛选玩法" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部玩法</option>
              {Object.entries(modes)
                .filter(([m]) => !['identity5', 'identity8'].includes(m))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
            <button className="plain" onClick={() => run(reload)}>
              刷新
            </button>
          </div>
        </div>
        {list.length === 0 ? (
          <p className="stitch-empty">当前没有符合条件的公开牌桌，不妨自己开一桌。</p>
        ) : (
          list.map((r) => (
            <article className="room-card" key={r.code}>
              <span className="room-code-seal">{r.code}</span>
              <div>
                <div className="room-card-title">
                  <strong>{modes[r.mode] || r.mode}</strong>
                  <span className="room-access-tag">{accessNames[r.access]}</span>
                </div>
                <small>
                  房主：{r.host}
                </small>
              </div>
              <div className="seat-pips" aria-label={r.occupied + ' / ' + r.size + ' 席'}>
                <span>
                  {Array.from({ length: r.size }, (_, i) => (
                    <i key={i} className={i < r.occupied ? 'on' : ''} />
                  ))}
                </span>
                <small>
                  {r.occupied} / {r.size} 席
                </small>
              </div>
              <button
                className="primary"
                onClick={() => {
                  setCode(r.code)
                  joinRef.current?.focus()
                  joinRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
              >
                入桌对弈
              </button>
            </article>
          ))
        )}
      </section>
      <section className="stitch-card">
        <div className="stitch-card-head">
          <h2>房主公开房设置</h2>
        </div>
        <form
          className="stitch-host"
          onSubmit={(e) => {
            const f = fields(e)
            run(async () => {
              await api(
                'lobby/rooms/' + encodeURIComponent(f.code.trim().toUpperCase()),
                { listed: f.listed === 'on', access: f.access, password: f.password },
                'PUT',
              )
              setFeedback('已更新房间准入条件。')
              await reload()
            })
          }}
        >
          <label>
            我的房号
            <input name="code" maxLength={6} required />
          </label>
          <label>
            加入条件
            <select name="access">
              {Object.entries(accessNames).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            新房间密码
            <input name="password" type="password" autoComplete="new-password" />
          </label>
          <label className="check">
            <input type="checkbox" name="listed" />
            列入公开牌桌
          </label>
          <button>保存设置</button>
        </form>
        <p role="status">{feedback}</p>
      </section>
    </>
  )
}
function Friends({ run, profile }: { run: Do; profile: Profile }) {
  const [entries, setEntries] = useState<Contact[]>([]),
    [selected, setSelected] = useState<Contact | null>(null),
    [messages, setMessages] = useState<Message[]>([])
  const reload = useCallback(
    async () => setEntries((await api<{ entries: Contact[] }>('social')).entries),
    [],
  )
  useEffect(() => {
    run(reload)
  }, [reload, run])
  const change = (op: string, c: Contact) =>
    run(async () => {
      await api('social', { op, user: c.uid })
      await reload()
      if (op === 'block' || op === 'remove') {
        setSelected(null)
        setMessages([])
      }
    })
  const read = (c: Contact) =>
    run(async () => {
      setMessages(
        (await api<{ messages: Message[] }>('social/messages/' + c.uid)).messages.reverse(),
      )
      setSelected(c)
    })
  return (
    <>
      <Section title="我的好友">
        <form
          onSubmit={(e) => {
            const f = fields(e)
            run(async () => {
              await api('social', { op: 'request', handle: f.handle })
              await reload()
            })
          }}
        >
          <label>
            玩家昵称
            <input name="handle" required />
          </label>
          <button>发送好友申请</button>
        </form>
        {entries.map((c, i) => (
          <article key={c.kind + c.uid + i}>
            <div>
              <strong>{c.note || c.handle}</strong>
              <small>
                {
                  (
                    {
                      friend: '好友',
                      incoming: '待处理申请',
                      outgoing: '申请已发出',
                      blocked: '已屏蔽',
                      invite: '房间邀请',
                    } as Record<string, string>
                  )[c.kind]
                }
              </small>
            </div>
            {c.kind === 'friend' && (
              <>
                <button onClick={() => read(c)}>私聊</button>
                <button className="plain" onClick={() => change('block', c)}>
                  屏蔽
                </button>
              </>
            )}
            {c.kind === 'blocked' && <button onClick={() => change('unblock', c)}>取消屏蔽</button>}
            {c.kind === 'incoming' && (
              <>
                <button onClick={() => change('accept', c)}>同意</button>
                <button className="plain" onClick={() => change('decline', c)}>
                  拒绝
                </button>
              </>
            )}
            {c.kind === 'invite' && <a href={tableURL(c.code || '')}>查看房间</a>}
          </article>
        ))}
        <button className="plain" onClick={() => run(reload)}>
          刷新好友列表
        </button>
      </Section>
      {selected && (
        <Section title={'与' + selected.handle + '私聊'}>
          {messages.map((m) => (
            <p key={m.id}>
              {m.sender === profile.uid ? '我' : selected.handle} · {m.text}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              const f = fields(e),
                form = e.currentTarget
              run(async () => {
                await api('social', {
                  op: 'message',
                  user: selected.uid,
                  text: f.text,
                  clientID: crypto.randomUUID(),
                })
                form.reset()
                read(selected)
              })
            }}
          >
            <label>
              消息
              <input name="text" maxLength={500} required />
            </label>
            <button>发送</button>
          </form>
          <button className="plain" onClick={() => read(selected)}>
            刷新消息
          </button>
        </Section>
      )}
    </>
  )
}
function Career({ run }: { run: Do }) {
  const [matches, setMatches] = useState<Match[]>([]),
    [share, setShare] = useState('')
  const reload = useCallback(
    async () => setMatches((await api<{ matches: Match[] }>('career')).matches),
    [],
  )
  useEffect(() => {
    run(reload)
  }, [reload, run])
  return (
    <>
      <CareerStats />
      <Section title="最近战绩">
        {matches.length === 0 && <p>完成一局真人对局后，战报和牌谱会显示在这里。</p>}
        {matches.map((m) => (
          <article key={m.id}>
            <div>
              <strong>
                {m.hero} · {m.winner}
              </strong>
              <small>
                {m.mode} · {m.code} 第 {m.match} 局
              </small>
            </div>
            <a href={'/api/career/replay/' + m.id}>下载牌谱</a>
            {m.hasRuleJournal && <a href={'/api/career/journal/' + m.id}>下载规则日志</a>}
            <a href={'/?review=' + encodeURIComponent(m.id)}>AI 复盘</a>
            <button
              className="plain"
              onClick={() =>
                run(async () => {
                  await api('career/replay/' + m.id, {
                    action: m.favorite ? 'unfavorite' : 'favorite',
                  })
                  await reload()
                })
              }
            >
              {m.favorite ? '移出收藏' : '收藏'}
            </button>
            <button
              onClick={() =>
                run(async () => {
                  const v = await api<{ token: string }>('career/replay/' + m.id, {
                    action: 'share',
                  })
                  setShare(location.origin + '/api/shared/' + v.token)
                })
              }
            >
              分享
            </button>
            <button
              className="plain"
              onClick={() =>
                run(async () => {
                  await api('career/replay/' + m.id, { action: 'unshare' })
                  setShare('')
                })
              }
            >
              撤销分享
            </button>
          </article>
        ))}
        {share && (
          <label>
            终局完整牌谱链接
            <input readOnly value={share} onFocus={(e) => e.target.select()} />
          </label>
        )}
      </Section>
    </>
  )
}
export default function Platform() {
  const [page, setPage] = useState<Page>(
      () =>
        (
          ({
            match: '匹配',
            cup: '赛事',
            community: '社群',
            career: '战绩',
            watch: '观战',
            account: '账号',
            inbox: '通知',
          }) as Record<string, Page>
        )[new URLSearchParams(location.search).get('desk') || ''] || '牌桌',
    ),
    [profile, setProfile] = useState<Profile | null>(null),
    [error, setError] = useState(''),
    [mail, setMail] = useState('')
  const run = useCallback<Do>((action) => {
    setError('')
    void action().catch((e) => setError(e instanceof Error ? e.message : '连接失败'))
  }, [])
  useEffect(() => {
    void api<{ profile: Profile }>('profile')
      .then((v) => setProfile(v.profile))
      .catch(() => {})
    void api<{ body: string }[]>('notices')
      .then((v) => setMail(v[0]?.body || ''))
      .catch(() => {})
  }, [])
  return (
    <PlatformShell
      active="platform"
      section="联机大厅"
      eyebrow="联机平台 · 公开房、排位与社群"
      title="联机大厅"
      edition="联机平台 · 实时对弈"
      userName={profile?.handle}
    >
      {mail && <p className="notice">{mail}</p>}
      <nav aria-label="联机平台">
        {pages.map((t) => (
          <button
            key={t}
            aria-current={page === t ? 'page' : undefined}
            onClick={() => {
              setError('')
              setPage(t)
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {page === '牌桌' ? (
        <Rooms run={run} profile={profile} goMatch={() => setPage('匹配')} />
      ) : page === '账号' || !profile ? (
        <>
          {page !== '账号' && <p>登录后可使用{page}。</p>}
          <Accounts profile={profile} setProfile={setProfile} run={run} />
          {profile && <AccountSettings />}
        </>
      ) : page === '匹配' ? (
        <QueueDesk run={run} />
      ) : page === '好友' ? (
        <>
          <Friends run={run} profile={profile} />
          <Presence />
        </>
      ) : page === '战绩' ? (
        <Career run={run} />
      ) : page === '观战' ? (
        <Watch />
      ) : page === '社群' ? (
        <Community />
      ) : page === '通知' ? (
        <Inbox />
      ) : (
        <CupDesk run={run} />
      )}
    </PlatformShell>
  )
}
