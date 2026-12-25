import {useEffect,useState,type FormEvent} from 'react'
import {api} from './platform-request'
import {preferenceKeys,validPreference,type PreferenceKey} from './cloud-preferences'
import {notifyPreferenceChanged} from '../../lib/preference-changed'
import {portraitByName} from '../../app/game-ui/public-portrait'
import {Icon,Portrait} from '../../app/game-ui/visuals'

const audioDefaults={enabled:true,volume:.34,effectsEnabled:true,effectsVolume:.55,official:false,masterMuted:false}
const privacyNames={invisible:'隐身',friendSpectate:'向好友显示可观战房号',strangerDM:'接受陌生人私聊',publicHistory:'公开战绩'}
type Privacy=Record<keyof typeof privacyNames,boolean>
type Profile={uid:string;avatar:string;favorites:string[];privacy:Privacy}
type Device={id:string;device:string;ip:string;lastSeen:number;current:boolean}
const initial={motion:'system',player:'quick',spectator:'full',audio:audioDefaults}
function fromStorage(){const raw=localStorage.getItem(preferenceKeys[3]);return {
 motion:localStorage.getItem(preferenceKeys[0])||initial.motion,player:localStorage.getItem(preferenceKeys[1])||initial.player,spectator:localStorage.getItem(preferenceKeys[2])||initial.spectator,
 audio:raw&&validPreference(preferenceKeys[3],raw)?{...audioDefaults,...JSON.parse(raw)} as typeof audioDefaults:audioDefaults}}
function AvatarField({initialName}:{initialName:string}){
 const [name,setName]=useState(initialName)
 const hero=portraitByName(name.trim())
 return <>
  {hero?<Portrait index={hero.portrait} className="career-portrait"/>:
   <span className="career-portrait fallback" aria-hidden="true"><Icon name="user"/></span>}
  <label>头像武将<input maxLength={24} name="avatar" value={name} onChange={e=>setName(e.target.value)}/></label>
 </>
}
export default function AccountSettings(){
 const [profile,setProfile]=useState<Profile|null>(null),[prefs,setPrefs]=useState(initial),[devices,setDevices]=useState<Device[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{let mounted=true;const read=()=>{if(mounted)setPrefs(fromStorage())}
  void Promise.all([api<{profile:Profile}>('profile'),api<{devices:Device[]}>('auth/devices')]).then(([p,d])=>{if(mounted){setProfile(p.profile);setDevices(d.devices);read()}}).catch(e=>{if(mounted)setMessage(e.message)})
  window.addEventListener('ink-cloud-ready',read);return()=>{mounted=false;window.removeEventListener('ink-cloud-ready',read)}},[])
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setMessage('');try{await fn()}catch(e){setMessage((e as Error).message)}finally{setBusy(false)}}
 function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!profile)return
  const data=new FormData(e.currentTarget),audio={...prefs.audio,enabled:data.has('music'),effectsEnabled:data.has('effects'),masterMuted:data.has('mute'),volume:Number(data.get('volume'))/100,effectsVolume:Number(data.get('effectVolume'))/100}
  const values:Record<PreferenceKey,string>={'ink-score-settings-v1':JSON.stringify(audio),'ink-motion':String(data.get('motion')),'ink-playback-player':String(data.get('player')),'ink-playback-spectator':String(data.get('spectator'))}
  void run(async()=>{await api('settings',{uid:profile.uid,settings:values},'PATCH');for(const k of preferenceKeys){localStorage.setItem(k,values[k]);window.dispatchEvent(new StorageEvent('storage',{key:k,newValue:values[k]}));notifyPreferenceChanged(k)}setPrefs(fromStorage());setMessage('牌桌设置已同步。')})
 }
 function saveProfile(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget)
  const privacy=Object.fromEntries(Object.keys(privacyNames).map(key=>[key,f.has(key)]))
  void run(async()=>{const result=await api<{profile:Profile}>('profile',{privacy,avatar:String(f.get('avatar')).trim(),favorites:String(f.get('favorites')).split(/[,，、]/).map(v=>v.trim()).filter(Boolean)},'PATCH');setProfile(result.profile);setMessage('隐私与武将资料已保存。')})
 }
 return <><p role="status">{message}</p>{profile&&<><section><h2>牌桌设置</h2><form onSubmit={save} key={JSON.stringify(prefs)}>
 <label>动画<select name="motion" defaultValue={prefs.motion}><option value="system">跟随系统</option><option value="reduce">减少动态</option><option value="full">完整动画</option></select></label>
 {(['player','spectator'] as const).map(key=><label key={key}>{key==='player'?'玩家演出':'观战演出'}<select name={key} defaultValue={prefs[key]}><option value="quick">快速</option><option value="full">完整</option></select></label>)}
 <label className="check"><input type="checkbox" name="music" defaultChecked={prefs.audio.enabled}/>音乐</label><label>音乐音量<input type="range" name="volume" min="0" max="100" defaultValue={Math.round(100*prefs.audio.volume)}/></label>
 <label className="check"><input type="checkbox" name="effects" defaultChecked={prefs.audio.effectsEnabled}/>音效</label><label>音效音量<input type="range" name="effectVolume" min="0" max="100" defaultValue={Math.round(100*prefs.audio.effectsVolume)}/></label>
 <label className="check"><input type="checkbox" name="mute" defaultChecked={prefs.audio.masterMuted}/>全部静音</label><button disabled={busy}>同步牌桌设置</button></form></section>
 <section><h2>隐私与武将资料</h2><form onSubmit={saveProfile}><AvatarField key={profile.avatar} initialName={profile.avatar??''}/><label>常用武将，最多三名，以逗号隔开<input name="favorites" maxLength={75} defaultValue={profile.favorites.join('，')}/></label>
 {(Object.keys(privacyNames) as (keyof Privacy)[]).map(k=><label className="check" key={k}><input type="checkbox" name={k} defaultChecked={profile.privacy[k]}/>{privacyNames[k]}</label>)}<button disabled={busy}>保存隐私与武将资料</button></form></section>
 <section><h2>登录设备</h2>{devices.map(d=><article key={d.id}><div><strong>{d.device||'浏览器'}</strong><small>{d.ip} · {new Date(d.lastSeen*1000).toLocaleString()}{d.current?' · 本机':''}</small></div>{!d.current&&<button className="plain" disabled={busy} onClick={()=>void run(async()=>{await api('auth/devices/'+encodeURIComponent(d.id),undefined,'DELETE');setDevices(devices.filter(x=>x.id!==d.id));setMessage('已退出该设备。')})}>退出设备</button>}</article>)}</section></>}</>
}

