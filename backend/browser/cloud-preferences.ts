import { api } from './platform-request'

export const preferenceKeys=['ink-motion','ink-playback-player','ink-playback-spectator','ink-score-settings-v1'] as const
export type PreferenceKey=typeof preferenceKeys[number]
const ownerKey='ink.platform.prefs-owner'
const pending=(uid:string,key:string)=>'ink.pending-pref.'+uid+'.'+key
const keyAllowed=(k:string):k is PreferenceKey=>preferenceKeys.some(key=>key===k)
export function validPreference(key:PreferenceKey,value:unknown):value is string {
 if(typeof value!=='string'||value.length>512)return false
 if(key==='ink-motion')return ['full','reduce','system'].includes(value)
 if(key.startsWith('ink-playback'))return value==='full'||value==='quick'
 try{
  const data=JSON.parse(value)
  return !!data && typeof data==='object' && Object.entries(data).every(([k,v])=>
    ['enabled','effectsEnabled','official','masterMuted'].includes(k)?typeof v==='boolean':
    ['volume','effectsVolume'].includes(k)&&typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1)
 }catch{return false}
}
function applyPreference(key:PreferenceKey,value:string){
 if(localStorage.getItem(key)===value)return
 localStorage.setItem(key,value)
 window.dispatchEvent(new StorageEvent('storage',{key,newValue:value}))
}
let started=false
export function startCloudPreferences(){
 if(started)return
 started=true
 let inFlight=false,repeat=false,timer:ReturnType<typeof setTimeout>
 const sync=async()=>{
  if(!localStorage.getItem('ink.platform.renewAt'))return
  if(inFlight){repeat=true;return}inFlight=true
  try{
   const epoch=localStorage.getItem('ink.platform.session-epoch')
   const {profile}=await api<{profile:{uid:string}}>('profile')
   const uid=profile.uid,lastOwner=localStorage.getItem(ownerKey)
   const cloud=(await api<{settings:Record<string,unknown>}>('settings')).settings
   if(!localStorage.getItem('ink.platform.renewAt')||epoch!==localStorage.getItem('ink.platform.session-epoch'))return
   localStorage.setItem('ink.platform.active-account',uid)
   localStorage.setItem(ownerKey,uid)
   const changes:Record<string,string>={}
   for(const key of preferenceKeys){
    const local=localStorage.getItem(key),dirty=localStorage.getItem(pending(uid,key)),remote=cloud[key]
    if(validPreference(key,dirty))changes[key]=dirty
    else if(validPreference(key,remote))applyPreference(key,remote)
    else if((!lastOwner||lastOwner===uid)&&validPreference(key,local)){changes[key]=local;localStorage.setItem(pending(uid,key),local)}
    else if(lastOwner&&lastOwner!==uid){localStorage.removeItem(key);window.dispatchEvent(new StorageEvent('storage',{key}))}
   }
   if(Object.keys(changes).length){
    await api('settings',{uid,settings:changes},'PATCH')
    for(const [key,value] of Object.entries(changes)){if(localStorage.getItem(pending(uid,key))===value)localStorage.removeItem(pending(uid,key))}
   }
   window.dispatchEvent(new Event('ink-cloud-ready'))
  }catch{/* Keep the account's unsent fields until connectivity returns. */}
  finally{inFlight=false;if(repeat){repeat=false;clearTimeout(timer);timer=setTimeout(()=>void sync(),100)}}
 }
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>void sync(),500)}
 window.addEventListener('ink-preference-changed',e=>{
  const key=(e as CustomEvent<string>).detail
  if(!localStorage.getItem('ink.platform.renewAt')||!keyAllowed(key))return
  const owner=localStorage.getItem('ink.platform.active-account'),value=localStorage.getItem(key)
  if(owner&&validPreference(key,value))localStorage.setItem(pending(owner,key),value)
  schedule()
 })
 window.addEventListener('ink-auth-changed',schedule)
 window.addEventListener('online',schedule)
 window.addEventListener('focus',schedule)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()})
 window.setInterval(()=>{if(!document.hidden)void sync()},60000)
 void sync()
}

