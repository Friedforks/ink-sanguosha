import type { Container, Graphics, Sprite, Text, Ticker } from 'pixi.js'
import type { TableFrame } from '../../app/game-ui/table-motion'
import { brushCue } from '../../app/game-ui/hooks/combat-commands'
import type { PixiEngineHost } from '../PixiEngineHost'
import { chainControl } from '../drawConnections'
import type { StagePoint } from '../StageBridge'
import { CameraRig } from './CameraRig'
import { ParticlePool } from './ParticlePool'

type Track = { root:Container; path:Graphics; head:Sprite; weapon:Graphics; a:StagePoint; b:StagePoint; c:StagePoint; seed:number }
const ivory=0xfff4ce, cinnabar=0xeb6243, jade=0x80f0bd, bronze=0xe9b96f
const palette = {
  fire:[0xc13422,0xff8d35,0xffeb98],thunder:[0x5b4a96,0xa5a1ff,0xe6f9ff],
  slash:[0x293d35,0xb7c8b3,ivory],arrows:[0x57523b,0xc3aa72,ivory],invasion:[0x6c3429,0xc8824d,bronze],
} as const
const clamp = (value:number,a=0,b=1)=>Math.min(b,Math.max(a,value))

/** Build a tapered, double-edged ink stroke. Its moving brush and particles are pooled sprites. */
function ribbon(g:Graphics,t:Track,breadth:number,color:number,alpha=1) {
  const {a,b,c}=t, dx=b.x-a.x, dy=b.y-a.y, length=Math.hypot(dx,dy)||1
  const nx=-dy/length*breadth, ny=dx/length*breadth
  g.moveTo(a.x,a.y).quadraticCurveTo(c.x+nx,c.y+ny,b.x,b.y)
    .quadraticCurveTo(c.x-nx,c.y-ny,a.x,a.y).fill({color,alpha})
}

function lightning(g:Graphics,t:Track,width:number,color:number,branch:boolean,alpha=1) {
  const {a,b}=t, dx=b.x-a.x, dy=b.y-a.y, length=Math.max(1,Math.hypot(dx,dy))
  const nx=-dy/length, ny=dx/length
  const steps=Math.max(5,Math.min(14,Math.round(length/25)))
  g.moveTo(a.x,a.y)
  for (let i=1;i<=steps;i++) {
    const s=i/steps
    const noise=Math.sin(i*127.1+t.seed*311.7)*43758.545
    const offset=Math.sin(s*Math.PI)*(i%2 ? -1:1)*(.24+.76*(noise-Math.floor(noise)))*Math.min(23,length*.12)
    const u=1-s
    const x=u*u*a.x+2*u*s*t.c.x+s*s*b.x+nx*offset, y=u*u*a.y+2*u*s*t.c.y+s*s*b.y+ny*offset
    g.lineTo(x,y)
    if (branch && i%3===1 && i<steps-1) {
      const reach=Math.min(length*.10,34)
      const side=i%2===0?1:-1
      g.lineTo(x+nx*reach*.63*side+dx*.035,y+ny*reach*.63*side+dy*.035)
        .lineTo(x+nx*reach*.59*side+dx*.048,y+ny*reach*.59*side+dy*.048)
        .lineTo(x+nx*reach*1.35*side+dx*.083,y+ny*reach*1.35*side+dy*.083).moveTo(x,y)
    }
  }
  g.stroke({width,color,alpha,cap:'round',join:'miter'})
}

const paths=new Set(['slash','fire','thunder','arrows','invasion'])
const guards=new Set(['dodge','parry','counter'])

