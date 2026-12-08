import type { HandheldAudio } from './handheld-audio'
import { notifyPreferenceChanged } from '../../lib/preference-changed'

export type Scene = 'lobby' | 'battle'
export type MusicState = 'waiting' | 'loading' | 'playing' | 'muted' | 'error'
export const score = {
  lobby: {
    title: '江亭候弈',
    name: '大厅',
    url: '/audio/courtyard.mp3',
    seconds: 80,
  },
  battle: {
    title: '列阵鸣弦',
    name: '对局',
    url: '/audio/formation.mp3',
    seconds: 60,
  },
} as const
const settingsKey = 'ink-score-settings-v1'
const defaults = { enabled: true, volume: 0.34, effectsEnabled: true, effectsVolume: .55, official: false, masterMuted: false }
export type Settings = typeof defaults
type Track = { scene: Scene; file: Blob; name: string }
type TrackNames = Partial<Record<Scene, string>>
type Hooks = {
  state: (state: MusicState) => void
  names: (names: TrackNames) => void
  notice: (text: string) => void
}

function readSettings(): Settings {
  try {
    const data = JSON.parse(localStorage.getItem(settingsKey) || 'null')
    return {
      enabled:
        typeof data?.enabled === 'boolean' ? data.enabled : defaults.enabled,
      volume:
        typeof data?.volume === 'number' && Number.isFinite(data.volume)
          ? Math.max(0, Math.min(1, data.volume))
          : defaults.volume,
      effectsEnabled: typeof data?.effectsEnabled === 'boolean' ? data.effectsEnabled : defaults.effectsEnabled,
      effectsVolume: typeof data?.effectsVolume === 'number' && Number.isFinite(data.effectsVolume)
        ? Math.max(0, Math.min(1, data.effectsVolume)) : defaults.effectsVolume,
      official: data?.official === true,
      masterMuted: data?.masterMuted === true,
    }
  } catch {
    return { ...defaults }
  }
}

let settingsSnapshot = defaults
const subscribers = new Set<() => void>()
export const currentSettings = () => settingsSnapshot
export const initialSettings = () => defaults

export function localPlaybackSettings() {
  const settings = currentSettings()
  return {
    ...settings,
    enabled: settings.enabled && !settings.official && !settings.masterMuted,
    effectsEnabled: settings.effectsEnabled && !settings.masterMuted,
  }
}

function publishSettings(next: Settings) {
  if (
    next.volume === settingsSnapshot.volume &&
    next.official === settingsSnapshot.official &&
    next.masterMuted === settingsSnapshot.masterMuted &&
    next.enabled === settingsSnapshot.enabled && next.effectsEnabled === settingsSnapshot.effectsEnabled && next.effectsVolume === settingsSnapshot.effectsVolume
  )
    return
  settingsSnapshot = next
  for (const notify of subscribers) notify()
}

function storageChanged(event: StorageEvent) {
  if (event.key === settingsKey || event.key === null)
    publishSettings(readSettings())
}

export function subscribeSettings(notify: () => void) {
  if (!subscribers.size) {
    publishSettings(readSettings())
    window.addEventListener('storage', storageChanged)
  }
  subscribers.add(notify)
  return () => {
    subscribers.delete(notify)
    if (!subscribers.size) window.removeEventListener('storage', storageChanged)
  }
}

export function saveSettings(next: Settings) {
  publishSettings(next)
  try {
    localStorage.setItem(settingsKey, JSON.stringify(next))
    notifyPreferenceChanged(settingsKey)
  } catch {}
}

export async function accessLibrary<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ink-local-score-v1', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('tracks', { keyPath: 'scene' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('曲库暂不可用'))
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('tracks', mode)
      const request = action(tx.objectStore('tracks'))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

type Voice = {
  source: AudioBufferSourceNode
  gain: GainNode
  started: number
  fadeIn: number
}

export class ScorePlayer {
  private scene: Scene
  private settings: Settings
  private context?: AudioContext
  private master?: GainNode
  private auditioning = false
  private active?: Voice
  private wanted?: string
  private version = 0
  private closed = false
  private pack?: HandheldAudio
  private files: Partial<Record<Scene, Track>> = {}
  private revision: Record<Scene, number> = { lobby: 0, battle: 0 }
  private buffers: Partial<Record<Scene, Promise<AudioBuffer>>> = {}
  private initialized: Promise<void>

  constructor(
    scene: Scene,
    settings: Settings,
    private hooks: Hooks,
  ) {
    this.scene = scene
    this.settings = settings
    this.initialized = this.restore()
    hooks.state(settings.enabled ? 'waiting' : 'muted')
  }

  private async restore() {
    try {
      const records = await accessLibrary('readonly', (store) => store.getAll())
      if (this.closed) return
      for (const track of records) {
        if (
          (track.scene === 'lobby' || track.scene === 'battle') &&
          track.file instanceof Blob
        )
          this.files[track.scene as Scene] = track
      }
      this.publishNames()
    } catch {
      /* Storage can be disabled while built-in music remains available. */
    }
  }

  setPackage(pack?: HandheldAudio) {
    this.pack = pack
    this.buffers = {}
    this.revision.lobby++
    this.revision.battle++
    this.publishNames()
    void this.play()
  }

  private publishNames() {
    if (!this.closed)
      this.hooks.names({
        lobby: this.pack?.title('lobby') ? '手杀 · '+this.pack.title('lobby') : this.files.lobby?.name,
        battle: this.pack?.title('battle') ? '手杀 · '+this.pack.title('battle') : this.files.battle?.name,
      })
  }

