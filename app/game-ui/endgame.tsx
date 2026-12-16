import { useState, type ReactNode } from 'react'
import {isCompetitive,tableModes} from '../../game/room-rules'
import { identityHero } from '../../game/catalog'
import { sideOf, type MatchStats } from '../../game/match-report'
import type { Game, Player } from './types'
import { heroImage, Icon, Portrait } from './visuals'
import { RevealTray } from './reveal-tray'
import './endgame.css'

const sides = ['主公与忠臣', '反贼', '内奸']
const teamClass = (side: string) => ['court', 'rebels', 'spy'][sides.indexOf(side)] || 'draw'
const label = (p: Player) => p.hero ? p.name + ' · ' + p.hero : p.name

function Effects({ stats, a, b, kingdoms }: { stats: MatchStats; a: Player; b: Player; kingdoms:boolean }) {
  const flow = stats.pairs.find(p => p.from === a.seat && p.to === b.seat)
  return <li data-from={a.seat} data-to={b.seat}>
    <div className="folio-route"><strong>{a.name}</strong><Icon name="arrow" size={15}/><strong>{b.name}</strong></div>
    <div><b>{flow?.hits || 0}</b> 次伤害 <i>／</i> <b>{flow?.damage || 0}</b> 点</div>
    {kingdoms&&<small>结算时已同势力　{flow?.alliedHits??0} 次 · {flow?.alliedDamage??0} 点</small>}
    <small>乐不思蜀置入 {flow?.placed || 0} 次 · 跳过出牌 {flow?.skipped || 0} 次</small>
    <small>兵粮置入 {flow?.shortages || 0} 次 · 跳过摸牌 {flow?.drawSkips || 0} 次 · 铁索横置 {flow?.chains || 0} 次</small>
  </li>
}

function Relations({ game, stats }: { game: Game; stats: MatchStats }) {
  const [mode, setMode] = useState('side')
  const [seat, setSeat] = useState(game.players.find(p => sideOf(p.role) === '主公与忠臣')?.seat ?? 0)
  const actor = game.players[seat]
  const peers = game.players.filter(p => p.seat !== seat && (mode === 'all' ||
    (mode === 'side' ? sideOf(p.role) === sideOf(actor.role) : p.faction === actor.faction)))
  return <section className="folio-section">
    <h2>交锋明细</h2>
    <div className="folio-filters">
      <label>查看角色<select value={seat} onChange={e => setSeat(Number(e.target.value))}>{game.players.map(p =>
        <option key={p.seat} value={p.seat}>{label(p)} · {p.role}</option>)}</select></label>
      <label>对照范围<select value={mode} onChange={e => setMode(e.target.value)}>
        <option value="side">{game.mode==='kingdoms'?'同一胜利阵营':'同身份阵营'}</option>{game.mode!=='kingdoms'&&<option value="faction">同武将势力</option>}<option value="all">所有其他角色</option>
      </select></label>
    </div>
    {peers.map(p => <article className="folio-exchange" key={p.seat} aria-label={actor.name+'与'+p.name+'的双向交锋'}>
      <ul><Effects stats={stats} a={actor} b={p} kingdoms={game.mode==='kingdoms'}/><Effects stats={stats} a={p} b={actor} kingdoms={game.mode==='kingdoms'}/></ul>
    </article>)}
    {!peers.length && <p className="folio-note">该范围内只有{actor.name}一人。</p>}
    <p className="folio-note">每笔实际伤害结算计一次。对方闪避或防止的伤害记零。乐不思蜀含国色转化，分别记录成功置入判定区与实际跳过出牌阶段的次数。</p>
  </section>
}

