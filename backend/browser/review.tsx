import {useEffect,useMemo,useState} from 'react'
import {parseReplay,replayByteLimit,type ReplayFile,type ReviewObservation} from '../../lib/replay'
import {useShellBridge} from '../../app/game-ui/shell-context'
import {PlatformShell} from './platform-shell'
import {synthesizeReviewObservation} from './review-synth'

type Prediction={index:number;value:number;beliefs:number[]}
const roles=['主公','忠臣','反贼','内奸']

export default function Review(){
  const bridge=useShellBridge()
  const [file,setFile]=useState<ReplayFile>(),[error,setError]=useState(''),[seat,setSeat]=useState(0)
  const [predictions,setPredictions]=useState<Prediction[]>([]),[selected,setSelected]=useState(0)
  const [retry,setRetry]=useState(0),[finished,setFinished]=useState(false)

  const {observations,isSynthesized}=useMemo(()=>{
    const map=new Map<number,ReviewObservation>()
    if(!file)return {observations:map,isSynthesized:false}
    for(let i=0;i<file.frames.length;i++){
      const rev=file.frames[i].review
      if(rev)map.set(i,rev)
    }
    if(map.size>0)return {observations:map,isSynthesized:false}

    let lastKey=''
    for(let i=0;i<file.frames.length;i++){
      const f=file.frames[i]
      const key=`${f.pending}|${f.round}|${f.phase}|${f.choice?.prompt??''}`
      if(key===lastKey)continue
      const obs=synthesizeReviewObservation(file.frames,i)
      if(obs){
        map.set(i,obs)
        lastKey=key
      }
    }
    return {observations:map,isSynthesized:map.size>0}
  },[file])

  const reviewId=new URLSearchParams(bridge?.search??location.search).get('review')??''
  useEffect(()=>{
    const controller=new AbortController(),id=reviewId
    async function load(){
      const r=await fetch('/api/career/replay/'+encodeURIComponent(id),{cache:'no-store',signal:controller.signal})
      if(!r.ok)throw Error(r.status===401?'请登录后查看自己的终局战绩。':'无法读取该战绩的录像。')
      const blob=await r.blob()
      if(blob.size>replayByteLimit)throw Error('录像超过本机复盘支持的大小。')
      const replay=parseReplay(JSON.parse(await blob.text()))
      if(!replay.meta.complete||replay.meta.scope!=='full')throw Error('本页需要已结束的完整牌谱。')
      if(!controller.signal.aborted){
        let firstSeat=replay.frames.find(f=>f.review)?.review?.seat
        if(firstSeat===undefined){
          const firstDecision=replay.frames.find(f=>!f.winner&&f.pending!==null&&f.round>=1)
          firstSeat=firstDecision?.pending??0
        }
        setSeat(firstSeat)
        setFile(replay)
      }
    }
    void load().catch(e=>{if(!controller.signal.aborted)setError(String(e.message??e))})
    return ()=>controller.abort()
  },[reviewId])

  const indices=useMemo(()=>{
    const out:number[]=[]
    observations.forEach((obs,idx)=>{if(obs.seat===seat)out.push(idx)})
    return out.sort((a,b)=>a-b)
  },[observations,seat])

  const seats=useMemo(()=>{
    const set=new Set<number>()
    observations.forEach(obs=>set.add(obs.seat))
    return set
  },[observations])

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
        const obs=observations.get(index)
        if(!obs)continue
        const result=await evaluateStep(obs)
        if(cancelled)return
        rows.push({index,...result})
        if(rows.length===1||rows.length%8===0){setPredictions([...rows]);await new Promise(resolve=>setTimeout(resolve,0))}
      }
      if(!cancelled){setPredictions(rows);setFinished(true)}
    }
    void analyze().catch(()=>{if(!cancelled)setError('本机未能完成模型推理。可重新加载模型。')})
    return ()=>{cancelled=true}
  },[indices,observations,file,retry])

  const current=predictions[selected],frame=current&&file?.frames[current.index]
  const delta=selected>0&&current?current.value-predictions[selected-1].value:null
  const high=predictions.reduce((best,p,i,a)=>i>0&&(best<1||Math.abs(p.value-a[i-1].value)>Math.abs(a[best].value-a[best-1].value))?i:best,-1)
  const players=file?.frames.at(-1)?.players??[]
  const min=Math.min(...predictions.map(p=>p.value)),max=Math.max(...predictions.map(p=>p.value))
  const xy=(v:number,i:number)=>[5+i/Math.max(1,predictions.length-1)*590,95-(v-min)/Math.max(0.0001,max-min)*88]

  return <PlatformShell active="review" section="模型复盘" eyebrow="终局复盘 · 战局推演与身份信念" title="模型复盘" edition="终局复盘 · 战局推演">
    {error&&<p role="alert" className="notice">{error} {file&&!!seats.size&&<button type="button" onClick={()=>setRetry(n=>n+1)}>重新推理</button>}</p>}
    {!file&&!error&&<p className="game-muted">正在读取终局牌谱…</p>}
    {file&&<><div className="review-banner">
      <div className="review-banner-meta">
        <span className="game-tag gold">{file.meta.mode}</span>
        <span>房号 {file.meta.code} · 第 {file.meta.match} 局</span>
        <strong className="review-winner">{file.frames.at(-1)?.winner}</strong>
      </div>
      {!!seats.size&&<span className={'game-tag '+(isSynthesized?'jade':'gold')}>{isSynthesized?'由完整牌谱实时还原观测':'原局实时采样'}</span>}
    </div>
      {!seats.size?<section className="game-panel"><div className="game-panel-head"><h2>暂无模型采样</h2></div><p>该牌谱未包含可供推演的回合前决策帧（如早期不完整录像或国战模式），请使用普通回放观看。</p></section>:<>
        <section className="game-panel">
          <div className="game-panel-head">
            <h2>局面价值曲线</h2>
            <label className="inline-field">回顾席位
              <select value={seat} onChange={e=>setSeat(Number(e.target.value))}>
                {players.filter(p=>seats.has(p.seat)).map(p=><option key={p.seat} value={p.seat}>{p.seat+1} 号席 · {p.name} · {p.hero}</option>)}
              </select>
            </label>
          </div>
          <p className="game-muted">价值网络评估当时局面胜算，曲线越高表示越有利于所选席位。</p>
          <p role="status" className="review-status">{finished?'推理已完成':error?'推理已中断':'本机正在推理'} · {predictions.length} / {indices.length} 个决策节点</p>
          {current&&frame&&<><div className="review-chart-box">
            <svg width="100%" height="140" viewBox="0 0 600 108" role="img" aria-label="所选席位各次决策的模型价值曲线">
              <defs><linearGradient id="valFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4fd1a5" stopOpacity="0.34"/><stop offset="100%" stopColor="#4fd1a5" stopOpacity="0.02"/></linearGradient></defs>
              {min<0&&max>0&&<line x1="5" x2="595" y1={xy(0,0)[1]} y2={xy(0,0)[1]} stroke="rgba(214,181,120,0.45)" strokeDasharray="4 4" strokeWidth="1"/>}
              {predictions.length>1&&<polygon points={`${xy(predictions[0].value,0)[0]},100 ${predictions.map((p,i)=>xy(p.value,i).join(',')).join(' ')} ${xy(predictions.at(-1)!.value,predictions.length-1)[0]},100`} fill="url(#valFill)"/>}
              <polyline points={predictions.map((p,i)=>xy(p.value,i).join(',')).join(' ')} fill="none" stroke="#4fd1a5" strokeWidth="2.4" strokeLinejoin="round"/>
              {high>0&&<circle cx={xy(predictions[high].value,high)[0]} cy={xy(predictions[high].value,high)[1]} r="4" fill="#d6b578"/>}
              <circle cx={xy(current.value,selected)[0]} cy={xy(current.value,selected)[1]} r="5.5" fill="#e05a47" stroke="#0f1815" strokeWidth="1.8"/>
            </svg>
          </div>
          <label className="review-scrubber">
            <span>第 {selected+1} / {predictions.length} 步决策</span>
            <input type="range" min={0} max={Math.max(0,predictions.length-1)} value={selected} onChange={e=>setSelected(Number(e.target.value))}/>
          </label>
          <div className="review-step-meta">
            <p>第 {frame.round} 轮 · {frame.phase} · {frame.choice?.prompt||'决策'}　<b className="review-val">{current.value.toFixed(3)}</b> {delta!=null&&<span className="game-muted">（较上步 {(delta>=0?'+':'')+delta.toFixed(3)}）</span>}</p>
            {high>0&&<button type="button" className="plain" onClick={()=>setSelected(high)}>查看价值变化最大处</button>}
          </div></>}
        </section>
        {current&&frame&&<section className="game-panel">
          <div className="game-panel-head"><h2>当时的身份判断矩阵</h2></div>
          <p className="game-muted">身份信念头仅依据该席当时公开可见情报推测全场身份，最右列为终局揭晓的真实身份。</p>
          <div style={{overflowX:'auto'}}>
            <table>
              <thead><tr><th>席位</th>{roles.map(r=><th className="num" key={r}>{r}</th>)}<th>实际身份</th></tr></thead>
              <tbody>{players.map(p=>{
                const relative=(p.seat-seat+players.length)%players.length
                return <tr key={p.seat}><th>{p.seat+1} · {p.name}</th>{roles.map((r,i)=>{const prob=current.beliefs[relative*4+i]??0;return <td key={r} className={prob>=0.5?'num belief-high':'num'}>{(100*prob).toFixed(0)}%</td>})}<td>{p.role}</td></tr>
              })}</tbody>
            </table>
          </div>
        </section>}</>}
    </>}
  </PlatformShell>
}
