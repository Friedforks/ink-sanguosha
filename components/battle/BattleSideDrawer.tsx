'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../app/game-ui/visuals'
import type { Game } from '../../app/game-ui/types'

const filters = ['全部', '伤害', '回复', '装备', '锦囊', '技能'] as const
type Category = typeof filters[number]

function category(entry: string): Category {
  if (/伤害|阵亡|濒死|失去了?\d*点体力/.test(entry)) return '伤害'
  if (/回复|恢复|救回/.test(entry)) return '回复'
  if (/装备|武器|防具|坐骑/.test(entry)) return '装备'
  if (/锦囊|无懈可击|南蛮入侵|万箭齐发|五谷丰登|铁索连环|顺手牵羊|过河拆桥|火攻|决斗|无中生有|桃园结义|借刀杀人|兵粮寸断|乐不思蜀|闪电/.test(entry)) return '锦囊'
  if (/发动|技能|觉醒|锁定技/.test(entry)) return '技能'
  return '全部'
}

function highlights(text: string, names: string[]): ReactNode[] {
  const parts: ReactNode[] = []
  let cursor = 0
  while (cursor < text.length) {
    let next = text.length, match = ''
    for (const name of names) {
      const i = text.indexOf(name, cursor)
      if (i >= 0 && (i < next || (i === next && name.length > match.length))) {
        next = i
        match = name
      }
    }
    parts.push(text.slice(cursor, next))
    if (!match) break
    parts.push(<b key={next}>{match}</b>)
    cursor = next + match.length
  }
  return parts
}

function LiveCaptions({ game }: { game: Game }) {
  if (!game.log.length) return null
  return <details className="log-live-captions" aria-label="实况字幕">
    <summary>实况字幕</summary>
    <div aria-live="polite">{game.log.slice(-2).map((entry, i) => <p key={i}>{entry}</p>)}</div>
  </details>
}

export function BattleSideDrawer({ game }: { game: Game }) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<Category>('全部')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const names = [...new Set(game.players.flatMap(p => [p.hero, p.name]).filter(Boolean))]
  useEffect(() => {
    if (!open) return
    closeButton.current?.focus({ preventScroll: true })
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <div className="battle-log-slot" ref={root}>
    <button type="button" className="hud-icon" ref={trigger} aria-controls="battle-log" aria-label="战报"
      title="战报" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="scroll" size={18}/></button>
    {open && <section className="battle-log-drawer" id="battle-log" aria-label="战报">
      <div className="drawer-head"><h2>战报</h2><button ref={closeButton} type="button" aria-label="收起战报"
        onClick={() => { setOpen(false); trigger.current?.focus() }}><Icon name="close" size={17}/></button></div>
      <LiveCaptions game={game}/>
      <div className="log-filters" role="group" aria-label="筛选战报">{filters.map(kind =>
        <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)}>{kind}</button>)}</div>
      <ol>{game.log.map((entry, i) => ({ entry, i, kind: category(entry) })).reverse()
        .filter(row => filter === '全部' || filter === row.kind)
        .map(row => <li key={row.i} data-kind={row.kind}>{highlights(row.entry, names)}</li>)}</ol>
      {!game.log.some(entry => filter === '全部' || category(entry) === filter) && <p>暂无此类记录</p>}
    </section>}
  </div>
}
