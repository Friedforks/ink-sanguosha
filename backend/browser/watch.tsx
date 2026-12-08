import {useEffect, useState} from 'react'
import type {ReplayFrame} from '../../lib/replay'

type Room = {room:string; queue:string; viewers:number}
type Live = {frame:ReplayFrame|null; delay:number; messages:{handle:string;text:string}[]}

export default function Watch() {
  const [rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState(()=>new URLSearchParams(location.search).get('watchRoom')||''),[live,setLive]=useState<Live|null>(null)
  const [text,setText]=useState(''),[error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function read(){
      try{
        const resp=await fetch('/api/watch'+(room?'/'+encodeURIComponent(room):''),{signal:controller.signal,cache:'no-store'})
        if(!resp.ok)throw Error('对局已经结束或当前账号无权观看。')
        if(room)setLive(await resp.json() as Live)
        else setRooms(await resp.json() as Room[])
        setError('')
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'观战暂时不可用。')}
      if(!controller.signal.aborted)timer=setTimeout(read,room?2500:12000)
    }
    void read()
    return ()=>{clearTimeout(timer);controller.abort()}
  },[room])
  async function send(){
    const body=text.trim()
    if(!body)return
    try{
      const r=await fetch('/api/watch/'+encodeURIComponent(room),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:body})})
      if(!r.ok){const v=await r.json() as {error:string};throw Error(v.error)}
      setLive(await r.json() as Live);setText('')
    }catch(e){setError(e instanceof Error?e.message:'发送失败。')}
  }
  return <section><h2>延迟观战</h2>{error&&<p role="alert">{error}</p>}
    {!room?<>{rooms.length===0&&<p>当前没有可观看的匹配局。</p>}{rooms.map(r=><article key={r.room}><strong>{r.room}</strong><span>{r.queue} · {r.viewers} 人观看</span><button onClick={()=>{setLive(null);setRoom(r.room)}}>观战</button></article>)}</>:<>
      <button className="plain" onClick={()=>{setRoom('');setLive(null);setText('')}}>返回对局列表</button>
      <p>{room} · 延迟 {live?.delay??'…'} 秒</p>
      {live?.frame?<><h3>{live.frame.winner||('第 '+live.frame.round+' 轮 · '+live.frame.phase)}</h3>{live.frame.players.map(p=><article key={p.seat}><strong>{p.seat+1} 席 · {p.hero||p.name}</strong><span>{p.alive?p.hp+'/'+p.maxHp+' 体力':'阵亡'} · {p.handCount} 张手牌</span></article>)}{live.frame.lines.slice(-5).map((l,i)=><p key={i}>{l.text}</p>)}</>:<p>正在等待第一帧到达观战时间。</p>}
      <h3>观众席</h3>{live?.messages.map((m,i)=><p key={i}>{m.handle} · {m.text}</p>)}
      <form onSubmit={e=>{e.preventDefault();void send()}}><label>观众发言<input maxLength={160} required value={text} onChange={e=>setText(e.target.value)}/></label><button>发送</button></form></>}
  </section>
}
