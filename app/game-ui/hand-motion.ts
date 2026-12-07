import { useLayoutEffect, useRef } from 'react'
import { useMotionPreference } from './motion-preference'
import type { Card } from './types'

export function useHandMotion(cards: Card[] | undefined) {
  const { reduced } = useMotionPreference()
  const row = useRef<HTMLDivElement>(null)
  const previous = useRef(new Map<string, {x:number; y:number}>())
  const hand = cards?.map(c => c.id).join(',') ?? ''
  useLayoutEffect(() => {
    const element = row.current
    if (!element) return
    const nodes = Array.from(element.querySelectorAll<HTMLElement>('[data-hand-card]'))
    const origin = element.getBoundingClientRect()
    const positions = new Map(nodes.map(node => {
      const box = node.getBoundingClientRect()
      return [node.dataset.handCard!, {x:box.left-origin.left,y:box.top-origin.top}]
    }))
    const before = previous.current
    previous.current = positions
    if (!before.size || origin.width <= 0 || reduced) return
    let mounted = true
    const start = performance.now()
    const stops: (()=>void)[] = []
    void import('motion/mini').then(({animate}) => {
      if (!mounted || performance.now()-start > 120) return
      for (const node of nodes) {
        const id = node.dataset.handCard!, old = before.get(id), current = positions.get(id)!
        const x = old ? old.x-current.x : 0, y = old ? old.y-current.y : 7
        if (!x && !y) continue
        const animation = animate(node, {transform:[`translate(${x}px,${y}px)`,'translate(0,0)'],opacity:[old?1:.65,1]}, {duration:.18,ease:'easeOut'})
        stops.push(() => animation.cancel())
      }
    }).catch(() => {})
    return () => { mounted=false; for (const stop of stops) stop() }
  },[hand,reduced])
  return row
}
