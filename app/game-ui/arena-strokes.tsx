import type { CSSProperties } from 'react'
import type { Bounds, Point, TableGeometry } from './table-geometry'
import type { TableFrame } from './table-motion'
import './arena-strokes.css'

type Blade = 'slash' | 'fire' | 'thunder'
type Volley = 'invasion' | 'arrows'

const blades: Record<string, Blade | undefined> = { 杀: 'slash', 火杀: 'fire', 雷杀: 'thunder' }
const volleys: Record<string, Volley | undefined> = { 南蛮入侵: 'invasion', 万箭齐发: 'arrows' }
const local = (p: Point) => 'translate(' + p.x + ' ' + p.y + ')'
const compact = (s: Bounds) => Math.max(.57, Math.min(1.16, s.w / 87))
const angle = (a: Point, b: Point) => Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI

/** The brush has a wide belly, a split dry edge and a narrow point in the direction of play. */
function BladeStroke({ from, to, kind }: { from: Point; to: Bounds; kind: Blade }) {
  const length = Math.hypot(to.x-from.x,to.y-from.y)
  if (length < 10) return null
  const scale = compact(to)
  return <g transform={local(from)+' rotate('+angle(from,to)+') scale('+length/200+' '+scale+')'}>
    <g className={'blade-stroke ink-'+kind}>
      {kind === 'thunder' ? <>
        <path className="ink-shadow" d="m0 2 65-16-8 13 58-22-9 17 43-10-5 10 57 2-70 6 4-10-48 15 7-15-59 21 8-16z"/>
        <path className="ink-color" d="m0 2 63-13-7 13 57-22-9 16 44-9-5 10 58-1-67 3 5-10-51 14 8-14-59 20 8-17z"/>
        <path className="ink-light" d="m8 1 49-9-7 14 53-19-6 13 42-8-4 9 65-4-60-1 4-8-43 8 8-16L55 0l6-11z"/>
        <path className="ink-color" d="m109-12 16-15 13 1 12-12-11 16-12-1-14 15zm-53 18 20 7-6 6 20-1-25 5 5-8-21-5z"/>
      </> : <>
        <path className="ink-shadow" d="M-2 3Q64-22 121-15L108-12Q157-20 205-1Q169-3 142 5L153-1Q87 23 18 18Q61 11 85 1Q38 11-2 3Z"/>
        <path className="ink-color" d="M0 2Q65-17 124-13L111-9Q160-16 202-1Q154-4 125 7L139 0Q84 17 25 15Q70 8 92-2Q44 9 0 2Z"/>
        <path className="ink-light" d="M13 3Q70-12 116-10L101-5Q158-15 195-2Q157-8 119-1L127-5Q80 8 35 11Q79 2 85-2Z"/>
        {kind === 'fire' && <path className="ink-color" d="M16 2Q33-2 41-18Q44-11 39-6Q66-19 73-29Q71-18 65-12Q92-20 102-33Q103-23 93-15L61-5ZM56 13Q64 24 84 22Q78 20 76 17Q98 23 111 11L117 5Z"/>}
      </>}
      <path className="ink-flecks" d="m24-12 10-3-7 5zm-6 31 9-2-6 4zm88-40 10-3-6 5zm44 26 10-4-6 5z"/>
    </g>
  </g>
}

type Seal = 'dodge' | 'counter' | 'parry' | 'target'
function SeatSeal({seat,kind}:{seat:Bounds;kind:Seal}) {
  return <g transform={local(seat)+' scale('+compact(seat)+')'}>
    {kind!=='target' ? <g className={'guard-seal '+kind+'-seal'}>
      <circle className="guard-wash" r="42"/>
      <path className="seal-ring" d="M-43 0A43 43 0 0 1 32-29 M43 0A43 43 0 0 1-32 29 M-47-5A48 48 0 0 1-32-36 M47 5A48 48 0 0 1 32 36"/>
      <path className="seal-rim" d="M0-34Q17-22 31-22Q32 9 19 22Q10 31 0 35Q-24 23-29 4Q-31-7-31-22Q-15-23 0-34Z"/>
      <path className="seal-rule" d="M0-27Q13-18 24-17Q23 10 12 20L0 28-13 19Q-23 8-24-17Q-12-19 0-27Z"/>
      <text y="9" textAnchor="middle">{{counter:'解',dodge:'闪',parry:'杀'}[kind]}</text>
      <path className="guard-sparks" d="m-54-26 10 7-13-2zM39-37l9-10-5 15zM45 25l15 7-18-1zM-37 36l-8 10 4-16z"/>
    </g> : <g className="target-halo">
      <path d="M-38-19V-35H-19 M19-35H38V-19 M38 19V35H19 M-19 35H-38V19"/>
    </g>}
  </g>
}

