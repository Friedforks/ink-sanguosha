'use client'

import { useCallback, useLayoutEffect, useRef } from 'react'
import type { PixiEngineHost } from '../../../engine/PixiEngineHost'
import type { CombatDirector, DirectorBeat } from '../../../engine/CombatDirector'

/** Playback has already committed this beat and handles audio. Network snapshots never start a second clock. */
export function useCombatDirector(beat:DirectorBeat) {
  const latest=useRef<DirectorBeat | null>(null)
  const active=useRef<PixiEngineHost | null>(null)
  const director=useRef<CombatDirector | null>(null)
  useLayoutEffect(()=>{
    latest.current=beat
    director.current?.commit(beat)
  },[beat])
  return useCallback((host:PixiEngineHost | null)=>{
    director.current?.destroy()
    director.current=null
    active.current=host
    if (!host) return
    void import('../../../engine/CombatDirector').then(({CombatDirector})=>{
      if (active.current!==host) return
      const next=new CombatDirector(host)
      director.current=next
      if (latest.current) next.commit(latest.current)
    }).catch(()=>{ if (active.current===host) host.useStaticTable() })
  },[])
}

