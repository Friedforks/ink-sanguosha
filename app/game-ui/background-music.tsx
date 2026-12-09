'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Music2, Volume2, VolumeX } from 'lucide-react'
import { cardMeta, heroes } from '../../game/catalog'
import { subscribeTableSound } from './table-sound'
import { BattleSounds, SoundHistory, effects, eventCue, type Effect } from './battle-audio'
import {
  currentSettings,
  initialSettings,
  localPlaybackSettings,
  saveSettings,
  score,
  ScorePlayer,
  subscribeSettings,
  type MusicState,
  type Scene,
} from './score-player'
import './background-music.css'

const scenes: Scene[] = ['lobby', 'battle']

export default function BackgroundMusic({ scene, roomCode, winner }: { scene: Scene; roomCode?:string; winner?:string|null }) {
  const [open, setOpen] = useState(false)
  const [tab,setTab] = useState<'music'|'effects'>('music')
  const [key,setKey] = useState('slash')
  const [recordings,setRecordings] = useState<Record<string,string>>({})
  const [fxBusy,setFxBusy] = useState(false)
  const sounds = useRef<BattleSounds | null>(null)
  const history = useRef(new SoundHistory())
  const lastRoom = useRef<string | undefined>(undefined)
  const settings = useSyncExternalStore(
    subscribeSettings,
    currentSettings,
    initialSettings,
  )
  const [status, setStatus] = useState<MusicState>('waiting')
  const [names, setNames] = useState<Partial<Record<Scene, string>>>({})
  const [busy, setBusy] = useState<Scene | null>(null)
  const [notice, setNotice] = useState('')
  const panel = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const player = useRef<ScorePlayer | null>(null)
  const initialScene = useRef(scene)
  useEffect(() => {
    const audio = new ScorePlayer(initialScene.current, localPlaybackSettings(), {
      state: setStatus,
      names: setNames,
      notice: setNotice,
    })
    player.current = audio
    const fx = new BattleSounds(()=>audio.audio(),localPlaybackSettings,setRecordings,setNotice)
    sounds.current=fx
    const unlock = () => {
      void audio.unlock()
      void fx.unlock()
    }
    const unsubscribe = subscribeSettings(() => {audio.setSettings(localPlaybackSettings());fx.updateSettings()})
    window.addEventListener('pointerup', unlock, { passive: true })
    window.addEventListener('keydown', unlock)
    window.addEventListener('click', unlock)
    return () => {
      window.removeEventListener('pointerup', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('click', unlock)
      unsubscribe()
      fx.close(); sounds.current=null
      player.current = null
      audio.close()
    }
  }, [])
  useEffect(()=>{
    const fx=sounds.current
    if(lastRoom.current!==roomCode){fx?.stop();lastRoom.current=roomCode}
    const cues=history.current.advance(roomCode||null,[],winner||null)
    if(!document.hidden)void fx?.play(cues)
    return subscribeTableSound(frame=>{
      if(!frame){fx?.stop();return}
      if(roomCode&&!document.hidden)void fx?.play(history.current.advance(roomCode,[frame],winner||null),true)
    })
  },[roomCode,winner])
  useEffect(() => {
    player.current?.setScene(scene)
  }, [scene])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  function change(next: typeof settings) {
    saveSettings(next)
    if (next.enabled) void player.current?.unlock()
  }
  async function replaceSound(file?:File) {
    setFxBusy(true);setNotice('')
    try{await sounds.current?.replace(key,file)}catch(e){setNotice(e instanceof Error?e.message:'保存音效失败')}
    finally{setFxBusy(false)}
  }

  async function changeTrack(which: Scene, file?: File) {
    if (!player.current || busy) return
    setBusy(which)
    setNotice('')
    try {
      if (file) await player.current.useFile(which, file)
      else await player.current.removeTrack(which)
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : '更换曲目失败，请再次选择。',
      )
    } finally {
      setBusy(null)
    }
  }

  const track = names[scene] || '可选择本地曲目'
  const stateText = settings.masterMuted ? '已静音' : {
    empty: '未选曲目',
    waiting: '等待播放',
    loading: '载入中',
    playing: '播放中',
    muted: '已关闭',
    error: '载入失败',
  }[status]
  const VolumeIcon = !settings.enabled || settings.masterMuted || !settings.volume ? VolumeX : Volume2
  return (
    <div
      className="ink-music"
      ref={wrapper}
      data-audio-state={settings.masterMuted ? 'muted' : status}
      data-score-source="local"
      data-scene={scene}
    >
      <button
        ref={trigger}
        type="button"
        className="ink-music-trigger"
        aria-label="背景音乐设置"
        aria-controls={panel}
        aria-expanded={open}
        title="背景音乐设置"
        onClick={() => setOpen(!open)}
      >
        {settings.enabled && !settings.masterMuted ? <Music2 size={15} /> : <VolumeX size={15} />}
        <span>声音</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <section id={panel} className="ink-music-panel" aria-label="背景音乐">
          <div className="sound-tabs" role="group" aria-label="声音类别">
            {(['music','effects'] as const).map((id,i)=><button type="button" key={id} aria-pressed={tab===id}
              onClick={()=>{setTab(id);setNotice('')}}>{['背景音乐','动作音效'][i]}</button>)}
          </div>
          {tab==='music' && <>
          <div className="ink-music-heading">
            <div className="ink-music-current">
              <small>
                {score[scene].name} · {stateText}
              </small>
              <strong title={track}>
                {track}
              </strong>
            </div>
            <button
              type="button"
              className="ink-music-switch"
              aria-label="播放背景音乐"
              aria-pressed={settings.enabled}
              onClick={() =>
                change({ ...settings, enabled: !settings.enabled })
              }
            >
              <VolumeIcon size={16} />
              {settings.enabled ? '开启' : '关闭'}
            </button>
          </div>
          <label className="ink-music-volume">
            音量
            <input
              type="range"
              aria-label="背景音乐音量"
              min="0"
              max="100"
              value={Math.round(settings.volume * 100)}
              onChange={(event) =>
                change({
                  ...settings,
                  volume: Number(event.target.value) / 100,
                })
              }
            />
            <output>{Math.round(settings.volume * 100)}%</output>
          </label>
          <div className="ink-music-files">
            {scenes.map((which) => (
              <div className="ink-music-file" key={which}>
                <div>
                  <small>{score[which].name}曲目</small>
                  <span title={names[which] || '未选曲目'}>
                    {names[which] || '未选曲目'}
                  </span>
                </div>
                {!!names[which] && (
                  <button
                    type="button"
                    disabled={!!busy}
                    aria-label={'移除本地' + score[which].name + '曲目'}
                    onClick={() => void changeTrack(which)}
                  >
                    移除
                  </button>
                )}
                <label className="ink-music-pick">
                  <span>{busy === which ? '读取中' : '选文件'}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.ogg,.opus,.m4a,.wav,.flac"
                    disabled={!!busy}
                    aria-label={'选择本地' + score[which].name + '曲目'}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) void changeTrack(which, file)
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
          <p className="ink-music-files-note">本地曲库内置原创大厅曲《江亭候弈》与对局曲《列阵鸣弦》，也可在此导入自己的录音。</p>
          </>}
          {tab==='effects' && <>
            <div className="ink-music-heading"><strong>牌桌动作音效</strong><button className="ink-music-switch" type="button"
              aria-label="播放动作音效" aria-pressed={settings.effectsEnabled} onClick={()=>change({...settings,effectsEnabled:!settings.effectsEnabled})}>
              {settings.effectsEnabled?'开启':'关闭'}</button></div>
            <label className="ink-music-volume">音量<input type="range" min="0" max="100" aria-label="动作音效音量" value={Math.round(settings.effectsVolume*100)}
              onChange={e=>change({...settings,effectsVolume:Number(e.target.value)/100})}/><output>{Math.round(settings.effectsVolume*100)}%</output></label>
            <label className="sound-select">选择动作或牌名、技能<select value={key} onChange={e=>{setKey(e.target.value);setNotice('')}}>
              <optgroup label="动作">{Object.entries(effects).map(([id,name])=><option key={id} value={id}>{name}</option>)}</optgroup>
              <optgroup label="游戏牌">{Object.keys(cardMeta).map(name=><option key={name} value={'card:'+name}>{name}</option>)}</optgroup>
              <optgroup label="武将技能">{[...new Set(heroes.flatMap(h=>h.skills.map(s=>s.name)))].map(name=><option key={name} value={'skill:'+name}>{name}</option>)}</optgroup>
            </select></label>
            <div className="ink-music-file"><div><small>当前音效</small><span>{recordings[key]||'简短提示音'}</span></div>
              {recordings[key] && <button type="button" disabled={fxBusy} onClick={()=>void replaceSound()}>恢复</button>}
              <button type="button" disabled={!settings.effectsEnabled || settings.masterMuted} onClick={async()=>{await sounds.current?.unlock(); const sampleKey=key.split(':').at(-1)!;
                const cue=key.startsWith('skill:')?{kind:'skill' as const,override:key}:key.startsWith('card:')?eventCue({seq:0,type:'card',label:sampleKey}):{kind:key as Effect};
                if(cue)void sounds.current?.play([cue])}}>试听</button>
              <label className="ink-music-pick">选文件<input type="file" accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac" disabled={fxBusy} aria-label="选择本地动作音效" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void replaceSound(f)}}/></label>
            </div>
          </>}
          {notice && (
            <p className="ink-music-notice" role="status">
              {notice}
            </p>
          )}
          {status === 'error' && (
            <button
              type="button"
              className="ink-music-retry"
              onClick={() => void player.current?.unlock()}
            >
              重新播放
            </button>
          )}
        </section>
      )}
    </div>
  )
}
