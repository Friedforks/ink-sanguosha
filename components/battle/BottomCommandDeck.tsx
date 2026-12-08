'use client'

import type { ReactNode } from 'react'
import type { CardBatch } from '../../app/game-ui/multi-card-picker'
import { SkillControls } from '../../app/game-ui/skill-controls'
import type { Action, Card, Decision, Player, Room } from '../../app/game-ui/types'
import { SpringHandFan } from './SpringHandFan'
import { HandDockRail } from './HandDockRail'

type HandProps = {
  player: Player
  decision: Decision | null
  batch: CardBatch | null
  busy: boolean
  act: (id: string) => void
  inspectCard: (card: Card) => void
  dockToggle?: ReactNode
}

export function BottomCommandDeck({ player, decision, batch, busy, act, inspectCard, dockToggle }: HandProps) {
  return <section className="hand-section personal-hand command-deck" id="hand-and-actions"
    aria-labelledby="personal-hand-heading" data-personal-seat={player.seat}>
    <SpringHandFan key={player.seat} player={player} decision={decision} batch={batch}
      busy={busy} act={act} inspect={inspectCard} dockToggle={dockToggle}/>
    <HandDockRail key={'rail-'+player.seat} player={player}/>
  </section>
}

export function CommandDecisionControls({ room, player, decision, batch, busy, act, run }:
  Omit<HandProps, 'inspectCard' | 'dockToggle' | 'decision'> & { room: Room; decision: Decision; run: Action }) {
  if (!batch && (!decision.skillUI || (decision.skillUI.mode === 'menu' && !decision.options.some(o => o.skillName)))) return null
  return <div className="command-skills" aria-label="当前技能操作" data-layout={decision.skillUI?.mode}>
    <SkillControls player={player} tablePlayers={room.game?.players} decision={decision}
      batch={batch} busy={busy} act={act} commitOrder={(decisionId, top, bottom) =>
        void run('act', { decisionId, optionId:'stargaze-layout', layout:JSON.stringify({top,bottom}) })}/>
  </div>
}
