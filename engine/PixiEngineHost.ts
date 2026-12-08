import type { Application, Graphics, Sprite, Ticker } from 'pixi.js'
import { StageBridge } from './StageBridge'
import { TextureAtlas } from './TextureAtlas'
import { createInkFelt } from './shaders/inkFeltShader'
import { drawConnections, type ChainCurve, type TableScene } from './drawConnections'

type Pixi = typeof import('pixi.js')
export type PixiState = 'loading' | 'ready' | 'reduced' | 'unavailable' | 'lost'
type Mount = { stage:HTMLElement; workspace:HTMLElement; background:HTMLElement; foreground:HTMLElement }
export type { TableScene, TargetArrow } from './drawConnections'

function release(app:Application) {
  if (app.renderer) app.destroy({removeView:true},{children:true,texture:false})
  else app.stage?.destroy({children:true})
}

export class PixiEngineHost {
  readonly bridge: StageBridge
  readonly atlas: TextureAtlas
  private felt: ReturnType<typeof createInkFelt>
  private routes: Graphics
  private curves:ChainCurve[]=[]
  private glints:Sprite[]=[]
  private lightClock=0
  private scene: TableScene = { arrows:[], chainedSeats:[] }
  private signature = ''
  private lost = new Set<EventTarget>()
  private unsubscribe: () => void
  private disabled = false
  private paused = false
  private disposed = false

  /** Every asynchronously initialized application is either handed to the host or disposed here. */
  static async mount(mount:Mount, signal:AbortSignal, state:(value:PixiState)=>void) {
    if (signal.aborted) return null
    const pixi = await import('pixi.js')
    if (signal.aborted) return null
    if (!pixi.isWebGLSupported(false)) { state('unavailable'); return null }
    const created:Application[] = []
    let host:PixiEngineHost | undefined
    try {
      for (const [name,layer] of [['background',mount.background],['foreground',mount.foreground]] as const) {
        if (signal.aborted) return null
        const app = new pixi.Application()
        created.push(app)
        await app.init({preference:'webgl',antialias:true,autoDensity:true,
          resolution:Math.min(window.devicePixelRatio || 1,2),backgroundAlpha:0,resizeTo:layer,
          autoStart:false,sharedTicker:false,failIfMajorPerformanceCaveat:false,
          eventFeatures:{move:false,globalMove:false,click:false,wheel:false},eventMode:'none'})
        if (signal.aborted) return null
        if (app.renderer.type !== pixi.RendererType.WEBGL) throw new Error('WebGL unavailable')
        app.canvas.dataset.pixiLayer=name
        app.canvas.setAttribute('aria-hidden','true')
        layer.appendChild(app.canvas)
      }
      host = new PixiEngineHost(pixi,created[0],created[1],mount,state)
      host.layout()
      host.background.render()
      state('ready')
      host.syncPlayback()
      return host
    } catch {
      if (!signal.aborted) state('unavailable')
      if (host) host.destroy()
      return null
    } finally {
      if (!host) for (const app of created.reverse()) release(app)
    }
  }

  private constructor(
    readonly pixi:Pixi,
    readonly background:Application,
    readonly foreground:Application,
    mount:Mount,
    private readonly state:(value:PixiState)=>void,
  ) {
    this.bridge=new StageBridge(mount.stage,mount.workspace,mount.background,mount.foreground)
    this.atlas=new TextureAtlas(pixi)
    this.felt=createInkFelt(pixi)
    this.routes=new pixi.Graphics()
    this.background.stage.addChild(this.felt.sprite,this.routes)
    for (let i=0;i<8;i++) {
      const light=new pixi.Sprite(this.atlas.get('glow'))
      light.anchor.set(.5)
      light.width=15
      light.height=5
      light.tint=0xffdf96
      light.visible=false
      this.glints.push(light)
      this.background.stage.addChild(light)
    }
    this.background.ticker.maxFPS=20
    this.foreground.ticker.maxFPS=60
    // The foreground is transparent when idle. Skip redundant full-viewport GPU clears.
    this.foreground.ticker.remove(this.foreground.render,this.foreground)
    this.foreground.ticker.add(this.renderForeground, this, pixi.UPDATE_PRIORITY.LOW)
    this.background.ticker.add(this.advance)
    for (const app of [background,foreground]) {
      app.stage.eventMode='none'
      app.canvas.addEventListener('webglcontextlost',this.onLost)
      app.canvas.addEventListener('webglcontextrestored',this.onRestored)
    }
    this.unsubscribe=this.bridge.subscribe(this.layout)
    document.addEventListener('visibilitychange',this.syncPlayback)
  }

