import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './motion-preference.css'
import { notifyPreferenceChanged } from '../../lib/preference-changed'

type Preference = 'system' | 'full' | 'reduce'
type State = { preference: Preference; reduced: boolean; ready: boolean }
const key = 'ink-motion'
const mediaQuery = '(prefers-reduced-motion: reduce)'
const initial: State = { preference:'system', reduced:true, ready:false }
const Context = createContext<(State & {setPreference:(next:Preference)=>void}) | null>(null)

function readPreference(): Preference {
  try {
    const stored = localStorage.getItem(key)
    if (stored === 'reduce' || stored === 'full') return stored
  } catch { /* Storage may be unavailable. */ }
  return 'system'
}
function effective(preference:Preference) {
  return preference === 'reduce' || (preference === 'system' && window.matchMedia(mediaQuery).matches)
}

/** For animations outside React, including portals and portrait playback. */
export function motionIsReduced() {
  if (typeof document === 'undefined') return true
  const applied = document.documentElement.dataset.inkMotion
  return applied ? applied === 'reduce' : effective(readPreference())
}

export function MotionPreferenceProvider({children}:{children:ReactNode}) {
  const [state,setState] = useState<State>(initial)
  const choice = useRef<Preference>('system')
  const apply = useCallback((preference:Preference) => {
    const reduced = effective(preference)
    choice.current = preference
    document.documentElement.dataset.inkMotion = reduced ? 'reduce' : 'full'
    setState(previous => previous.ready && previous.preference === preference && previous.reduced === reduced
      ? previous : {preference,reduced,ready:true})
  },[])
  useLayoutEffect(() => {
    const media = window.matchMedia(mediaQuery)
    const onSystem = () => apply(choice.current)
    const onStorage = (event:StorageEvent) => {
      if (event.key === key || event.key === null) apply(readPreference())
    }
    apply(readPreference())
    media.addEventListener('change',onSystem)
    window.addEventListener('storage',onStorage)
    return () => {
      media.removeEventListener('change',onSystem)
      window.removeEventListener('storage',onStorage)
      delete document.documentElement.dataset.inkMotion
    }
  },[apply])
  const setPreference = useCallback((next:Preference) => {
    try { localStorage.setItem(key,next);notifyPreferenceChanged(key) } catch { /* Apply it for this page even without storage. */ }
    apply(next)
  },[apply])
  return <Context.Provider value={{...state,setPreference}}>{children}</Context.Provider>
}

export function useMotionPreference() {
  const state = useContext(Context)
  if (!state) throw new Error('MotionPreferenceProvider is required')
  return state
}

export function MotionPreferenceControl({placement,children}:{placement:'sidebar'|'table'|'preview';children?:ReactNode}) {
  const {preference,reduced,ready,setPreference} = useMotionPreference()
  const showSource = ready && reduced
  const sidebar = placement === 'sidebar'
  const id = useId()
  const source = preference === 'system' ? '系统设置' : '游戏设置'
  return <div className={'motion-preference motion-preference--'+placement}>
    <label title="动画效果">
      {children}
      <span>动画效果</span>
      <select aria-label={sidebar ? '侧栏动画效果' : '动画效果'} aria-describedby={showSource ? id : undefined}
        value={preference} onChange={event=>setPreference(event.target.value as Preference)}>
        <option value="system">跟随系统</option>
        <option value="full">开启动画</option>
        <option value="reduce">减少动画</option>
      </select>
    </label>
    {showSource && <span className="motion-source" id={id}>
      {sidebar ? source+'已减少动画' : <><span>已减少动态效果</span>（{source}）</>}
    </span>}
  </div>
}
