import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {api} from './platform-request'
import './match-desk.css'

type DeskProps={run:(action:()=>Promise<void>)=>void}
type Ticket={status:'idle'|'queued'|'ready'|'forming'|'playing';queue?:string;id?:string;room?:string;accepted?:boolean;deadline?:number;cooldownUntil?:number;bots?:number;trustee?:boolean;reputation?:number}
type Rating={queue:string;rank:string;rp:number;season:number;games:number;wins:number}
type Party={party:{id:string;size:number}[];teammates:{handle:string}[]}
type Cup={id:string;name:string;format:string;state:string;capacity:number;rounds:number;round:number;owner:boolean;registered:number}
type Board={round:number;board:number;a:string;b?:string;result?:string;room?:string}
type Entry={name:string;seed:number;halfPoints:number;opponentHalfPoints:number;checked:boolean;eliminated:boolean;mine:boolean}
type CupView={event:Cup;boards:Board[];standings:Entry[]}
const modes:Record<string,string>={identity5:'五人身份',identity8:'八人军争',kingdoms:'八人国战',duel1v1:'单挑',team2v2:'欢乐成双',team3v3:'统率三军'}
const formats:Record<string,string>={swiss:'瑞士轮',single_elim:'单败淘汰',round_robin:'循环赛'}
const stage:Record<string,string>={registering:'报名中',checkin:'签到中',running:'进行中',ended:'已结束',cancelled:'已取消'}
const roomLink=(code:string)=>'/?room='+encodeURIComponent(code)
function queueName(queue:string){
  const [kind,mode]=queue.split(':')
  const label:Record<string,string>={casual:'休闲',ranked:'排位',newbie:'新手',tournament:'赛事'}
  return [label[kind],modes[mode]].filter(Boolean).join(' · ')
}

