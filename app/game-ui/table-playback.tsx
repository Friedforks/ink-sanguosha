import { useCallback, useEffect, useRef, useState } from 'react'
import type { PublicResolution } from '../../game/types'
import { snapshotHistory } from './target-history'
import { beatDuration, boundPlayback, playbackItems, seatStatusChanges, tableFrames, type PlaybackItem, type PlaybackSpeed, type TableFrame } from './table-motion'
import { tableSound } from './table-sound'
import type { Game } from './types'
import './table-playback.css'

export function useTablePlayback(game: Game, viewKey: string, spectator: boolean, decisionId?: string) {
  const [frame,setFrame] = useState<TableFrame | null>(null)
  const [revealSeq,setReveal] = useState(game.reveals?.at(-1)?.seq ?? 0)
  const [jump,setJump] = useState(0)
  const [behind,setBehind] = useState(false)
  const [changes,setChanges] = useState<Record<number,string>>({})
  const [speed,setSpeed] = useState<PlaybackSpeed>(spectator ? 'full' : 'quick')
  const key = 'ink-playback-' + (spectator ? 'spectator' : 'player')
  useEffect(()=>{
    let preference = null
    try { preference = localStorage.getItem(key) } catch { /* Session-only preference. */ }
    setSpeed(preference === 'full' || preference === 'quick' ? preference : spectator ? 'full' : 'quick')
  },[key,spectator])
  function changeSpeed(next: PlaybackSpeed) {
    setSpeed(next)
    try { localStorage.setItem(key,next) } catch { /* Storage is optional. */ }
  }
  const feed = useRef({
    seq: 0, reveal: 0, view: '', decision: undefined as string | undefined,
    lastArrival: 0, skip: true, speed, holdingDraw: false,
    players: game.players, changeTimer: null as ReturnType<typeof setTimeout> | null,
    history: new Map<number,PublicResolution>(), waiting: [] as PlaybackItem[],
    timer: null as ReturnType<typeof setTimeout> | null,
  })
  const catchUp = useCallback(()=>{
    const f=feed.current
    if(f.timer!==null)clearTimeout(f.timer)
    f.timer=null
    f.holdingDraw=false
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
    const interrupt=decisionId!==undefined && f.decision!==decisionId
    const oldPlayers=f.players
    f.players=game.players
    f.seq=head
    f.reveal=shown
    f.lastArrival=now
    f.view=viewKey
    f.skip=document.hidden
    f.speed=speed
    f.decision=decisionId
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
    if(interrupt && f.waiting.length){
      // A player with a new live prompt must not first sit through an older batch.
      if(f.timer!==null)clearTimeout(f.timer)
      f.timer=null
      f.waiting.length=0
      setFrame(null)
      tableSound(null)
      setReveal(oldReveal)
    }
    const fresh=events.filter(event=>event.seq>oldSeq)
    const frames=tableFrames(game,fresh,f.history)
    f.history=snapshotHistory(game)
    f.waiting.push(...playbackItems(frames,reveals.filter(row=>row.seq>oldReveal)))
    const skipped=boundPlayback(f.waiting,speed)
    if(skipped)setReveal(s=>Math.max(s,skipped))
    if(f.holdingDraw && f.timer!==null && f.waiting.length && speed==='quick'){
      clearTimeout(f.timer)
      f.timer=null
    }

    function playNext() {
      f.timer=null
      f.holdingDraw=false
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
      f.holdingDraw=item.frame.type==='draw' && f.waiting.length===0
      f.timer=setTimeout(playNext,duration)
    }
    if(f.timer===null && f.waiting.length)playNext()
    else setBehind(f.waiting.length>0)
  },[game,viewKey,decisionId,speed,catchUp])
  // Sound begins with the committed visual frame, never with the raw network snapshot.
  useEffect(()=>{if(frame && !document.hidden)tableSound(frame)},[frame])
  return {frame,revealSeq,jump,behind,speed,changes,changeSpeed,catchUp}
}

type Playback = ReturnType<typeof useTablePlayback>
export function PlaybackControls({playback,spectator}: {playback: Playback; spectator: boolean}) {
  return <div className="table-playback" role="group" aria-label="牌桌演出设置">
    <label>{spectator ? '观战演出' : '对战演出'}
      <select value={playback.speed} onChange={e=>playback.changeSpeed(e.target.value === 'full' ? 'full' : 'quick')}>
        <option value="quick">快速</option><option value="full">完整</option>
      </select>
    </label>
    {playback.behind && <button type="button" onClick={playback.catchUp}>追上实况</button>}
  </div>
}
