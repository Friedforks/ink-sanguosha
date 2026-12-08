import { useEffect, useState, type ReactNode } from 'react'
import { MotionPreferenceControl, MotionPreferenceProvider } from './motion-preference'
import { Emblem, Icon } from './visuals'

export type GameSection =
  | 'home'
  | 'platform'
  | 'practice'
  | 'balance'
  | 'heroes'
  | 'rules'
  | 'table'
  | 'review'
  | 'admin'

export function GameShell({
  active,
  eyebrow,
  title,
  subtitle,
  edition = '墨阵正统',
  userName,
  userRole,
  topbarExtra,
  hideHeader = false,
  hasActiveRoom = false,
  onSelectLocalTab,
  wrapPlatformContent = true,
  withMotionProvider = true,
  children,
}: {
  active: GameSection
  section?: string
  eyebrow?: string
  title?: string
  subtitle?: string
  edition?: string
  userName?: string | null
  userRole?: string
  topbarExtra?: ReactNode
  hideHeader?: boolean
  hasActiveRoom?: boolean
  onSelectLocalTab?: (tab: 'home' | 'heroes' | 'rules' | 'table') => void
  wrapPlatformContent?: boolean
  withMotionProvider?: boolean
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [storedName] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem('ink-name') || '' : ''
    } catch {
      return ''
    }
  })

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const displayName = userName || storedName || '访客'
  const displayRole = userRole ?? (userName ? '已入籍' : '未入籍')

  const pickLocal = (tab: 'home' | 'heroes' | 'rules' | 'table') => {
    setMenuOpen(false)
    onSelectLocalTab?.(tab)
  }

  const brandNode = onSelectLocalTab ? (
    <button
      type="button"
      className="game-brand"
      aria-label="墨阵三国杀首页"
      onClick={() => pickLocal('home')}
    >
      <Emblem small />
      <span>
        <strong>墨阵 · 三国杀</strong>
        <small>INK SANGUOSHA</small>
      </span>
    </button>
  ) : (
    <a className="game-brand" href="?tab=home" aria-label="墨阵三国杀首页">
      <Emblem small />
      <span>
        <strong>墨阵 · 三国杀</strong>
        <small>INK SANGUOSHA</small>
      </span>
    </a>
  )

  const hallLinks = (
    <>
      {onSelectLocalTab ? (
        <button
          type="button"
          className={'game-nav-link' + (active === 'home' ? ' active' : '')}
          aria-current={active === 'home' ? 'page' : undefined}
          onClick={() => pickLocal('home')}
        >
          <Icon name="hall" size={16} />
          <span>对战大厅</span>
        </button>
      ) : (
        <a
          className={'game-nav-link' + (active === 'home' ? ' active' : '')}
          aria-current={active === 'home' ? 'page' : undefined}
          href="?tab=home"
        >
          <Icon name="hall" size={16} />
          <span>对战大厅</span>
        </a>
      )}
      {hasActiveRoom && onSelectLocalTab && (
        <button
          type="button"
          className={'game-nav-link' + (active === 'table' ? ' active' : '')}
          aria-current={active === 'table' ? 'page' : undefined}
          onClick={() => pickLocal('table')}
        >
          <Icon name="swords" size={16} />
          <span>我的牌桌</span>
        </button>
      )}
      <a
        className={'game-nav-link' + (active === 'platform' || active === 'review' ? ' active' : '')}
        aria-current={active === 'platform' ? 'page' : undefined}
        href="?platform=1"
      >
        <Icon name="users" size={16} />
        <span>联机酒馆</span>
      </a>
      <a
        className={'game-nav-link' + (active === 'practice' ? ' active' : '')}
        aria-current={active === 'practice' ? 'page' : undefined}
        href="?practice=1"
      >
        <Icon name="fan" size={16} />
        <span>演武残局</span>
      </a>
      <a
        className={'game-nav-link' + (active === 'balance' ? ' active' : '')}
        aria-current={active === 'balance' ? 'page' : undefined}
        href="?balance=1"
      >
        <Icon name="crown" size={16} />
        <span>将星榜</span>
      </a>
      {onSelectLocalTab ? (
        <button
          type="button"
          className={'game-nav-link' + (active === 'heroes' ? ' active' : '')}
          aria-current={active === 'heroes' ? 'page' : undefined}
          onClick={() => pickLocal('heroes')}
        >
          <Icon name="heroes" size={16} />
          <span>武将图鉴</span>
        </button>
      ) : (
        <a
          className={'game-nav-link' + (active === 'heroes' ? ' active' : '')}
          aria-current={active === 'heroes' ? 'page' : undefined}
          href="?tab=heroes"
        >
          <Icon name="heroes" size={16} />
          <span>武将图鉴</span>
        </a>
      )}
      {onSelectLocalTab ? (
        <button
          type="button"
          className={'game-nav-link' + (active === 'rules' ? ' active' : '')}
          aria-current={active === 'rules' ? 'page' : undefined}
          onClick={() => pickLocal('rules')}
        >
          <Icon name="book" size={16} />
          <span>规则书</span>
        </button>
      ) : (
        <a
          className={'game-nav-link' + (active === 'rules' ? ' active' : '')}
          aria-current={active === 'rules' ? 'page' : undefined}
          href="?tab=rules"
        >
          <Icon name="book" size={16} />
          <span>规则书</span>
        </a>
      )}
    </>
  )

  const shell = (
    <div className={'game-shell' + (menuOpen ? ' menu-open' : '')}>
      <div className="game-horizon" aria-hidden="true" />
      {menuOpen && (
        <button
          type="button"
          className="game-drawer-scrim"
          aria-label="关闭导航菜单"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className="game-drawer" aria-label="移动端菜单">
        <div className="game-drawer-head">
          {brandNode}
          <button
            type="button"
            className="game-icon-btn"
            aria-label="关闭菜单"
            onClick={() => setMenuOpen(false)}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <nav className="game-drawer-nav" aria-label="主导航">
          {hallLinks}
          <a
            className="game-nav-link"
            href="https://github.com/Friedforks/ink-sanguosha"
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="scroll" size={16} />
            <span>开源引擎</span>
          </a>
        </nav>
        <div className="game-drawer-foot">
          <MotionPreferenceControl placement="table">
            <Icon name="bolt" size={15} />
          </MotionPreferenceControl>
          <a className="player-seal" href="?platform=1&desk=account">
            <span className="player-seal-mark">
              <Icon name="user" size={16} />
            </span>
            <span>
              <strong>{displayName}</strong>
              <small>{displayRole}</small>
            </span>
          </a>
        </div>
      </aside>

      <header className="game-topbar">
        <div className="game-topbar-inner">
          <button
            type="button"
            className="game-mobile-trigger"
            aria-label="打开导航菜单"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Icon name="menu" size={18} />
          </button>
          {brandNode}
          <nav className="game-nav" aria-label="游戏大厅导航">
            {hallLinks}
          </nav>
          <div className="game-topbar-right">
            {topbarExtra && <div className="game-topbar-extra">{topbarExtra}</div>}
            <span className="game-edition-pill">
              <i aria-hidden="true" />
              {edition}
            </span>
            <div className="game-motion-wrap">
              <MotionPreferenceControl placement="table">
                <Icon name="bolt" size={14} />
              </MotionPreferenceControl>
            </div>
            <a className="player-seal" href="?platform=1&desk=account" title="查看名帖与账号">
              <span className="player-seal-mark">
                <Icon name="user" size={15} />
              </span>
              <span>
                <strong>{displayName}</strong>
                <small>{displayRole}</small>
              </span>
            </a>
          </div>
        </div>
      </header>

      <main className="game-stage">
        <div className="game-container page-in">
          {!hideHeader && title && (
            <header className="game-stage-header">
              {eyebrow && (
                <div className="game-stage-eyebrow">
                  <span aria-hidden="true" />
                  {eyebrow}
                </div>
              )}
              <h1>{title}</h1>
              {subtitle && <p className="game-stage-sub">{subtitle}</p>}
            </header>
          )}
          {wrapPlatformContent ? <div className="ink-platform">{children}</div> : children}
        </div>
      </main>
    </div>
  )

  return withMotionProvider ? <MotionPreferenceProvider>{shell}</MotionPreferenceProvider> : shell
}