// A stable random browser ID survives reloads. It is unrelated to the login credential.
function queueDevice(){
  let value=localStorage.getItem('ink.match.device')
  if(!value){
    value=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
    localStorage.setItem('ink.match.device',value)
  }
  return value
}
function useDeskPoll(refresh:()=>Promise<void>,delay:number,run:DeskProps['run']){
  useEffect(()=>{
    let active=true,pending=false
    const load=()=>{if(!active||pending||document.hidden)return
      pending=true;run(async()=>{try{await refresh()}finally{pending=false}})}
    load()
    const id=window.setInterval(load,delay)
    document.addEventListener('visibilitychange',load)
    return ()=>{active=false;clearInterval(id);document.removeEventListener('visibilitychange',load)}
  },[refresh,delay,run])
}
function useBusy(run:DeskProps['run']){
  const guard=useRef(false),[busy,setBusy]=useState(false)
  const perform=(fn:()=>Promise<void>)=>{if(guard.current)return;guard.current=true;setBusy(true)
    run(async()=>{try{await fn()}finally{guard.current=false;setBusy(false)}})}
  return {busy,perform}
}
export function QueueDesk({run}:DeskProps){
  const [ticket,setTicket]=useState<Ticket>()
  const [ratings,setRatings]=useState<Rating[]>([]),[party,setParty]=useState<Party>()
  const [kind,setKind]=useState('casual'),[mode,setMode]=useState('identity5'),[together,setTogether]=useState(false)
  const [confirmLeave,setConfirmLeave]=useState(false),[now,setNow]=useState(Date.now)
  const {busy,perform}=useBusy(run),generation=useRef(0)
  const refresh=useCallback(async()=>{
    const version=generation.current
    const next=await api<Ticket>('match/state')
    if(version===generation.current){setTicket(next);setNow(Date.now())}
  },[])
  useDeskPoll(refresh,ticket?.status==='ready'?900:ticket?.status==='queued'||ticket?.status==='forming'?1200:4000,run)
  const isIdle = ticket?.status === 'idle'
  useEffect(()=>{let current=true;run(async()=>{
    const [r,p]=await Promise.all([api<{ratings:Rating[]}>('match/ratings'),api<Party>('community')])
    if(current){setRatings(r.ratings);setParty(p)}
  });return()=>{current=false}},[run,isIdle])
  useEffect(()=>{
    if(!ticket?.deadline&&!ticket?.cooldownUntil)return
    const timer=window.setInterval(()=>setNow(Date.now()),500)
    return()=>clearInterval(timer)
  },[ticket?.deadline,ticket?.cooldownUntil])
  function act(op:string,data:unknown={}){
    perform(async()=>{generation.current++;try{const result=await api<Ticket>('match/'+op,data);setTicket(result);setConfirmLeave(false);setNow(Date.now())}finally{generation.current++}})
  }
  const seconds=(end=0)=>Math.max(0,Math.ceil((end-now)/1000))
  const group=party?.party[0],teamSize=party?.teammates.length??0
  const groupAllowed=!!group&&teamSize>=2&&(kind==='casual'||mode==='team2v2'||mode==='team3v3')&&
    !(mode==='duel1v1'&&teamSize>2||mode==='team2v2'&&teamSize>2||mode==='team3v3'&&teamSize>3)
  const cooling=seconds(ticket?.cooldownUntil)
  const status=ticket?.status
  return <div className="match-desk"><section><h2>匹配牌桌</h2>
    {!ticket?<p>正在读取席位…</p>:status==='idle'?<>
      <form onSubmit={e=>{e.preventDefault();act('queue',{queue:kind+':'+mode,device:queueDevice(),...(together&&groupAllowed?{party:group?.id}:{})})}}>
        <label>赛制<select value={kind} onChange={e=>setKind(e.target.value)}><option value="casual">休闲</option><option value="ranked">排位</option></select></label>
        <label>玩法<select value={mode} onChange={e=>setMode(e.target.value)}>{Object.entries(modes).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
        {group&&<label className="check"><input type="checkbox" checked={together&&groupAllowed} disabled={!groupAllowed} onChange={e=>setTogether(e.target.checked)}/>与队伍一起匹配</label>}
        <button disabled={busy||cooling>0}>{cooling?'可匹配倒计时 '+cooling+' 秒':'开始匹配'}</button>
      </form>
      {group&&<small>{party?.teammates.map(t=>t.handle).join('、')} · {groupAllowed?'每位队员需选择相同的赛制和玩法。':'此队伍的人数或玩法暂不支持组排。'}</small>}
      {ticket.reputation!==undefined&&<small>信誉分 {ticket.reputation} / 100</small>}
    </>:<div className="match-current">
      <small>{queueName(ticket.queue??'')}</small>
      <h3 aria-live="polite">{status==='ready'?(ticket.accepted?'已准备，等待同桌玩家':'匹配成功，请确认席位'):status==='queued'?'正在寻找同桌玩家':status==='forming'?'正在分配房间':ticket.room?'对局进行中':'已退出本场对局'}</h3>
      {status==='ready'&&<p>确认剩余 {seconds(ticket.deadline)} 秒{ticket.bots?' · 机器人 '+ticket.bots+' 席':''}</p>}
      {status==='ready'&&!ticket.accepted&&<div className="row"><button disabled={busy||!seconds(ticket.deadline)} onClick={()=>act('ready',{id:ticket.id,accept:true})}>准备好了</button><button className="plain" disabled={busy} onClick={()=>act('ready',{id:ticket.id,accept:false})}>拒绝</button></div>}
      {status==='queued'&&<button className="plain" disabled={busy} onClick={()=>act('cancel')}>取消匹配</button>}
      {ticket.room&&<><div className="row"><a className="play" href={roomLink(ticket.room)}>进入 {ticket.room}</a>{ticket.trustee&&<button disabled={busy} onClick={()=>act('reclaim',{id:ticket.id})}>取消托管</button>}
        <button className="plain" disabled={busy} onClick={()=>setConfirmLeave(v=>!v)}>{confirmLeave?'保留席位':'退出本局'}</button></div>
        {ticket.trustee&&<small>席位已由内置机器人接管。</small>}
        {confirmLeave&&<div className="notice"><p>退出将记为负场，扣 10 点信誉分，本局无法再收回席位。</p><button disabled={busy} onClick={()=>act('withdraw',{id:ticket.id})}>确认退出</button></div>}</>}
    </div>}
    </section><section><h2>我的赛季段位</h2>{ratings.length?ratings.map(r=><article key={r.season+r.queue}><div><strong>{queueName(r.queue)}</strong><small>第 {r.season} 赛季 · {r.games} 场 · {r.wins} 胜</small></div>{r.rank}{r.games>=5?' · '+r.rp+' RP':''}</article>):<p>完成排位后可查看赛季成绩。</p>}</section></div>
}

export function CupDesk({run}:DeskProps){
  const [cups,setCups]=useState<Cup[]>([]),[selected,setSelected]=useState(''),[detail,setDetail]=useState<CupView>()
  const [createOpen,setCreateOpen]=useState(false),[format,setFormat]=useState('swiss'),[cap,setCap]=useState(16)
  const {busy,perform}=useBusy(run),selection=useRef(''),revision=useRef(0)
  const show=(id:string)=>{selection.current=id;revision.current++;setSelected(id);setDetail(undefined)}
  const refresh=useCallback(async()=>{
    const v=revision.current,id=selection.current
    const [index,view]=await Promise.all([api<{events:Cup[]}>('tournaments'),id?api<CupView>('tournaments/'+encodeURIComponent(id)):undefined])
    if(v===revision.current){setCups(index.events);if(view)setDetail(view)}
  },[])
  useDeskPoll(refresh,detail?.event.state==='running'?2500:5000,run)
  useEffect(()=>{if(selected)run(refresh)},[selected,refresh,run])
  function update(path:string,data:unknown){
    perform(async()=>{
      revision.current++
      const view=await api<CupView>(path,data)
      selection.current=view.event.id;revision.current++
      setCreateOpen(false);setSelected(view.event.id);setDetail(view)
      await refresh()
    })
  }
  function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const f=new FormData(e.currentTarget)
    update('tournaments',{name:f.get('name'),format,capacity:cap,rounds:Number(f.get('rounds')??1)})
  }
  const cup=detail?.event,mine=detail?.standings.find(e=>e.mine)
  const checked=detail?.standings.filter(e=>e.checked).length??0
  const op=(name:string)=>update('tournaments/'+encodeURIComponent(selected)+'/'+name,{})
  return <div className="match-desk"><section><div className="desk-heading"><h2>玩家赛事</h2><button className="plain" aria-expanded={createOpen} onClick={()=>setCreateOpen(v=>!v)}>{createOpen?'收起':'创建赛事'}</button></div>
    {createOpen&&<form onSubmit={create}><label>赛事名称<input name="name" required minLength={2} maxLength={40}/></label><label>赛制<select value={format} onChange={e=>setFormat(e.target.value)}>{Object.entries(formats).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label>
      <label>人数上限<input type="number" min={2} max={128} required value={cap} onChange={e=>setCap(Number(e.target.value))}/></label>
      {format==='swiss'&&<label>轮数<input type="number" name="rounds" defaultValue={3} required min={1} max={Math.min(12,cap-1)}/></label>}<button disabled={busy}>创建</button></form>}
    {cups.length?cups.map(c=><article key={c.id}><div><strong>{c.name}</strong><small>{formats[c.format]} · {stage[c.state]} · {c.registered} / {c.capacity} 人</small></div><button className="plain" aria-pressed={c.id===selected} onClick={()=>{if(c.id!==selected)show(c.id)}}>查看赛事</button></article>):<p>当前没有玩家赛事。</p>}
    </section>{detail&&cup&&<section aria-label="赛事详情"><div className="desk-heading"><div><small>{formats[cup.format]} · {stage[cup.state]}</small><h2>{cup.name}</h2></div>{cup.round>0&&<p>第 {cup.round} / {cup.rounds} 轮</p>}</div>
    <div className="row">
      {!mine&&cup.state==='registering'&&<button disabled={busy||cup.registered>=cup.capacity} onClick={()=>op('register')}>报名</button>}
      {mine&&cup.state==='checkin'&&!mine.checked&&<button disabled={busy} onClick={()=>op('checkin')}>签到</button>}
      {mine&&['registering','checkin'].includes(cup.state)&&<button className="plain" disabled={busy} onClick={()=>op('withdraw')}>撤回报名</button>}
      {cup.owner&&cup.state==='registering'&&<button disabled={busy} onClick={()=>op('open-checkin')}>截止报名，开放签到</button>}
      {cup.owner&&cup.state==='checkin'&&<button disabled={busy||checked<2} onClick={()=>op('start')}>开赛（{checked} 人已签到）</button>}
      {cup.owner&&['registering','checkin'].includes(cup.state)&&<button className="plain" disabled={busy} onClick={()=>{if(window.confirm('取消本次赛事并释放已签到的席位？'))op('cancel')}}>取消赛事</button>}
    </div>
    {detail.boards.length>0&&<><h3>分桌与赛果</h3>{Array.from(new Set(detail.boards.map(b=>b.round))).reverse().map(n=><details key={cup.id+n} open={n===cup.round}><summary>第 {n} 轮</summary>
      {detail.boards.filter(b=>b.round===n).map(b=><article key={b.board}><div><small>第 {b.board} 桌</small><strong>{b.a}{b.b?' 对 '+b.b:' · 轮空'}</strong></div>
        <span>{b.result==='a'?b.a+' 胜':b.result==='b'?b.b+' 胜':b.result==='draw'?'和局':b.result==='draw-seed'?'和局，按报名顺位晋级':b.result==='bye'?'轮空得分':'比赛中'}</span>
        {b.room&&!b.result&&<a className="play" href={roomLink(b.room)}>进入我的牌桌</a>}</article>)}</details>)}</>}
    <h3>{cup.round?'积分榜':'报名名单'}</h3>{detail.standings.length?<div className="desk-table"><table><thead><tr><th>名次</th><th>玩家</th><th>积分</th><th>对手分</th><th>状态</th></tr></thead><tbody>{detail.standings.map((e,i)=><tr key={e.seed} data-mine={e.mine}><td>{i+1}</td><th scope="row">{e.name}{e.mine?'（我）':''}</th><td>{e.halfPoints/2}</td><td>{e.opponentHalfPoints/2}</td><td>{e.eliminated?'已淘汰':e.checked?'已签到':'已报名'}</td></tr>)}</tbody></table></div>:<p>暂无报名。</p>}
    </section>}</div>
}