function flameTips(g:Graphics,t:Track,scale:number) {
  for (let i=1;i<13;i++) {
    const f=i/14, u=1-f
    const x=u*u*t.a.x+2*u*f*t.c.x+f*f*t.b.x, y=u*u*t.a.y+2*u*f*t.c.y+f*f*t.b.y
    const dx=u*(t.c.x-t.a.x)+f*(t.b.x-t.c.x),dy=u*(t.c.y-t.a.y)+f*(t.b.y-t.c.y)
    const length=Math.hypot(dx,dy)||1, nx=-dy/length,ny=dx/length
    const lean=Math.sin(i*2.1+t.seed)>0 ? 1:-1
    const reach=(13+Math.sin(f*Math.PI)*24)*scale*lean
    const tx=ny, ty=-nx
    g.moveTo(x+tx*14*scale,y+ty*14*scale)
      .bezierCurveTo(x+nx*reach*.60,y+ny*reach*.60,
        x+nx*reach-tx*15*scale,y+ny*reach-ty*15*scale,
        x+nx*reach-tx*24*scale,y+ny*reach-ty*24*scale)
      .quadraticCurveTo(x+nx*reach*.18-tx*13*scale,y+ny*reach*.18-ty*13*scale,x-tx*16*scale,y-ty*16*scale)
      .closePath().fill({color:i%3 ? 0xff762e:0xffb540,alpha:.88})
  }
}

export class CombatVfxSystem {
  private readonly host:PixiEngineHost
  private readonly root:Container
  private readonly tracks:Track[]=[]
  private readonly particles:ParticlePool
  private readonly camera:CameraRig
  private readonly seal:Container
  private readonly glyph:Text
  private readonly stamp:Graphics
  private readonly ripple:Graphics
  private readonly unsubscribe:()=>void
  private cue=''
  private frame:TableFrame | null=null
  private destination:StagePoint={x:0,y:0}
  private duration=800
  private elapsed=0
  private telemetryAt=-1
  private count=0
  private scale=1
  private kind='slash'
  private impacted=false
  private lastEmission=-1
  private hasSeal=false
  private isChain=false
  constructor(host:PixiEngineHost) {
    this.host=host
    const p=host.pixi
    this.root=new p.Container({label:'Public combat effects',eventMode:'none'})
    this.root.visible=false
    this.particles=new ParticlePool(host)
    this.camera=new CameraRig(host)
    for (let i=0;i<8;i++) {
      const root=new p.Container(), path=new p.Graphics(), head=new p.Sprite(host.atlas.get('brush'))
      const weapon=new p.Graphics()
      // Outstretched fletching and a split bronze point keep each volley readable in silhouette.
      weapon.moveTo(-19,0).lineTo(14,0).stroke({color:0x432d1a,width:4})
        .moveTo(-20,-.5).lineTo(14,-.5).stroke({color:ivory,width:1.6})
        .poly([20,0,8,-5,11,0,8,5]).fill({color:bronze})
        .poly([-11,0,-22,-5,-18,0,-22,5]).fill({color:0xf3ddae})
      head.anchor.set(.5)
      root.addChild(path,head,weapon)
      root.visible=false
      this.root.addChild(root)
      this.tracks.push({root,path,head,weapon,a:{x:0,y:0},b:{x:0,y:0},c:{x:0,y:0},seed:0})
    }
    this.stamp=new p.Graphics()
    this.ripple=new p.Graphics()
    this.glyph=new p.Text({text:'',style:{
      fontFamily:'"STKaiti","KaiTi","Noto Serif CJK SC",serif',fontWeight:'bold',fontSize:38,fill:ivory,
      stroke:{color:0x17221c,width:4,join:'round'},align:'center',padding:5,
    },resolution:Math.min(devicePixelRatio || 1,2)})
    this.glyph.anchor.set(.5)
    this.seal=new p.Container()
    this.seal.addChild(this.ripple,this.stamp,this.glyph)
    this.root.addChild(this.particles.layer,this.seal)
    host.foreground.stage.addChild(this.root)
    host.foreground.ticker.add(this.tick)
    this.unsubscribe=host.bridge.subscribe(()=>{ if(this.frame) this.compose() })
  }

  play(frame:TableFrame) {
    this.clear()
    const cue=brushCue(frame)
    if (!cue) return
    this.cue=cue
    this.frame=frame
    this.duration=clamp(frame.duration ?? 850,170,1800)
    this.isChain=frame.type==='damage' && frame.chainOrigin!==undefined && frame.chainOrigin!==frame.to
    this.kind=this.isChain ? frame.nature ?? 'slash' : cue
    this.compose()
    if (!this.count && !this.hasSeal) { this.clear(); return }
    this.root.visible=true
    this.render(0)
    this.telemetry()
    if (this.isChain && this.count && this.tracks[0].root.visible) {
      const {a,b}=this.tracks[0]
      this.host.bridge.stage.dispatchEvent(new CustomEvent('ink:chain-pulse',{bubbles:true,detail:{
        seq:frame.seq,nature:frame.nature,from:frame.chainOrigin,to:frame.to,fromX:a.x,fromY:a.y,toX:b.x,toY:b.y,
      }}))
    }
  }

