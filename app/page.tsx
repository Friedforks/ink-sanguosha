'use client'
import { rulesetName } from '../game/catalog'

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
const TopBattleHud = lazy(() => import('../components/battle/TopBattleHud').then(m => ({ default:m.TopBattleHud })))
const Battle = lazy(() => import('./game-ui/table').then(m => ({ default:m.Battle })))
const Lobby = lazy(() => import('./game-ui/table').then(m => ({ default:m.Lobby })))
import { RoleNotesProvider } from './game-ui/role-notes'
import { MotionPreferenceControl, MotionPreferenceProvider, useMotionPreference } from './game-ui/motion-preference'
import { Home, Library, Rulebook } from './game-ui/library'
import { Emblem, Icon, type IconName } from './game-ui/visuals'
const Modal = lazy(() => import('./game-ui/dialog').then(m => ({ default:m.Modal })))
const InkSheet = lazy(() => import('./game-ui/ink-sheet').then(m => ({ default:m.InkSheet })))
const ReplayPlayer = lazy(() => import('./game-ui/replay-player'))
const EffectsPreview = lazy(() => import('./game-ui/effects-preview'))
import BackgroundMusic from './game-ui/background-music'
import TableChat from './game-ui/table-chat'
import { GameShell } from './game-ui/game-shell'
import { useShellBridge } from './game-ui/shell-context'
import type { Action, ApiFields, Dialog, Room } from './game-ui/types'
import { watchRoom } from '../lib/room-stream'
import './game-ui/site.css'
import './game-ui/ink-surface.css'
import '../backend/browser/platform.css'

type Page = 'home' | 'heroes' | 'rules' | 'table'
const hasChatWork = (room: Room) => (room.phase === 'lobby' || room.phase === 'playing') &&
  (room.chatReplyPending ?? !!room.chatReplies?.some(reply => reply.state !== 'failed'))
