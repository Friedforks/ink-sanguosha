'use client'

import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { cardMeta } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'
import { HandCard, isRecast, optionCard } from '../../app/game-ui/player-cards'
import { useMotionPreference } from '../../app/game-ui/motion-preference'
import CardArt from '../../app/game-ui/card-art'
import { Icon } from '../../app/game-ui/visuals'
import type { Card, Decision, Player } from '../../app/game-ui/types'
import type { CardBatch } from '../../app/game-ui/multi-card-picker'

type CardProps = ComponentProps<typeof HandCard>
type Hint = { card: Card; x: number; bottom: number }
const spring = { type:'spring', stiffness:470, damping:37, mass:.65 } as const

function SpringCard({ props, reduced, hint, clear }: {
  props: CardProps; reduced: boolean
  hint: (el: HTMLElement, card: Card) => void
  clear: () => void
}) {
  const present = useIsPresent()
  return <motion.div className="spring-card" layout={reduced ? false : 'position'}
    initial={reduced ? false : { y:10, opacity:.5 }} animate={{ y:0, opacity:1 }}
    exit={reduced ? {opacity:0, transition:{duration:0}} : { y:-8, opacity:0, transition:{duration:.1} }}
    transition={spring}
    onPointerEnter={event => { if (event.pointerType === 'mouse') hint(event.currentTarget, props.card) }}
    onPointerLeave={clear} onFocus={event => { if (event.target.matches(':focus-visible')) hint(event.currentTarget,props.card) }}
    onBlur={clear} onPointerDown={clear}>
    {present && <HandCard {...props}/>}
  </motion.div>
}

export function SpringHandFan({ player, decision, batch, busy, act, inspect, dockToggle }: {
  player: Player; decision: Decision|null; batch: CardBatch|null; busy:boolean
  act:(id:string) => void; inspect:(card:Card) => void; dockToggle?:ReactNode
}) {
  const { reduced } = useMotionPreference()
  const [hover, setHover] = useState<Hint|null>(null)
  const timer = useRef<number | undefined>(undefined)
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ previous:false, next:false })
  const measure = useCallback(() => {
    const element = track.current
    if (!element) return
    const previous = element.scrollLeft > 2
    const next = element.scrollWidth - element.clientWidth - element.scrollLeft > 2
    setEdges(old => old.previous === previous && old.next === next ? old : { previous, next })
  }, [])
  useEffect(() => {
    const element = track.current
    if (!element) return
    const resize = new ResizeObserver(measure)
    resize.observe(element)
    if (element.firstElementChild) resize.observe(element.firstElementChild)
    element.addEventListener('scroll', measure, { passive:true })
    measure()
    return () => { resize.disconnect(); element.removeEventListener('scroll', measure) }
  }, [measure, player.hand?.length])
  function page(direction: number) {
    const element = track.current
    if (element) element.scrollBy({ left:direction * element.clientWidth * .8, behavior:reduced ? 'instant' : 'smooth' })
  }
  const scrollable = edges.previous || edges.next
  function clear() { window.clearTimeout(timer.current); setHover(null) }
  function hint(el: HTMLElement, card: Card) {
    clear()
    timer.current = window.setTimeout(() => {
      if (!el.isConnected) return
      const box = el.getBoundingClientRect()
      setHover({card,x:Math.max(6,Math.min(innerWidth-218,box.left+box.width/2-106)),bottom:innerHeight-box.top+6})
    },260)
  }
  useEffect(() => {
    window.addEventListener('resize',clear)
    window.addEventListener('scroll',clear,true)
    const escape = (e:KeyboardEvent) => { if (e.key==='Escape') clear() }
    window.addEventListener('keydown',escape)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('resize',clear); window.removeEventListener('scroll',clear,true); window.removeEventListener('keydown',escape)
    }
  },[])
  const visible = hover && player.hand?.some(c => c.id === hover.card.id) ? hover : null
  const rule = visible && (cardMeta[visible.card.name] ?? militaryRules[visible.card.name])
  // During targeting, the decision bar owns the shortcut for the card already in play.
  const choices = decision?.options ?? []
  const handChoices = decision?.prompt.startsWith('铁索连环：选择') && choices.some(option => option.targetSeat !== undefined)
    ? choices.filter(option => !isRecast(option)) : choices
  return <div className="command-hand">
    <header className="hand-heading">
      {scrollable && <button className="hand-scroll-step" type="button" aria-label="向前翻看手牌" aria-controls="personal-hand-cards"
        disabled={!edges.previous} onClick={() => page(-1)}><Icon name="chev" size={13}/></button>}
      <div className="hand-heading-title"><h2 id="personal-hand-heading"><Icon name="cards" size={15}/>我的手牌 <small>{player.handCount} 张</small></h2>
      {dockToggle}</div>
      {scrollable && <button className="hand-scroll-step" type="button" aria-label="向后翻看手牌" aria-controls="personal-hand-cards"
        disabled={!edges.next} onClick={() => page(1)}><Icon name="chev" size={13}/></button>}
    </header>
    <div ref={track} id="personal-hand-cards" className="hand-row spring-hand-fan" data-hand-anchor={player.seat} data-hand-seat={player.seat}>
      <AnimatePresence initial={false} onExitComplete={measure}>{player.hand?.map(card =>
        <SpringCard key={card.id} reduced={reduced} hint={hint} clear={clear}
          props={{card,decision,batch,busy,act,choices:handChoices.filter(o=>optionCard(o)===card.id), inspect:() => inspect(card)}}/>
      )}</AnimatePresence>
      {!player.hand?.length && <p>{player.hero || player.kingdom ? '当前没有手牌。' : '选将后发放手牌。'}</p>}
    </div>
    {visible && createPortal(<aside className="hand-rule-float" role="tooltip" style={{left:visible.x,bottom:visible.bottom}}>
      <CardArt name={visible.card.printedName ?? visible.card.name} sizes="78px"/>
      <div><small>{visible.card.suit} {visible.card.rank} · {rule?.type}</small><strong>{visible.card.name}</strong><p>{rule?.description}</p></div>
    </aside>, document.querySelector('.ink-app') ?? document.body)}
  </div>
}