  private advance = (ticker:Ticker) => {
    const dt=Math.min(100,ticker.deltaMS)
    this.felt.tick(dt)
    this.lightClock=(this.lightClock+dt/2800)%1
    for (let i=0;i<this.curves.length && i<this.glints.length;i++) {
      const {a,b,c}=this.curves[i], light=this.glints[i]
      const t=(this.lightClock+i*.37)%1, u=1-t
      light.position.set(u*u*a.x+2*u*t*c.x+t*t*b.x,u*u*a.y+2*u*t*c.y+t*t*b.y)
      light.rotation=Math.atan2(u*(c.y-a.y)+t*(b.y-c.y),u*(c.x-a.x)+t*(b.x-c.x))
      light.alpha=.8*Math.sin(t*Math.PI)
      light.visible=true
    }
  }

  private hadForeground = false
  private renderForeground = () => {
    const visible=this.foreground.stage.children.some(child=>child.visible && child.renderable)
    if (visible || this.hadForeground) this.foreground.render()
    this.hadForeground=visible
  }

  private syncPlayback = () => {
    const active = !this.disabled && !document.hidden && !this.lost.size && !this.disposed && !this.paused
    for (const app of [this.background,this.foreground]) {
      if (active) app.start()
      else app.stop()
      app.canvas.dataset.ticker=app.ticker.started ? 'running' : 'stopped'
    }
  }
  /** An optional VFX chunk may fail to load. Keep the accessible table and its clock alive. */
  useStaticTable() {
    this.disabled=true
    this.state('unavailable')
    this.syncPlayback()
  }
  setPaused(value:boolean) {
    if (value===this.paused) return
    this.paused=value
    this.syncPlayback()
    if (value && !document.hidden && !this.lost.size) {
      this.background.render()
      this.renderForeground()
    }
  }
  private onLost = (event:Event) => {
    event.preventDefault()
    if (event.currentTarget) this.lost.add(event.currentTarget)
    this.state('lost')
    this.syncPlayback()
  }
  private onRestored = (event:Event) => {
    if (event.currentTarget) this.lost.delete(event.currentTarget)
    if (this.disposed || this.disabled || this.lost.size) return
    // Pixi's earlier restore handler has now recreated bindings for surviving CPU resources.
    this.layout()
    this.background.render()
    this.state('ready')
    this.syncPlayback()
  }

  update(scene:TableScene) {
    const signature=JSON.stringify(scene)
    if (signature===this.signature) return
    const initial=this.signature===''
    this.signature=signature
    this.scene=scene
    this.layout()
    if (initial && !this.paused && !document.hidden && !this.lost.size) this.background.render()
  }
  private layout = () => {
    if (this.disposed || this.lost.size) return
    const {bridge}=this
    for (const [app,layer] of [[this.background,bridge.background],[this.foreground,bridge.foreground]] as const) {
      const w=Math.max(1,layer.clientWidth), h=Math.max(1,layer.clientHeight), dpr=Math.min(devicePixelRatio||1,2)
      if (app.screen.width!==w || app.screen.height!==h || app.renderer.resolution!==dpr) app.renderer.resize(w,h,dpr)
    }
    const bg=bridge.background.getBoundingClientRect()
    const felt=(bridge.stage.querySelector('.table-felt') ?? bridge.stage).getBoundingClientRect()
    if (bg.width && bg.height) {
      const sx=bridge.background.clientWidth/bg.width, sy=bridge.background.clientHeight/bg.height
      this.felt.resize((felt.left-bg.left)*sx,(felt.top-bg.top)*sy,felt.width*sx,felt.height*sy)
    }
    const focus=this.scene.currentSeat==null ? undefined : bridge.point({kind:'seat',seat:this.scene.currentSeat},'background')
    this.felt.aim(focus?.x ?? bridge.background.clientWidth/2,focus?.y ?? bridge.background.clientHeight/2)
    this.curves=drawConnections(this.routes,bridge,this.scene)
    for (const light of this.glints) light.visible=false
    if (this.paused && !document.hidden) this.background.render()
  }

  destroy() {
    if (this.disposed) return
    this.disposed=true
    this.syncPlayback()
    document.removeEventListener('visibilitychange',this.syncPlayback)
    this.unsubscribe()
    this.bridge.destroy()
    this.felt.destroy()
    for (const app of [this.foreground,this.background]) {
      app.canvas.removeEventListener('webglcontextlost',this.onLost)
      app.canvas.removeEventListener('webglcontextrestored',this.onRestored)
      release(app)
    }
    this.atlas.destroy()
  }
}
