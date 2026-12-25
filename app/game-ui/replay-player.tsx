'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { downloadReplay, parseReplay, replayByteLimit, type ReplayFile, type ReplayFrame, type ReplayMeta } from '../../lib/replay'
import { cardMeta } from '../../game/catalog'
import { portraitNames } from './public-portrait'
import { InkSheet } from './ink-sheet'
import { Icon, PortraitBadge } from './visuals'
import './replay.css'

type RoomRef={code:string;match:number;started:boolean}
type Card=NonNullable<ReplayFrame['last']>
const suits:Record<string,string>={红桃:'♥',黑桃:'♠',梅花:'♣',方块:'♦'}
function face(c:Card){return (suits[c.suit]??c.suit)+({0:'—',1:'A',11:'J',12:'Q',13:'K'}[c.rank]??c.rank)+' '+c.name}
const lineNames={log:'牌局',event:'结算',reveal:'亮牌',chat:'桌聊',emote:'表情',decision:'选择',look:'查看',hand:'手牌'}
async function online(room:RoomRef,match:number,signal:AbortSignal,progress:(n:number)=>void) {
  let after:number|null=-1,until:number|undefined,meta:ReplayMeta|undefined
  const frames:ReplayFrame[]=[]
  do {
    const res:Response=await fetch('/api/table',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op:'replay',code:room.code,matchNumber:match,after,until,scope:meta?.scope})})
    const data:{error?:string;meta:ReplayMeta;frames:ReplayFrame[];until:number;next:number|null}=await res.json()
    if(!res.ok)throw new Error(data.error||'读取回放失败。')
    if(!Array.isArray(data.frames)||!data.meta||(data.next!==null&&(!Number.isInteger(data.next)||data.next<=after!)))throw new Error('回放分段响应异常。')
    meta??=data.meta;until=data.until;after=data.next
    frames.push(...data.frames);progress(frames.length)
  } while(after!==null)
  return parseReplay({format:'ink-sanguosha-replay',version:1,meta,frames})
}
const cardDetails=createContext<{rules?:Record<string,string>;select:(c:Card)=>void}>({select:()=>{}})
function Cards({items}:{items:Card[]}) {
  const {rules,select}=useContext(cardDetails)
  if(!items.length)return <span className="rp-muted">无</span>
  return <span className="rp-cards">{items.map((c,i)=><button type="button" key={i} onClick={()=>select(c)} title={rules?.[c.name]??cardMeta[c.name]?.description??c.name}
    data-red={c.suit==='红桃'||c.suit==='方块'}>{face(c)}{c.printedName?'（'+c.printedName+'）':''}</button>)}</span>
}
function Viewer({file}:{file:ReplayFile}) {
  const [inspectedCard,seeCard]=useState<Card|null>(null)
  const [index,setIndex]=useState(0),[running,play]=useState(false),[speed,setSpeed]=useState(1)
  const [seat,inspect]=useState<number|null>(null),[allLog,showAll]=useState(false)
  const frames=file.frames,f=frames[index],p=f.players[seat??f.active],last=frames.length-1
  const turns=useMemo(()=>frames.flatMap((s,i)=>!i||s.round!==frames[i-1].round||s.active!==frames[i-1].active?[i]:[]),[frames])
  const history=useMemo(()=>allLog?frames.slice(0,index+1).flatMap(s=>s.lines):f.lines,[frames,index,f,allLog])
  useEffect(()=>{
    if(!running||index>=last)return
    const timer=setTimeout(()=>{setIndex(index+1);if(index+1>=last)play(false)},Math.max(500,Math.min(2200,frames[index+1].at-f.at))/speed)
    return ()=>clearTimeout(timer)
  },[running,index,last,frames,f.at,speed])
  function seek(i:number){play(false);seeCard(null);setIndex(Math.min(last,Math.max(0,i)))}
  const shown=f.shown
  const affected=new Set(f.lines.flatMap(l=>l.kind==='event'?[...(l.targets??[]),...(l.target===undefined?[]:[l.target])]:[]))
  return <cardDetails.Provider value={{rules:file.meta.cardText,select:c=>{play(false);seeCard(c)}}}>
    <div className="rp-info"><b>{file.meta.mode} · {f.players.length} 人</b><span>{file.meta.edition==='mobile'?'移动版':'经典版'} · {file.meta.ruleset} · {file.meta.draft}</span>
      <span>{file.meta.scope==='full'?'终局全知回放':'公开视角'} · {file.meta.complete?'已结束':'截至保存时'}</span></div>
    {file.meta.origin==='partial'&&<p className="rp-note">这局在回放功能启用前已开始，时间线从可恢复的记录起显示。</p>}
    <div className="rp-console"><div className="rp-caption"><strong>第 {f.round} 轮 · {f.phase}</strong>
      <span>{index+1} / {frames.length} 步</span></div>
      <input aria-label="回放进度" type="range" min="0" max={last} value={index} onChange={e=>seek(Number(e.target.value))}/>
      <div className="rp-controls"><button disabled={!index} onClick={()=>seek(index-1)}>上一步</button>
        <button className="rp-main-btn" disabled={!last} onClick={()=>{if(index===last)setIndex(0);play(!running)}}>{running?'暂停':'播放'}</button>
        <button disabled={index===last} onClick={()=>seek(index+1)}>下一步</button>
        <select aria-label="播放速度" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,1,2,4].map(n=><option key={n} value={n}>{n}×</option>)}</select>
        <select aria-label="跳到回合" value={turns.findLast(i=>i<=index)??0} onChange={e=>seek(Number(e.target.value))}>
          {turns.map(i=><option key={i} value={i}>{frames[i].round?'第 '+frames[i].round+' 轮 · '+(frames[i].active+1)+' 席':'开局 · '+frames[i].phase}</option>)}</select>
      </div></div>
    <section className="rp-board" aria-label="此刻牌桌"><div className="rp-stage">
      <div><small>{f.winner?'终局':f.phase}</small><h3>{f.winner||f.last?.name||f.phase}</h3><p>{f.players[f.active].name} 行动{f.pending!==null?' · 等待 '+f.players[f.pending].name:''}</p></div>
      <div className="rp-count">牌堆 <b>{f.deckCount}</b>　弃牌 <b>{f.discardCount}</b></div></div>
      {f.resolution.map((r,i)=><p className="rp-resolve" key={i}>{r}</p>)}
      {!!shown.length&&<div className="rp-reveals">{shown.map((s,i)=><div key={i}><strong>{s.title}</strong> <Cards items={s.cards}/><small>{[s.note,...s.captions??[]].filter(Boolean).join(' · ')}</small></div>)}</div>}
      <div className="rp-seats">{(f.tableOrder?.map(i=>f.players[i])??f.players).map(s=>{
        const names=portraitNames(s,file.meta.complete && (file.meta.scope==='full' || !!f.winner))
        const name=names.join(' · ')
        return <button key={s.seat} aria-pressed={s.seat===p.seat} onClick={()=>inspect(s.seat)} data-alive={s.alive} data-affected={affected.has(s.seat)}>
          <PortraitBadge names={names}/><span><small>{s.seat+1} 席 · {s.name}{s.seat===f.pending?' · 应答':s.seat===f.active?' · 行动':affected.has(s.seat)?' · 目标':''}</small><b>{name||'未明武将'}</b>
          <small>{s.role||'未公开'}　{s.alive?s.hp+'/'+s.maxHp+' 体力':'阵亡'}　手牌 {s.handCount}</small></span></button>
      })}</div></section>
    {inspectedCard&&<aside className="rp-carddetail" role="status"><div><b>{face(inspectedCard)}</b><p>{file.meta.cardText?.[inspectedCard.name]??cardMeta[inspectedCard.name]?.description??'无额外牌文'}</p></div><button onClick={()=>seeCard(null)} aria-label="收起牌文">收起</button></aside>}
    <div className="rp-columns"><section className="rp-panel"><h3>{p.seat+1} 席 · {p.name}</h3>
      <p>{[p.faction,p.role,p.flipped?'翻面':'',p.chained?'横置':''].filter(Boolean).join(' · ')}</p>
      <dl>{[['手牌',p.hand],['装备',p.equip],['判定',p.judge],...(p.piles??[]).map(v=>[v.name,v.cards])].map(([name,items])=><div key={String(name)}><dt>{String(name)}</dt><dd>{Array.isArray(items)?<Cards items={items as Card[]}/>:p.handCount+' 张 · 牌面未公开'}</dd></div>)}</dl>
      {(p.statuses??[]).map((s,i)=><p key={i}><b>{s.label} {s.value}</b>　{s.detail}</p>)}
      {!!p.skills.length&&<details><summary>武将技能（{p.skills.length}）</summary>{p.skills.map((s,i)=><p key={i}>{s}</p>)}</details>}
      {f.choice&&<details><summary>当时的决策</summary><p>{f.choice.prompt}</p><p>{f.choice.options.join(' ／ ')}</p>{f.choice.details?.map(s=><p key={s}>{s}</p>)}</details>}
      {f.zones&&<details><summary>牌堆顺序与处理区{f.zones.mercy?.length?' · 仁区':''}{f.zones.removed?.length?' · 移出游戏':''}</summary>
        {!!f.zones.removed?.length&&<p><b>移出游戏</b> <Cards items={f.zones.removed}/></p>}
        {!!f.zones.mercy?.length&&<p><b>仁区</b> <Cards items={f.zones.mercy}/></p>}
        {([['牌堆（顶 → 底）',f.zones.deck],['弃牌',f.zones.discard],['处理中',f.zones.table]] as const).map(([name,items])=><p key={name}><b>{name}</b> <Cards items={items}/></p>)}
      </details>}
      {f.score&&<details><summary>终局统计</summary>{f.score.map((s,i)=><p key={i}>{s}</p>)}</details>}
    </section><section className="rp-panel rp-journal"><h3>牌局记录</h3><label><input type="checkbox" checked={allLog} onChange={e=>showAll(e.target.checked)}/> 包含此前步骤</label>
      <ol key={String(allLog)+'-'+index}>{history.map((l,i)=><li key={i}><small>{lineNames[l.kind]}{l.seat!==undefined?' · '+(l.seat+1)+' 席':''}</small> {l.text}</li>)}</ol>
      {!history.length&&<p>此步等待玩家选择。</p>}</section></div>
  </cardDetails.Provider>
}

