import type { PixiEngineHost } from '../PixiEngineHost'

/** Shake the artwork inside stable hit areas. A heavy hit holds only the visual clock. */
export class CameraRig {
  private age=0
  private strength=0
  private hold=0
  private duration=0
  private scope:'seat'|'table'='seat'
  private wave:'normal'|'fire'|'thunder'='normal'
  private portrait:HTMLElement | null=null

  constructor(private host:PixiEngineHost) {}

  hit(seat:number | undefined, amount:number, nature:'fire'|'thunder'|undefined, chained:boolean) {
    this.clear()
    this.wave=nature ?? 'normal'
    this.scope=chained || amount>=2 ? 'table':'seat'
    this.duration=this.scope==='table' ? 180 : nature==='thunder' ? 155:125
    this.strength=this.scope==='table' ? Math.min(4,2+amount*.7):2.8
    this.hold=this.scope==='table' ? 40:0
    const stage=this.host.bridge.stage
    if (this.scope==='table') stage.dataset.cameraWide='true'
    else if (seat!==undefined) {
      this.portrait=stage.querySelector<HTMLElement>('.round-seat[data-seat="'+seat+'"] :is(.seat-frame,.preview-seat-frame)')
      if (this.portrait) this.portrait.dataset.cameraHit=this.wave
    }
  }

  tick(dt:number) {
    if (!this.duration) return dt
    const held=Math.min(this.hold,dt)
    this.hold-=held
    this.age+=dt
    if (this.age>=this.duration) { this.clear(); return dt-held }
    const amplitude=this.strength*Math.pow(1-this.age/this.duration,2)
    const frequency=this.wave==='thunder'?.25:this.wave==='fire'?.095:.15
    const x=Math.sin(this.age*frequency)*amplitude
    const y=Math.cos(this.age*.12)*amplitude*(this.wave==='fire'?1:.6)
    if (this.scope==='table') {
      const stage=this.host.bridge.stage
      stage.style.setProperty('--battle-camera-x',x.toFixed(2)+'px')
      stage.style.setProperty('--battle-camera-y',y.toFixed(2)+'px')
      this.host.foreground.stage.position.set(x,y)
    } else if (this.portrait) {
      this.portrait.style.setProperty('--battle-camera-x',x.toFixed(2)+'px')
      this.portrait.style.setProperty('--battle-camera-y',y.toFixed(2)+'px')
    }
    return dt-held
  }

  clear() {
    if (!this.duration) return
    const stage=this.host.bridge.stage
    const element=this.scope==='table' ? stage : this.portrait
    element?.style.removeProperty('--battle-camera-x')
    element?.style.removeProperty('--battle-camera-y')
    if (this.portrait) delete this.portrait.dataset.cameraHit
    if (this.scope==='table') {
      delete stage.dataset.cameraWide
      this.host.foreground.stage.position.set(0,0)
    }
    this.duration=this.age=this.hold=0
    this.portrait=null
  }
}
