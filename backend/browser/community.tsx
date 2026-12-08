import { useCallback, useEffect, useState, type FormEvent } from 'react'
import './community.css'

type Group = {id:string;name:string;tag:string;notice:string;role:'owner'|'officer'|'member';members:number;wins:number}
type Party = {id:string;size:number;leader:string}
type User = {uid:string;handle:string;role:Group['role'];title?:string;frame?:string}
type CommunityState = {uid:string;guilds:Group[];myGuild:Group[];members:User[];party:Party[];teammates:User[];invites:{party:string;size:number;handle:string}[];scrims:{code:string}[]}
type Style = {id:string;name:string}
type Task = {id:string;name:string;period:number;goal:number;progress:number;reward:number;claimed:boolean}
type Progress = {xp:number;level:number;games:number;wins:number;mvp:number;dailyHero:string;tasks:Task[];styles:Style[];achievements:Style[];title:string;frame:string;mastery:{hero:string;score:number;tier:string}[]}
type Growth = {progress:Progress;weekly:{handle:string;wins:number}[];leaders:{handle:string;score:number}[]}
type ChannelKind = 'guild'|'party'|'team'
type Message = {id:number;handle:string;body:string;at:number}
type Values = Record<string, string | number>

async function request<T>(path:string, data?:Values, signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/'+path,{signal,credentials:'same-origin',cache:'no-store',method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined})
 const result=await response.json() as {error?:string}
 if(!response.ok) throw new Error(result.error||'请求未完成，请重试。')
 return result as T
}
function form(e:FormEvent<HTMLFormElement>){e.preventDefault();return new FormData(e.currentTarget)}
const labelRole={owner:'军团长',officer:'副团长',member:'成员'}
function Chat({kind,room=''}:{kind:ChannelKind;room?:string}){
 const [messages,setMessages]=useState<Message[]>([]),[body,setBody]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const url='channel?kind='+kind+'&room='+encodeURIComponent(room)
 useEffect(()=>{
  const controller=new AbortController()
  let timer:ReturnType<typeof setTimeout>
  const refresh=async()=>{try{const data=await request<{messages:Message[]}>(url,undefined,controller.signal);setMessages(data.messages);setError('')}catch(e){if(!controller.signal.aborted){setMessages([]);setError((e as Error).message)}}finally{if(!controller.signal.aborted)timer=setTimeout(refresh,4500)}}
  void refresh();return()=>{controller.abort();clearTimeout(timer)}
 },[url])
 async function send(value:string){if(!value||busy)return;setBusy(true);setError('');try{const data=await request<{messages:Message[]}>(url,{text:value,nonce:crypto.randomUUID()});setMessages(data.messages);setBody('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section><h2>{{guild:'军团频道',party:'准备队伍频道',team:'阵营频道'}[kind]}</h2>
 <div role="log" aria-label="最近发言" style={{maxHeight:260,overflowY:'auto'}}>{messages.length?messages.map(m=><article key={m.id}><div><strong>{m.handle}</strong> <time>{new Date(m.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time><p>{m.body}</p></div></article>):<p>暂无发言。</p>}</div>
 {kind==='team'&&<div className="row">{['我来杀他','留桃','集火主帅'].map(text=><button className="plain" disabled={busy} key={text} onClick={()=>void send(text)}>{text}</button>)}</div>}
 <form onSubmit={e=>{e.preventDefault();void send(body.trim())}}><label>频道消息<input required maxLength={200} value={body} onChange={e=>setBody(e.target.value)}/></label><button disabled={busy||!body.trim()}>发送</button></form>{error&&<p role="alert">{error}</p>}</section>
}
export function TeamChannel({room}:{room:string}){return <Chat key={room} kind="team" room={room}/>}
function Insignia({handle,frame}:{handle:string;frame?:string}){return <span className="com-insignia" data-frame={frame?.split(':')[0]} aria-hidden="true">{Array.from(handle)[0]}</span>}
export default function Community(){
 const [page,setPage]=useState<'军团'|'队伍'|'成长'>('军团'),[state,setState]=useState<CommunityState|null>(null),[growth,setGrowth]=useState<Growth|null>(null)
 const [search,setSearch]=useState(''),[hero,setHero]=useState(''),[room,setRoom]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const url=page==='成长'?'growth?hero='+encodeURIComponent(hero):'community?q='+encodeURIComponent(search)
 const refresh=useCallback((signal?:AbortSignal)=>page==='成长'?request<Growth>(url,undefined,signal).then(setGrowth):request<CommunityState>(url,undefined,signal).then(setState),[url,page])
 useEffect(()=>{const controller=new AbortController();void refresh(controller.signal).then(()=>setError('')).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[refresh])
 async function change(path:string,data:Values){if(busy)return;setBusy(true);setError('');try{await request(path,data);await refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const act=(action:string,data:Values={})=>void change('community',{action,...data})
 const guild=state?.myGuild[0],party=state?.party[0],progress=growth?.progress
 const styleName=(id:string)=>progress?.styles.find(s=>s.id===id)?.name
 return <div><nav aria-label="社群与成长">{(['军团','队伍','成长'] as const).map(t=><button key={t} aria-current={page===t?'page':undefined} onClick={()=>setPage(t)}>{t}</button>)}</nav>
 {error&&<p role="alert" className="notice">{error}</p>}
 {page==='军团'&&state&&<>
 {guild?<><section><h2>{guild.tag} · {guild.name}</h2><p>{labelRole[guild.role]} · {state.members.length} / 50 人</p>{guild.notice&&<p className="notice">{guild.notice}</p>}
 {guild.role!=='member'&&<form onSubmit={e=>{const f=form(e);act('guild.notice',{text:String(f.get('notice')).trim()})}}><label>军团公告<input name="notice" maxLength={200} defaultValue={guild.notice} key={guild.notice}/></label><button disabled={busy}>保存公告</button></form>}
 {state.members.map(m=><article key={m.uid}><Insignia handle={m.handle} frame={m.frame}/><div><strong>{m.handle}</strong><small>{labelRole[m.role]}{m.title&&' · '+m.title}</small></div>{guild.role==='owner'&&m.role!=='owner'&&<form onSubmit={e=>{const f=form(e);act(String(f.get('op')),{target:m.uid})}}><label>成员管理<select name="op"><option value={m.role==='member'?'guild.promote':'guild.demote'}>{m.role==='member'?'升为副团长':'设为成员'}</option><option value="guild.transfer">转让军团长</option><option value="guild.kick">移出军团</option></select></label><button disabled={busy}>执行</button></form>}{guild.role==='officer'&&m.role==='member'&&<button disabled={busy} onClick={()=>act('guild.kick',{target:m.uid})}>移出军团</button>}</article>)}
 <form onSubmit={e=>{const f=form(e);act('guild.scrim',{room:String(f.get('code')).trim()})}}><label>将自己的准备房设为军团内战<input name="code" required maxLength={6} minLength={6} placeholder="6 位房号"/></label><button disabled={busy}>标记房间</button></form>
 {state.scrims.map(s=><p key={s.code}>内战准备房 · {s.code}</p>)}
 <button className="plain" disabled={busy} onClick={()=>act('guild.leave')}>退出军团</button></section><Chat key={guild.id} kind="guild"/></>:<section><h2>建立军团</h2><p>完成 5 场全真人对局后即可创建军团。</p><form onSubmit={e=>{const f=form(e);act('guild.create',{name:String(f.get('name')).trim(),tag:String(f.get('tag')).trim()})}}><label>军团名<input name="name" required minLength={2} maxLength={16}/></label><label>简称<input name="tag" required minLength={2} maxLength={4}/></label><button disabled={busy}>创建</button></form></section>}
 <section><h2>军团周榜</h2><form onSubmit={e=>{const f=form(e);setSearch(String(f.get('q')).trim())}}><label>查找军团<input name="q" maxLength={16}/></label><button>查找</button></form>{state.guilds.map(g=><article key={g.id}><div><strong>{g.tag} · {g.name}</strong><small>{g.members} / 50 人 · 本周排位 {g.wins} 胜</small></div>{!guild&&<button disabled={busy||g.members>=50} onClick={()=>act('guild.join',{guild:g.id})}>加入</button>}</article>)}</section></>}
 {page==='队伍'&&state&&<>
 <section><h2>组队准备</h2>{party?<><p>{state.teammates.map(m=>m.handle+(party.leader===m.uid?'（队长）':'')).join('、')} · {state.teammates.length}/{party.size}</p>{party.leader===state.uid&&<form onSubmit={e=>{const f=form(e);act('party.invite',{target:String(f.get('target')).trim()})}}><label>好友昵称<input name="target" required maxLength={12}/></label><button disabled={busy}>邀请入队</button></form>}
 <button className="plain" disabled={busy} onClick={()=>act('party.leave')}>{party.leader===state.uid?'解散队伍':'退出队伍'}</button></>:<div className="row">{[2,3].map(size=><button key={size} disabled={busy} onClick={()=>act('party.create',{size})}>组建 {size} 人队伍</button>)}</div>}
 {party&&<p><a href="?platform=1&desk=match">前往匹配</a>，每名成员分别勾选「与队伍一起匹配」。</p>}
 {state.invites.map(inv=><article key={inv.party}><div>{inv.handle} 邀请你加入 {inv.size} 人队伍</div><button disabled={busy||!!party} onClick={()=>act('party.accept',{party:inv.party})}>接受</button><button className="plain" onClick={()=>act('party.decline',{party:inv.party})}>婉拒</button></article>)}<button className="plain" disabled={busy} onClick={()=>void refresh().catch(e=>setError(e.message))}>刷新队伍与邀请</button></section>
 {party&&<Chat key={party.id} kind="party"/>}<section><h2>对局阵营频道</h2><form onSubmit={e=>{const f=form(e);setRoom(String(f.get('room')).trim().toUpperCase())}}><label>正在进行的 2v2 或 3v3 房号<input required name="room" minLength={6} maxLength={6}/></label><button>进入频道</button></form></section>{room&&<Chat kind="team" key={room} room={room}/>}</>}
 {page==='成长'&&progress&&growth&&<>
 <section><h2>等级 {progress.level}</h2><p>{progress.xp} 经验 · {progress.games} 场 · {progress.wins} 胜 · {progress.mvp} 次 MVP</p><progress aria-label="本级经验" value={progress.xp%100} max={100}/>
 <p><Insignia handle="将" frame={progress.frame}/> 称号 {styleName(progress.title)||'无'} · 头像框 {styleName(progress.frame)||'无'}</p>
 <p>每日一将 · {progress.dailyHero}，今日全真人对局用其获胜额外获得 1 点熟练度。</p>
 {(['title','frame'] as const).map(slot=><form key={slot} onSubmit={e=>{const f=form(e);void change('growth',{action:'equip',slot,id:String(f.get('id'))})}}><label>{slot==='title'?'称号':'头像框'}<select name="id" defaultValue={progress[slot]} key={progress[slot]}><option value="">无</option>{progress.styles.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button disabled={busy}>佩戴</button></form>)}</section>
 {['day','week'].map(prefix=><section key={prefix}><h2>{prefix==='day'?'每日任务':'每周任务'}</h2>{progress.tasks.filter(t=>t.id.startsWith(prefix+'.')).map(t=><article key={t.id}><div><strong>{t.name} · {t.progress} / {t.goal}</strong><small>{t.reward} 经验</small></div><button disabled={busy||t.claimed||t.progress<t.goal} onClick={()=>void change('growth',{action:'claim',id:t.id,period:t.period})}>{t.claimed?'已领取':'领取'}</button></article>)}</section>)}
 <section><h2>武将熟练度与成就</h2>{progress.achievements.length>0&&<p>{progress.achievements.map(s=>s.name).join(' · ')}</p>}{progress.mastery.length?progress.mastery.map(h=><article key={h.hero}><div><strong>{h.hero}</strong> · {h.tier} · {h.score} 点</div><button className="plain" onClick={()=>setHero(h.hero)}>查看全服榜</button></article>):<p>完成全真人对局后可积累熟练度。</p>}
 <form onSubmit={e=>{const f=form(e);setHero(String(f.get('hero')).trim())}}><label>武将榜单<input name="hero" maxLength={24}/></label><button>查询</button></form>{hero&&<p>{hero} · {growth.leaders.map(x=>x.handle+' '+x.score).join('，')||'暂无记录'}</p>}</section>
 <section><h2>本周排位胜场榜</h2>{growth.weekly.length?growth.weekly.map((v,i)=><article key={v.handle}><div>{i+1}　{v.handle}</div><strong>{v.wins} 胜</strong></article>):<p>本周还没有排位胜场。</p>}</section></>}
 </div>
}

