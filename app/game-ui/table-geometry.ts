import { useLayoutEffect, useRef, useState } from 'react'

export type Point = { x: number; y: number }
export type Bounds = Point & { w: number; h: number }
export type TableGeometry = {
  left: number; top: number; w: number; h: number
  seats: Record<number, Bounds>
  hands: Record<number, Point>
  equips: Record<number, Point>
  judgments: Record<number, Point>
  deck: Point; center: Point
}

function center(element: Element, stage: DOMRect): Bounds | undefined {
  const rect = element.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  return {x:rect.left + rect.width / 2 - stage.left, y:rect.top + rect.height / 2 - stage.top, w:rect.width, h:rect.height}
}

export function seatPercentages(geometry: TableGeometry, players: {seat:number}[]) {
  return players.map(({seat}) => ({
    x: geometry.seats[seat].x * 100 / geometry.w, y: geometry.seats[seat].y * 100 / geometry.h,
  }))
}

const anchorSelector = '.seat-position, .round-seat[data-seat], [data-seat-zone], [data-hand-anchor], .stock-card, .table-center, .hand-row'

export function useTableGeometry(layoutKey: string) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [geometry, setGeometry] = useState<TableGeometry | null>(null)
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const workspace = stage.closest('.battle-workspace') ?? stage
    let last = ''
    let frame: number | undefined
    const measure = () => {
      frame = undefined
      const box = stage.getBoundingClientRect()
      if (!box.width || !box.height) return
      const middle = {x:box.width / 2,y:box.height / 2}
      const tableCenter = stage.querySelector('.table-center')
      const stock = stage.querySelector('.stock-card')
        ?? stage.parentElement?.querySelector('[data-deck-anchor]')
        ?? document.querySelector('.battle-hud [data-deck-anchor]')
      const data: TableGeometry = {
        w:box.width,h:box.height,left:box.left,top:box.top,seats:{},equips:{},judgments:{},hands:{},
        center:tableCenter && center(tableCenter,box) || middle, deck:stock && center(stock,box) || middle,
      }
      for (const el of stage.querySelectorAll<HTMLElement>('.round-seat[data-seat]')) {
        const bounds = center(el,box)
        if (!bounds) return
        const seat = Number(el.dataset.seat)
        data.seats[seat] = bounds
        const hand = el.querySelector('[data-hand-anchor]')
        data.hands[seat] = hand && center(hand,box) || bounds
      }
      for (const zone of stage.querySelectorAll<HTMLElement>('[data-seat-zone]')) {
        const target = center(zone,box)
        if (target) (zone.dataset.seatZone === 'equip' ? data.equips : data.judgments)[Number(zone.dataset.ownerSeat)] = target
      }
      const hand = workspace.querySelector<HTMLElement>('[data-personal-seat] .hand-row')
      if (hand && !hand.closest('[hidden], [inert]')) {
        const r = hand.getBoundingClientRect()
        const x = Math.max(0,r.left), y = Math.max(0,r.top)
        const right = Math.min(innerWidth,r.right), bottom = Math.min(innerHeight,r.bottom)
        const seat = Number(hand.closest<HTMLElement>('[data-personal-seat]')?.dataset.personalSeat)
        if (right > x && bottom > y && data.seats[seat]) {
          data.hands[seat] = { x:(right+x)/2-box.left, y:(bottom+y)/2-box.top }
        }
      }
      const signature = JSON.stringify(data)
      if (signature !== last) { last = signature; setGeometry(data) }
    }
    const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(measure) }
    const resize = new ResizeObserver(schedule)
    const observe = () => {
      resize.disconnect()
      resize.observe(stage)
      for (const el of workspace.querySelectorAll(anchorSelector)) resize.observe(el)
    }
    // Zone chips, the centre pile, and the personal dock mount and unmount while playing.
    const nodes = new MutationObserver(records => {
      const changed = records.some(r => [...r.addedNodes,...r.removedNodes].some(
        node => node instanceof Element && (node.matches(anchorSelector) || !!node.querySelector(anchorSelector)),
      ))
      if (changed) { observe(); schedule() }
    })
    observe()
    nodes.observe(workspace, {childList:true,subtree:true})
    window.addEventListener('resize',schedule)
    window.addEventListener('scroll',schedule,true)
    workspace.addEventListener('transitionend',schedule)
    measure()
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      resize.disconnect(); nodes.disconnect()
      window.removeEventListener('resize',schedule)
      window.removeEventListener('scroll',schedule,true)
      workspace.removeEventListener('transitionend',schedule)
    }
  }, [layoutKey])
  return {stageRef,geometry}
}