const navigation: { page: Page; label: string; icon: IconName }[] = [
  { page: 'home', label: '对战大厅', icon: 'hall' },
  { page: 'heroes', label: '武将图鉴', icon: 'heroes' },
  { page: 'rules', label: '规则手册', icon: 'book' },
]
function message(err: unknown) {
  return err instanceof Error ? err.message : '连接失败，请稍后重试。'
}
class ApiError extends Error {
  constructor(
    msg: string,
    public status: number,
  ) {
    super(msg)
  }
}
const streamCapable = new WeakSet<Room>()
async function request(op: string, fields: ApiFields): Promise<Room> {
  let res: Response
  try {
    res = await fetch('/api/table', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ op, ...fields }),
      cache: 'no-store',
    })
  } catch {
    throw new ApiError('连接中断，正在尝试恢复。', 0)
  }
  const data = (await res.json().catch(() => null)) as {
    room?: Room
    error?: string
  } | null
  if (!res.ok || !data?.room)
    throw new ApiError(data?.error || '服务器暂时不可用。', res.status)
  if (res.headers.get('X-Ink-Transport') === 'websocket') streamCapable.add(data.room)
  return data.room
}
function sessionCode(value: string) {
  try {
    if (value) sessionStorage.setItem('ink-room', value)
    else sessionStorage.removeItem('ink-room')
  } catch {}
  const url = new URL(location.href)
  if (value) url.searchParams.set('room', value)
  else url.searchParams.delete('room')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
}
export default function GameApp() {
  return <MotionPreferenceProvider><AppShell/></MotionPreferenceProvider>
}
function AppShell() {
  const [page, setPage] = useState<Page>('home')
  const [room, setRoom] = useState<Room | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState('')
  const [network, setNetwork] = useState('')
  const [chatNetwork, setChatNetwork] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('')
  const [streamEnabled, setStreamEnabled] = useState(false)
  const streamLive = useRef(false)
  const [menu, setMenu] = useState(false)
  const [interactive, setInteractive] = useState(false)
  const [replay,setReplay] = useState(false)
  const [preview, setPreview] = useState(false)
  const resumeAfterPreview = useRef<(() => void) | null>(null)
  const deadline = useRef(Infinity)
  const {reduced} = useMotionPreference()
  const current = useRef<Room | null>(null),
    epoch = useRef(0),
    changing = useRef(false),
    viewRef = useRef('')
  const bridge = useShellBridge()
  const exposed = useRef(false)
  const refreshState = useRef<(() => void) | null>(null)
  const chatDriver = useRef<{code:string;me:string;kick:(observed:Room, justSent?:boolean)=>void} | null>(null)
  exposed.current = !bridge?.hallHidden && page === 'table'
  const store = useCallback((r: Room | null) => {
    const previous = current.current
    if (!r || previous?.code !== r.code || streamCapable.has(r)) setStreamEnabled(!!r && streamCapable.has(r))
    if (r && previous?.code === r.code) {
      const before = previous.matchNumber ?? 1, next = r.matchNumber ?? 1
      if (next < before) return
      if (next > before) {
        epoch.current++
        setDialog(d => d && (['player','card','model'].includes(d.type) || d.type==='confirm') ? null : d)
        setError('')
        setToast('')
        setChatNetwork('')
        if (exposed.current) window.scrollTo({top:0, behavior:'instant'})
      }
    }
    const receivedDeadline = r?.decisionDeadline && Number.isFinite(r.serverNow)
      ? performance.now() + r.decisionDeadline - r.serverNow : Infinity
    deadline.current = r && previous?.code === r.code && previous.matchNumber === r.matchNumber && previous.decision?.id === r.decision?.id &&
      previous.decisionDeadline === r.decisionDeadline
      ? Math.min(deadline.current, receivedDeadline) : receivedDeadline
    current.current = r
    setRoom(r)
  }, [])
  useEffect(() => {
    if (!bridge) return
    bridge.setActiveRoom(
      room && room.phase !== 'closed'
        ? { code: room.code, phase: room.phase, mode: room.mode }
        : null,
    )
  }, [bridge, room])
  useEffect(() => {
    if (!bridge?.hallHidden && page === 'table') refreshState.current?.()
  }, [bridge?.hallHidden, page])
  useEffect(() => {
    if (!bridge) return
    return bridge.onHallCommand((cmd) => {
      if (cmd.kind === 'tab') {
        setPage(cmd.tab)
        setMenu(false)
        setError('')
        window.scrollTo({ top: 0, behavior: 'instant' })
        return
      }
      if (cmd.kind === 'create') {
        setPage('home')
        setMenu(false)
        setError('')
        setDialog({ type: 'create' })
        return
      }
      if (cmd.kind === 'join') {
        setPage('home')
        setMenu(false)
        setError('')
        setDialog({ type: 'join', initial: cmd.code })
        return
      }
      if (cmd.kind === 'openRoom') {
        if (current.current?.code === cmd.code) {
          setPage('table')
          setMenu(false)
          setError('')
          return
        }
        void request('state', { code: cmd.code, visible: true })
          .then((r) => {
            store(r)
            setPage('table')
            sessionCode(r.code)
          })
          .catch(() => {
            setPage('home')
            setDialog({ type: 'join', initial: cmd.code })
          })
      }
    })
  }, [bridge, store])
  function go(to: Page) {
    setPage(to)
    setMenu(false)
    setError('')
    if (typeof window !== 'undefined') {
      const url = new URL(location.href)
      if (to === 'table') {
        url.searchParams.delete('tab')
      } else if (to === 'home') {
        url.searchParams.delete('tab')
      } else {
        url.searchParams.set('tab', to)
      }
      history.replaceState(null, '', url.pathname + url.search + url.hash)
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function open(d: Dialog) {
    setError('')
    setDialog(d)
    setMenu(false)
  }
  const reset = useCallback(() => {
    epoch.current++
    streamLive.current = false
    viewRef.current = ''
    setView('')
    store(null)
    setPage('home')
    sessionCode('')
    setNetwork('')
  }, [store])
  useEffect(() => {
    let alive = true
    setInteractive(true)
    const search = new URLSearchParams(location.search)
    const tab = search.get('tab')
    if (tab === 'heroes' || tab === 'rules' || tab === 'home') {
      setPage(tab)
    }
    let code = search.get('room')?.toUpperCase() || ''
    const invited = !!code
    try {
      setNickname(localStorage.getItem('ink-name') || '')
      if (!code && !tab) code = sessionStorage.getItem('ink-room') || ''
    } catch {}
    const restoreRoom = () => {
      if (!code) return
      request('state', { code, visible: false })
        .then((r) => {
          if (!alive) return
          store(r)
          setPage('table')
          sessionCode(r.code)
        })
        .catch((e) => {
          if (!alive) return
          if (invited) {
            setDialog({ type: 'join', initial: code })
            if (e instanceof ApiError && ![401, 403].includes(e.status))
              setError(e.message)
          } else if (
            e instanceof ApiError &&
            [403, 404, 410].includes(e.status)
          )
            sessionCode('')
          else setNetwork(message(e))
        })
    }
    if (!invited && search.get('demo') === 'replay') {
      setReplay(true);resumeAfterPreview.current = restoreRoom
    } else if (!invited && search.get('demo') === 'effects') {
      setPreview(true)
      resumeAfterPreview.current = restoreRoom
    } else restoreRoom()
    return () => {
      alive = false
      resumeAfterPreview.current = null
    }
  }, [store])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(id)
  }, [toast])
  const roomCode = room?.code
  const roomMember = room?.me
  const matchNumber = room?.matchNumber ?? 1
  const matchKey = roomCode + '/' + matchNumber
  useEffect(() => {
    if (!streamEnabled || !roomCode || !roomMember || page !== 'table' || typeof WebSocket === 'undefined') return
    const isCurrent = () => exposed.current && current.current?.code === roomCode && viewRef.current === view
    const stop = watchRoom(roomCode, view, r => {
      if (!isCurrent()) return
      streamLive.current = true
      store(r)
      setNetwork('')
    }, () => { streamLive.current = false }, err => {
      if (isCurrent()) { reset(); setToast(err) }
    })
    return () => { stop(); streamLive.current = false }
  }, [streamEnabled, roomCode, roomMember, page, view, store, reset])
  useEffect(() => {
    setChatNetwork('')
    if (!roomCode || !roomMember) return
    let inFlight = 0, nextAttempt = 0, failures = 0
    const driver = {code:roomCode, me:roomMember, kick}
    chatDriver.current = driver
    function stillHere() {
      return chatDriver.current === driver && current.current?.code === roomCode && current.current?.me === roomMember && (current.current?.matchNumber ?? 1) === matchNumber
    }
    function kick(observed:Room, justSent = false) {
      const pendingSeats = new Set(observed.chatReplies?.filter(r=>r.state!=='failed').map(r=>r.seat))
      const capacity = Math.max(1,Math.min(2,pendingSeats.size))
      if (streamLive.current || !stillHere() || document.hidden || inFlight >= capacity ||
          (performance.now() < nextAttempt && (!justSent || failures > 0))) return
      inFlight++
      nextAttempt = performance.now() + 900
      void request('chatTick', {code:roomCode,matchNumber}).then(() => {
        if (!stillHere()) return
        failures = 0
        nextAttempt = performance.now() + 900
        setChatNetwork('')
        // A model call can span multiple turns or a spectator view change. Read current state afresh.
        refreshState.current?.()
      }).catch(e => {
        if (!stillHere()) return
        failures++
        nextAttempt = performance.now() + Math.min(16000, 1000 * 2 ** Math.min(4, failures))
        setChatNetwork('模型回复暂未连接，正在重试。' + message(e))
      }).finally(() => { inFlight-- })
    }
    return () => { if (chatDriver.current === driver) chatDriver.current = null }
  }, [roomCode, roomMember, matchNumber])
  useEffect(() => {
    if (room && hasChatWork(room)) chatDriver.current?.kick(room)
    else setChatNetwork('')
  }, [room])
  useEffect(() => {
    if (!roomCode) return
    let gone = false,
      reading = false,
      ticking = false,
      refreshAgain = false,
      revision = 0
    const isVisible = () => !document.hidden && exposed.current
    const fields = (): ApiFields => ({
      code: roomCode,
      visible: isVisible(),
      viewAs:
        viewRef.current === 'all'
          ? 'all'
          : viewRef.current !== ''
            ? Number(viewRef.current)
            : undefined,
    })
    async function sync() {
      if (gone || reading || changing.current || document.hidden || streamLive.current) return
      reading = true
      const started = epoch.current, readAt = revision
      try {
        const r = await request('state', fields())
        if (gone || readAt !== revision || started !== epoch.current || changing.current || streamLive.current) return
        store(r)
        setNetwork('')
        if (
          isVisible() &&
          !ticking &&
          !r.paused &&
          r.phase === 'playing' &&
          (r.modelPending ?? (r.pendingSeat !== null && r.seats[r.pendingSeat]?.kind === 'model'))
        ) {
          ticking = true
          void request('tick', {...fields(),matchNumber:r.matchNumber??1})
            .catch((e) => {
              if (!gone && started === epoch.current) setNetwork(message(e))
            })
            .finally(() => {
              ticking = false
            })
        }
      } catch (e) {
        if (!gone && !streamLive.current && readAt === revision && started === epoch.current) {
          if (e instanceof ApiError && [404, 410, 403].includes(e.status)) {
            reset()
            setToast(e.message)
          } else setNetwork(message(e))
        }
      } finally {
        reading = false
        if (refreshAgain && !gone) {
          refreshAgain = false
          void sync()
        }
      }
    }
    const refresh = () => {
      revision++
      if (reading) refreshAgain = true
      else void sync()
    }
    refreshState.current = refresh
    void sync()
    const id = setInterval(sync, 1300)
    document.addEventListener('visibilitychange', sync)
    return () => {
      gone = true
      if (refreshState.current === refresh) refreshState.current = null
      clearInterval(id)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [roomCode, view, store, reset])
  const sendSocial: Action = async (op, fields = {}) => {
    const driver = chatDriver.current
    if (!['chat','emote'].includes(op) || !driver) return false
    const result = await request(op, {code:driver.code, matchNumber:current.current?.matchNumber??1, ...fields})
    if (chatDriver.current !== driver || current.current?.code !== driver.code || current.current.me !== driver.me) return false
    if (op==='chat' && hasChatWork(result)) driver.kick(result,true)
    refreshState.current?.()
    return true
  }
  const submit: Action = async (op, fields = {}) => {
    if (changing.current) return false
    epoch.current++
    changing.current = true
    setBusy(true)
    setError('')
    const fresh = op === 'create' || op === 'join'
    try {
      const vf = viewRef.current
      const r = await request(op, {
        code: current.current?.code,
        matchNumber: fresh ? undefined : current.current?.matchNumber ?? 1,
        viewAs:
          !fresh && vf !== '' ? (vf === 'all' ? 'all' : Number(vf)) : undefined,
        ...fields,
      })
      if (op === 'leave' || op === 'close') {
        reset()
        setToast(op === 'close' ? '房间已解散' : '已离开房间')
        return true
      }
      if (fresh) {
        viewRef.current = ''
        setView('')
        setPage('table')
        sessionCode(r.code)
        setNickname(r.me)
        try {
          localStorage.setItem('ink-name', r.me)
        } catch {}
      }
      if (fresh || (!streamLive.current && vf === viewRef.current)) store(r)
      setNetwork('')
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      changing.current = false
      setBusy(false)
    }
  }
  const run: Action = async (op, fields = {}) => {
    if (op === 'emote') return sendSocial(op, fields)
    if (op !== 'act') return submit(op, fields)
    const r = current.current
    const d = r?.decision
    if (!r || !d || d.id !== fields.decisionId || r.phase !== 'playing' || r.paused ||
        !exposed.current || changing.current || performance.now() >= deadline.current ||
        !r.seats.some(s => s.mine && s.kind === 'human' && s.index === d.seat)) return false
    const id = fields.optionId
    const layout = id === 'stargaze-layout' && d.skillUI?.mode === 'stargaze'
    const batch = id === 'cards-batch' && !!d.multiCards
    if (!layout && !batch && !d.options.some(o => o.id === id)) return false
    return submit(op, fields)
  }
  function changeView(v: string) {
    if (viewRef.current === v) return
    streamLive.current = false
    epoch.current++
    viewRef.current = v
    setView(v)
    setRoom((r) =>
      r
        ? {
            ...r,
            decision: null,
            game: r.game
              ? {
                  ...r.game,
                  players: r.game.players.map((p) => ({
                    ...p,
                    hand: undefined,
                    role: p.role === '主公' ? '主公' : undefined,
                  })),
                }
              : null,
          }
        : r,
    )
  }
  async function copy() {
    if (!room) return
    const url = new URL(location.href)
    url.searchParams.set('room', room.code)
    try {
      await navigator.clipboard.writeText(url.href)
      setToast('已复制房间邀请链接')
    } catch {
      setToast('邀请码：' + room.code)
    }
  }
  function closePreview() {
    setPreview(false)
    const url = new URL(location.href)
    if (['effects','replay'].includes(url.searchParams.get('demo')??'')) {
      url.searchParams.delete('demo')
      history.replaceState(null, '', url.pathname + url.search + url.hash)
    }
    const resume = resumeAfterPreview.current
    resumeAfterPreview.current = null
    resume?.()
  }
  useEffect(() => {
    if (!menu) return
    const mobile = matchMedia('(max-width:680px)')
    const resize = () => { if (!mobile.matches) setMenu(false) }
    mobile.addEventListener('change', resize)
    return () => mobile.removeEventListener('change', resize)
  }, [menu])
  const sidebar = <>
        <button
          className="wordmark"
          onClick={() => go('home')}
          aria-label="墨阵三国杀首页"
        >
          <Emblem />
          <span>
            <strong>
              墨阵<span>三国杀</span>
            </strong>
            <small>INK SANGUOSHA</small>
          </span>
        </button>
        <nav aria-label="主导航">
          {navigation.map((n) => (
            <button
              key={n.page}
              aria-label={n.label}
              title={n.label}
              className={'nav-link' + (page === n.page ? ' active' : '')}
              onClick={() => go(n.page)}
              aria-current={page === n.page ? 'page' : undefined}
            >
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </button>
          ))}
          {room && (
            <button
              aria-label="我的牌桌"
              title="我的牌桌"
              className={'nav-link' + (page === 'table' ? ' active' : '')}
              onClick={() => go('table')}
            >
              <Icon name="swords" />
              <span>我的牌桌</span>
            </button>
          )}
          {interactive && document.documentElement.dataset.host === 'go' && (
            <div className="nav-group" role="group" aria-label="联机与训练">
              <div className="nav-group-label">联机平台</div>
              <a className="nav-link" href="?platform=1" aria-label="联机大厅" title="公开房、排位匹配、赛事与社群">
                <Icon name="users" />
                <span>联机大厅</span>
              </a>
              <a className="nav-link" href="?practice=1" aria-label="练习与残局" title="单人自由练习、教学与每周残局">
                <Icon name="fan" />
                <span>练习与残局</span>
              </a>
              <a className="nav-link" href="?balance=1" aria-label="武将胜率统计" title="全服胜率、出场率与赛季禁将">
                <Icon name="cards" />
                <span>武将胜率</span>
              </a>
            </div>
          )}
          <a className="nav-link" href="https://github.com/Friedforks/ink-sanguosha" aria-label="开源牌局引擎" title="开源牌局引擎" target="_blank" rel="noreferrer"><Icon name="scroll"/><span>开源牌局引擎</span></a>
        </nav>
        <div className="side-bottom">
          <MotionPreferenceControl placement="sidebar"><Icon name="bolt" size={16}/></MotionPreferenceControl>
          <div className="profile">
            <span className="profile-icon">
              <Icon name="user" size={19} />
            </span>
            <span>
              <strong>{room?.me || nickname || '访客'}</strong>
              <small>
                {room?.host ? '房主' : room ? '房间成员' : '未入席'}
              </small>
            </span>
          </div>
        </div>
  </>
  const section =
    page === 'table'
      ? '我的牌桌'
      : navigation.find((n) => n.page === page)?.label || '对战大厅'
  const match = page === 'table' && room?.game && room.phase !== 'lobby' && room.phase !== 'closed' ? room : null
  const props = room ? { room, run, open, busy, copy } : null
  const stageBody = (
    <>
      {network && (
        <div className="inline-error" role="status">
          {network}
        </div>
      )}
      {error && !dialog && (
        <div className="inline-error" role="alert">
          {error}
          <button aria-label="关闭提示" onClick={() => setError('')}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      {page === 'home' && (
        <Home
          interactive={interactive}
          open={open}
          showHeroes={() => go('heroes')}
          previewEffects={() => setPreview(true)} openReplay={() => setReplay(true)}
          activeRoom={room?.code}
          backRoom={() => go('table')}
        />
      )}
      {page === 'heroes' && <Library open={open} />}
      {page === 'rules' && <Rulebook open={open} />}
      {page === 'table' && props && (
        <Suspense fallback={<div className="table-loading" role="status">正在载入牌桌…</div>}>
          {props.room.phase === 'lobby' ? (
            <Lobby {...props} />
          ) : props.room.game ? (
            <Battle key={matchKey} {...props} viewAs={view} openReplay={() => setReplay(true)} />
          ) : (
            <p>房间已关闭</p>
          )}
          {!match && <div className="room-exit">
            <button
              className="text-action"
              onClick={() => open({ type: 'confirm', op: 'leave' })}
            >
              离开房间
            </button>
            {props.room.host && (
              <button
                className="text-action danger"
                onClick={() => open({ type: 'confirm', op: 'close' })}
              >
                解散房间
              </button>
            )}
          </div>}
        </Suspense>
      )}
    </>
  )
  const activeNick = nickname || bridge?.authUser?.handle || ''
  const overlays = (
    <>
      {dialog && (
        <Suspense fallback={null}><Modal
          key={dialog.type + '-' + dialog.index + '-' + dialog.op}
          data={dialog}
          nickname={activeNick}
          room={room}
          run={run}
          busy={busy}
          error={error}
          close={() => {
            setDialog(null)
            setError('')
          }}
        /></Suspense>
      )}
      {replay && <Suspense fallback={null}><ReplayPlayer room={room?{code:room.code,match:room.matchNumber??1,started:!!room.game}:undefined} close={()=>{setReplay(false);closePreview()}}/></Suspense>}
      {preview && <Suspense fallback={null}><EffectsPreview close={closePreview}/></Suspense>}
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={17} />
          {toast}
        </div>
      )}
    </>
  )
  return (
    <RoleNotesProvider room={room}>
      {match ? (
        <div
          className={
            'ink-app' +
            (menu ? ' menu-open' : '') + ' in-match' +
            (reduced ? ' reduce-motion' : '')
          }
        >
          {menu && <Suspense fallback={null}><InkSheet title="主导航" className="ink-nav-drawer sidebar" close={() => setMenu(false)}>
            <button type="button" className="ink-menu-close icon-btn" aria-label="关闭菜单" data-initial-focus onClick={() => setMenu(false)}><Icon name="close"/></button>
            {sidebar}
          </InkSheet></Suspense>}
          <aside className="sidebar">
            {sidebar}
          </aside>
          <div className="main-col">
            <header className="topbar battle-hud">
              <Suspense fallback={<span>牌桌</span>}><TopBattleHud key={matchKey} room={match} home={() => go('home')} openReplay={() => setReplay(true)}
                copy={copy} open={open} view={view} setView={changeView}/></Suspense>
              {room && room.phase !== 'closed' && <TableChat key={matchKey + ':' + room.me}
                room={room} send={sendSocial} chatNetwork={chatNetwork}/>}
              <div className="music-slot">
                <BackgroundMusic scene={room?.phase === 'playing' ? 'battle' : 'lobby'}
                  roomCode={room?.game ? matchKey : undefined}
                  winner={room?.game?.winner}/>
              </div>
              <span className="top-edition">
                <span />
                {rulesetName(match.ruleset)}
              </span>
            </header>
            <main className="main-content">{stageBody}</main>
          </div>
          {overlays}
        </div>
      ) : (
        <div className={reduced ? 'reduce-motion' : undefined}>
          <GameShell
            active={page}
            section={section}
            hideHeader
            withMotionProvider={false}
            wrapPlatformContent={false}
            hasActiveRoom={!!room && room.phase !== 'closed'}
            activeRoomCode={room?.code}
            onSelectLocalTab={go}
            edition={room && page === 'table' ? rulesetName(room.ruleset) : '墨阵正统'}
            userName={room?.me || activeNick || null}
            userRole={room?.host ? '房主' : room ? '房间成员' : '未入席'}
            topbarExtra={
              <>
                {room && room.phase !== 'closed' && (
                  <TableChat key={matchKey + ':' + room.me} room={room} send={sendSocial} chatNetwork={chatNetwork} />
                )}
                <div className="music-slot">
                  <BackgroundMusic
                    scene={page === 'table' && room?.phase === 'playing' ? 'battle' : 'lobby'}
                    roomCode={page === 'table' && room?.game ? matchKey : undefined}
                    winner={room?.game?.winner}
                  />
                </div>
              </>
            }
          >
            {stageBody}
          </GameShell>
          {overlays}
        </div>
      )}
    </RoleNotesProvider>
  )
}
