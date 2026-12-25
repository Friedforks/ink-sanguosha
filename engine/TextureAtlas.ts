import type { Texture } from 'pixi.js'

type Pixi = typeof import('pixi.js')
export type InkTexture = 'brush' | 'glow' | 'spark' | 'arc' | 'petal' | 'grain'

// Keep the six small CPU canvases for subsequent rooms. GPU textures have a shorter, reference-counted lifetime.
const sources = new Map<InkTexture, HTMLCanvasElement>()
function source(name: InkTexture) {
  const existing = sources.get(name)
  if (existing) return existing
  const canvas = document.createElement('canvas')
  canvas.width = name === 'brush' ? 192 : 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas textures unavailable')
  let seed = 1729
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  ctx.fillStyle = 'white'
  ctx.strokeStyle = 'white'
  if (name === 'glow') {
    const glow = ctx.createRadialGradient(32,32,0,32,32,32)
    glow.addColorStop(0,'white')
    glow.addColorStop(.2,'rgba(255,255,255,.88)')
    glow.addColorStop(.57,'rgba(255,255,255,.24)')
    glow.addColorStop(1,'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0,0,64,64)
  } else if (name === 'brush') {
    for (let i=0; i<110; i++) {
      const y = 9 + random()*44
      ctx.globalAlpha = .15 + random()*.78
      ctx.lineWidth = .3 + random()*1.8
      ctx.beginPath()
      ctx.moveTo(random()*40, 32 + (y-32)*.42)
      ctx.quadraticCurveTo(90, y-9, 150+random()*42, 29+(y-32)*.22)
      ctx.stroke()
    }
  } else if (name === 'grain') {
    for (let i=0; i<930; i++) {
      ctx.globalAlpha = random()*.55
      ctx.fillRect(random()*64,random()*64,random()*2+.35,1)
    }
  } else if (name === 'arc') {
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(4,49)
    ctx.lineTo(23,28)
    ctx.lineTo(27,37)
    ctx.lineTo(47,14)
    ctx.lineTo(43,25)
    ctx.lineTo(61,7)
    ctx.stroke()
  } else {
    ctx.beginPath()
    if (name === 'petal') {
      ctx.moveTo(14,54)
      ctx.bezierCurveTo(3,31,35,7,53,9)
      ctx.bezierCurveTo(52,31,36,57,14,54)
    } else {
      ctx.moveTo(32,1)
      ctx.lineTo(37,27)
      ctx.lineTo(58,32)
      ctx.lineTo(37,36)
      ctx.lineTo(31,62)
      ctx.lineTo(26,36)
      ctx.lineTo(6,31)
      ctx.lineTo(26,27)
    }
    ctx.closePath()
    ctx.fill()
  }
  sources.set(name,canvas)
  return canvas
}

type AtlasEntry = { generated: Map<InkTexture,Texture>; images: Map<string,Promise<Texture>>; users:number }
let shared: AtlasEntry | undefined

export class TextureAtlas {
  private entry: AtlasEntry
  private released = false
  constructor(private readonly pixi: Pixi) {
    this.entry = shared ??= { generated:new Map(), images:new Map(), users:0 }
    this.entry.users++
  }
  get(name: InkTexture) {
    if (this.released) throw new Error('Texture atlas has been disposed')
    let texture = this.entry.generated.get(name)
    if (!texture) {
      texture = this.pixi.Texture.from(source(name), true)
      this.entry.generated.set(name, texture)
    }
    return texture
  }
  image(url: string): Promise<Texture> {
    if (this.released || !/^\/assets\/(?:cards|heroes)\/(?:thumbs\/)?[\w-]+\.webp(?:\?v=ink221)?$/i.test(url))
      return Promise.reject(new Error('Expected a local static card or hero WebP asset'))
    const entry = this.entry
    const cached = entry.images.get(url)
    if (cached) return cached
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    const loading = image.decode().then(() => {
      if (!entry.users) throw new Error('Texture atlas was released while loading')
      return this.pixi.Texture.from(image,true)
    }).catch((error: unknown) => { entry.images.delete(url); throw error })
    entry.images.set(url, loading)
    return loading
  }
  destroy() {
    if (this.released) return
    this.released = true
    if (--this.entry.users) return
    shared = undefined
    for (const texture of this.entry.generated.values()) texture.destroy(true)
    for (const pending of this.entry.images.values()) void pending.then(texture=>texture.destroy(true),()=>{})
    this.entry.generated.clear()
    this.entry.images.clear()
  }
}
