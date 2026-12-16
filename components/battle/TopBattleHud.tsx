'use client'
import { inverseProvider } from '../../lib/inverse-model'
import {competitiveSummary,isCompetitive} from '../../game/room-rules'

import { useState } from 'react'
import { rulesetName } from '../../game/catalog'
import { roleCounts, roles, tableModes } from '../../game/room-rules'
import { modeDeckSize } from '../../app/game-ui/card-sources'
import { IdentityComposition } from '../../app/game-ui/draft-picker'
import { InkSheet } from '../../app/game-ui/ink-sheet'
import { MotionPreferenceControl } from '../../app/game-ui/motion-preference'
import { Icon } from '../../app/game-ui/visuals'
import type { Dialog, Room } from '../../app/game-ui/types'
import { BattleSideDrawer } from './BattleSideDrawer'

const phases = ['准备', '判定', '摸牌', '出牌', '弃牌', '结束']

export function TopBattleHud({ room, copy, home, open, view, setView, openReplay }: {
  room: Room
  openReplay: () => void
  copy: () => void
  home: () => void
  open: (dialog: Dialog) => void
  view: string
  setView: (view: string) => void
}) {
  const [menu, setMenu] = useState(false)
  const [takingBack,setTakingBack]=useState(false),[takeError,setTakeError]=useState('')
  const trustee=room.phase==='playing'&&room.platformMatchId&&room.seats.some(s=>s.mine&&s.trustee)
  async function takeBack(){
    setTakingBack(true);setTakeError('')
    try{
      const resp=await fetch('/api/match/reclaim',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:room.platformMatchId})})
      if(!resp.ok){const e=await resp.json() as {error?:string};throw Error(e.error||'暂时无法收回席位。')}
    }catch(e){setTakeError(e instanceof Error?e.message:'连接失败，请重试。')}finally{setTakingBack(false)}
  }
  const game = room.game!
  const phase = phases.findIndex(label => game.phase === label + '阶段')
  const mode = room.mode ?? 'identity'
  const counts = mode === 'kingdoms' || isCompetitive(mode) ? undefined : room.roleCounts ?? roleCounts(room.size)
  const myModels = room.seats.filter(seat => seat.mine && seat.kind === 'model' && seat.provider !== inverseProvider)
  const operate = (dialog: Dialog) => { setMenu(false); open(dialog) }
  return <>
    <button className="hud-icon hud-room-menu" aria-label="房间操作" title="房间操作" aria-expanded={menu}
      aria-haspopup="dialog" onClick={() => setMenu(true)}><Icon name="menu" size={18}/></button>
    <button type="button" className="hud-match-name" title="查看本局配置" onClick={() => setMenu(true)}>
      <span aria-hidden="true" className="hud-seal">墨</span><b>{tableModes[mode]}</b><small>{room.size}人</small>
    </button>
    <div className="hud-play-state">
    {counts && <div className="hud-roles" aria-label={menu ? undefined : '全桌身份构成'}>
      {roles.map(role=><span key={role} title={role+' '+counts[role]}><i aria-hidden="true">{role[0]}</i>
        <span className="ink-visually-hidden">{role} </span><b>{counts[role]}</b></span>)}
    </div>}
    <div className="hud-phase-track" aria-label={'回合阶段 · ' + game.phase}>
      {phases.map((label, i) => <span key={label} aria-current={i===phase?'step':undefined}
        data-complete={phase >= 0 && i < phase || undefined}>{label}</span>)}
    </div>
    </div>
    <div className="hud-counters"><span title="当前轮次">第 <b>{game.round}</b> 轮</span>
      <span data-deck-anchor title="牌堆"><Icon name="stack" size={14}/> <b>{game.deckCount}</b></span>
      <span title="弃牌堆">弃 <b>{game.discardCount}</b></span></div>
    <button className="hud-code" title="复制房间邀请链接" aria-label={'复制房号 ' + room.code} onClick={copy}>{room.code}<Icon name="copy" size={13}/></button>
    <span className="hud-tools-slot" data-board-tools-host=""/>
    {trustee&&<button className="hud-code" disabled={takingBack} onClick={()=>void takeBack()}>取消托管</button>}
    {trustee&&takeError&&<span role="alert">{takeError}</span>}
    <BattleSideDrawer game={game}/>
    {menu && <InkSheet title="房间操作" className="battle-settings-sheet" close={() => setMenu(false)}>
      <div className="drawer-head"><div><small>房间 {room.code}</small><h2>{tableModes[mode]} · {room.size} 人</h2></div>
        <button data-initial-focus type="button" aria-label="关闭" onClick={() => setMenu(false)}><Icon name="close"/></button></div>
      <section className="table-heading"><p className="eyebrow">{modeDeckSize(mode)} 张牌 · {rulesetName(room.ruleset)} · {room.draftMode==='free'?'自由选将':'标准抽选'}</p>
        {isCompetitive(mode)?<p>{competitiveSummary[mode]}</p>:mode==='kingdoms' ? <p>同势力双将 · 魏、蜀、吴、群与野心家</p> : <IdentityComposition size={room.size} counts={room.roleCounts}/>}
        <p>第 {game.round} 轮 · {game.phase} · 牌堆 {game.deckCount} · 弃牌 {game.discardCount}</p></section>
      <section className="hud-room-settings"><MotionPreferenceControl placement="sidebar"><Icon name="bolt" size={16}/></MotionPreferenceControl>
        {room.pureAI && mode !== 'kingdoms' && <label>观战视角 <select aria-label="观战视角" value={view} onChange={e => setView(e.target.value)}>
          <option value="">公开视角</option>{room.seats.map(s => <option key={s.index} value={s.index}>{s.name} · {s.index+1}席</option>)}
          <option value="all">全局明牌</option></select></label>}</section>
      {myModels.length > 0 && <section><h3>我的模型席位</h3>{myModels.map(s => <div className="hud-model-row" key={s.index}>
        <span>{s.name} · {s.calls ?? 0}/{s.limit} 次</span><button onClick={() => operate({ type:'confirm', op:'revoke', index:s.index })}>撤销凭据</button>
      </div>)}</section>}
      <footer><button onClick={() => { setMenu(false); home() }}><Icon name="back" size={15}/>返回大厅</button>
        <button onClick={()=>{setMenu(false);openReplay()}}><Icon name="scroll" size={15}/>观看与保存回放</button>
        {room.hasRuleJournal&&<a href={'/api/table/journal/'+room.code+'/'+(room.matchNumber??1)}>下载规则重演日志</a>}
        {room.platformMatchId?<a href="?platform=1&desk=match">管理匹配席位</a>:<>
          <button onClick={copy}><Icon name="copy" size={15}/>复制邀请</button>
          <button onClick={() => operate({ type:'confirm', op:'leave' })}>离开房间</button>
          {room.host && <button className="hud-danger" onClick={() => operate({ type:'confirm', op:'close' })}>解散房间</button>}</>}</footer>
    </InkSheet>}
  </>
}
