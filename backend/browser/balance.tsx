import {useEffect,useState} from 'react'
import {heroes} from '../../game/catalog'
import {kingdomHeroes} from '../../game/kingdoms-catalog'
import {tableModes,type TableMode} from '../../game/room-rules'
import {PlatformShell} from './platform-shell'

type Stat={mode:TableMode;size:number;role:string;hero:string;plays:number;wins:number;games:number;rate:number;pick:number;low:number;high:number}
type Pool={mode:TableMode;season:number;heroes:string[]}
type Faction='魏'|'蜀'|'吴'|'群'|'神'

const heroFaction=new Map<string,Faction>()
for(const h of heroes)heroFaction.set(h.name,h.faction)
for(const h of kingdomHeroes)heroFaction.set(h.name,h.faction)

const factionOf=(name:string):Faction|''=>heroFaction.get(name)??''
const factionClass=(f:Faction|'')=>f==='魏'?'f-wei':f==='蜀'?'f-shu':f==='吴'?'f-wu':f==='群'?'f-qun':f==='神'?'f-shen':'f-other'
const percent=(n:number)=>(100*n).toFixed(1)+'%'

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

  return <PlatformShell active="balance" section="武将胜率" eyebrow="全服数据 · 胜率、出场率与赛季禁将" title="武将统计" edition="赛季统计 · 全服汇总">
    <section className="stitch-card stitch-toolbar">
      <div className="stitch-toolbar-row">
        <div className="row">
          <label className="inline-field">对局模式
            <select disabled={busy} value={mode} onChange={e=>setMode(e.target.value as TableMode)}>
              {Object.entries(tableModes).map(([m,name])=><option key={m} value={m}>{name}</option>)}
            </select>
          </label>
          <label className="inline-field">统计周期
            <select value={windowHours} onChange={e=>setHours(Number(e.target.value))}>
              <option value={24}>近 24 小时</option>
              <option value={168}>近 7 天</option>
              <option value={720}>近 30 天</option>
              <option value={2160}>近 90 天</option>
            </select>
          </label>
        </div>
        <p className="stitch-method">按终局、身份和实际登场武将计数 · 95% 置信区间统计</p>
      </div>
      {error&&<p role="alert" className="notice">{error}</p>}
    </section>

    <section className="stitch-card stitch-table-card">
      <div className="stitch-table-head">
        <h2>全服武将胜率榜</h2>
        <span className="stitch-hint">{rows.length?`共收录 ${rows.length} 条记录 · 样本总计 ${totalPlays.toLocaleString()} 人次`:'该区间暂无样本'}</span>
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
                <td className="num stitch-hint">[{percent(s.low)}, {percent(s.high)}]</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>:<p className="stitch-empty">该区间尚无已汇总的对局。</p>}
    </section>

    {pool?.mode===mode&&<section className="stitch-card stitch-ban-card">
      <div className="stitch-ban-top">
        <div className="stitch-ban-main">
          <div className="stitch-ban-title">
            <span className="ban-dot" aria-hidden="true"/>
            <h2>第 {pool.season} 赛季禁将名单</h2>
          </div>
          <div className="ban-chips">
            {pool.heroes.length?pool.heroes.map(h=>{
              const f=factionOf(h)
              return <span key={h} className="ban-chip"><i aria-hidden="true"/>{h}{f?' · '+f:''}</span>
            }):<span className="stitch-hint">该玩法当前没有禁将</span>}
          </div>
        </div>
        <button type="button" className="plain" aria-expanded={adminOpen} onClick={()=>setAdminOpen(v=>!v)}>
          {adminOpen?'收起配置':'管理员配置'}
        </button>
      </div>
      {adminOpen&&<div className="stitch-admin-drawer">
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
