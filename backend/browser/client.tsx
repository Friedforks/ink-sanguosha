import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import GameApp from '../../app/page'
import {
  ShellContext,
  type ActiveRoomSummary,
  type AuthProfile,
  type HallCommand,
  type ShellBridge,
} from '../../app/game-ui/shell-context'
import { api } from './platform-request'
import { maintainSession } from './session'
import '../../app/globals.css'

type Section = 'balance' | 'admin' | 'review' | 'practice' | 'platform' | 'hall'

function resolveSection(search: string): Section {
  const query = new URLSearchParams(search)
  if (query.has('balance')) return 'balance'
  if (query.has('admin')) return 'admin'
  if (query.has('review')) return 'review'
  if (query.has('practice')) return 'practice'
  if (query.has('platform')) return 'platform'
  return 'hall'
}

const loaders: Record<Exclude<Section, 'hall'>, () => Promise<{ default: ComponentType }>> = {
  platform: () => import('./platform'),
  practice: () => import('./practice'),
  balance: () => import('./balance'),
  review: () => import('./review'),
  admin: () => import('./moderation'),
}

const cachedScreens: Partial<Record<Exclude<Section, 'hall'>, ComponentType>> = {}

function preloadScreen(sec: Exclude<Section, 'hall'>, onReady?: () => void) {
  if (cachedScreens[sec]) return
  void loaders[sec]().then((mod) => {
    cachedScreens[sec] = mod.default
    onReady?.()
  })
}

void maintainSession()

