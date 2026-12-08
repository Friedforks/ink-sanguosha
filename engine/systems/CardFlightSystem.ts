import type { Container, Graphics, Sprite, Text, Ticker } from 'pixi.js'
import type { PixiEngineHost } from '../PixiEngineHost'
import type { StageAnchor, StagePoint } from '../StageBridge'
import { routesFor } from '../../app/game-ui/event-routes'
import type { TableFrame } from '../../app/game-ui/table-motion'
import { cardArtPath } from '../../app/game-ui/card-art'

type Route = ReturnType<typeof routesFor>[number]
type Anchor = Route['from']
type Flight = {
  body:Container; plaque:Graphics; art:Sprite; caption:Text; streak:Sprite
  from:StagePoint; to:StagePoint; route:Route|null; elapsed:number; duration:number
  exactOrigin:boolean; viewWidth:number; viewHeight:number
  serial:number; width:number; height:number; lift:number; bend:number
}
const cardVisual = (visual:string) => visual === 'card' || visual.endsWith('-card')
const symbols: Record<string,string> = {
  stargaze:'✦',exchange:'易', 'exchange-link':'易', lightning:'雷', rejudge:'改', cavalry:'骑', orange:'橘',
  raid:'破', equipment:'装', gift:'墨', judgment:'判', heal:'桃', resolve:'结', draw:'墨',
}
const inks: Record<string,number> = {
  'fire-card':0xfaac6d,'thunder-card':0xc5a8ff, lightning:0xb7b7ff, orange:0xf7b459,
  rejudge:0xbad1cd,heal:0xa6d9a8,exchange:0xeec277,raid:0xf39772,
}
function project(a:Anchor):StageAnchor|null {
  if (a.zone==='deck' || a.zone==='center') return {kind:a.zone}
  if (a.seat===undefined) return null
  return {kind:a.zone==='equip' ? 'equipment' : a.zone==='judge' ? 'judgment' : a.zone,seat:a.seat}
}
const anchorName=(a:Anchor) => a.zone+(a.seat===undefined?'':'-'+a.seat)

/** A small reused set of sprites renders only what the committed public frame contains. */
export class CardFlightSystem {
  private readonly layer:Container
  private readonly flights:Flight[]=[]
  private unsubscribe:()=>void
  private cursor=0

  constructor(private readonly host:PixiEngineHost) {
    const {pixi,foreground}=host
    this.layer=new pixi.Container()
    this.layer.eventMode='none'
    this.layer.visible=false
    foreground.stage.addChild(this.layer)
    for (let i=0;i<12;i++) {
      const body=new pixi.Container()
      const plaque=new pixi.Graphics()
      const art=new pixi.Sprite()
      art.anchor.set(.5)
      const caption=new pixi.Text({text:'',style:{fontFamily:'SimSun, Georgia, serif',fontSize:18,fontWeight:'bold',
        fill:0xfff4cf,stroke:{color:0x302518,width:2},align:'center'},resolution:Math.min(devicePixelRatio||1,2)})
      caption.anchor.set(.5)
      const streak=new pixi.Sprite(host.atlas.get('brush'))
      streak.anchor.set(1,.5)
      this.layer.addChild(streak,body)
      body.addChild(plaque,art,caption)
      body.visible=streak.visible=false
      this.flights.push({body,plaque,art,caption,streak,from:{x:0,y:0},to:{x:0,y:0},route:null,elapsed:0,duration:0,
        exactOrigin:false,viewWidth:0,viewHeight:0,serial:0,width:0,height:0,lift:0,bend:0})
    }
    this.unsubscribe=host.bridge.subscribe(this.reproject)
    foreground.ticker.add(this.advance)
  }

  play(frame:TableFrame, publicIds:readonly number[]) {
    for (const entry of routesFor(frame)) {
      // A declared card is physically placed in the play area. CombatVfxSystem aims the attack at its targets.
      const route:Route=frame.type==='card' && frame.stage!=='response' && frame.stage!=='counter'
        ? {...entry,to:{zone:'center'}} : entry
      const a=project(route.from), b=project(route.to)
      if (!a || !b) continue
      const origin=frame.type==='card' && route.from.zone==='hand' && route.from.seat!==undefined
        ? this.host.bridge.takeHandOrigin(route.from.seat,publicIds) : undefined
      const from=origin ?? this.host.bridge.point(a), to=this.host.bridge.point(b)
      if (!from || !to) continue
      const flight=this.flights[this.cursor++%this.flights.length]
      flight.serial++
      flight.route=route
      flight.exactOrigin=!!origin
      flight.viewWidth=this.host.foreground.screen.width
      flight.viewHeight=this.host.foreground.screen.height
      flight.from=from; flight.to=to; flight.elapsed=0
      flight.duration=Math.max(210,Math.min(780,frame.duration ?? 540))
      this.curve(flight)
      this.appearance(flight)
      this.layer.visible=flight.body.visible=true
      this.position(flight,0)
      this.host.bridge.stage.dispatchEvent(new CustomEvent('ink:flight',{bubbles:true,detail:{
        visual:route.visual,fromAnchor:anchorName(route.from),toAnchor:anchorName(route.to),
        fromX:from.x,fromY:from.y,toX:to.x,toY:to.y,label:route.visual==='stargaze'?'':route.label,
      }}))
    }
  }

