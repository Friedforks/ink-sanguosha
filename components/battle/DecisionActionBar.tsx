'use client'

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Timer } from '../../app/game-ui/round-table'
import { Icon } from '../../app/game-ui/visuals'

type Props = {
  seconds: number | null
  title: string
  children: ReactNode
  panel?: ReactNode
  panelLabel: string
  initiallyOpen: boolean
}

/** This decision is keyed by its engine ID. The hand and target seats stay usable beside the panel. */
export function DecisionActionBar({ seconds, title, children, panel, panelLabel, initiallyOpen }: Props) {
  const [open, setOpen] = useState(initiallyOpen)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const strip = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!open) return
    const element = strip.current
    const field = element?.parentElement?.querySelector<HTMLElement>('.battle-field')
    if (!element || !field) return
    const fit = () => element.style.setProperty('--decision-room', field.clientHeight + 'px')
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)
    return () => observer.disconnect()
  }, [open])
  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  return <section ref={strip} className="table-decision decision-panel my-decision" aria-label="当前操作"
    onKeyDown={event => {
      if (open && event.key === 'Escape' && !event.defaultPrevented) {
        event.stopPropagation()
        close()
      }
    }}>
    <div className="decision-action-bar">
      <div className="decision-head">
        <span className="turn-seal">轮到你了</span>
        <h3>{title}</h3>
        <Timer seconds={seconds}/>
      </div>
      {children}
      {panel && <button ref={trigger} type="button" className="decision-more" aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(value => !value)}>
        {panelLabel}<Icon name="down" size={13}/>
      </button>}
    </div>
    {panel && <div id={id} hidden={!open} className="decision-flyout" role="region" aria-label={panelLabel}>
      <header><strong>{panelLabel}</strong><button type="button" onClick={close}
        aria-label={'收起'+panelLabel}><Icon name="close" size={16}/></button></header>
      <div className="decision-flyout-body">{panel}</div>
    </div>}
  </section>
}
