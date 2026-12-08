export function notifyPreferenceChanged(key:string){
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('ink-preference-changed',{detail:key}))
}
