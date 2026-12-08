import type { Graphics } from 'pixi.js'
import type { StageBounds, StageBridge, StagePoint } from './StageBridge'

export type TargetArrow = { from:number; to:number; kind?:'fire'|'thunder'|'aid'|'aim'|'ink' }
export type TableScene = { currentSeat?:number|null; chainedSeats:readonly number[]; arrows:readonly TargetArrow[] }
export type ChainCurve = { a:StagePoint; c:StagePoint; b:StagePoint }
const colors = { fire:0xf69351, thunder:0xb4adff, aid:0x87dfbf, aim:0xffde89, ink:0xe3cfaa }

function edge(seat: StageBounds, towards: StagePoint, pad: number) {
  const dx=towards.x-seat.x, dy=towards.y-seat.y
  const scale=1/Math.max(Math.abs(dx)/(seat.width/2+pad),Math.abs(dy)/(seat.height/2+pad),.001)
  return {x:seat.x+dx*scale, y:seat.y+dy*scale}
}

function quadratic(a: StagePoint, c: StagePoint, b: StagePoint, t: number) {
  const u=1-t
  return { x:u*u*a.x+2*u*t*c.x+t*t*b.x, y:u*u*a.y+2*u*t*c.y+t*t*b.y }
}

/** Shared by the dormant iron links and the fire/lightning pulse that runs over them. */
export function chainControl(a:StagePoint, b:StagePoint, center:StagePoint) {
  const mx=(a.x+b.x)/2, my=(a.y+b.y)/2
  const dx=b.x-a.x, dy=b.y-a.y, len=Math.max(1,Math.hypot(dx,dy))
  const side = (mx-center.x)*(-dy) + (my-center.y)*dx >=0 ? 1:-1
  const bend=Math.min(len*.22,77)*side
  return {x:mx-dy/len*bend,y:my+dx/len*bend}
}

function chain(g:Graphics, a:StagePoint, b:StagePoint, center:StagePoint) {
  const len=Math.hypot(b.x-a.x,b.y-a.y)
  if (len<3) return
  const c=chainControl(a,b,center)
  const links=Math.max(2,Math.ceil(len/9))
  const shapes=[]
  for (let i=0;i<links;i++) {
    const t=(i+.5)/links
    const p=quadratic(a,c,b,t)
    const vx=(1-t)*(c.x-a.x)+t*(b.x-c.x), vy=(1-t)*(c.y-a.y)+t*(b.y-c.y)
    const angle=Math.atan2(vy,vx)
    const x=Math.cos(angle)*5.9, y=Math.sin(angle)*5.9
    const h=i%2===0 ? 2.7:.85, nx=-Math.sin(angle)*h, ny=Math.cos(angle)*h
    shapes.push({p,x,y,nx,ny})
  }
  // Batch the linework by ink: three graphics instructions per chain regardless of length.
  for (let pass=0;pass<3;pass++) {
    const step=pass===0 ? 1:2
    for (let i=pass===2 ? 1:0;i<shapes.length;i+=step) {
      const {p,x,y,nx,ny}=shapes[i]
      g.moveTo(p.x-x,p.y-y).quadraticCurveTo(p.x+nx*2,p.y+ny*2,p.x+x,p.y+y)
        .quadraticCurveTo(p.x-nx*2,p.y-ny*2,p.x-x,p.y-y)
    }
    g.stroke({color:pass===0 ? 0x1b251f : pass===1 ? 0xc3b38d:0x827b62,width:pass===0 ? 3.7:1.6})
  }
  return {a,c,b}
}

/** Rebuilt only on layout/scene changes, never in the animation ticker. */
export function drawConnections(g:Graphics, bridge:StageBridge, scene:TableScene) {
  g.clear()
  const curves:ChainCurve[]=[]
  const center={x:bridge.background.clientWidth/2,y:bridge.background.clientHeight/2}
  const seats=scene.chainedSeats.map(seat=>bridge.point({kind:'seat',seat},'background')).filter((p):p is StagePoint=>!!p)
  // Follow the seating ring, leaving its widest empty segment open.
  if (seats.length>1) {
    const angles=seats.map(p=>Math.atan2(p.y-center.y,p.x-center.x))
    const ordered=seats.map((p,i)=>({p,angle:angles[i]})).sort((a,b)=>a.angle-b.angle)
    const gaps=ordered.map((s,i)=>(ordered[(i+1)%ordered.length].angle-s.angle+Math.PI*2)%(Math.PI*2))
    const omit=seats.length===bridge.stage.querySelectorAll('.round-seat[data-seat]').length && seats.length>2
      ? -1 : gaps.indexOf(Math.max(...gaps))
    ordered.forEach((s,i)=>{
      if (i===omit) return
      const curve=chain(g,s.p,ordered[(i+1)%ordered.length].p,center)
      if (curve) curves.push(curve)
    })
  }
  for (const arrow of scene.arrows) {
    const a=bridge.bounds(arrow.from<0?{kind:'deck'}:{kind:'seat',seat:arrow.from},'background')
    const b=bridge.bounds({kind:'seat',seat:arrow.to},'background')
    if (!a || !b) continue
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy)
    const color=colors[arrow.kind ?? 'ink']
    let end:StagePoint, control:StagePoint
    if (len<1) {
      const toward={x:center.x-b.x,y:center.y-b.y}
      const angle=Math.atan2(toward.y,toward.x)
      const x=Math.cos(angle), y=Math.sin(angle)
      const start=edge(a,{x:a.x+x-y*.64,y:a.y+y+x*.64},4)
      end=edge(b,{x:b.x+x+y*.64,y:b.y+y-x*.64},6)
      const bend=Math.min(48,a.width*.7)
      control={x:end.x+(x+y*.45)*bend,y:end.y+(y-x*.45)*bend}
      g.moveTo(start.x,start.y).bezierCurveTo(start.x+(x-y*.45)*bend,start.y+(y+x*.45)*bend,control.x,control.y,end.x,end.y)
        .stroke({color,width:2.8})
    } else {
      const mx=(a.x+b.x)/2, my=(a.y+b.y)/2
      const side=(mx-center.x)*(-dy)+(my-center.y)*dx>=0 ? 1:-1
      const bend=Math.min(len*.2,Math.min(center.x,center.y)*.36)*side
      control={x:mx-dy/len*bend,y:my+dx/len*bend}
      const start=edge(a,control,3)
      end=edge(b,control,6)
      g.moveTo(start.x,start.y).quadraticCurveTo(control.x,control.y,end.x,end.y).stroke({width:5.5,color:0x18251f,alpha:.8})
      g.moveTo(start.x,start.y).quadraticCurveTo(control.x,control.y,end.x,end.y).stroke({width:2.4,color})
    }
    const angle=Math.atan2(end.y-control.y,end.x-control.x), nx=Math.cos(angle), ny=Math.sin(angle)
    g.moveTo(end.x,end.y).lineTo(end.x-12*nx+4.6*ny,end.y-12*ny-4.6*nx)
      .lineTo(end.x-8*nx,end.y-8*ny).lineTo(end.x-12*nx-4.6*ny,end.y-12*ny+4.6*nx)
      .closePath().fill({color})
  }
  return curves
}
