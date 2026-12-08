import type { HandheldAudio } from './handheld-audio'
import type { PublicEvent } from '../../game/types'
import { accessLibrary, type Settings } from './score-player'

export const effects = {
  card:'出牌', draw:'摸牌', slash:'挥刀', dodge:'闪避', counter:'无懈', duel:'决斗', arrows:'箭雨', charge:'冲阵',
  fire:'火焰', thunder:'落雷', hit:'受击', heal:'回复', skill:'发动技能', equip:'装备', judge:'判定',
  dying:'濒死', death:'阵亡', finish:'终局',
} as const
export type Effect = keyof typeof effects
export type Cue = { kind: Effect; override?: string }
type Recording = { scene: string; file: Blob; name: string }
const cardCues: Record<string,Effect> = { 杀:'slash', 闪:'dodge', 无懈可击:'counter', 决斗:'duel', 万箭齐发:'arrows', 南蛮入侵:'charge', 火攻:'fire', 火杀:'fire', 雷杀:'thunder' }

export function eventCue(event: PublicEvent): Cue | undefined {
  if (event.type === 'card' && (!event.stage || ['start','response','counter'].includes(event.stage)))
    return {kind:cardCues[event.label] || 'card', override:'card:' + event.label}
  if (event.type === 'equip') {
    // Installation reports the owner as both source and target. An equipment
    // ability reports the affected opponent, or only the owner for armor.
    return event.from !== undefined && event.from === event.to
      ? {kind:'equip'} : {kind:'equip',override:'equip:'+event.label}
  }
  if (event.type === 'skill') {
    if (event.label === '八卦阵' || event.label === '丈八蛇矛') return {kind:'equip',override:'equip:'+event.label}
    return {kind:'skill',override:'skill:'+event.label}
  }
  if (event.type === 'damage') return {kind:event.label === '闪电' ? 'thunder' : 'hit'}
  if (event.type === 'status') return event.label === '失去体力' ? {kind:'hit'} : undefined
  if (event.type in effects) return {kind:event.type as Effect}
}

export class SoundHistory {
  private room: string | null = null
  private seq = 0
  private winner: string | null = null
  advance(room: string | null, events: PublicEvent[], winner: string | null): Cue[] {
    const latest = events.at(-1)?.seq ?? (room === this.room ? this.seq : 0)
    if (room !== this.room || !room || latest < this.seq) {
      this.room = room; this.seq = latest; this.winner = winner
      return []
    }
    const newly = events.filter(e => e.seq > this.seq).map(eventCue).filter((cue):cue is Cue => !!cue)
    if (winner && !this.winner) newly.push({kind:'finish'})
    this.winner = winner; this.seq = latest
    return newly
  }
}

