import {useEffect,useMemo,useState} from 'react'
import {heroes} from '../../game/catalog'
import {kingdomHeroes} from '../../game/kingdoms-catalog'
import {tableModes,type TableMode} from '../../game/room-rules'
import {Portrait} from '../../app/game-ui/visuals'
import {PlatformShell} from './platform-shell'

type Stat={mode:TableMode;size:number;role:string;hero:string;plays:number;wins:number;games:number;rate:number;pick:number;low:number;high:number}
type Pool={mode:TableMode;season:number;heroes:string[]}
type Faction='魏'|'蜀'|'吴'|'群'|'神'

const heroMeta=new Map<string,{faction:Faction;portrait:number}>()
for(const h of heroes)heroMeta.set(h.name,{faction:h.faction,portrait:h.portrait})
for(const h of kingdomHeroes){if(!heroMeta.has(h.name))heroMeta.set(h.name,{faction:h.faction,portrait:h.portrait})}

const factionOf=(name:string):Faction|''=>heroMeta.get(name)?.faction??''
const portraitOf=(name:string):number|undefined=>heroMeta.get(name)?.portrait
const factionClass=(f:Faction|'')=>f==='魏'?'f-wei':f==='蜀'?'f-shu':f==='吴'?'f-wu':f==='群'?'f-qun':f==='神'?'f-shen':'f-other'
const percent=(n:number)=>(100*n).toFixed(1)+'%'
const windows:[number,string][]=[[24,'24h'],[168,'7 天'],[720,'30 天'],[2160,'90 天']]
const podiumRanks=['榜首','榜眼','探花']

