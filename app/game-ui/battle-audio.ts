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

// Short interface tones for installations without a sound library.
export function renderEffect(context: Pick<AudioContext, 'createBuffer'>, kind: Effect) {
  const frequency: Record<Effect, number> = {
    card: 440, draw: 490, slash: 390, dodge: 680, counter: 740, duel: 330,
    arrows: 560, charge: 240, fire: 355, thunder: 185, hit: 210, heal: 780,
    skill: 620, equip: 500, judge: 530, dying: 260, death: 165, finish: 690,
  }
  const rate = 24000
  const duration = 0.24
  const buffer = context.createBuffer(1, Math.round(rate * duration), rate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const envelope = Math.min(1, t / 0.012) * (1 - t / duration) ** 2
    samples[i] = 0.45 * envelope * Math.sin(2 * Math.PI * frequency[kind] * t)
  }
  return buffer
}

export class BattleSounds {
  private ctx?: AudioContext
  private gain?: GainNode
  private synth = new Map<Effect, AudioBuffer>()
  private pack?: HandheldAudio
  private packageClips = new Map<string, Promise<AudioBuffer>>()
  private files = new Map<string, Recording>()
  private decoded = new Map<string, Promise<AudioBuffer>>()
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
    let buffer = this.synth.get(cue.kind)
    if (!buffer) {
      buffer = renderEffect(ctx, cue.kind)
      this.synth.set(cue.kind, buffer)
    }
    return {buffer,offset:0}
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
      source.start(this.nextTime,clip.offset,clip.buffer.duration);this.nextTime+=.14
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