function Impact({seat,kind}:{seat:Bounds;kind:Blade|'heal'}) {
  return <g transform={local(seat)+' scale('+compact(seat)+')'}>
    <g className={'impact-seal ink-'+kind}>
      <circle className="impact-wash" r="48"/>
      {kind==='heal' ? <>
        <path className="impact-hoop" d="M-40-12A42 42 0 1 1-39 17 M-48-8A50 50 0 0 1-31-39 M46 11A48 48 0 0 1 23 40"/>
        <path className="ink-light" d="m0-40 3 11 9 4-9 3-3 12-3-12-8-3 8-4zm36 27 2 7 7 2-7 2-2 7-2-7-6-2 6-2z"/>
      </> : <>
        <path className="impact-hoop" d="M-42-7A43 43 0 0 1-8-41 M6-42A43 43 0 0 1 41-8 M42 11A43 43 0 0 1 12 41 M-7 42A43 43 0 0 1-39 19"/>
        <g className="impact-rays">
          {kind==='thunder' ? <>
            <path className="ink-color" d="m-60 39 22-28-2 10 22-25-6 18-16 20 3-11zm79-45 17-28-2 13 25-30-14 27 11-6-29 31 8-17z"/>
            <path className="ink-light" d="m-56 36 20-22-3 12 17-19-17 25 2-11zm79-45 12-20-1 12 18-23-17 27 5-2-15 15 7-15z"/>
          </> : kind==='fire' ? <>
            <path className="ink-color" d="M-19 4Q-34-2-42-13Q-38 2-30 9Q-49 7-60 2Q-50 18-31 19Q-36 28-34 38Q-25 23-15 19Z M14-10Q29-18 31-36Q36-26 29-17Q51-24 54-46Q59-18 39-9Q50-9 59-14Q49 3 24 6Z"/>
            <path className="ink-light" d="M-19 11Q-33 13-49 7Q-40 18-24 16L-30 25-18 18ZM20-9Q34-11 46-24Q44-13 32-7L45-9 25 0Z"/>
          </> : <>
            <path className="ink-color" d="m-19 7-40 42 27-39-26 9 29-17-15-2 24-3zm33-20 35-36-14 25 27-12-30 21 17-1-26 9z"/>
            <path className="ink-light" d="m-50 40 27-32-12 5 15-12 4 5zm68-51 25-28-12 18 13-5-22 19z"/>
          </>}
          <path className="ink-flecks" d="m-36-31 8 5-3 2zm22-21 3 4-1 6-3-4zm45 75 5 3 2 8-6-4zm21-8 8 3 4 5-10-3z"/>
        </g>
      </>}
    </g>
  </g>
}

function VolleyStroke({center,targets,kind}:{center:Point;targets:Bounds[];kind:Volley}) {
  return <g className={'volley-stroke volley-'+kind}>
    {targets.map((to,i)=>{
      const distance=Math.hypot(to.x-center.x,to.y-center.y)
      // Start at the edge of the seal; the public card title stays clear in the centre.
      const radius=Math.min(distance*.35, 64*compact(to))
      return <g key={i} style={{'--wave-delay':(i%3)*15+'ms'} as CSSProperties}>
        <g transform={local(center)+' rotate('+angle(center,to)+') translate('+radius+' 0) scale('+(distance-radius)/100+' '+compact(to)+')'}>
          {kind==='arrows' ? <path className="volley-ray" d="M12-5 83-7 78-10 95-7 78-3 82-6Zm6 12L78 4l-4-3 15 2-14 5 3-3Z"/> :
          <path className="volley-ray" d="M9 0Q28-5 44-2L40 0Q62-4 91-1L81-5 97-1 86 4 89 1Q60 1 42 4L45 2Q23 4 9 0Z"/>}
        </g>
        <g transform={local(to)+' scale('+compact(to)+')'}><path className="volley-rim" d="M-36-19V-32H-22 M22-32H36V-19 M36 19V32H22 M-22 32H-36V19"/></g>
      </g>
    })}
    <g transform={local(center)}>
      <g className="volley-drum">
        <ellipse rx="72" ry="53"/><ellipse rx="62" ry="45"/>
        <path d="M-83 3Q-78-39-29-51 M83-3Q76 37 33 49"/>
      </g>
    </g>
  </g>
}

/** All marks are attached to public actions. A drawn blade promises an attack, only damage paints the impact. */
export function ArenaStrokes({event,geometry}:{event:TableFrame;geometry:TableGeometry}) {
  const {from,to,type,label,stage}=event
  const source = from===undefined ? undefined : geometry.seats[from]
  const dest = to===undefined ? undefined : geometry.seats[to]
  const targets=(event.targets ?? (to===undefined?[]:[to])).map(i=>geometry.seats[i]).filter(Boolean)
  const guard=stage==='counter'?'counter':label==='闪'?'dodge':stage==='response' && blades[label]?'parry':undefined
  const blade=type==='card' && stage!=='response' ? blades[label] : undefined
  const volley=volleys[label]
  let cue, art
  if (type==='card' && guard && source) {
    cue=guard
    art=<SeatSeal seat={source} kind={guard}/>
  } else if (blade && source && targets.length) {
    cue=blade
    art=targets.map((seat,i)=><BladeStroke key={i} from={source} to={seat} kind={blade}/>)
  } else if (volley && type==='card' && targets.length) {
    cue=volley
    art=<VolleyStroke center={geometry.center} targets={targets} kind={volley}/>
  } else if (volley && stage==='target' && dest) {
    cue=volley+'-target'
    art=<SeatSeal seat={dest} kind="target"/>
  } else if ((type==='damage'||type==='heal') && dest) {
    const kind=type==='heal'?'heal':event.nature ?? 'slash'
    cue=type==='heal'?'recover':'impact-'+kind
    art=<>
      {event.chainOrigin!==undefined && geometry.seats[event.chainOrigin] && event.chainOrigin!==to &&
        <BladeStroke from={geometry.seats[event.chainOrigin]} to={dest} kind={event.nature ?? 'slash'}/>}
      <Impact seat={dest} kind={kind}/>
    </>
  } else return null
  return <svg aria-hidden="true" focusable="false" className="arena-strokes" data-brush-cue={cue}
    style={{'--cue-duration':(event.duration??600)+'ms'} as CSSProperties}
    viewBox={'0 0 '+geometry.w+' '+geometry.h}>{art}</svg>
}
