import {useEffect,useRef,useState} from 'react'
import {act,createGame,getDecision,view,type Game} from '../../game/engine'
import {chooseHeuristicOption} from '../../game/practice/bot'
import {challengeAct,challengeResult,lessons,startChallenge,weekly,weekOf} from '../../game/practice/challenges'
import {tableModes,competitiveSizes,type CompetitiveMode} from '../../game/room-rules'
import {PlatformShell} from './platform-shell'
import './practice.css'

type Challenge=(typeof lessons)[number]|ReturnType<typeof weekly>
type Run={game:Game;challenge?:Challenge;week?:string;choices:string[]}
type Entry={handle:string;turns:number;hpLoss:number;actions:number}
const available=['identity','military8','kingdoms','duel1v1','team2v2','team3v3'] as const
const names=['你','长明','夕照','飞白','行舟','灵均','青崖','疏影']
const modeDescriptions:Record<(typeof available)[number],string>={
  identity:'标准五人身份局，包含主公、忠臣、反贼与内奸，适合日常节奏与身份推理练习。',
  military8:'完整八人军争篇，启用全武将池与 160 张军争牌堆，考验大局控场与联动。',
  kingdoms:'六人经典国战，双将暗置与势力协同，注重亮将时机与珠联璧合。',
  duel1v1:'双人对决单挑模式，紧凑节奏下检验单将强度与手牌精算。',
  team2v2:'双人组队对抗，强调二四号位联动与集火配合。',
  team3v3:'三人统帅阵列，前锋与主帅分工明确，侧重阵型推进。',
}
function readLessons():string[]{try{return JSON.parse(localStorage.getItem('ink-practice-lessons-1')??'[]')}catch{return []}}