export function Endgame({ game, personal, code, back, inspect, children }: {
  children: ReactNode
  game: Game; personal?: number; code: string; back: () => void; inspect: (p: Player) => void
}) {
  const stats = game.report?.stats
  const competitive=!!game.mode&&isCompetitive(game.mode)
  const winner = competitive?game.winner!.replace(/胜利$/,''):game.winner!
  const teams=game.mode==='kingdoms'||competitive?[...new Set(game.players.map(p=>sideOf(p.role)))]:sides
  const draw = winner === '和局'
  const mine = game.players.find(p => p.seat === personal)
  const victors = game.players.filter(p => sideOf(p.role) === winner)
  const [tab,setTab] = useState('overview')
  return <main className="match-folio page-in" aria-label="终局战报">
    <div className="folio-nav"><span><Icon name="scroll" size={16}/> 终局战报 · 房号 {code}</span>
      <button className="text-action" onClick={back}><Icon name="back" size={16}/>回看牌桌</button></div>
    <header className={'folio-banner '+teamClass(winner)}>
      <div><div className="folio-kicker">{draw ? '此局战平' : mine ? sideOf(mine.role)===winner ? '你的阵营获胜' : '你的阵营落败' : ((game.mode?tableModes[game.mode]:'身份局')+'结算')}</div>
        <h1>{draw ? '和局' : winner+'获胜'}</h1>
        <p>{draw ? '本局无人获胜' : '胜方席位　'+victors.map(p=>p.name).join('、')}</p>
        <span className="folio-time">{game.players.length} 人{game.mode?tableModes[game.mode]:'身份场'}　·　第 {game.round} 轮{game.report && '　·　共 '+game.report.turns+' 个回合'}</span>
        <div className="folio-rematch">{children}</div>
      </div>
      {!draw && victors.length > 0 && <div className="folio-victors" aria-hidden="true">
        {victors.filter(p=>p.hero).slice(0,4).map(p=>
          <span key={p.seat} style={{ backgroundImage:'url("'+heroImage(p.hero)+'")' }}/>)}
      </div>}
      <span className="folio-seal" aria-hidden="true">{draw?'和':'胜'}</span>
    </header>
    {tab==='overview' && !!game.reveals?.length && <div className="folio-reveals">
      <RevealTray rows={game.reveals} players={game.players}/>
    </div>}
    <nav className="folio-tabs" aria-label="战报内容">{[
      ['overview','全场战绩'], ...(stats ? [['relations','交锋明细']] : []), ['log','牌局记录']
    ].map(([key,name])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>setTab(key)}>{name}</button>)}</nav>
    {stats?.sinceRound != null && <p className="folio-note partial">本局在更新前已开始。以下数字从第 {stats.sinceRound} 轮接续记录。</p>}
    {!stats && <p className="folio-note partial">这场旧局保存了胜负与身份，未保存逐次结算统计。</p>}
    {tab==='overview' && <>
      <section className="folio-section"><h2>阵营战绩</h2><div className="folio-teams">{teams.map(side=>{
        const members=game.players.filter(p=>sideOf(p.role)===side)
        const sum=(key:'dealt'|'taken'|'kills')=>members.reduce((n,p)=>n+(stats?.seats[p.seat]?.[key] || 0),0)
        return <article key={side} className={teamClass(side)}>
          <header><b>{side}</b>{winner===side && <small>胜方</small>}</header>
          <span>{members.length} 人 · {members.filter(p=>p.alive).length} 人存活</span>
          {stats && <p>伤害 {sum('dealt')} <i>／</i> 承伤 {sum('taken')} <i>／</i> 击杀 {sum('kills')}</p>}
        </article>
      })}</div></section>
      <section className="folio-section"><h2>{game.mode==='kingdoms'?'主副将与势力揭晓':competitive?'阵容':'身份揭晓'}</h2><div className="folio-roster">{game.players.map(p=>{
        const h=identityHero(p.hero, p.edition, p.heroId), s=stats?.seats[p.seat]
        return <article key={p.seat} className="folio-player" data-report-seat={p.seat}>
          <button className="folio-person" type="button" onClick={()=>inspect(p)} aria-label={'查看'+p.name+'的终局角色详情'}>
            {h && <Portrait index={h.portrait}/>}<span><small>第 {p.seat+1} 席 · {p.name}</small>
              <strong>{p.kingdom?[p.kingdom.head,p.kingdom.deputy].join(' · '):p.hero || '尚未选将'}</strong></span></button>
          <div className="folio-identity"><b className={teamClass(sideOf(p.role))}>{p.role}</b><span>{p.alive?'存活':'阵亡'} · {draw?'和局':sideOf(p.role)===winner?'胜':'负'}</span></div>
          {s && <dl>{[
            ['伤害',s.dealt],['承伤',s.taken],['击杀',s.kills],['治疗',s.healed],['摸牌',s.drawn],['遭雷击',s.lightning],
            ['乐置入',s.placed],['使人跳出牌',s.skipped],['自己跳出牌',s.sufferedSkips],
            ['兵粮置入',s.shortages??0],['使人跳摸牌',s.drawSkips??0],['铁索横置',s.chains??0]
          ].map(([name,v])=><div key={name}><dt>{name}</dt><dd>{v}</dd></div>)}</dl>}
        </article>
      })}</div>
      {stats && <p className="folio-note">伤害按来源结算，闪电计入受击者承伤。治疗计实际回复量，摸牌含起手。乐不思蜀与兵粮分别统计置入及实际跳阶段。铁索只统计用牌使目标从直立变成横置的次数。</p>}
      </section></>}
    {tab==='relations' && stats && <Relations game={game} stats={stats}/>}
    {tab==='log' && <section className="folio-section"><h2>牌局记录</h2><p className="folio-note">最近 {game.log.length} 条记录，最新在前。</p>
      <ol className="folio-log">{[...game.log].reverse().map((s,i)=><li key={i}>{s}</li>)}</ol></section>}
  </main>
}
