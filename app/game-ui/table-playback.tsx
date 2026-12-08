import { useCallback, useEffect, useRef, useState } from 'react'
import { notifyPreferenceChanged } from '../../lib/preference-changed'
import type { PublicResolution } from '../../game/types'
import { snapshotHistory } from './target-history'
import { beatDuration, boundPlayback, playbackItems, seatStatusChanges, tableFrames, type PlaybackItem, type PlaybackSpeed, type TableFrame } from './table-motion'
import { tableSound } from './table-sound'
import { MotionPreferenceControl } from './motion-preference'
import type { Game } from './types'
import './table-playback.css'

export function useTablePlayback(game: Game, viewKey: string, spectator: boolean) {
  const [frame,setFrame] = useState<TableFrame | null>(null)
  const [revealSeq,setReveal] = useState(game.reveals?.at(-1)?.seq ?? 0)
  const [jump,setJump] = useState(0)
  const [behind,setBehind] = useState(false)
  const [changes,setChanges] = useState<Record<number,string>>({})
  const [speed,setSpeed] = useState<PlaybackSpeed>(spectator ? 'full' : 'quick')
  const key = 'ink-playback-' + (spectator ? 'spectator' : 'player')
  useEffect(()=>{
    const read=()=>{let preference:string|null=null;try { preference = localStorage.getItem(key) } catch { /* Session-only preference. */ }
      setSpeed(preference === 'full' || preference === 'quick' ? preference : spectator ? 'full' : 'quick')}
    const changed=(event:StorageEvent)=>{if(event.key===key||event.key===null)read()}
    read();window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed)
  },[key,spectator])
  function changeSpeed(next: PlaybackSpeed) {
    setSpeed(next)
    try { localStorage.setItem(key,next);notifyPreferenceChanged(key) } catch { /* Storage is optional. */ }
  }
  const feed = useRef({
    seq: 0, reveal: 0, view: '',
    lastArrival: 0, skip: true, speed, drawYieldAt: 0,
    players: game.players, changeTimer: null as ReturnType<typeof setTimeout> | null,
    history: new Map<number,PublicResolution>(), waiting: [] as PlaybackItem[],
    timer: null as ReturnType<typeof setTimeout> | null,
  })
  const catchUp = useCallback(()=>{
    const f=feed.current
    if(f.timer!==null)clearTimeout(f.timer)
    f.timer=null
    f.drawYieldAt=0
    if(f.changeTimer!==null)clearTimeout(f.changeTimer)
    f.changeTimer=null
    setChanges({})
    f.waiting.length=0
    tableSound(null)
    setFrame(null)
    setReveal(f.reveal)
    setBehind(false)
    setJump(n=>n+1)
  },[])
  useEffect(()=>{
    const f=feed.current
    const visibility=()=>{f.skip=true;catchUp()}
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      document.removeEventListener('visibilitychange',visibility)
      if(f.timer!==null)clearTimeout(f.timer)
      if(f.changeTimer!==null)clearTimeout(f.changeTimer)
      f.changeTimer=null
      f.timer=null
      f.waiting.length=0
      f.skip=true
      tableSound(null)
    }
  },[catchUp])
  useEffect(()=>{
    const f=feed.current, events=game.events ?? [], reveals=game.reveals ?? []
    const head=events.at(-1)?.seq ?? 0, shown=reveals.at(-1)?.seq ?? 0, now=performance.now()
    const oldSeq=f.seq, oldReveal=f.reveal
    const stale=f.skip || document.hidden || f.view!==viewKey || now-f.lastArrival>6000 ||
      head<oldSeq || shown<oldReveal || (events[0]?.seq ?? 0)>oldSeq+1 || (reveals[0]?.seq ?? 0)>oldReveal+1
    const oldPlayers=f.players
    f.players=game.players
    f.seq=head
    f.reveal=shown
    f.lastArrival=now
    f.view=viewKey
    f.skip=document.hidden
    f.speed=speed
    if(stale){
      f.history=snapshotHistory(game)
      catchUp()
      return
    }
    if(oldPlayers!==game.players){
      const visible=seatStatusChanges(oldPlayers,game.players)
      if(Object.keys(visible).length){
        if(f.changeTimer!==null)clearTimeout(f.changeTimer)
        setChanges(visible)
        f.changeTimer=setTimeout(()=>{setChanges({});f.changeTimer=null},1450)
      }
    }
    // Live choices render from the room snapshot. Opening or confirming a choice
    // does not cancel the public attack, response or impact already in flight.
    const fresh=events.filter(event=>event.seq>oldSeq)
    const frames=tableFrames(game,fresh,f.history)
    f.history=snapshotHistory(game)
    f.waiting.push(...playbackItems(frames,reveals.filter(row=>row.seq>oldReveal)))
    const skipped=boundPlayback(f.waiting,speed)
    if(skipped)setReveal(s=>Math.max(s,skipped))
    if(f.drawYieldAt && f.timer!==null && f.waiting.length && speed==='quick'){
      clearTimeout(f.timer)
      const remaining=f.drawYieldAt-performance.now()
      f.drawYieldAt=0
      f.timer=remaining>0 ? setTimeout(playNext,remaining) : null
    }

    function playNext() {
      f.timer=null
      f.drawYieldAt=0
      let item=f.waiting.shift()
      while(item && 'reveal' in item){
        setReveal(item.reveal.seq)
        item=f.waiting.shift()
      }
      setBehind(f.waiting.length>0)
      if(!item){
        setFrame(null)
        return
      }
      const duration=beatDuration(item.frame,f.waiting.length,f.speed)
      const next={...item.frame,duration}
      setFrame(next)
      // The next action may cut short an idle draw only after its regular beat.
      // Keep it readable even if the next successful request lands milliseconds later.
      if(item.frame.type==='draw' && f.waiting.length===0)
        f.drawYieldAt=performance.now()+beatDuration(item.frame,1,'quick')
      f.timer=setTimeout(playNext,duration)
    }
    if(f.timer===null && f.waiting.length)playNext()
    else setBehind(f.waiting.length>0)
  },[game,viewKey,speed,catchUp])
  // Sound begins with the committed visual frame, never with the raw network snapshot.
  useEffect(()=>{if(frame && !document.hidden)tableSound(frame)},[frame])
  return {frame,revealSeq,jump,behind,speed,changes,changeSpeed,catchUp}
}

export type Playback = ReturnType<typeof useTablePlayback>
export function PlaybackControls({playback,spectator}: {playback: Playback; spectator: boolean}) {
  return <div className="table-playback" role="group" aria-label="牌桌演出设置">
    <label>{spectator ? '观战演出节奏' : '对战演出节奏'}
      <select aria-label={spectator ? '观战演出' : '对战演出'} value={playback.speed} onChange={e=>playback.changeSpeed(e.target.value === 'full' ? 'full' : 'quick')}>
        <option value="quick">快速</option><option value="full">完整</option>
      </select>
    </label>
    <MotionPreferenceControl placement="table"/>
    {playback.behind && <button type="button" onClick={playback.catchUp}>追上实况</button>}
  </div>
}
