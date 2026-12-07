import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import CardArt from './card-art'
import { ArenaStrokes } from './arena-strokes'
import type { TableFrame } from './table-motion'
import { anchorPoint, routesFor } from './event-routes'
import type { Point, TableGeometry } from './table-geometry'
import type { playFlight } from './ink-flight-motion'
import './event-flights.css'

let flightPlayer: Promise<typeof playFlight | undefined> | undefined
function loadMotion() {
  return flightPlayer ??= import('./ink-flight-motion').then(m=>m.playFlight,()=>undefined)
}
export function useBattleMotion(stage: { current: HTMLElement | null }) {
  const [reduced,setReduced] = useState(false)
  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const shell = stage.current?.closest('.ink-app')
    const update = () => setReduced(!!stage.current?.closest('.reduce-motion') || media.matches)
    const observer = new MutationObserver(update)
    if (shell) observer.observe(shell,{attributes:true,attributeFilter:['class']})
    update()
    media.addEventListener('change',update)
    return () => {observer.disconnect();media.removeEventListener('change',update)}
  },[stage])
  useEffect(() => {
    if (stage.current && !stage.current.closest('.reduce-motion') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      void loadMotion()
  },[reduced,stage])
  return reduced
}
function Glyph({visual,label}:{visual:string;label:string}) {
  if (visual === 'card' || visual.endsWith('-card')) return <><CardArt name={label} sizes="55px"/><b>{label}</b></>
  if (visual === 'stargaze') return <svg viewBox="0 0 48 48"><path className="constellation" d="m6 32 10-18 13 11 12-16"/>{[[6,32],[16,14],[29,25],[41,9]].map(([x,y])=><circle key={x} cx={x} cy={y} r="2.8"/>)}</svg>
  if (visual === 'orange') return <i className="gift-orange"/>
  if (visual === 'cavalry') return <svg viewBox="0 0 48 48"><path d="M14 7c-7 5-10 15-6 23 4 9 16 13 25 9 10-5 13-18 8-28l-7 3c3 7 2 14-4 17-6 3-13 0-15-6-2-5 0-10 4-14z"/><path className="hoof-detail" d="m12 20 3 1m0 8 3-2m7 8v-3m10-2-2-2m5-7-3 1"/></svg>
  if (visual === 'lightning') return <svg viewBox="0 0 36 48"><path d="m25 1-20 27h12l-5 19 21-30H20z"/></svg>
  if (visual === 'rejudge') return <span className="judgment-pair"><i>原</i><i>改</i></span>
  if (visual === 'raid') return <span className="raid-seal">破</span>
  return <span>{label}</span>
}
function GlyphFlight({event,from,to,visual,label,start,end,reduced}:{
  event:TableFrame;from:Point;to:Point;visual:string;label:string;start:string;end:string;reduced:boolean
}) {
  const glyph = useRef<HTMLSpanElement>(null)
  const epoch = useRef<number | undefined>(undefined)
  const dx = to.x-from.x, dy = to.y-from.y, duration = (event.duration ?? 550)/1000
  const arc = visual === 'lightning' || visual === 'cavalry' ? 0 : Math.min(Math.hypot(dx,dy)*.10,26)
  useLayoutEffect(()=>{
    const el = glyph.current
    if (!el || reduced) return
    const t0 = epoch.current ??= performance.now()
    let disposed = false
    let playback: ReturnType<typeof playFlight> | undefined
    void loadMotion().then(play=>{
      const elapsed = (performance.now()-t0)/1000
      if (disposed || !play || elapsed >= duration) return
      playback = play(el,dx,dy,duration,arc)
      playback.time = elapsed
      el.style.animationName = 'none'
    })
    return () => {disposed = true;playback?.stop()}
  },[dx,dy,duration,arc,reduced])

  return <span ref={glyph} className={'fx-flight fx-'+event.type+' flight-'+visual+
    ((event.stage==='response'||event.stage==='counter')?' fx-guard':'')}
    data-flight={event.stage ?? event.type} data-from-anchor={start} data-to-anchor={end}
    data-from-x={from.x} data-from-y={from.y} data-to-x={to.x} data-to-y={to.y}
    style={{left:from.x,top:from.y,'--dx':dx+'px','--dy':dy+'px','--motion-duration':duration+'s'} as CSSProperties}>
      <Glyph visual={visual} label={label}/>
  </span>
}
function Trace({from,to,visual}:{from:Point;to:Point;visual:string}) {
  const dx=to.x-from.x,dy=to.y-from.y
  const length=Math.hypot(dx,dy)
  if (length < 16) return null
  const point = (t:number,n:number) => (from.x+dx*t-dy/length*n)+','+(from.y+dy*t+dx/length*n)
  const bolt = visual==='lightning'||visual==='thunder-card'
  const d = bolt ? 'M'+point(0,0)+'L'+point(.32,0)+' '+point(.43,-10)+' '+point(.44,6)+' '+point(.73,-5)+' '+point(1,0)
    : 'M'+point(0,0)+'Q'+point(.50,Math.min(22,length*.07))+' '+point(1,0)
  return <svg className={'skill-trace trace-'+visual} aria-hidden="true"><path d={d} pathLength="100"/></svg>
}
export function EventFlights({event,geometry,reduced,local=false}:{event:TableFrame;geometry:TableGeometry;reduced:boolean;local?:boolean}) {
  if (reduced) return null
  const routes = routesFor(event)
  const legs = routes.flatMap(r=>{
    const from=anchorPoint(geometry,r.from),to=anchorPoint(geometry,r.to)
    return from&&to ? [{...r,origin:from,end:to}] : []
  })
  const strokes=<ArenaStrokes event={event} geometry={geometry}/>
  if (!legs.length) return strokes
  // Keep the layer mounted as a hand dock scrolls into view or the centre changes to a decision.
  const outside = !local && legs.some(r=>r.from.zone==='hand'||r.to.zone==='hand'||r.from.zone==='deck'||r.to.zone==='deck')
  const children = legs.map((r,i)=><Fragment key={i}>
    {['fire-card','thunder-card','lightning','exchange','exchange-link','cavalry','orange','raid','rejudge'].includes(r.visual) &&
      <Trace from={r.origin} to={r.end} visual={r.visual}/>}
    {r.visual!=='exchange-link' && <GlyphFlight event={event} from={r.origin} to={r.end} visual={r.visual} label={r.label}
      start={r.from.zone+(r.from.seat==null?'':'-'+r.from.seat)} end={r.to.zone+(r.to.seat==null?'':'-'+r.to.seat)} reduced={reduced}/>}
  </Fragment>)
  const style = {'--motion-duration':(event.duration??550)+'ms', ...(outside ? {left:geometry.left,top:geometry.top,width:geometry.w,height:geometry.h} : {})} as CSSProperties
  const layer = <div aria-hidden="true" data-fx-seq={event.seq}
    className={'event-flights'+(outside?' flight-viewport':'')} style={style}>{children}</div>
  return <>{outside ? createPortal(layer, document.body) : layer}{strokes}</>
}