// Deterministic modal synthesis and filtered noise. Every transient and resonator is generated here.
export function renderEffect(context: Pick<AudioContext,'createBuffer'>, kind: Effect) {
  const rate = 32000
  const signal = context.createBuffer(1, Math.round(rate * 1.5), rate)
  const data = signal.getChannelData(0)
  let rng = 71 + Object.keys(effects).indexOf(kind), previous = 0, low = 0
  const noise = () => {
    rng = (Math.imul(rng,1664525) + 1013904223) >>> 0
    const n = rng / 2147483648 - 1
    low += .14 * (n - low)
    const high = n - previous; previous = n
    return {low,high}
  }
  function ring(t: number, freq: number, decay: number, brightness = .26) {
    if(t < 0) return 0
    const phase = 2*Math.PI*freq*t
    return (1-Math.exp(-t*450))*(Math.sin(phase)*Math.exp(-decay*t)+brightness*Math.sin(phase*2.47)*Math.exp(-decay*t*1.8))
  }
  const plumes = (t:number, at:number, width:number) => Math.exp(-(((t-at)/width)**2))
  for (let i=0;i<data.length;i++) {
    const t=i/rate, n=noise(), drum=(at:number, f:number) => ring(t-at,f,8)+.34*ring(t-at,f*1.54,13)
    const shiver = (at:number, width:number) => plumes(t,at,width) * (.15*n.high + 1.3*n.low)
    let x=0
    switch(kind) {
      case 'card': x=shiver(.038,.021)+.76*shiver(.09,.019)+.42*ring(t-.10,228,34); break
      case 'draw': x=.6*shiver(.046,.023)+.58*shiver(.115,.025)+.36*shiver(.177,.022); break
      case 'slash': x=1.6*shiver(.10,.045)+.33*ring(t-.14,960,15)+.24*ring(t-.14,1637,12); break
      case 'dodge': x=1.65*shiver(.093,.049)+.52*shiver(.188,.06)+.13*ring(t-.07,1580,24); break
      case 'counter': x=.52*ring(t,1060,5)+.38*ring(t-.10,1573,5)+.16*ring(t-.17,2310,7); break
      case 'duel': x=shiver(.07,.035)+.51*ring(t-.10,728,10)+.55*ring(t-.28,984,8)+.31*ring(t-.28,1423,9); break
      case 'arrows': x=[.03,.12,.20,.34,.42].reduce((s,p)=>s+shiver(p,.022)+.17*ring(t-p-.09,381,32),0); break
      case 'charge': x=.63*drum(0,73)+.43*drum(.16,119)+.58*drum(.32,83)+.36*shiver(.30,.09); break
      case 'fire': x=1.4*shiver(.16,.13)+.8*shiver(.32,.09)+.39*drum(.12,68); break
      case 'thunder': x=.95*drum(.03,59)+.46*drum(.15,72)+1.45*shiver(.051,.042)+.7*shiver(.24,.14); break
      case 'hit': x=.78*drum(.018,103)+.39*ring(t-.018,224,19)+1.2*shiver(.034,.022); break
      case 'heal': x=.40*ring(t,523,5)+.40*ring(t-.14,659,4)+.38*ring(t-.27,784,4.4); break
      case 'skill': x=.49*ring(t,352,5)+.44*ring(t-.08,528,5)+.35*ring(t-.21,704,4)+.43*shiver(.11,.06); break
      case 'equip': x=.56*ring(t,583,14)+.38*ring(t-.085,945,10)+.38*drum(.10,164); break
      case 'judge': x=.51*ring(t,683,5)+.41*ring(t-.17,512,5)+.3*shiver(.16,.04); break
      case 'dying': x=.60*drum(0,65)+.45*drum(.22,58)+.2*ring(t,164,2.9); break
      case 'death': x=.60*drum(.025,60)+.30*ring(t-.08,223,2.8)+.27*ring(t-.34,148,3); break
      case 'finish': x=.49*drum(0,78)+.42*ring(t,294,3.1)+.33*ring(t-.18,440,3)+.48*ring(t-.39,587,3.3); break
    }
    data[i]=Math.tanh(x)*.83*Math.min(1,t/.004,(1.5-t)/.025)
  }
  return signal
}

export class BattleSounds {
  private ctx?: AudioContext
  private gain?: GainNode
  private synth = new Map<Effect, AudioBuffer>()
  private pack?: HandheldAudio
  private packageClips = new Map<string, Promise<AudioBuffer>>()
  private files = new Map<string, Recording>()
  private decoded = new Map<string, Promise<AudioBuffer>>()
  private bank?: Promise<AudioBuffer>
  private sources = new Set<AudioBufferSourceNode>()
  private generation = 0
  private alive = true
  private nextTime = 0
  private beat = 0
  private ready: Promise<void>

