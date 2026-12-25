import type { Container, Graphics, Sprite, Text, Ticker } from 'pixi.js'
import type { PixiEngineHost } from '../PixiEngineHost'
import type { TableFrame } from '../../app/game-ui/table-motion'

export type CutInActor = { name: string; faction: string; portrait?: string }
const pigments: Record<string, number> = {
  魏:0x4687ad, 蜀:0xc05d45, 吴:0x4f9878, 群:0x9a8766, 神:0xd3a34d,
}
const gold = 0xe4c990
const serif = ['STKaiti','KaiTi','Songti SC','Noto Serif CJK SC','serif']

/** A single non-interactive banner. Only an explicitly visible actor may supply an image. */
export class SkillCutInSystem {
  private readonly root: Container
  private readonly plate: Graphics
  private readonly clip: Graphics
  private readonly portrait: Sprite
  private readonly wash: Sprite
  private readonly brush: Sprite
  private readonly seal: Text
  private readonly title: Text
  private readonly owner: Text
  private elapsed = 0
  private duration = 600
  private revision = 0
  private color = 0x708575
  private width = 0
  private height = 0
  private center = {x:0,y:0}
  private readonly stopResize: () => void

  constructor(private readonly host: PixiEngineHost) {
    const {pixi,atlas} = host
    this.root = new pixi.Container({label:'skill-cut-in',eventMode:'none',visible:false})
    this.plate = new pixi.Graphics()
    this.clip = new pixi.Graphics()
    this.portrait = new pixi.Sprite({visible:false})
    this.portrait.anchor.set(.5,.32)
    this.wash = new pixi.Sprite(atlas.get('glow'))
    this.wash.anchor.set(.5)
    this.brush = new pixi.Sprite(atlas.get('brush'))
    this.brush.anchor.set(.5)
    this.seal = new pixi.Text({text:'令',style:{fontFamily:serif,fontWeight:'bold',fontSize:42,fill:gold}})
    this.title = new pixi.Text({text:'',style:{fontFamily:serif,fontWeight:'bold',fontSize:48,letterSpacing:5,fill:0xffedc3}})
    this.owner = new pixi.Text({text:'',style:{fontFamily:serif,fontWeight:'600',fontSize:16,letterSpacing:2,fill:0xe1d8bd}})
    this.seal.anchor.set(.5)
    this.title.anchor.set(0,.5)
    this.owner.anchor.set(0,.5)
    this.root.addChild(this.plate,this.wash,this.brush,this.seal,this.portrait,this.clip,this.title,this.owner)
    this.portrait.mask = this.clip
    host.foreground.stage.addChild(this.root)
    this.stopResize = host.bridge.subscribe(this.resize)
  }

  play(frame: TableFrame, actor?: CutInActor, quick = false) {
    if (frame.type !== 'skill' || !frame.label.trim()) return
    this.clear()
    const revision = this.revision
    this.color = pigments[actor?.faction ?? ''] ?? 0x718575
    this.root.visible = true
    this.title.text = frame.label.split(' · ')[0]
    this.owner.text = actor?.name ?? (frame.from === undefined ? '武将技能' : (frame.from + 1) + '号席')
    this.seal.text = actor?.faction && pigments[actor.faction] ? actor.faction : '令'
    this.duration = quick ? 380 : 600
    this.resize()
    this.pose()
    this.host.foreground.ticker.add(this.tick)
    // Generated nameplates are already represented by the faction seal and owner text.
    if (actor?.portrait && !actor.portrait.startsWith('data:')) {
      void this.host.atlas.image(actor.portrait).then(texture => {
        if (this.revision !== revision || !this.root.visible) return
        this.portrait.texture = texture
        this.portrait.visible = true
        this.seal.visible = false
        this.fitPortrait()
      }, () => { /* The faction seal remains visible when art is unavailable. */ })
    }
  }

  private resize = () => {
    if (!this.root.visible) return
    const stage = this.host.bridge.stage
    this.center = this.host.bridge.point({kind:'center'}) ?? {
      x:this.host.foreground.screen.width/2, y:this.host.foreground.screen.height/2,
    }
    const width = this.width = Math.max(160,Math.min(620,stage.clientWidth * .74))
    const height = this.height = Math.max(54,Math.min(115,width * .215,stage.clientHeight * .26))
    const portraitEnd = width * .36, slope = height * .37
    this.plate.clear()
      .poly([slope,0, width,0, width-slope,height, 0,height]).fill({color:0x172923,alpha:.96})
      .poly([slope,0, portraitEnd,0, portraitEnd-slope,height, 0,height]).fill({color:this.color,alpha:.75})
      .moveTo(slope+3,2).lineTo(width-3,2).stroke({color:gold,width:1.6,alpha:.88})
      .moveTo(3,height-2).lineTo(width-slope-3,height-2).stroke({color:gold,width:1.4,alpha:.76})
      .moveTo(portraitEnd,1).lineTo(portraitEnd-slope,height-1).stroke({color:gold,width:2,alpha:.92})
    this.clip.clear().poly([slope,3,portraitEnd-2,3,portraitEnd-slope-2,height-3,3,height-3]).fill(0xffffff)
    this.wash.position.set(width*.57,height*.5)
    this.wash.setSize(width*.68,height*1.1)
    this.wash.tint = this.color
    this.wash.alpha = .39
    this.brush.position.set(width*.7,height*.84)
    this.brush.setSize(width*.45,height*.13)
    this.brush.tint = gold
    this.brush.alpha = .24
    this.seal.position.set(portraitEnd*.53,height*.54)
    this.seal.style.fontSize = height*.5
    this.title.position.set(portraitEnd+width*.023,height*.43)
    this.owner.position.set(portraitEnd+width*.027,height*.77)
    this.title.style.fontSize = Math.min(height*.49,(width*.52)/Math.max(1,this.title.text.length)-2)
    this.owner.style.fontSize = Math.min(height*.19,(width*.49)/Math.max(1,this.owner.text.length))
    if (this.portrait.visible) this.fitPortrait()
    this.pose()
  }
  private fitPortrait() {
    const texture = this.portrait.texture
    const scale = Math.max(this.width*.36/texture.width,this.height/texture.height)
    this.portrait.scale.set(scale)
    this.portrait.position.set(this.width*.18,this.height*.32)
  }
  private pose() {
    const progress = Math.min(1,this.elapsed / this.duration)
    const enter = Math.min(1,progress/.23), exit = Math.max(0,(progress-.73)/.27)
    const slide = this.width * (.26 * -((1-enter)**3) + .22 * exit**2)
    this.root.position.set(this.center.x-this.width/2+slide,this.center.y-this.height/2)
    this.root.alpha = Math.min(1,enter * 1.9) * (1-exit)
  }
  private tick = (ticker: Ticker) => {
    this.elapsed += ticker.deltaMS
    if (this.elapsed >= this.duration) this.clear()
    else this.pose()
  }
  clear() {
    this.revision++
    this.host.foreground.ticker.remove(this.tick)
    this.elapsed = 0
    this.root.visible = false
    this.portrait.visible = false
    this.portrait.texture = this.host.pixi.Texture.EMPTY
    this.seal.visible = true
  }
  destroy() {
    this.clear()
    this.stopResize()
    this.root.destroy({children:true,texture:false})
  }
}

