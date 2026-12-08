'use client'

import { useState } from 'react'
import { InkSheet } from '../../app/game-ui/ink-sheet'
import { StatusDetails } from '../../app/game-ui/player-statuses'
import { ZoneSheet } from '../../app/game-ui/seat-zones'
import type { Player } from '../../app/game-ui/types'
import { Icon, type IconName } from '../../app/game-ui/visuals'

function RailButton({ kind, icon, name, items, open, tone }: {
  kind: string
  icon: IconName
  name: string
  items: string[]
  open: () => void
  tone?: string
}) {
  return <button type="button" className={'hand-rail-button dock-' + kind}
    data-empty={!items.length || undefined} data-tone={tone} aria-haspopup="dialog"
    aria-label={'查看我的' + name + (items.length ? '，' + items.join('、') : '，暂无' + name)}
    onClick={open}>
    <span className="hand-rail-icon"><Icon name={icon} size={17}/></span>
    <span className="hand-rail-copy">
      <span className="hand-rail-label">{name}</span>
      <span className="hand-rail-value">
        <span>{items[0] ?? '无'}{items.length > 1 && <span className="hand-rail-second"> · {items[1]}</span>}</span>
        {items.length > 2 && <small className="hand-rail-count-wide" aria-hidden="true">+{items.length - 2}</small>}
        {items.length > 1 && <small className="hand-rail-count-narrow" aria-hidden="true">+{items.length - 1}</small>}
      </span>
    </span>
    <Icon name="chev" size={13} className="hand-rail-chevron"/>
  </button>
}

export function HandDockRail({ player }: { player: Player }) {
  const [open, setOpen] = useState<'equipment' | 'status' | null>(null)
  const names = player.statuses?.map(s => s.label + (s.value == null ? '' : ' ' + s.value))
    ?? player.skillState?.map(line => line.split(' · ')[0])
    ?? []
  const tone = player.statuses?.some(s => s.tone === 'negative') ? 'negative'
    : player.statuses?.some(s => s.tone === 'positive') ? 'positive' : undefined
  const close = () => setOpen(null)

  return <aside className="hand-dock-rail" aria-label="我的装备与状态">
    <RailButton kind="equipment" icon="swords" name="装备" items={player.equip.map(c => c.name)}
      open={() => setOpen('equipment')}/>
    <RailButton kind="status" icon="bolt" name="状态" items={names} tone={tone}
      open={() => setOpen('status')}/>
    {open === 'equipment' && <ZoneSheet player={player} zone="equip" close={close}/>}
    {open === 'status' && <InkSheet title="我的状态" className="hand-status-sheet seat-zone-dialog" close={close}>
      <header className="zone-sheet-heading">
        <div><div className="zone-sheet-owner">{player.seat + 1} 号席 · {player.hero || player.name}</div><h2>我的状态</h2></div>
        <button className="zone-sheet-close" type="button" data-initial-focus aria-label="关闭" onClick={close}><Icon name="close" size={20}/></button>
      </header>
      <div className="zone-sheet-scroll" tabIndex={0} role="region" aria-label="我的状态详情">
        {names.length ? <StatusDetails player={player}/> : <p className="zone-sheet-empty">当前没有状态标记。</p>}
      </div>
    </InkSheet>}
  </aside>
}