function UnifiedClient() {
  const [search, setSearch] = useState(() => location.search)
  const [authUser, setAuthUser] = useState<AuthProfile | null>(null)
  const [activeRoom, setActiveRoom] = useState<ActiveRoomSummary | null>(() => {
    try {
      const urlRoom = new URLSearchParams(location.search).get('room')?.toUpperCase() || ''
      const saved = urlRoom || sessionStorage.getItem('ink-room')?.toUpperCase() || ''
      return saved ? { code: saved, phase: 'lobby' } : null
    } catch {
      return null
    }
  })
  // Keep context identities stable while a room is being polled. Passing freshly
  // built summaries back into the provider would otherwise restart effects that
  // depend on the bridge (notably the tavern), causing a render/request loop.
  const updateAuthUser = useCallback((next: AuthProfile | null) => {
    setAuthUser(prev => {
      if (prev === next) return prev
      if (!prev || !next) return next
      if (prev.uid === next.uid && prev.handle === next.handle && prev.signature === next.signature) return prev
      return next
    })
  }, [])
  const updateActiveRoom = useCallback((next: ActiveRoomSummary | null) => {
    setActiveRoom(prev => {
      if (prev === next) return prev
      if (!prev || !next) return next
      if (prev.code === next.code && prev.phase === next.phase && prev.mode === next.mode) return prev
      return next
    })
  }, [])
  const [, bumpCache] = useState(0)
  const cmdSeq = useRef(0)
  const listenerRef = useRef<((cmd: HallCommand) => void) | null>(null)
  const queuedRef = useRef<HallCommand[]>([])

  const section = resolveSection(search)
  const hallHidden = section !== 'hall'
  const activeRoomCode = activeRoom?.code || ''

  const issueCommand = useCallback(
    (cmd:
      | { kind: 'tab'; tab: 'home' | 'heroes' | 'rules' | 'table' }
      | { kind: 'create' }
      | { kind: 'join'; code?: string }
      | { kind: 'openRoom'; code: string }) => {
      cmdSeq.current += 1
      const full = { ...cmd, id: cmdSeq.current } as HallCommand
      if (listenerRef.current) listenerRef.current(full)
      else queuedRef.current.push(full)
    },
    [],
  )

  const onHallCommand = useCallback((listener: (cmd: HallCommand) => void) => {
    listenerRef.current = listener
    if (queuedRef.current.length > 0) {
      const pending = queuedRef.current.splice(0)
      queueMicrotask(() => {
        if (listenerRef.current === listener) pending.forEach(listener)
      })
    }
    return () => {
      if (listenerRef.current === listener) listenerRef.current = null
    }
  }, [])

  // Preload platform & auxiliary screens right after initial mount for instant zero-flash tab switches.
  useEffect(() => {
    const notify = () => bumpCache((v) => v + 1)
    const initialSec = resolveSection(location.search)
    if (initialSec !== 'hall') preloadScreen(initialSec, notify)
    const timer = window.setTimeout(() => {
      ;(Object.keys(loaders) as Array<Exclude<Section, 'hall'>>).forEach((k) =>
        preloadScreen(k, notify),
      )
    }, 50)
    return () => window.clearTimeout(timer)
  }, [])

  // Keep auth profile synced across all tabs and auth state changes.
  useEffect(() => {
    let alive = true
    const loadProfile = () => {
      void api<{ profile: AuthProfile }>('profile')
        .then((res) => {
          if (alive) setAuthUser(res.profile)
        })
        .catch(() => {
          if (alive) setAuthUser(null)
        })
    }
    loadProfile()
    window.addEventListener('ink-auth-changed', loadProfile)
    return () => {
      alive = false
      window.removeEventListener('ink-auth-changed', loadProfile)
    }
  }, [])

  const applyUrlToHall = useCallback(
    (nextSearch: string) => {
      const target = resolveSection(nextSearch)
      if (target !== 'hall') {
        preloadScreen(target, () => bumpCache((v) => v + 1))
        return
      }
      const q = new URLSearchParams(nextSearch)
      const roomCode = q.get('room')?.toUpperCase() || ''
      const tab = q.get('tab')
      if (roomCode && !tab) {
        issueCommand({ kind: 'openRoom', code: roomCode })
      } else if (tab === 'heroes' || tab === 'rules' || tab === 'home') {
        issueCommand({ kind: 'tab', tab })
      } else {
        issueCommand({ kind: 'tab', tab: 'home' })
      }
    },
    [issueCommand],
  )

  const navigate = useCallback(
    (href: string) => {
      const next = new URL(href, location.origin)
      const nextUrl = next.pathname + next.search + next.hash
      if (next.search !== location.search || next.pathname !== location.pathname) {
        history.pushState(null, '', nextUrl)
        setSearch(next.search)
      }
      applyUrlToHall(next.search)
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [applyUrlToHall],
  )

  const returnToRoom = useCallback(() => {
    const url = new URL(location.href)
    url.search = ''
    if (activeRoomCode) url.searchParams.set('room', activeRoomCode)
    const nextUrl = url.pathname + url.search
    history.pushState(null, '', nextUrl)
    setSearch(url.search)
    issueCommand({ kind: 'tab', tab: 'table' })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [activeRoomCode, issueCommand])

  const openCreateRoom = useCallback(() => {
    const url = new URL(location.href)
    url.search = ''
    history.pushState(null, '', url.pathname)
    setSearch('')
    issueCommand({ kind: 'create' })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [issueCommand])

  // Handle browser back/forward navigation smoothly inside the SPA.
  useEffect(() => {
    const onPop = () => {
      setSearch(location.search)
      applyUrlToHall(location.search)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [applyUrlToHall])

  // Intercept same-origin page navigation links to prevent white flash reloads.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return
      const target = e.target instanceof Element ? e.target.closest('a') : null
      if (!target) return
      const href = target.getAttribute('href')
      if (!href || href.startsWith('#') || target.target === '_blank' || target.hasAttribute('download'))
        return
      const url = new URL(href, location.href)
      if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return
      if (url.pathname === '/' || url.pathname === location.pathname) {
        e.preventDefault()
        navigate(url.pathname + url.search + url.hash)
      }
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [navigate])

  const bridge = useMemo<ShellBridge>(
    () => ({
      authUser,
      setAuthUser: updateAuthUser,
      activeRoom,
      setActiveRoom: updateActiveRoom,
      search,
      hallHidden,
      onHallCommand,
      navigate,
      returnToRoom,
      openCreateRoom,
    }),
    [
      authUser,
      activeRoom,
      updateAuthUser,
      updateActiveRoom,
      search,
      hallHidden,
      onHallCommand,
      navigate,
      returnToRoom,
      openCreateRoom,
    ],
  )

  const ActiveScreen = section !== 'hall' ? cachedScreens[section] : undefined

  return (
    <ShellContext.Provider value={bridge}>
      <div hidden={hallHidden}>
        <GameApp />
      </div>
      {section !== 'hall' && (ActiveScreen ? <ActiveScreen /> : <div className="game-shell" />)}
    </ShellContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<UnifiedClient />)