  private compose() {
    const frame=this.frame
    if (!frame) return
    const {bridge}=this.host, cue=this.cue
    const point=(seat:number | undefined)=>seat===undefined ? undefined : bridge.point({kind:'seat',seat})
    const center=bridge.point({kind:'center'})
    const group=cue==='arrows'||cue==='invasion'
    const from=this.isChain ? point(frame.chainOrigin) : group ? center : point(frame.from)
    const targets=this.isChain ? (frame.to===undefined ? []:[frame.to]) :
      (frame.targets?.length ? frame.targets : frame.to===undefined ? []:[frame.to])
    this.scale=clamp(Math.min(bridge.stage.clientWidth,bridge.stage.clientHeight)/480,.68,1.23)
    this.count=0
    for (const t of this.tracks) t.root.visible=false
    if ((paths.has(cue)||this.isChain) && from) {
      for (const seat of new Set(targets)) {
        const to=point(seat)
        if (!to || this.count>=this.tracks.length) continue
        const t=this.tracks[this.count++]
        t.a=from
        t.b=to
        t.seed=frame.seq*2.72+seat
        const dx=to.x-from.x, dy=to.y-from.y, len=Math.hypot(dx,dy)||1
        const bend=(seat%2===0?-1:1)*Math.min(len*.15,58)*this.scale
        t.c=this.isChain && center ? chainControl(from,to,center) : {x:(from.x+to.x)/2-dy/len*bend,y:(from.y+to.y)/2+dx/len*bend}
        this.paintTrack(t)
      }
    }
    const target=guards.has(cue) ? point(frame.from ?? frame.to) : group ? center : point(frame.to ?? frame.from)
    this.hasSeal=!!target && (!paths.has(cue)||group)
    this.seal.visible=this.hasSeal
    if (target && this.hasSeal) {
      this.destination=target
      this.paintSeal()
    }
  }

  private paintTrack(t:Track) {
    const {path,head}=t, kind=this.kind
    const ink=palette[kind as keyof typeof palette] ?? palette.slash
    const s=this.scale
    path.clear()
    t.root.visible=true
    if (kind==='thunder') {
      lightning(path,t,14*s,ink[0],true,.37)
      lightning(path,t,5*s,ink[1],true,.94)
      lightning(path,t,1.8*s,ink[2],false)
    } else {
      const w=kind==='fire' ? 27 : kind==='arrows' ? 4 : kind==='invasion' ? 12:17
      if (kind==='fire') ribbon(path,t,52*s,0xff6926,.18)
      ribbon(path,t,(w+4)*s,ink[0],.92)
      ribbon(path,t,w*s,ink[1],.86)
      if (kind==='fire') flameTips(path,t,s)
      ribbon(path,t,w*.34*s,ink[2])
    }
    head.texture=this.host.atlas.get(kind==='thunder'?'arc':kind==='invasion'?'glow':'brush')
    head.tint=ink[2]
    head.height=(kind==='fire'?32:kind==='thunder'?26:17)*s
    head.width=(kind==='thunder'?39:kind==='invasion'?30:84)*s
    head.alpha=1
    t.weapon.visible=kind==='arrows'
    t.weapon.scale.set(s*1.24)
  }

