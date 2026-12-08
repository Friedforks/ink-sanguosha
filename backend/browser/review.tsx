import {useEffect,useMemo,useState} from 'react'
import {parseReplay,replayByteLimit,type ReplayFile} from '../../lib/replay'
import {PlatformShell} from './platform-shell'

type Prediction={index:number;value:number;beliefs:number[]}
const roles=['主公','忠臣','反贼','内奸']
export default function Review(){
  const [file,setFile]=useState<ReplayFile>(),[error,setError]=useState(''),[seat,setSeat]=useState(0)
  const [predictions,setPredictions]=useState<Prediction[]>([]),[selected,setSelected]=useState(0)
  const [retry,setRetry]=useState(0),[finished,setFinished]=useState(false)
  useEffect(()=>{
    const controller=new AbortController(),id=new URLSearchParams(location.search).get('review')??''
    async function load(){
      const r=await fetch('/api/career/replay/'+encodeURIComponent(id),{cache:'no-store',signal:controller.signal})
      if(!r.ok)throw Error(r.status===401?'请登录后查看自己的终局战绩。':'无法读取该战绩的录像。')
      const blob=await r.blob()
      if(blob.size>replayByteLimit)throw Error('录像超过本机复盘支持的大小。')
      const replay=parseReplay(JSON.parse(await blob.text()))
      if(!replay.meta.complete||replay.meta.scope!=='full')throw Error('本页需要已结束的完整牌谱。')
      if(!controller.signal.aborted){setSeat(replay.frames.find(f=>f.review)?.review?.seat??0);setFile(replay)}
    }
    void load().catch(e=>{if(!controller.signal.aborted)setError(String(e.message??e))})
    return ()=>controller.abort()
  },[])
  const indices=useMemo(()=>file?.frames.flatMap((f,i)=>f.review?.seat===seat?[i]:[])??[],[file,seat])
  const seats=useMemo(()=>new Set(file?.frames.flatMap(f=>f.review?[f.review.seat]:[])),[file])
  useEffect(()=>{
    if(!file||!indices.length)return
    let cancelled=false
    async function analyze(){
      const {evaluateStep}=await import('./review-inference')
      if(cancelled)return
      setPredictions([]);setSelected(0);setFinished(false);setError('')
      const rows:Prediction[]=[]
      for(const index of indices){
        if(cancelled)return
        const result=await evaluateStep(file!.frames[index].review!)
        if(cancelled)return
        rows.push({index,...result})
        if(rows.length===1||rows.length%8===0){setPredictions([...rows]);await new Promise(resolve=>setTimeout(resolve,0))}
      }
      if(!cancelled){setPredictions(rows);setFinished(true)}
    }
    void analyze().catch(()=>{if(!cancelled)setError('本机未能完成模型推理。可重新加载模型。')})
    return ()=>{cancelled=true}
  },[indices,file,retry])
  const current=predictions[selected],frame=current&&file?.frames[current.index]
  const delta=selected>0&&current?current.value-predictions[selected-1].value:null
  const high=predictions.reduce((best,p,i,a)=>i>0&&(best<1||Math.abs(p.value-a[i-1].value)>Math.abs(a[best].value-a[best-1].value))?i:best,-1)
  const players=file?.frames.at(-1)?.players??[]
  const min=Math.min(...predictions.map(p=>p.value)),max=Math.max(...predictions.map(p=>p.value))
  const xy=(v:number,i:number)=>[5+i/Math.max(1,predictions.length-1)*590,95-(v-min)/Math.max(0.0001,max-min)*88]
  return <PlatformShell active="review" section="模型复盘" eyebrow="终局复盘 · 价值曲线与身份信念" title="模型复盘" edition="终局复盘 · 模型推演">
    {error&&<p role="alert" className="notice">{error} {file&&!!seats.size&&<button onClick={()=>setRetry(n=>n+1)}>重新推理</button>}</p>}
    {!file&&!error&&<p>正在读取终局牌谱…</p>}
    {file&&<><p className="stitch-hint">{file.meta.mode} · 房号 {file.meta.code} · 第 {file.meta.match} 局 · {file.frames.at(-1)?.winner}</p>
      {!seats.size?<section className="stitch-card"><div className="stitch-card-head"><h2>暂无模型采样</h2></div><p>新版 Go 牌桌会为五人身份局保存决策时的观察。旧录像及其他玩法可使用普通回放。</p></section>:<>
        <section className="stitch-card"><div className="stitch-card-head"><h2>局面价值</h2><label className="inline-field">回顾席位<select value={seat} onChange={e=>setSeat(Number(e.target.value))}>{players.filter(p=>seats.has(p.seat)).map(p=><option key={p.seat} value={p.seat}>{p.seat+1} 号席 · {p.name} · {p.hero}</option>)}</select></label></div><p>价值网络参考当时的完整局面，分数越高表示越有利于当前所选席位。相邻点之间可能包含多人的行动。</p>
        <p role="status">{finished?'已完成':error?'推理已中断':'本机正在推理'} · {predictions.length} / {indices.length} 个决策</p>
        {current&&frame&&<><svg width="100%" height="120" viewBox="0 0 600 108" role="img" aria-label="所选席位各次决策的模型价值曲线">
          <defs><linearGradient id="valFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2f6b57" stopOpacity="0.24"/><stop offset="100%" stopColor="#2f6b57" stopOpacity="0.02"/></linearGradient></defs>
          {min<0&&max>0&&<line x1="5" x2="595" y1={xy(0,0)[1]} y2={xy(0,0)[1]} stroke="#c9b896" strokeDasharray="4 4" strokeWidth="1"/>}
          {predictions.length>1&&<polygon points={`${xy(predictions[0].value,0)[0]},100 ${predictions.map((p,i)=>xy(p.value,i).join(',')).join(' ')} ${xy(predictions.at(-1)!.value,predictions.length-1)[0]},100`} fill="url(#valFill)"/>}
          <polyline points={predictions.map((p,i)=>xy(p.value,i).join(',')).join(' ')} fill="none" stroke="#2f6b57" strokeWidth="2.2" strokeLinejoin="round"/>
          {high>0&&<circle cx={xy(predictions[high].value,high)[0]} cy={xy(predictions[high].value,high)[1]} r="3.5" fill="#b99d69"/>}
          <circle cx={xy(current.value,selected)[0]} cy={xy(current.value,selected)[1]} r="5" fill="#a44031" stroke="#fffbef" strokeWidth="1.5"/></svg>
        <label>第 {selected+1} 个决策<input type="range" min={0} max={Math.max(0,predictions.length-1)} value={selected} onChange={e=>setSelected(Number(e.target.value))}/></label>
        <p>第 {frame.round} 轮 · {frame.phase} · {frame.choice?.prompt}　<b>{current.value.toFixed(3)}</b> {delta!=null&&'（较上次 '+(delta>=0?'+':'')+delta.toFixed(3)+'）'}</p>
        {high>0&&<button onClick={()=>setSelected(high)}>查看价值变化最大处</button>}</>}</section>
        {current&&frame&&<section className="stitch-card"><div className="stitch-card-head"><h2>当时的身份判断</h2></div><p>身份信念头只接收该席当时可见的信息。右侧显示终局公开身份。</p>
          <div style={{overflowX:'auto'}}><table><thead><tr><th>席位</th>{roles.map(r=><th key={r}>{r}</th>)}<th>实际身份</th></tr></thead><tbody>{players.map(p=>{
            const relative=(p.seat-seat+players.length)%players.length
            return <tr key={p.seat}><th>{p.seat+1} · {p.name}</th>{roles.map((r,i)=>{const prob=current.beliefs[relative*4+i];return <td key={r} className={prob>=0.5?'belief-high':undefined}>{(100*prob).toFixed(0)}%</td>})}<td>{p.role}</td></tr>
          })}</tbody></table></div></section>}</>}
    </>}
  </PlatformShell>
}
