// Share only the renewal time between tabs. Credentials remain in HttpOnly cookies.
import { startCloudPreferences } from './cloud-preferences'
const renewal = 'ink.platform.renewAt'
export function rememberLogin(uid?:string) {
  if(uid){localStorage.setItem('ink.platform.active-account',uid);localStorage.setItem('ink.platform.session-epoch',crypto.randomUUID())}
  localStorage.setItem(renewal, String(Date.now() + 10 * 60_000));window.dispatchEvent(new Event('ink-auth-changed'))
}
export function forgetLogin() { localStorage.removeItem(renewal);localStorage.removeItem('ink.platform.active-account');localStorage.removeItem('ink.platform.session-epoch') }

async function renewIfDue() {
  const due = localStorage.getItem(renewal)
  if (!due || Number(due) > Date.now()) return
  const res = await fetch('/api/auth/refresh', {method:'POST', credentials:'same-origin'})
  if (res.ok) rememberLogin()
  else if (res.status === 401) forgetLogin()
}

export async function maintainSession() {
  const pulse=()=>{if(!document.hidden&&localStorage.getItem(renewal))void fetch('/api/presence/pulse',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:new URLSearchParams(location.search).get('room')||''})}).catch(()=>{})}
  startCloudPreferences()
  window.setInterval(pulse,30000)
  window.addEventListener('ink-auth-changed',pulse)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pulse()})
  async function check() {
    if (!localStorage.getItem(renewal)) return
    try {
      if (navigator.locks) await navigator.locks.request('ink.refresh', renewIfDue)
      else await renewIfDue()
    } catch { /* Retry after a network failure when visibility changes or the timer fires. */ }
  }
  window.setInterval(() => { if (!document.hidden) void check() }, 30_000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check() })
  await check()
  pulse()
}