  private paintSeal() {
    const frame=this.frame!
    const cue=this.cue, g=this.stamp
    g.clear()
    const ripple=this.ripple
    ripple.clear()
    ripple.visible=false
    this.seal.rotation=0
    this.glyph.visible=true
    this.glyph.position.set(0,0)
    this.glyph.style.fill=ivory
    this.glyph.style.fontSize=38
    const rings=(radius:number,color:number,fill=0x18382f)=>{
      g.circle(0,0,radius).fill({color:fill,alpha:.45}).stroke({color,width:3.2})
      g.arc(0,0,radius+6,-Math.PI*.8,Math.PI*.67).stroke({color,width:1.5})
      for(let i=0;i<4;i++) {
        const angle=i*Math.PI*.5+.22, x=Math.cos(angle),y=Math.sin(angle)
        g.moveTo(x*(radius-4),y*(radius-4)).lineTo(x*(radius+10),y*(radius+10)).stroke({color,width:2})
      }
    }
    if (guards.has(cue)) {
      const color=cue==='counter'?0xa5e4fa:cue==='parry'?bronze:jade
      rings(33,color)
      ripple.visible=true
      ripple.circle(0,0,40).stroke({color,width:2.5})
      this.glyph.text=cue==='counter'?'解':cue==='parry'?'格':'闪'
    } else if (cue==='death') {
      g.roundRect(-50,-29,100,58,3).fill({color:0x75251b,alpha:.93}).stroke({width:4,color:0xff8e66})
      g.rect(-45,-24,90,48).stroke({width:1.6,color:0xf4ac7c})
      this.glyph.style.fill=0xffcf9d
      this.glyph.text='阵亡'
      this.glyph.style.fontSize=33
    } else if (cue==='dying') {
      rings(43,cinnabar,0x52221a)
      this.glyph.text='濒死'
      this.glyph.style.fontSize=26
    } else if (cue==='recover'||cue.startsWith('impact-')) {
      const color=cue==='recover'?jade:frame.nature==='thunder'?0xc1b4ff:frame.nature==='fire'?0xffa45c:cinnabar
      g.circle(0,0,37).stroke({color,width:2.5,alpha:.95})
      for(let i=0;i<11;i++) {
        const angle=i*.5713, x=Math.cos(angle),y=Math.sin(angle)
        g.moveTo(x*30,y*30).lineTo(x*(i%2?44:54),y*(i%2?44:54)).stroke({color,width:i%2?2:3})
      }
      this.glyph.style.fill=color
      this.glyph.style.fontSize=48
      this.glyph.text=(cue==='recover'?'＋':'−')+(frame.amount ?? 1)
    } else if (cue==='invasion'||cue==='arrows') {
      g.ellipse(0,0,71,43).fill({color:0x36291f,alpha:.75}).stroke({color:bronze,width:3})
      g.ellipse(0,0,65,38).stroke({color:0xa86643,width:2})
      this.glyph.style.fontSize=28
      this.glyph.text=cue==='invasion'?'南蛮':'万箭'
      if (cue==='invasion') {
        ripple.visible=true
        ripple.ellipse(0,0,74,44).stroke({color:0xe7b781,width:3})
        ripple.ellipse(0,0,80,48).stroke({color:0x8e6750,width:1.5})
      }
    } else if (cue.endsWith('-target')) {
      rings(36,bronze)
      this.glyph.text='应'
    } else {
      rings(27,bronze)
      this.glyph.style.fontSize=23
      this.glyph.text='摸'+(frame.amount ?? 1)
    }
  }

  private burst() {
    this.impacted=true
    const cue=this.cue, {x,y}=this.destination
    if (cue==='death') {
      this.camera.hit(this.frame?.to,1,undefined,false)
      this.particles.emit(x,y,'inkSplash',42,1.25)
      this.particles.emit(x,y,'shards',24)
    } else if (cue.startsWith('impact-')) {
      this.camera.hit(this.frame?.to,this.frame?.amount ?? 1,this.frame?.nature,this.isChain)
      this.particles.emit(x,y,cue==='impact-fire'?'embers':cue==='impact-thunder'?'sparks':'inkSplash',30,1.16)
      this.particles.emit(x,y,'shards',9)
    } else if (cue==='recover') this.particles.emit(x,y,'jadePetals',30,.85)
    else if (guards.has(cue)) this.particles.emit(x,y,cue==='counter'?'sparks':'shards',15,.64)
  }