export default function Balance(){
  const [mode,setMode]=useState<TableMode>('identity'),[windowHours,setHours]=useState(168),[rows,setRows]=useState<Stat[]>([])
  const [pool,setPool]=useState<Pool>(),[names,setNames]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[adminOpen,setAdminOpen]=useState(false)

  useEffect(()=>{
    const cancel=new AbortController(),opts={signal:cancel.signal,cache:'no-store' as const}
    async function load(){
      const [s,b]=await Promise.all([fetch('/api/balance?mode='+mode+'&hours='+windowHours,opts),mode==='standard'?null:fetch('/api/balance/bans?mode='+mode,opts)])
      if(!s.ok||b&&!b.ok)throw Error('统计或赛季配置暂不可用。')
      const stats=await s.json() as {rows:Stat[]},newPool=b?await b.json() as Pool:undefined
      if(!cancel.signal.aborted){setRows(stats.rows);setPool(newPool);setNames(newPool?.heroes.join('、')??'');setError('')}
    }
    void load().catch(e=>{if(!cancel.signal.aborted)setError(e.message)})
    return ()=>cancel.abort()
  },[mode,windowHours])

  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(!pool||pool.mode!==mode)return
    const form=e.currentTarget,code=String(new FormData(form).get('otp')??'')
    setBusy(true);setNotice('')
    try {
      const r=await fetch('/api/admin/balance?mode='+mode,{method:'PUT',headers:{'Content-Type':'application/json','X-Ink-Admin-Code':code},
        body:JSON.stringify({season:pool.season,heroes:names.split(/[\s、,，]+/u).filter(Boolean)})})
      const data=await r.json() as Pool & {error?:string}
      if(!r.ok)throw Error(data.error||'配置未保存')
      setPool(data);setNames(data.heroes.join('、'));form.reset();setNotice('已保存，将在下一间新排位房生效。')
    }catch(e){setNotice((e as Error).message)}finally{setBusy(false)}
  }

  const totalPlays=rows.reduce((sum,r)=>sum+r.plays,0)
  const podium=useMemo(()=>[...rows].sort((a,b)=>(b.rate-a.rate)||(b.plays-a.plays)).slice(0,3),[rows])

  return <PlatformShell active="balance" section="将星榜" eyebrow="群雄点将录 · 胜率、出场与赛季禁令" title="将星榜" edition="赛季榜单 · 实时战报">
    <section className="game-panel filter-bar-panel">
      <div className="balance-filter-wrap">
        <div className="balance-filter-group">
          <span className="practice-field-label">战阵模式</span>
          <div className="game-chip-row" role="group" aria-label="选择战阵模式">
            {Object.entries(tableModes).map(([m,name])=>
              <button key={m} type="button" disabled={busy} className={'game-chip'+(mode===m?' active':'')} aria-pressed={mode===m} onClick={()=>setMode(m as TableMode)}>{name}</button>
            )}
          </div>
        </div>
        <div className="balance-filter-group">
          <span className="practice-field-label">战报周期</span>
          <div className="game-chip-row" role="group" aria-label="选择统计周期">
            {windows.map(([h,label])=>
              <button key={h} type="button" className={'game-chip'+(windowHours===h?' active':'')} aria-pressed={windowHours===h} onClick={()=>setHours(h)}>{label}</button>
            )}
          </div>
        </div>
      </div>
      {error&&<p role="alert" className="notice">{error}</p>}
    </section>

    {rows.length>=3&&<div className="podium-grid" aria-label="三甲名将">
      {podium.map((s,idx)=>{
        const f=factionOf(s.hero),pIdx=portraitOf(s.hero)
        return <article key={['pod',idx,s.hero,s.role].join('-')} className={'podium-card rank-'+(idx+1)}>
          <div className="podium-art">
            {pIdx!==undefined?<Portrait index={pIdx} className="podium-portrait"/>:<div className="podium-portrait fallback">{s.hero.slice(0,1)}</div>}
            <span className="podium-shade" aria-hidden="true"/>
            <span className="podium-rank-badge">{podiumRanks[idx]}</span>
            <span className={'faction-seal podium-faction '+factionClass(f)}>{f||s.hero.slice(0,1)}</span>
          </div>
          <div className="podium-meta">
            <div>
              <strong>{s.hero}</strong>
              <small>{s.size} 人 · {s.role}</small>
            </div>
            <div className="podium-stat">
              <b>{percent(s.rate)}</b>
              <small>胜率 · 出场 {percent(s.pick)}</small>
            </div>
          </div>
        </article>
      })}
    </div>}

    <section className="game-panel table-scroll-card">
      <div className="table-scroll-head">
        <div>
          <h2>全服将星胜率榜</h2>
          <span className="game-muted">按终局、身份与实际登场武将统计 · 95% 置信区间</span>
        </div>
        <span className="game-tag gold">{rows.length?`${rows.length} 条记录 · ${totalPlays.toLocaleString()} 人次`:'暂无战绩样本'}</span>
      </div>
      {rows.length?<div style={{overflowX:'auto'}}>
        <table>
          <thead>
            <tr>
              <th>武将</th>
              <th>人数 / 阵营</th>
              <th className="num">登场</th>
              <th className="num">胜场</th>
              <th className="num">出场率</th>
              <th>胜率</th>
              <th className="num">95% 置信区间</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(s=>{
              const f=factionOf(s.hero)
              return <tr key={[s.mode,s.role,s.hero,s.size].join('-')}>
                <th><span className={'faction-seal '+factionClass(f)}>{f||s.hero.slice(0,1)}</span><span className="hero-name">{s.hero}</span></th>
                <td>{s.size} 人 · {s.role}</td>
                <td className="num">{s.plays.toLocaleString()}</td>
                <td className="num">{s.wins.toLocaleString()}</td>
                <td className="num">{percent(s.pick)}</td>
                <td><span className="rate-bar-wrap"><span className="rate-bar"><i style={{width:Math.min(100,Math.round(s.rate*100))+'%'}}/></span><span className={s.rate>=0.52?'rate-strong':undefined}>{percent(s.rate)}</span></span></td>
                <td className="num game-muted">[{percent(s.low)}, {percent(s.high)}]</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>:<p className="tavern-empty-inline">当前区间尚无已汇总的战局记录。</p>}
    </section>

    {pool?.mode===mode&&<section className="game-panel ban-scroll-card">
      <div className="ban-scroll-top">
        <div className="ban-scroll-main">
          <div className="ban-scroll-title">
            <span className="ban-dot" aria-hidden="true"/>
            <h2>第 {pool.season} 赛季禁将令</h2>
          </div>
          <div className="ban-chips">
            {pool.heroes.length?pool.heroes.map(h=>{
              const f=factionOf(h)
              return <span key={h} className="ban-chip"><i aria-hidden="true"/>{h}{f?' · '+f:''}</span>
            }):<span className="game-muted">本模式本赛季未设禁将</span>}
          </div>
        </div>
        <button type="button" className="plain" aria-expanded={adminOpen} onClick={()=>setAdminOpen(v=>!v)}>
          {adminOpen?'收起配置':'管理员配置'}
        </button>
      </div>
      {adminOpen&&<div className="ban-admin-drawer">
        <form onSubmit={submit}>
          <label>禁用武将<input value={names} onChange={e=>setNames(e.target.value)} placeholder="以顿号分隔武将名"/></label>
          <label>动态验证码<input name="otp" type="password" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}/></label>
          <button disabled={busy}>保存本季名单</button>
        </form>
        {notice&&<p role="status" className="notice">{notice}</p>}
      </div>}
    </section>}
  </PlatformShell>
}
