import { Dialog } from 'radix-ui'
import { useEffect, useRef, type ReactNode } from 'react'
import { motionIsReduced } from './motion-preference'

/** Form dialogs, card details and the mobile drawer use the same focus and dismissal rules. */
export function InkSheet({ title, className, close, locked = false, description, children }: {
  title: string
  className: string
  close: () => void
  locked?: boolean
  description?: string
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const element = panel.current
    if (!element || motionIsReduced()) return
    let mounted = true
    let stop: (() => void) | undefined
    // The ink surface is already visible and interactive while the animation code loads.
    const start = performance.now()
    void import('motion/mini').then(({ animate }) => {
      if (!mounted || performance.now() - start > 120 || motionIsReduced()) return
      const frames = className.includes('drawer') ? { transform:['translateX(-16px)','translateX(0)'] } : {opacity:[.8,1]}
      const animation = animate(element, frames, { duration: .18, ease: 'easeOut' })
      stop = () => animation.stop()
    }).catch(() => {})
    return () => { mounted = false; stop?.() }
  }, [className])
  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !locked) close() }}>
      <Dialog.Portal container={typeof document === 'undefined' ? undefined : document.querySelector<HTMLElement>('.ink-app')}>
        <Dialog.Overlay className="ink-sheet-backdrop"/>
        <Dialog.Content ref={panel} className={'ink-sheet '+className} aria-describedby={description}
          onOpenAutoFocus={event => {
            const current = document.activeElement
            if (current instanceof HTMLElement && !panel.current?.contains(current)) opener.current = current
            const initial = panel.current?.querySelector<HTMLElement>('[data-initial-focus]')
            if (initial) { event.preventDefault(); initial.focus({ preventScroll: true }) }
          }}
          onCloseAutoFocus={event => {
            event.preventDefault()
            if (opener.current?.isConnected) opener.current.focus({preventScroll:true})
          }}
          onEscapeKeyDown={event => { if (locked) event.preventDefault() }}
          onPointerDownOutside={event => { if (locked) event.preventDefault() }}>
          <Dialog.Title asChild><span className="ink-visually-hidden">{title}</span></Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
