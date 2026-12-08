import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { RevealTray } from './reveal-tray'
import { TableCards, type SeatZone } from './seat-zones'
import { EmoteTools } from './table-emotes'
import type { TableEmote } from '../../lib/table-emotes'
import { PlaybackControls, type Playback } from './table-playback'
import type { Action, Player, Room } from './types'
import { Icon } from './visuals'
import './board-tools.css'

const sections = ['牌区', '亮牌', '互动', '设置'] as const

// The HUD and playfield are independent lazy chunks. Keep an inline trigger in standalone tables.
function watchHud(onChange: () => void) {
  const header = document.querySelector('.ink-app .topbar')
  if (!header) return () => {}
  const observer = new MutationObserver(onChange)
  observer.observe(header, {childList:true, subtree:true})
  return () => observer.disconnect()
}
const hudToolsHost = () => document.querySelector<HTMLElement>('.battle-hud [data-board-tools-host]')
const noHud = () => null

export function BoardTools({ room, personal, viewAs, playback, emote, send, inspect, openZone }: {
  room: Room
  personal?: number
  viewAs: string
  playback: Playback
  emote: TableEmote | null
  send: Action
  inspect?: (player: Player) => void
  openZone: (seat: number, zone: SeatZone, cardId: number) => void
}) {
  const id = useId()
  const hud = useSyncExternalStore(watchHud, hudToolsHost, noHud)
  const panel = useRef<HTMLDivElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [section, setSection] = useState<typeof sections[number]>('牌区')
  const game = room.game!
  const me = game.players.find(p => p.seat === personal)
  const hasCards = game.players.some(p => p.equip.length || p.judge.length)
  const hasReveals = game.reveals?.some(row => row.seq <= playback.revealSeq)

  useEffect(() => {
    const button = trigger.current
    const popup = panel.current
    if (!button || !popup) return
    const position = () => {
      // The current decision can add a row above the playfield without resizing the window.
      const rect = button.getBoundingClientRect()
      const top = Math.min(rect.bottom + 6, window.innerHeight * 0.42)
      const narrow = window.innerWidth <= 580 || window.innerHeight <= 520
      const margin = narrow ? 5 : 12
      const width = Math.min(narrow ? 350 : 372, window.innerWidth - 2 * margin)
      const right = Math.max(margin, Math.min(window.innerWidth - rect.right, window.innerWidth - width - margin))
      popup.style.setProperty('--board-tools-top', Math.round(top) + 'px')
      popup.style.setProperty('--board-tools-right', Math.round(right) + 'px')
    }
    const observer = new ResizeObserver(position)
    const field = button.closest('.battle-field, .battle-hud')
    if (field) observer.observe(field)
    window.addEventListener('resize', position)
    position()
    return () => { observer.disconnect(); window.removeEventListener('resize', position) }
  }, [hud])

  function close() {
    panel.current?.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }

  const opener = <button type="button" ref={trigger} className={'board-tools-trigger' + (hud ? ' hud-icon' : '')} popoverTarget={id}
      aria-label="牌桌工具" title="牌桌工具" aria-haspopup="dialog">
      <Icon name="cards" size={17}/><span>牌桌工具</span>
    </button>
  return <>
    {hud ? createPortal(opener, hud) : opener}
    <div ref={panel} popover="auto" onToggle={event => {
      if (event.newState === 'open') dismiss.current?.focus({preventScroll:true})
    }} id={id} role="dialog" aria-labelledby={id+'-title'} className="board-tools-panel">
      <div className="drawer-head"><h2 id={id+'-title'}>牌桌工具</h2>
        <button type="button" ref={dismiss} aria-label="关闭牌桌工具" onClick={close}><Icon name="close" size={17}/></button>
      </div>
      <div className="board-tools-nav" role="group" aria-label="工具分类">
        {sections.map(item => <button type="button" key={item} aria-pressed={item===section}
          onClick={() => setSection(item)}>{item}</button>)}
      </div>
      <div className="board-tools-body">
        <div hidden={section!=='牌区'}>
          {me && inspect && <button className="board-player-link" type="button"
            onClick={() => { close(); inspect(me) }}><Icon name="user" size={16}/>角色详情<Icon name="chev" size={14}/></button>}
          {personal===undefined && <section className="board-viewpoint" aria-label="观战状态">
            <h3>观战席</h3>
            {room.pureAI && viewAs !== ''
              ? <p>当前为{viewAs === 'all' ? '全局明牌' : (room.seats[Number(viewAs)]?.name || '席位') + '视角'}，可在底部手牌栏或角色详情中查看手牌。</p>
              : <p>当前为公开观战视角{room.pureAI && room.mode !== 'kingdoms' ? '；可在左上角房间菜单切换单席或全局明牌视角。' : '，点击任意席位可查看该武将状态与技能。'}</p>}
          </section>}
          {hasCards
            ? <TableCards players={game.players} open={(seat, zone, cardId) => { close(); openZone(seat, zone, cardId) }}/>
            : <p className="board-tools-empty">各席暂时没有装备或判定牌。</p>}
        </div>
        <div hidden={section!=='亮牌'}>
          <RevealTray rows={game.reveals ?? []} players={game.players} releasedSeq={playback.revealSeq}
            jump={playback.jump} catchUp={playback.catchUp}/>
          {!hasReveals && <p className="board-tools-empty">暂无公开亮牌。</p>}
        </div>
        <div hidden={section!=='互动'}>
          {personal===undefined && !emote && <p className="board-tools-empty">入座的玩家可以向其他席位送出表情。</p>}
          <EmoteTools room={room} personal={personal} send={send} frame={emote}/>
        </div>
        <div hidden={section!=='设置'}>
          <PlaybackControls playback={playback} spectator={personal===undefined}/>
        </div>
      </div>
    </div>
  </>
}
