import type { Container, Sprite, Texture } from 'pixi.js'
import type { PixiEngineHost } from '../PixiEngineHost'

type Preset = 'embers'|'sparks'|'inkSplash'|'jadePetals'|'shards'
const styles={
  embers:{shape:'spark',colors:[0xffef9c,0xffa32e,0xff5833],fall:84},
  sparks:{shape:'arc',colors:[0xedebff,0xa999ff,0x7bcfff],fall:36},
  inkSplash:{shape:'glow',colors:[0x201d1b,0x603824,0xbd5e39],fall:105},
  jadePetals:{shape:'petal',colors:[0xcff9ae,0x5ae4b5,0xa6edbd],fall:-42},
  shards:{shape:'brush',colors:[0xffebc5,0xc58656,0x8b3f35],fall:130},
} as const

const capacity=320
export class ParticlePool {
  readonly layer:Container
  private sprites:Sprite[]=[]
  private textures:Record<Preset,Texture>
  private active=new Uint16Array(capacity)
  private free=new Uint16Array(capacity)
  private vx=new Float32Array(capacity)
  private vy=new Float32Array(capacity)
  private fall=new Float32Array(capacity)
  private age=new Float32Array(capacity)
  private life=new Float32Array(capacity)
  private spin=new Float32Array(capacity)
  private width=new Float32Array(capacity)
  private height=new Float32Array(capacity)
  private count=0
  private available=capacity
  constructor(host:PixiEngineHost) {
    this.layer=new host.pixi.Container({label:'Battle particles',eventMode:'none'})
    this.layer.visible=false
    this.textures={
      embers:host.atlas.get('spark'),sparks:host.atlas.get('arc'),inkSplash:host.atlas.get('glow'),
      jadePetals:host.atlas.get('petal'),shards:host.atlas.get('brush'),
    }
    for (let i=0;i<capacity;i++) {
      const sprite=new host.pixi.Sprite(this.textures.embers)
      sprite.anchor.set(.5)
      sprite.visible=false
      this.layer.addChild(sprite)
      this.sprites.push(sprite)
      this.free[i]=i
    }
  }
  emit(x:number,y:number,preset:Preset,amount:number,speed=1,heading?:number) {
    const style=styles[preset]
    for (let n=0;n<amount && this.available;n++) {
      const i=this.free[--this.available]
      this.active[this.count++]=i
      const sprite=this.sprites[i]
      const angle=heading===undefined ? Math.random()*Math.PI*2 : heading+(Math.random()-.5)*1.8
      const velocity=(48+Math.random()*166)*speed
      this.vx[i]=Math.cos(angle)*velocity
      this.vy[i]=Math.sin(angle)*velocity
      this.fall[i]=style.fall
      this.age[i]=0
      this.life[i]=.23+Math.random()*.43
      this.spin[i]=(Math.random()-.5)*6
      this.width[i]=preset==='shards' ? 9+Math.random()*9 : 3+Math.random()*9
      this.height[i]=preset==='shards' ? 3+Math.random()*4 : this.width[i]
      sprite.texture=this.textures[preset]
      sprite.position.set(x,y)
      sprite.tint=style.colors[n%3]
      sprite.rotation=angle
      sprite.alpha=.98
      sprite.width=this.width[i]
      sprite.height=this.height[i]
      sprite.visible=true
    }
    this.layer.visible=this.count>0
  }
  tick(milliseconds:number) {
    const dt=milliseconds/1000
    for (let slot=this.count-1;slot>=0;slot--) {
      const i=this.active[slot], sprite=this.sprites[i]
      this.age[i]+=dt
      const t=this.age[i]/this.life[i]
      if (t>=1) {
        sprite.visible=false
        this.active[slot]=this.active[--this.count]
        this.free[this.available++]=i
        continue
      }
      const rest=1-t
      sprite.x+=this.vx[i]*dt
      sprite.y+=this.vy[i]*dt
      this.vy[i]+=this.fall[i]*dt
      sprite.rotation+=this.spin[i]*dt
      sprite.alpha=rest*rest
      sprite.width=this.width[i]*(.45+.55*rest)
      sprite.height=this.height[i]*(.45+.55*rest)
    }
    this.layer.visible=this.count>0
  }
  clear() {
    while (this.count) {
      const i=this.active[--this.count]
      this.sprites[i].visible=false
      this.free[this.available++]=i
    }
    this.layer.visible=false
  }
}
