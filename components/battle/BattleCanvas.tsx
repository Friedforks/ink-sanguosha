'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import type { PixiEngineHost, PixiState, TableScene } from '../../engine/PixiEngineHost'
import './battle-canvas.css'

export type BattleCanvasProps = TableScene & {
  reduced: boolean
  paused?: boolean
  onStateChange?: (state:PixiState)=>void
  onHostChange?: (host:PixiEngineHost | null)=>void
}

/** React owns interaction and descriptions. Both GPU surfaces are transparent to pointer and keyboard input. */
export function BattleCanvas({currentSeat,chainedSeats,arrows,reduced,paused=false,onHostChange,onStateChange}:BattleCanvasProps) {
  const backgroundRef=useRef<HTMLDivElement>(null)
  const instance=useRef<PixiEngineHost | null>(null)
  const latest=useRef({scene:{currentSeat,chainedSeats,arrows},paused,onHostChange,onStateChange})

  useLayoutEffect(()=>{
    latest.current={scene:{currentSeat,chainedSeats,arrows},paused,onHostChange,onStateChange}
    if (instance.current) {
      instance.current.update(latest.current.scene)
      instance.current.setPaused(paused)
    }
  },[currentSeat,chainedSeats,arrows,paused,onHostChange,onStateChange])

  useEffect(()=>{
    const background=backgroundRef.current
    const stage=background?.closest<HTMLElement>('.round-stage')
    if (!stage || !background) return
    const gameWorkspace=stage.closest<HTMLElement>('.battle-workspace')
    const workspace=stage.closest<HTMLElement>('[data-battle-viewport]') ?? gameWorkspace ?? stage
    const markers=new Set([stage,workspace,...(gameWorkspace ? [gameWorkspace] : [])])
    const state=(value:PixiState)=>{ for (const el of markers) el.dataset.pixiState=value; latest.current.onStateChange?.(value) }
    const clear=()=>{ for (const el of markers) delete el.dataset.pixiState }
    if (reduced) {
      state('reduced')
      return clear
    }
    const controller=new AbortController()
    const foreground=document.createElement('div')
    foreground.className='battle-vfx-canvas'
    foreground.setAttribute('aria-hidden','true')
    workspace.appendChild(foreground)
    state('loading')
    let host:PixiEngineHost | null=null
    void import('../../engine/PixiEngineHost').then(async ({PixiEngineHost})=>{
      if (controller.signal.aborted) return
      const mounted=await PixiEngineHost.mount({background,foreground,workspace,stage},controller.signal,state)
      if (!mounted) return
      if (controller.signal.aborted) { mounted.destroy(); return }
      host=mounted
      instance.current=mounted
      mounted.update(latest.current.scene)
      mounted.setPaused(latest.current.paused)
      latest.current.onHostChange?.(mounted)
    }).catch(()=>{ if (!controller.signal.aborted) state('unavailable') })
    return ()=>{
      controller.abort()
      instance.current=null
      if (host) {
        latest.current.onHostChange?.(null)
        host.destroy()
      }
      foreground.remove()
      clear()
    }
  },[reduced])

  return <div className="battle-bg-canvas" aria-hidden="true" ref={backgroundRef}/>
}