export default function ReplayPlayer({room,close}:{room?:RoomRef;close:()=>void}) {
  const [file,setFile]=useState<ReplayFile|null>(null),[match,setMatch]=useState(room?.match??1),[error,setError]=useState(''),[progress,setProgress]=useState('')
  const [loaded,setLoaded]=useState(0)
  const job=useRef<AbortController|null>(null),input=useRef<HTMLInputElement>(null)
  useEffect(()=>()=>job.current?.abort(),[])
  async function load(read:(signal:AbortSignal)=>Promise<ReplayFile>){
    job.current?.abort()
    const token=new AbortController();job.current=token
    setError('');setProgress('正在读取…')
    try{const result=await read(token.signal);if(!token.signal.aborted){setFile(result);setLoaded(n=>n+1)}}
    catch(e){if(!token.signal.aborted)setError(e instanceof Error?e.message:'无法读取回放。')}
    finally{if(!token.signal.aborted)setProgress('')}
  }
  function importFile(chosen?:File){
    if(!chosen)return
    void load(async()=>{
      if(chosen.size>replayByteLimit)throw new Error('请选择 96 MiB 以内的回放文件。')
      let data:unknown
      try{data=JSON.parse(await chosen.text())}catch{throw new Error('文件不是有效的回放 JSON。')}
      return parseReplay(data)
    })
  }
  return <InkSheet title="对局回放" close={close} className="rp-sheet">
    <header className="rp-header"><div><small>{file?'房间 '+file.meta.code+' · 第 '+file.meta.match+' 局':'墨阵牌谱'}</small><h2>对局回放</h2></div><button aria-label="关闭回放" onClick={close}><Icon name="close"/></button></header>
    <div className="rp-body"><div className="rp-source">
      {room&&<><label>房间 {room.code} <input type="number" min="1" max={room.match} value={match} aria-label="对局编号" onChange={e=>setMatch(Number(e.target.value))}/></label>
        <button disabled={!!progress||match<1||match>room.match||match===room.match&&!room.started} onClick={()=>void load(signal=>online(room,match,signal,n=>setProgress('已读取 '+n+' 步…')))}>读取房间回放</button></>}
      <input hidden ref={input} type="file" accept=".json,.sgsreplay,application/json" onChange={e=>{importFile(e.target.files?.[0]);e.target.value=''}}/>
      <button onClick={()=>input.current?.click()}>导入回放文件</button>
      <button onClick={()=>void load(async(signal)=>{
        const res=await fetch('/assets/replays/identity-example.json.gz',{signal})
        if(!res.ok)throw new Error('示例牌谱暂时无法读取。')
        const blob=await res.blob()
        const signature=new Uint8Array(await blob.slice(0,2).arrayBuffer())
        const decoded=signature[0]===31&&signature[1]===139?await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text():await blob.text()
        return parseReplay(JSON.parse(decoded))
      })}>观看示例对局</button>
      {file&&<button onClick={()=>{try{downloadReplay(file)}catch(e){setError(String(e))}}}>保存回放文件</button>}
    </div>{progress&&<p role="status">{progress}</p>}{error&&<p role="alert" className="rp-error">{error}</p>}
    {file?<Viewer key={loaded} file={file}/>:<div className="rp-empty">
      <Icon name="scroll" size={39}/><h3>打开一局牌谱</h3><p>{room?'读取房间里已经进行的步骤，或打开本地保存的牌局。':'选择从牌桌或终局战报保存的回放文件。'}</p><small>本地文件仅在此浏览器中读取。</small>
    </div>}</div>
  </InkSheet>
}
