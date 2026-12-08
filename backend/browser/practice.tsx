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
  function reset(next:Run|null){still.current++;setWorking(false);setUsedModel(false);setScoreState('');setNotice('');setRun(next);update(v=>v+1)}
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
  const headingTitle = run?.challenge?.name??(run&&playing?.mode?tableModes[playing.mode]:'演武残局')
  const headingSub = run?.challenge?.goal??(run?'本地推演 · 你执一号席':'自由点兵练手、闯五关教学或冲击本周残局破阵榜。')
  const pct=Math.round(done.length/5*100)
  const nextLessonIdx=lessons.findIndex(l=>!done.includes(l.id))
  return <PlatformShell active="practice" section="演武残局" eyebrow="兵法演武 · 单机对弈、五关试炼与周赛"
    title={headingTitle} subtitle={headingSub} edition="单机演武 · 本地推演"
    topbarExtra={run ? <button type="button" className="plain compact" onClick={()=>reset(null)}>返回练习场</button> : undefined}>
    {!run?<div className="arena-grid">
      <section className="arena-poster">
        <div className="poster-band cinnabar">
          <div>
            <span className="poster-kicker">点兵演练</span>
            <h2>自由对局</h2>
          </div>
          <span className="game-tag gold">本机对弈</span>
        </div>
        <div className="poster-body">
          <div className="practice-field-group">
            <span className="practice-field-label">战阵玩法</span>
            <div className="practice-modes">{available.map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>setMode(m)}>{tableModes[m]}</button>)}</div>
          </div>
          {mode==='identity'&&<div className="practice-field-group">
            <span className="practice-field-label">敌阵智囊</span>
            <div className="practice-ai">
              <button type="button" aria-pressed={!neural} onClick={()=>setNeural(false)}><span>启发式策略</span><small>规则树 · 稳定</small></button>
              <button type="button" aria-pressed={neural} onClick={()=>setNeural(true)}><span>已训练 ONNX 模型</span><small>推荐 · 约 24 MB</small></button>
            </div>
          </div>}
          <div className="practice-mode-desc">
            <small>战阵简述</small>
            <p>{modeDescriptions[mode]}</p>
          </div>
        </div>
        <div className="poster-foot">
          <button className="practice-primary" onClick={playLocal}>开始练习</button>
        </div>
      </section>

      <section className="arena-poster">
        <div className="poster-band jade">
          <div>
            <span className="poster-kicker">新手试炼</span>
            <h2>五关教学 · {done.length} / 5</h2>
          </div>
          <span className="game-tag jade">{pct}%</span>
        </div>
        <div className="poster-body">
          <div className="practice-progress" aria-label={`教学进度 ${pct}%`}><i style={{width:pct+'%'}}/></div>
          <div className="practice-lesson-list">
            {lessons.map((l,i)=>{
              const isDone=done.includes(l.id)
              const pillCls=isDone?'lesson-pill done':i===nextLessonIdx?'lesson-pill next':'lesson-pill'
              return <button className="practice-row" onClick={()=>lesson(l)} key={l.id}>
                <span>{i+1}　{l.name}</span>
                <span className={pillCls} aria-hidden="true">{isDone?'已破':'挑战'}</span>
              </button>
            })}
          </div>
        </div>
        <div className="poster-foot-note">
          <span>通关五道情景题熟悉墨阵基本法度</span>
          <b>{done.length} / 5</b>
        </div>
      </section>

      <section className="arena-poster">
        <div className="poster-band gold">
          <div>
            <span className="poster-kicker">每周残局擂台</span>
            <h2>{puzzle.name}</h2>
          </div>
          <span className="game-tag gold">{week}</span>
        </div>
        <div className="poster-body">
          <div className="practice-goal-box">
            <div className="practice-goal-label"><i aria-hidden="true"/>破局条件</div>
            <p>{puzzle.goal}</p>
          </div>
          <div className="practice-field-group">
            <div className="practice-rank-head">
              <h3>本周通关榜</h3>
              <span className="game-muted">{ranking.length?`共 ${ranking.length} 席`:'擂台待破'}</span>
            </div>
            {ranking.length?<div className="practice-rank-wrap">
              <table>
                <thead><tr><th>侠客</th><th className="num">回合</th><th className="num">失血</th><th className="num">步数</th></tr></thead>
                <tbody>{ranking.map((r,i)=><tr key={i}><td>{i+1}. {r.handle}</td><td className="num">{r.turns}</td><td className="num">{r.hpLoss}</td><td className="num">{r.actions}</td></tr>)}</tbody>
              </table>
            </div>:<p className="game-muted">尚无已验证的破局成绩，等待第一位破阵者。</p>}
          </div>
        </div>
        <div className="poster-foot">
          <button className="practice-primary" onClick={()=>lesson(puzzle,week)}>开始挑战</button>
        </div>
      </section>
    </div>
      :board&&<><section className="practice-table" aria-label="牌桌席位">{board.players.map(p=><article key={p.seat} data-active={board.active===p.seat} data-alive={p.alive}><small>{p.seat+1} 号席 · {p.name}</small><h3>{p.hero||'选将中'}</h3><span>{p.role??'身份未公开'} · {p.hp}/{p.maxHp} 体力</span><p>手牌 {p.handCount}{p.equip.length?' · '+p.equip.map(c=>c.name).join('、'):''}</p></article>)}</section>
      <section className="game-panel practice-command"><small className="game-muted">第 {board.round} 轮 · {board.phase}{usedModel&&neural?' · ONNX 本地推理':''}</small>
      {outcome||board.winner?<><h2>{outcome==='win'?'挑战成功':outcome==='lose'?'本次未完成':board.winner}</h2><div className="row">{run.challenge&&<button onClick={()=>lesson(run.challenge!,run.week)}>再试一次</button>}
      {run.week&&outcome==='win'&&<button className="primary" disabled={scoreState==='提交中'} onClick={submit}>提交本周成绩</button>}</div><p role="status">{scoreState}</p></>:<>
        <h2>{isMine?own?.prompt:working?'本地对手正在思考':'等待对手行动'}</h2>
        <div className="practice-options">{isMine&&own?.options.map(o=><button key={o.id} onClick={()=>choose(o.id)}>{o.label}</button>)}</div>
        <p className="practice-hand-readout">我的手牌：{board.players[0].hand?.map(c=>c.suit+c.rank+' '+c.name).join('　')||'无'}</p>
      </>}</section><details className="practice-log"><summary>牌局战报</summary><ol>{[...board.log].reverse().map((s,i)=><li key={i}>{s}</li>)}</ol></details></>}
      {notice&&<p role="status" className="notice">{notice}</p>}
    </PlatformShell>
}