  private curve(f:Flight) {
    const dx=f.to.x-f.from.x,dy=f.to.y-f.from.y
    f.lift=Math.min(100,Math.hypot(dx,dy)*.19)
    f.bend=Math.abs(dx)<60 ? Math.min(34,Math.abs(dy)*.12) : 0
  }

  private appearance(f:Flight) {
    const route=f.route!
    const card=cardVisual(route.visual)
    const back=['draw','gift','raid','exchange','equipment'].includes(route.visual)
    const mobile=this.host.foreground.screen.width<640
    const w=card ? (mobile?37:54) : back ? (mobile?29:39) : (mobile?28:38)
    const h=card||back ? w*1.39 : w
    const trim=inks[route.visual] ?? 0xe5c385
    f.width=w; f.height=h
    f.streak.tint=trim
    const g=f.plaque
    g.clear()
    if (card||back) {
      g.roundRect(-w/2+2,-h/2+4,w,h,4).fill({color:0x11231b,alpha:.55})
      g.roundRect(-w/2,-h/2,w,h,4).fill(card?0x534837:0x2c483b).stroke({color:trim,width:2})
      g.roundRect(3-w/2,3-h/2,w-6,h-6,2).stroke({color:trim,width:1,alpha:.75})
      if (!card) g.poly([0,-h*.29,w*.34,0,0,h*.29,-w*.34,0]).stroke({color:trim,width:1})
    } else {
      g.circle(1,2,w*.5).fill({color:0x17251d,alpha:.6})
      g.circle(0,0,w*.48).fill(route.visual==='orange'?0xa35c12:0x354039).stroke({color:trim,width:2})
      g.circle(0,0,w*.39).stroke({color:trim,width:1,alpha:.6})
    }
    f.art.visible=false
    f.caption.text=card ? route.label : route.visual==='exchange' ? route.label : symbols[route.visual] ?? route.label.slice(0,4)
    f.caption.style.fontSize=card ? (route.label.length>3?w*.27:w*.36) : w*.43
    f.caption.position.set(0,card ? h*.28 : 0)
    const path=card && cardArtPath(route.label,true)
    if (!path) return
    const serial=f.serial
    void this.host.atlas.image(path).then(texture=>{
      if (f.serial!==serial || !f.route) return
      f.art.texture=texture
      f.art.width=w-5
      f.art.height=h-6
      f.art.visible=true
    }).catch(()=>{})
  }

  private reproject=() => {
    for (const f of this.flights) {
      if (!f.route) continue
      const src=project(f.route.from)
      if (src && (!f.exactOrigin || this.host.foreground.screen.width!==f.viewWidth || this.host.foreground.screen.height!==f.viewHeight))
        f.from=this.host.bridge.point(src) ?? f.from
      const dest=project(f.route.to)
      if (dest) f.to=this.host.bridge.point(dest) ?? f.to
      this.curve(f)
    }
  }

  private position(f:Flight, time:number) {
    const t=1-(1-time)*(1-time), u=1-t, arc=2*t*u
    const dx=f.to.x-f.from.x, dy=f.to.y-f.from.y
    const x=f.from.x+dx*t+arc*f.bend, y=f.from.y+dy*t-arc*f.lift
    const air=Math.sin(Math.PI*t)
    f.body.position.set(x,y)
    f.body.rotation=(dx<0?-1:1)*air*.19
    const settle=time>.76?Math.sin((time-.76)/.24*Math.PI)*.07:0
    f.body.scale.set(.9+.1*t-.12*air+settle,.9+.1*t+.19*air+settle)
    f.body.alpha=time<.88?1:Math.max(0,(1-time)/.12)
    f.streak.visible=air>.05
    f.streak.position.set(x,y)
    f.streak.rotation=Math.atan2(dy-(2-4*t)*f.lift,dx+(2-4*t)*f.bend)
    f.streak.width=Math.min(90,Math.hypot(dx,dy)*.16)*air
    f.streak.height=f.width*.35
    f.streak.alpha=.38*air
  }

  private advance=(tick:Ticker) => {
    if (!this.layer.visible) return
    let active=false
    for (const f of this.flights) {
      if (!f.route) continue
      f.elapsed+=Math.min(100,tick.deltaMS)
      if (f.elapsed>=f.duration) { f.route=null;f.body.visible=f.streak.visible=false;continue }
      this.position(f,f.elapsed/f.duration)
      active=true
    }
    this.layer.visible=active
  }

  clear() {
    for (const f of this.flights) { f.serial++; f.route=null; f.body.visible=f.streak.visible=false }
    this.layer.visible=false
  }

  destroy() {
    this.clear()
    this.unsubscribe()
    this.host.foreground.ticker.remove(this.advance)
    this.layer.destroy({children:true,texture:false,textureSource:false})
  }
}