  constructor(private audio: () => AudioContext, private settings: () => Settings,
    private names: (files: Record<string,string>)=>void, private notice: (text:string)=>void) {
    this.ready = this.restore()
  }
  private async restore() {
    try {
      const rows: Recording[]=await accessLibrary('readonly', s=>s.getAll(IDBKeyRange.bound('fx:', 'fx:\uffff')))
      for (const row of rows) if(row.file instanceof Blob) this.files.set(row.scene.slice(3),row)
      this.publish()
    } catch { /* Built-in sounds work with storage disabled. */ }
  }
  private publish() { if(this.alive)this.names(Object.fromEntries([...this.files].map(([key,row])=>[key,row.name]))) }
  async unlock() {
    if(!this.alive || !this.settings().effectsEnabled) return
    try { this.ctx=this.audio(); if(this.ctx.state !== 'running') await this.ctx.resume() } catch {}
  }
  updateSettings() {
    if(!this.settings().effectsEnabled) this.stop()
    if(this.ctx && this.gain) this.gain.gain.setTargetAtTime(this.settings().effectsVolume,this.ctx.currentTime,.025)
  }
  stop() {
    this.generation++; this.nextTime=0
    for(const source of this.sources) { try { source.stop() } catch {} }
    this.sources.clear()
  }
  setPackage(pack?: HandheldAudio) {
    this.stop()
    this.pack = pack
    this.packageClips.clear()
  }
  private async buffer(cue:Cue,ctx:AudioContext) {
    const pack = this.pack
    if (pack) {
      const slot = cue.override && pack.title('fx:'+cue.override) ? 'fx:'+cue.override : 'fx:'+cue.kind
      if (pack.title(slot)) {
        try {
          let decoded = this.packageClips.get(slot)
          if (!decoded) {
            decoded = pack.read(slot).then(data=>ctx.decodeAudioData(data))
            if(this.packageClips.size>=24) this.packageClips.delete(this.packageClips.keys().next().value!)
            this.packageClips.set(slot,decoded)
          }
          return {buffer:await decoded,offset:0}
        } catch {
          this.packageClips.delete(slot)
          this.notice('手杀音效无法读取，已使用备用音效。')
        }
      }
    }
    const key=cue.override && this.files.has(cue.override) ? cue.override : cue.kind
    const file=this.files.get(key)
    if(file) {
      try {
        let buffer=this.decoded.get(key)
        if(!buffer) {
          buffer=file.file.arrayBuffer().then(bytes=>ctx.decodeAudioData(bytes))
          this.decoded.set(key,buffer)
        }
        return {buffer:await buffer,offset:0}
      } catch {
        this.files.delete(key);this.decoded.delete(key);this.publish()
        void accessLibrary('readwrite',s=>s.delete('fx:'+key)).catch(()=>{})
        if(this.alive) this.notice('这段本地音效无法播放，已恢复默认。')
      }
    }
    try {
      this.bank??=fetch('/audio/actions.mp3').then(r=>{if(!r.ok)throw new Error();return r.arrayBuffer()}).then(b=>ctx.decodeAudioData(b))
      return {buffer:await this.bank,offset:1.5*Object.keys(effects).indexOf(cue.kind),length:1.5}
    } catch {
      let buffer=this.synth.get(cue.kind)
      if(!buffer){buffer=renderEffect(ctx,cue.kind);this.synth.set(cue.kind,buffer)}
      return {buffer,offset:0}
    }
  }
  async play(cues:Cue[], asBeat=false) {
    const ctx=this.ctx, generation=this.generation
    if(!cues.length || !this.alive || !this.settings().effectsEnabled || !ctx || ctx.state!=='running')return
    const beat=asBeat?++this.beat:undefined
    const started=performance.now()
    await this.ready
    const buffers=await Promise.all(cues.slice(-10).map(c=>this.buffer(c,ctx)))
    if(this.generation!==generation || !this.alive || !this.settings().effectsEnabled)return
    if(beat!==undefined && (beat!==this.beat || performance.now()-started>350))return
    if(!this.gain){this.gain=ctx.createGain();this.gain.gain.value=this.settings().effectsVolume;this.gain.connect(ctx.destination)}
    this.nextTime=Math.max(this.nextTime,ctx.currentTime)
    for(const clip of buffers) {
      const source=ctx.createBufferSource(); source.buffer=clip.buffer;source.connect(this.gain)
      this.sources.add(source);source.onended=()=>{source.disconnect();this.sources.delete(source)}
      source.start(this.nextTime,clip.offset,clip.length??clip.buffer.duration);this.nextTime+=.14
    }
  }
  async replace(key:string,file?:File) {
    await this.ready
    if(file) {
      let buffer:AudioBuffer
      try {buffer=await this.audio().decodeAudioData(await file.arrayBuffer())}
      catch {throw new Error('无法读取此音效，请选择浏览器支持的音频文件。')}
      const entry={scene:'fx:'+key,file,name:file.name}
      this.files.set(key,entry);this.decoded.set(key,Promise.resolve(buffer));this.publish()
      try {await accessLibrary('readwrite',s=>s.put(entry))}
      catch {throw new Error('本次可用。浏览器未能保存这段音效。')}
    } else {
      this.files.delete(key);this.decoded.delete(key);this.publish()
      await accessLibrary('readwrite',s=>s.delete('fx:'+key))
    }
  }
  close(){this.alive=false;this.stop();this.gain?.disconnect();this.synth.clear();this.decoded.clear()}
}