  private render(dt:number) {
    const progress=clamp(this.elapsed/this.duration)
    const tail=1-clamp((progress-.73)/.27)
    const emitSlot=Math.floor(this.elapsed/65)
    const emit=emitSlot!==this.lastEmission
    this.lastEmission=emitSlot
    for(let i=0;i<this.count;i++) {
      const t=this.tracks[i]
      const travel=clamp((progress-i*.014)/.61)
      const p=1-Math.pow(1-travel,2), u=1-p
      const x=u*u*t.a.x+2*u*p*t.c.x+p*p*t.b.x, y=u*u*t.a.y+2*u*p*t.c.y+p*p*t.b.y
      const angle=Math.atan2(u*(t.c.y-t.a.y)+p*(t.b.y-t.c.y),u*(t.c.x-t.a.x)+p*(t.b.x-t.c.x))
      t.head.position.set(x,y)
      t.head.rotation=angle
      t.head.alpha=Math.sin(travel*Math.PI)
      if (t.weapon.visible) {
        t.weapon.position.set(x,y)
        t.weapon.rotation=angle
        t.weapon.alpha=tail
      }
      t.path.alpha=(.32+.63*Math.sin(Math.PI*(.18+progress*.72)))*tail
      if (this.kind==='thunder') t.path.alpha*=.78+.22*Math.sin(progress*62)*Math.sin(progress*62)
      if (emit && travel>0 && travel<1) {
        const preset=this.kind==='fire'?'embers':this.kind==='thunder'?'sparks':this.kind==='slash'?'inkSplash':'shards'
        this.particles.emit(x,y,preset,this.count>2 ? 2:5,.53,angle+Math.PI)
      }
    }
    if (this.hasSeal) {
      const cue=this.cue
      const appear=this.isChain ? clamp((progress-.36)/.16) : clamp(progress/.18)
      this.seal.alpha=(.18+.82*appear)*tail
      this.seal.position.set(this.destination.x,this.destination.y)
      let scale=.76+.24*(1-Math.pow(1-appear,3))
      if (cue==='death') {
        scale=1+Math.pow(1-appear,2)*1.05
        this.seal.rotation=-.14
        this.seal.y-=24*Math.pow(1-appear,2)
      } else if (cue==='dying') scale=1+.07*Math.sin(progress*Math.PI*5)
      else if (cue.startsWith('impact-')||cue==='recover') this.glyph.y=-progress*31
      this.seal.scale.set(scale*this.scale)
      if (this.ripple.visible) {
        const phase=(progress*(cue==='invasion'?2:1))%1
        this.ripple.scale.set(1+phase*(cue==='invasion'?1.45:.72))
        this.ripple.alpha=1-phase
      }
      const impactTime=this.isChain ? .46 : cue==='death' ? .15:.035
      if (!this.impacted && progress>=impactTime) this.burst()
    }
    this.particles.tick(dt)
  }

  private telemetry() {
    const data=this.host.foreground.canvas.dataset
    const bounds=this.root.getBounds()
    data.renderCue=this.cue
    data.renderWidth=String(Math.round(bounds.width))
    data.renderHeight=String(Math.round(bounds.height))
    data.renderTargets=String(this.count || (this.hasSeal?1:0))
    data.renderElapsed=String(Math.round(this.elapsed))
    this.telemetryAt=this.elapsed
  }
  private tick=(ticker:Ticker)=>{
    if (!this.frame) return
    const dt=Math.min(64,ticker.deltaMS)
    const visualDt=this.camera.tick(dt)
    this.elapsed+=visualDt
    if (this.elapsed>=this.duration) { this.clear(); return }
    this.render(visualDt)
    if (this.elapsed-this.telemetryAt>=85) this.telemetry()
  }
  clear() {
    this.frame=null
    this.camera.clear()
    this.particles.clear()
    this.root.visible=false
    this.elapsed=0
    this.telemetryAt=-1
    this.lastEmission=-1
    this.impacted=false
    this.count=0
    this.hasSeal=false
    const data=this.host.foreground.canvas.dataset
    delete data.renderCue
    delete data.renderWidth
    delete data.renderHeight
    delete data.renderTargets
    delete data.renderElapsed
  }
  destroy() {
    this.clear()
    this.unsubscribe()
    this.host.foreground.ticker.remove(this.tick)
    this.root.destroy({children:true,texture:false})
  }
}