  audio() {
    if (this.context) return this.context
    const engine =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!engine) throw new Error('此浏览器无法播放背景音乐')
    const context = new engine()
    this.context = context
    this.master = context.createGain()
    this.master.gain.value = this.auditioning ? 0 : this.settings.volume
    this.master.connect(context.destination)
    return context
  }

  async unlock() {
    if (this.closed || !this.settings.enabled) return
    try {
      const context = this.audio()
      if (context.state !== 'running') await context.resume()
      if (!this.closed && context.state === 'running') await this.play()
    } catch {
      if (!this.closed && this.settings.enabled) this.hooks.state('error')
    }
  }

  setScene(scene: Scene) {
    if (this.scene === scene) return
    this.scene = scene
    void this.play()
  }

  setSettings(settings: Settings) {
    this.settings = settings
    if (this.context && this.master)
      this.master.gain.setTargetAtTime(
        settings.enabled && !this.auditioning ? settings.volume : 0,
        this.context.currentTime,
        0.045,
      )
    if (settings.enabled) {
      if (this.context?.state === 'running') void this.play()
      else this.hooks.state('waiting')
    } else {
      this.version++
      this.wanted = undefined
      this.fadeOut(0.18)
      this.hooks.state('muted')
    }
  }

  audition(open:boolean) {
    this.auditioning=open
    if(this.master && this.context)
      this.master.gain.setTargetAtTime(open || !this.settings.enabled ? 0 : this.settings.volume,this.context.currentTime,.045)
  }

  private fadeOut(duration: number) {
    const voice = this.active
    if (!voice || !this.context) return
    this.active = undefined
    const now = this.context.currentTime
    const param = voice.gain.gain
    param.cancelScheduledValues(now)
    param.setValueAtTime(
      Math.min(1, Math.max(0, (now - voice.started) / voice.fadeIn)),
      now,
    )
    param.linearRampToValueAtTime(0, now + duration)
    voice.source.stop(now + duration + 0.02)
  }

  private load(scene: Scene): Promise<AudioBuffer> {
    if (this.buffers[scene]) return this.buffers[scene]!
    const file = this.files[scene]?.file
    const bytes = this.pack?.title(scene) ? this.pack.read(scene) : file
      ? file.arrayBuffer()
      : fetch(score[scene].url).then((response) => {
          if (!response.ok) throw new Error('配乐加载失败')
          return response.arrayBuffer()
        })
    const context = this.audio()
    return (this.buffers[scene] = bytes.then((data) =>
      context.decodeAudioData(data),
    ))
  }

  private async play() {
    if (
      this.closed ||
      !this.settings.enabled ||
      this.context?.state !== 'running'
    )
      return
    const context = this.context
    const scene = this.scene
    await this.initialized
    if (this.closed || !this.settings.enabled || scene !== this.scene) return
    const key = scene + this.revision[scene]
    if (this.wanted === key) return
    this.wanted = key
    const version = ++this.version
    this.hooks.state('loading')
    try {
      const buffer = await this.load(scene)
      if (version !== this.version || this.closed) return
      const started = context.currentTime
      const fadeIn = this.active ? 1.15 : 0.48
      this.fadeOut(fadeIn)
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = buffer
      source.loop = true
      source.loopEnd = this.pack || this.files[scene]
        ? buffer.duration
        : Math.min(score[scene].seconds, buffer.duration)
      gain.gain.setValueAtTime(0, started)
      gain.gain.linearRampToValueAtTime(1, started + fadeIn)
      source.connect(gain)
      gain.connect(this.master!)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
      }
      source.start(started)
      this.active = { source, gain, started, fadeIn }
      this.hooks.state('playing')
    } catch {
      if (version !== this.version || this.closed) return
      this.wanted = undefined
      delete this.buffers[scene]
      if (this.pack) {
        this.fadeOut(0.25)
        this.hooks.state('error')
        this.hooks.notice('安装包中的曲目读取失败，请重新选择完整的 APK。')
      } else if (this.files[scene]) {
        this.hooks.notice(score[scene].name + '曲目无法播放，已恢复默认曲目。')
        await this.useDefault(scene)
      } else {
        this.fadeOut(0.25)
        this.hooks.state('error')
      }
    }
  }

  async useFile(scene: Scene, file: File) {
    await this.initialized
    let buffer: AudioBuffer
    try {
      const context = this.audio()
      buffer = await context.decodeAudioData(await file.arrayBuffer())
      if (!buffer.length) throw new Error()
    } catch {
      await this.useDefault(scene)
      throw new Error('浏览器无法读取这首曲目，已恢复默认曲目。')
    }
    if (this.closed) return
    const track = { scene, file, name: file.name }
    this.files[scene] = track
    this.revision[scene]++
    this.buffers[scene] = Promise.resolve(buffer)
    this.publishNames()
    if (scene === this.scene) void this.play()
    try {
      await accessLibrary('readwrite', (store) => store.put(track))
    } catch {
      throw new Error('本次可播放。浏览器未能保存曲目，刷新后请重新选择。')
    }
  }

  async useDefault(scene: Scene) {
    await this.initialized
    if (this.closed) return
    delete this.files[scene]
    delete this.buffers[scene]
    this.revision[scene]++
    this.publishNames()
    if (scene === this.scene) void this.play()
    try {
      await accessLibrary('readwrite', (store) => store.delete(scene))
    } catch {
      this.hooks.notice('已在本次播放中恢复默认。浏览器未能保存变更。')
    }
  }

  close() {
    this.closed = true
    this.version++
    this.fadeOut(0.05)
    if (this.context) void this.context.close().catch(() => {})
    this.buffers = {}
  }
}