export default function Practice(){
  const [run,setRun]=useState<Run|null>(null),[version,update]=useState(0)
  const [mode,setMode]=useState<(typeof available)[number]>('identity'),[neural,setNeural]=useState(false)
  const [working,setWorking]=useState(false),[usedModel,setUsedModel]=useState(false),[notice,setNotice]=useState(''),[done,setDone]=useState(readLessons)
  const [ranking,setRanking]=useState<Entry[]>([]),[scoreState,setScoreState]=useState('')
  const still=useRef(0),week=weekOf(),puzzle=weekly(week)
  // Invalidate in-flight inference and posted scores when the player starts another board.
  function reset(next:Run|null){still.current++;setWorking(false);setUsedModel(false);setScoreState('');setNotice('');setRun(next);update(v=>nPlus(v))}
  function nPlus(v:number){return v+1}
  function playLocal(){
    const size=mode==='military8'?8:mode==='kingdoms'?6:mode==='identity'?5:competitiveSizes[mode as CompetitiveMode]
    const ruleset=mode==='military8'?'all':'standard'
    reset({game:createGame(names.slice(0,size),undefined,ruleset,'random',mode),choices:[]})
  }
  function lesson(challenge:Challenge,weeklyWeek?:string){reset({game:startChallenge(challenge.id),choices:[],challenge,week:weeklyWeek})}
  function refreshRanking(){
    fetch('/api/practice/weekly',{cache:'no-store'}).then(r=>r.ok?r.json() as Promise<{entries:Entry[]}>:null).then(r=>setRanking(r?.entries??[])).catch(()=>setRanking([]))
  }
  useEffect(refreshRanking,[])
  const outcome=run?.challenge?challengeResult(run.game,run.challenge.id):null
  const playing=run?.game,own=playing&&getDecision(playing,0),isMine=own?.seat===0
  useEffect(()=>{
    if(!run||run.challenge||run.game.winner||isMine)return
    let cancelled=false
    const serial=still.current,game=run.game
    const timer=setTimeout(async()=>{
      const d=getDecision(game);if(!d)return
      setWorking(true)
      try{
        let choice:string
        if(neural&&game.mode==='identity'){
          try{choice=await (await import('./practice-inference')).neuralChoice(game);if(!cancelled)setUsedModel(true)}
          catch{if(cancelled)return;setNeural(false);setNotice('本机未能加载推理模型，已使用本地策略继续。');choice=chooseHeuristicOption(game)}
        }else choice=chooseHeuristicOption(game)
        if(cancelled||serial!==still.current)return
        act(game,d.seat,d.id,choice);update(n=>n+1)
      }catch{if(!cancelled)setNotice('机器人行动失败，可返回练习场重新开局。')}
      finally{if(!cancelled)setWorking(false)}
    },150)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[run,version,neural,isMine])
  function choose(id:string){
    if(!run||!own||!isMine||outcome)return
    try{
      if(run.challenge){
        challengeAct(run.game,run.challenge.id,id);run.choices.push(id)
        if(!run.week&&challengeResult(run.game,run.challenge.id)==='win'){
          const completed=[...new Set([...done,run.challenge.id])]
          setDone(completed);try{localStorage.setItem('ink-practice-lessons-1',JSON.stringify(completed))}catch{}
        }
      }else act(run.game,0,own.id,id)
      update(n=>n+1)
    }catch{setNotice('操作已失效，请重新选择。')}
  }
  async function submit(){
    if(!run?.week)return
    const serial=still.current
    setScoreState('提交中')
    try{
      const response=await fetch('/api/practice/weekly',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({week:run.week,choices:run.choices})})
      const result=await response.json() as {error?:string}
      if(serial!==still.current)return
      setScoreState(response.ok?'成绩已验证，已保留个人最佳':result.error||'提交失败')
      if(response.ok)refreshRanking()
    }catch{if(serial===still.current)setScoreState('暂时无法连接排行榜。')}
  }
  const board=playing&&view(playing,0)
  const headingTitle = run?.challenge?.name??(run&&playing?.mode?tableModes[playing.mode]:'练习与残局')
  const headingSub = run?.challenge?.goal??(run?'本地对局 · 你执一号席':'和本机对手练牌，或从五道情景题与每周残局熟悉牌桌。')
  const pct=Math.round(done.length/5*100)
  const nextLessonIdx=lessons.findIndex(l=>!done.includes(l.id))
  return <PlatformShell active="practice" section="练习与残局" eyebrow="本地推演 · 自由练习、新手教学与周赛"
    title={headingTitle} subtitle={headingSub} edition="单机练习 · 本地推演"
    topbarExtra={run ? <button type="button" className="btn paper compact" onClick={()=>reset(null)}>返回练习场</button> : undefined}>
    {!run?<div className="practice-menu">
      <section className="stitch-card">
        <div className="practice-card-top">
          <div className="stitch-card-head">
            <h2>自由对局</h2>
            <span className="stitch-badge neutral">本机演练</span>
          </div>
          <div className="practice-field-group">
            <span className="practice-field-label">对局模式</span>
            <div className="practice-modes">{available.map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>setMode(m)}>{tableModes[m]}</button>)}</div>
          </div>
          {mode==='identity'&&<div className="practice-field-group">
            <span className="practice-field-label">AI 对手策略</span>
            <div className="practice-ai">
              <button type="button" aria-pressed={!neural} onClick={()=>setNeural(false)}><span>启发式策略</span><small>规则树 · 稳定</small></button>
              <button type="button" aria-pressed={neural} onClick={()=>setNeural(true)}><span>已训练 ONNX 模型</span><small>推荐 · 首次约 24 MB</small></button>
            </div>
          </div>}
          <div className="practice-mode-desc">
            <small>模式说明</small>
            <p>{modeDescriptions[mode]}</p>
          </div>
        </div>
        <button className="practice-primary" onClick={playLocal}>开始练习</button>
      </section>

      <section className="stitch-card">
        <div className="practice-card-top">
          <div className="stitch-card-head">
            <h2>新手教学 · {done.length} / 5 已完成</h2>
            <span className="stitch-badge">{pct}%</span>
          </div>
          <div className="practice-progress" aria-label={`教学进度 ${pct}%`}><i style={{width:pct+'%'}}/></div>
          <div className="practice-lesson-list">
            {lessons.map((l,i)=>{
              const isDone=done.includes(l.id)
              const pillCls=isDone?'lesson-pill done':i===nextLessonIdx?'lesson-pill next':'lesson-pill'
              return <button className="practice-row" onClick={()=>lesson(l)} key={l.id}>
                <span>{i+1}　{l.name}</span>
                <span className={pillCls}>{isDone?'已完成':'进入'}</span>
              </button>
            })}
          </div>
        </div>
        <div className="practice-card-foot">
          <span>完成全部五道情景题熟悉核心机制</span>
          <b>{done.length} / 5</b>
        </div>
      </section>

      <section className="stitch-card">
        <div className="practice-card-top">
          <div className="stitch-card-head">
            <h2>每周残局 · {puzzle.name}</h2>
            <span className="stitch-badge gold">{week} 起 · UTC</span>
          </div>
          <div className="practice-goal-box">
            <div className="practice-goal-label"><i aria-hidden="true"/>残局目标</div>
            <p>{puzzle.goal}</p>
          </div>
          <div className="practice-field-group">
            <div className="practice-rank-head">
              <h3>本周通关排行</h3>
              <span className="stitch-hint">{ranking.length?`共 ${ranking.length} 条记录`:'待挑战'}</span>
            </div>
            {ranking.length?<div className="practice-rank-wrap">
              <table>
                <thead><tr><th>玩家</th><th className="num">回合</th><th className="num">失血</th><th className="num">操作</th></tr></thead>
                <tbody>{ranking.map((r,i)=><tr key={i}><td>{i+1}. {r.handle}</td><td className="num">{r.turns}</td><td className="num">{r.hpLoss}</td><td className="num">{r.actions} 步</td></tr>)}</tbody>
              </table>
            </div>:<p className="stitch-hint">尚无已验证的通关成绩。</p>}
          </div>
        </div>
        <button className="practice-primary" onClick={()=>lesson(puzzle,week)}>开始挑战</button>
      </section>
    </div>
      :board&&<><section className="practice-table" aria-label="牌桌席位">{board.players.map(p=><article key={p.seat} data-active={board.active===p.seat} data-alive={p.alive}><small>{p.seat+1} 号席 · {p.name}</small><h3>{p.hero||'选将中'}</h3><span>{p.role??'身份未公开'} · {p.hp}/{p.maxHp} 体力</span><p>手牌 {p.handCount}{p.equip.length?' · '+p.equip.map(c=>c.name).join('、'):''}</p></article>)}</section>
      <section className="practice-command"><small>第 {board.round} 轮 · {board.phase}{usedModel&&neural?' · ONNX 本地推理':''}</small>
      {outcome||board.winner?<><h2>{outcome==='win'?'挑战成功':outcome==='lose'?'本次未完成':board.winner}</h2>{run.challenge&&<button onClick={()=>lesson(run.challenge!,run.week)}>再试一次</button>}
      {run.week&&outcome==='win'&&<button disabled={scoreState==='提交中'} onClick={submit}>提交本周成绩</button>}<p role="status">{scoreState}</p></>:<>
        <h2>{isMine?own?.prompt:working?'本地对手正在思考':'等待对手行动'}</h2>
        <div className="practice-options">{isMine&&own?.options.map(o=><button key={o.id} onClick={()=>choose(o.id)}>{o.label}</button>)}</div>
        <p>我的手牌　{board.players[0].hand?.map(c=>c.suit+c.rank+' '+c.name).join('　')||'无'}</p>
      </>}</section><details className="practice-log"><summary>牌局记录</summary><ol>{[...board.log].reverse().map((s,i)=><li key={i}>{s}</li>)}</ol></details></>}
      {notice&&<p role="status" className="notice">{notice}</p>}
    </PlatformShell>
}
