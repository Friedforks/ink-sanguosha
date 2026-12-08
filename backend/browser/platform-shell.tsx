import { useEffect, useState, type ReactNode } from 'react'
import { MotionPreferenceControl, MotionPreferenceProvider } from '../../app/game-ui/motion-preference'
import { Emblem, Icon } from '../../app/game-ui/visuals'
import '../../app/game-ui/site.css'
import '../../app/game-ui/ink-surface.css'
import './platform.css'

export type PlatformSection = 'platform' | 'practice' | 'balance' | 'review' | 'admin'

export function PlatformShell({
  active,
  section,
  eyebrow,
  title,
  subtitle,
  edition = '联机平台',
  userName,
  userRole,
  topbarExtra,
  children,
}: {
  active: PlatformSection
  section: string
  eyebrow: string
  title: string
  subtitle?: string
  edition?: string
  userName?: string | null
  userRole?: string
  topbarExtra?: ReactNode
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
  const displayRole = userRole ?? (userName ? '已登录' : '未登录')

  return (
    <MotionPreferenceProvider>
      <div className={'ink-app' + (menuOpen ? ' menu-open' : '')}>
        {menuOpen && (
          <button
            type="button"
            className="mobile-scrim"
            aria-label="关闭导航菜单"
            onClick={() => setMenuOpen(false)}
          />
        )}
        <aside className="sidebar" aria-label="站点导航">
          <a className="wordmark" href="?tab=home" aria-label="墨阵三国杀首页">
            <Emblem />
            <span>
              <strong>
                墨阵<span>三国杀</span>
              </strong>
              <small>INK SANGUOSHA</small>
            </span>
          </a>
          <nav aria-label="主导航">
            <a className="nav-link" href="?tab=home" aria-label="对战大厅" title="对战大厅">
              <Icon name="hall" />
              <span>对战大厅</span>
            </a>
            <a className="nav-link" href="?tab=heroes" aria-label="武将图鉴" title="武将图鉴">
              <Icon name="heroes" />
              <span>武将图鉴</span>
            </a>
            <a className="nav-link" href="?tab=rules" aria-label="规则手册" title="规则手册">
              <Icon name="book" />
              <span>规则手册</span>
            </a>
            <div className="nav-group" role="group" aria-label="联机与训练">
              <div className="nav-group-label">联机平台</div>
              <a
                className={'nav-link' + (active === 'platform' || active === 'review' ? ' active' : '')}
                aria-current={active === 'platform' ? 'page' : undefined}
                href="?platform=1"
                aria-label="联机大厅"
                title="公开房、排位匹配、赛事与社群"
              >
                <Icon name="users" />
                <span>联机大厅</span>
              </a>
              <a
                className={'nav-link' + (active === 'practice' ? ' active' : '')}
                aria-current={active === 'practice' ? 'page' : undefined}
                href="?practice=1"
                aria-label="练习与残局"
                title="单人自由练习、教学与每周残局"
              >
                <Icon name="fan" />
                <span>练习与残局</span>
              </a>
              <a
                className={'nav-link' + (active === 'balance' ? ' active' : '')}
                aria-current={active === 'balance' ? 'page' : undefined}
                href="?balance=1"
                aria-label="武将胜率统计"
                title="全服胜率、出场率与赛季禁将"
              >
                <Icon name="cards" />
                <span>武将胜率</span>
              </a>
            </div>
            <a
              className="nav-link"
              href="https://github.com/Friedforks/ink-sanguosha"
              aria-label="开源牌局引擎"
              title="开源牌局引擎"
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="scroll" />
              <span>开源牌局引擎</span>
            </a>
          </nav>
          <div className="side-bottom">
            <MotionPreferenceControl placement="sidebar">
              <Icon name="bolt" size={16} />
            </MotionPreferenceControl>
            <div className="profile">
              <span className="profile-icon">
                <Icon name="user" size={19} />
              </span>
              <span>
                <strong>{displayName}</strong>
                <small>{displayRole}</small>
              </span>
            </div>
          </div>
        </aside>
        <div className="main-col">
          <header className="topbar">
            <button
              type="button"
              className="mobile-menu"
              aria-label="打开导航菜单"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name="menu" />
            </button>
            <span className="crumb">
              <Icon name="hall" size={16} />
              <span>墨阵</span>
              <i>/</i>
              <b>{section}</b>
            </span>
            {topbarExtra && <div className="platform-topbar-extra">{topbarExtra}</div>}
            <span className="top-edition">
              <span />
              {edition}
            </span>
          </header>
          <main className="main-content">
            <div className="platform-page page-in">
              <div className="page-title">
                <div className="eyebrow">
                  <span />
                  {eyebrow}
                </div>
                <h1>{title}</h1>
                {subtitle && <p className="platform-subtitle">{subtitle}</p>}
              </div>
              <div className="ink-platform">{children}</div>
            </div>
          </main>
        </div>
      </div>
    </MotionPreferenceProvider>
  )
}
