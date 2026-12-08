import {useEffect,useState} from 'react'
import {api} from './platform-request'
type Friend={uid:string;handle:string;status:'offline'|'queued'|'lobby'|'playing'|'watching';watchRoom:string}
type Recent={uid:string;handle:string;games:number;lastMatch:number;friend:number}
type State={friends:Friend[];recent:Recent[]}
const stateName={offline:'离线',queued:'排队中',lobby:'大厅',playing:'对局中',watching:'观战中'}
export default function Presence(){
 const [state,setState]=useState<State>({friends:[],recent:[]}),[message,setMessage]=useState(''),[reload,setReload]=useState(0)
 useEffect(()=>{let live=true,timer:ReturnType<typeof setTimeout>
  const read=async()=>{try{const result=await api<State>('presence');if(live)setState(result)}catch(e){if(live)setMessage((e as Error).message)}finally{if(live)timer=setTimeout(read,30000)}}
  void read();return()=>{live=false;clearTimeout(timer)}},[reload])
 async function act(op:'block'|'request',user:string){try{await api('social',{op,user});setReload(n=>n+1);setMessage(op==='block'?'已屏蔽玩家。':'好友申请已发送。')}catch(e){setMessage((e as Error).message)}}
 return <><section><h2>好友动态</h2>{state.friends.length?state.friends.map(f=><article key={f.uid}><div>{f.handle}<small>{stateName[f.status]}</small></div>{f.watchRoom&&<a href={'?platform=1&desk=watch&watchRoom='+encodeURIComponent(f.watchRoom)}>观战</a>}</article>):<p>暂无好友。</p>}</section>
 <section><h2>最近同桌</h2><p>最近 50 场已结束的对局。</p>{state.recent.length?state.recent.map(x=><article key={x.uid}><div><strong>{x.handle}</strong><small>同桌 {x.games} 场 · {new Date(x.lastMatch).toLocaleDateString()}</small></div>{!x.friend&&<button onClick={()=>void act('request',x.uid)}>加好友</button>}<button className="plain" onClick={()=>void act('block',x.uid)}>屏蔽</button></article>):<p>暂无同桌记录。</p>}<p role="status">{message}</p></section></>
}

