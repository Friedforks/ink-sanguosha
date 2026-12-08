'use client'

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Music2, Volume2, VolumeX } from 'lucide-react'
import { cardMeta, heroes } from '../../game/catalog'
import { subscribeTableSound } from './table-sound'
import { BattleSounds, SoundHistory, effects, eventCue, type Effect } from './battle-audio'
import { handheldDownload, handheldVersion, type HandheldAudio } from './handheld-audio'
import { useHandheldSource } from './use-handheld-source'
import { officialAlbum, OfficialScore, officialTracks, trackPlayerUrl } from './official-score'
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
  const [tab,setTab] = useState<'music'|'effects'|'official'>('music')
  const [embed,setEmbed] = useState<'classic'|'concert'|null>(null)
  const [classic,setClassic] = useState<string>(officialTracks.battle.id)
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
  const attachPackage=useCallback((pack?:HandheldAudio)=>{
    player.current?.setPackage(pack)
    sounds.current?.setPackage(pack)
    if(pack) {
      setEmbed(null)
      saveSettings({...currentSettings(),official:false})
    }
  },[])
  const handheld=useHandheldSource(attachPackage,setNotice)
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
  useEffect(()=>{
    player.current?.audition(open && tab==='official' && !!embed)
  },[open,tab,embed])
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
  function useOfficial(official: boolean) {
    if(handheld.pack||handheld.remembered||handheld.loading) handheld.disconnect()
    setEmbed(null)
    setTab('music')
    setNotice('')
    change({ ...settings, official, enabled: true })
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
      else await player.current.useDefault(which)
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : '更换曲目失败，请再次选择。',
      )
    } finally {
      setBusy(null)
    }
  }

  const external = settings.official && settings.enabled && !settings.masterMuted
  const audition = open && tab === 'official' && !!embed && !settings.masterMuted
  const track = settings.official ? officialTracks[scene].title : names[scene] || score[scene].title
  const stateText = settings.masterMuted ? '已静音' : external ? '网易云音乐' : {
    waiting: '等待播放',
    loading: '载入中',
    playing: '播放中',
    muted: '已关闭',
    error: '载入失败',
  }[status]
  const VolumeIcon = !settings.enabled || settings.masterMuted || (!settings.official && !settings.volume) ? VolumeX : Volume2
  return (
    <div
      className="ink-music"
      ref={wrapper}
      data-audio-state={settings.masterMuted ? 'muted' : external ? 'external' : status}
      data-score-source={settings.official ? 'official' : handheld.pack ? 'handheld' : 'local'}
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
      {(open || external) && (
        <section id={panel} className="ink-music-panel" aria-label="背景音乐" hidden={!open}>
          <div className="sound-tabs" role="group" aria-label="声音类别">
            {(['music','effects','official'] as const).map((id,i)=><button type="button" key={id} aria-pressed={tab===id}
              onClick={()=>{setTab(id);setNotice('');setEmbed(null)}}>{['背景音乐','动作音效','手杀原声'][i]}</button>)}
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
          <div className="score-source" role="group" aria-label="选择配乐来源">
            <button type="button" aria-pressed={!settings.official && !handheld.pack} onClick={()=>useOfficial(false)}>本地配乐</button>
            <button type="button" aria-pressed={settings.official} onClick={()=>useOfficial(true)}>游卡原声</button>
            <button type="button" aria-pressed={!!handheld.pack} onClick={()=>setTab('official')}>手杀安装包</button>
          </div>
          </>}
          {settings.official && <div className="scene-score" hidden={tab !== 'music'}>
            {external && !audition && <OfficialScore scene={scene} />}
            <p>大厅《{officialTracks.lobby.title}》 · 对局《{officialTracks.battle.title}》</p>
            <small>两首均出自游卡发行的原声专辑，场景由本作搭配。若未自动播放，请点播放器封面。响度可用设备音量键调节。</small>
          </div>}
          {tab==='music' && !settings.official && <>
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
          {handheld.pack ? <p className="handheld-note">手杀原版 · {handheld.pack.size} 个声音映射。可在「手杀原声」更换安装包。</p> : <div className="ink-music-files">
            {scenes.map((which) => (
              <div className="ink-music-file" key={which}>
                <div>
                  <small>{score[which].name}曲目</small>
                  <span title={names[which] || score[which].title}>
                    {names[which] || score[which].title}
                  </span>
                </div>
                {!!names[which] && (
                  <button
                    type="button"
                    disabled={!!busy}
                    aria-label={'恢复默认' + score[which].name + '曲目'}
                    onClick={() => void changeTrack(which)}
                  >
                    恢复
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
          </div>}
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
            <div className="ink-music-file"><div><small>当前音效</small><span>{handheld.pack?.title('fx:'+key) ? '手杀 · '+handheld.pack.title('fx:'+key) : recordings[key]||'项目原创音效'}</span></div>
              {recordings[key] && <button type="button" disabled={fxBusy} onClick={()=>void replaceSound()}>恢复</button>}
              <button type="button" disabled={!settings.effectsEnabled || settings.masterMuted} onClick={async()=>{await sounds.current?.unlock(); const sampleKey=key.split(':').at(-1)!;
                const cue=key.startsWith('skill:')?{kind:'skill' as const,override:key}:key.startsWith('card:')?eventCue({seq:0,type:'card',label:sampleKey}):{kind:key as Effect};
                if(cue)void sounds.current?.play([cue])}}>试听</button>
              <label className="ink-music-pick">选文件<input type="file" accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac" disabled={fxBusy} aria-label="选择本地动作音效" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void replaceSound(f)}}/></label>
            </div>
          </>}
          {tab==='official' && <div className="sound-official">
            <strong>手杀客户端原声</strong>
            <small>选择本机 Android 安装包，直接播放原版大厅、牌局、牌声和武将配音。文件只在此设备读取。</small>
            <div className="handheld-actions"><button type="button" disabled={handheld.loading} onClick={()=>void handheld.choose(handheld.remembered&&!handheld.pack)}>{handheld.loading?'正在读取目录':handheld.pack?'更换手杀安装包':handheld.remembered?'重新连接手杀安装包':'选择手杀安装包'}</button>
            {handheld.pack && <button type="button" onClick={()=>{handheld.disconnect();setNotice('已切回本地曲库。')}}>断开</button>}</div>
            <input ref={handheld.input} hidden type="file" accept=".apk" aria-label="读取本机手杀安装包" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void handheld.fileSelected(f)}} />
            {handheld.pack && <small role="status">已连接 · {handheld.pack.size} 个声音映射</small>}
            <a href={handheldDownload} target="_blank" rel="noreferrer">下载官方 Android 安装包 · {handheldVersion} ↗</a>
            <strong>《三国杀 原声音乐集》</strong><small>游卡桌游发行 · 经典曲集</small>
            <button type="button" onClick={()=>useOfficial(true)}>用作大厅和对局配乐</button>
            <label className="sound-select">试听曲目<select value={classic} onChange={e=>setClassic(e.target.value)}>
              {Object.values(officialTracks).map(t=><option key={t.id} value={t.id}>{t.title} · {t.artist}</option>)}</select></label>
            {audition && embed==='classic' ? <iframe className="classic-score-embed" title="网易云音乐官方原声播放器"
              src={trackPlayerUrl(classic, false)} allow="encrypted-media" />
              : <button type="button" disabled={settings.masterMuted} onClick={()=>setEmbed('classic')}>打开经典原声播放器</button>}
            <a href={officialAlbum} target="_blank" rel="noreferrer">网易云音乐 · 完整曲集 ↗</a>
            <small>另收录《长安》《长坂坡》《华容道》等。与手游大厅、牌局两首原文件的对应关系待核实。</small>
            <strong>《三国杀游戏背景歌曲》</strong><small>手游 2024 年度音乐会版 · 陈禹编曲 · 网易云音乐发行</small>
            {audition && embed==='concert' ? <iframe title="三国杀移动版音乐会官方发行播放器" src="https://www.youtube-nocookie.com/embed/HhHaQhfaAe0"
              allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>
              : <button type="button" disabled={settings.masterMuted} onClick={()=>setEmbed('concert')}>打开音乐会播放器</button>}
            <a href="https://music.163.com/song?id=2653867340" target="_blank" rel="noreferrer">网易云音乐 · 音乐会单曲 ↗</a>
            <a href="https://www.youtube.com/watch?v=HhHaQhfaAe0" target="_blank" rel="noreferrer">在发行平台收听 ↗</a>
            <a href="https://www.sanguosha.cn/pc/" target="_blank" rel="noreferrer">手游官网 · 宣传片与武将台词试听 ↗</a>
            <p>单独的本地曲目和动作录音也可在对应标签页更换。</p>
          </div>}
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
          <div className="ink-music-footer">
            <button type="button" className="master-mute" aria-label="全部声音静音" aria-pressed={settings.masterMuted}
              onClick={()=>change({...settings,masterMuted:!settings.masterMuted})}>{settings.masterMuted ? <VolumeX size={14}/> : <Volume2 size={14}/>}
              {settings.masterMuted ? '恢复全部声音' : '全部静音'}</button>
            <a href="/audio/credits.txt" target="_blank" rel="noreferrer">
              配乐署名
            </a>
          </div>
        </section>
      )}
    </div>
  )
}
