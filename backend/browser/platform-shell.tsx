import type { ReactNode } from 'react'
import { GameShell, type GameSection } from '../../app/game-ui/game-shell'
import '../../app/game-ui/site.css'
import '../../app/game-ui/ink-surface.css'
import './platform.css'

export type PlatformSection = Extract<GameSection, 'platform' | 'practice' | 'balance' | 'review' | 'admin'>

export function PlatformShell({
  active,
  section,
  eyebrow,
  title,
  subtitle,
  edition = '联机对弈',
  userName,
  userRole,
  topbarExtra,
  hideHeader = false,
  children,
}: {
  active: PlatformSection
  section?: string
  eyebrow: string
  title: string
  subtitle?: string
  edition?: string
  userName?: string | null
  userRole?: string
  topbarExtra?: ReactNode
  hideHeader?: boolean
  children: ReactNode
}) {
  return (
    <GameShell
      active={active}
      section={section}
      eyebrow={eyebrow}
      title={title}
      subtitle={subtitle}
      edition={edition}
      userName={userName}
      userRole={userRole}
      topbarExtra={topbarExtra}
      hideHeader={hideHeader}
      wrapPlatformContent
      withMotionProvider
    >
      {children}
    </GameShell>
  )
}
