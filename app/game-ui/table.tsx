import { inverseProvider, supportsInverse } from '../../lib/inverse-model'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { TableDecision } from './table-decision'
const BottomCommandDeck=lazy(() => import('../../components/battle/BottomCommandDeck').then(m=>({default:m.BottomCommandDeck})))
const DeathWatch=lazy(() => import('./death-watch'))
import { Endgame } from './endgame'
import { DraftPicker, IdentityComposition } from './draft-picker'
import { RoundTable, useDecisionSeconds } from './round-table'
import { useCardBatch } from './multi-card-picker'
import {competitiveSummary,isCompetitive,tableModes} from '../../game/room-rules'
import {modeDeckSize} from './card-sources'
import { rulesetName } from '../../game/catalog'
import { Icon } from './visuals'
import type { Action, Dialog, Player, Room } from './types'
import { BattleViewport } from '../../components/battle/BattleViewport'
import './battle-layout.css'
import './battle-viewport.css'
import './command-deck.css'
import './table-decision.css'

type TableProps = {
  room: Room
  run: Action
  open: (d: Dialog) => void
  busy: boolean
  copy: () => void
}
const nums = ['一', '二', '三', '四', '五', '六', '七', '八']
function Numbered({ index }: { index: number }) {
  return <span className="seat-index">第{nums[index]}席</span>
}
function TableHeading({ room, copy, children }: { room: Room; copy: () => void; children?: ReactNode }) {
  return (
    <div className="table-heading">
      <div className="page-title">
        <div className="eyebrow">
          <span />
          {tableModes[room.mode??'identity']} · {room.edition==='mobile'?'移动版':'经典版'} · {room.size} 人 · {modeDeckSize(room.mode??'identity')} 张牌 · {room.mode==='kingdoms'?'同势力双将':room.mode==='duel1v1'?'十将轮选 · 首发与两名替补':room.mode==='team3v3'&&room.edition==='mobile'&&room.ruleset==='all'?'全部武将含国战明将 · 16 将轮选':(room.edition==='mobile'&&room.ruleset==='fame2015'?'一将成名2015':rulesetName(room.ruleset))+' · '+(room.draftMode==='free'?'自由选将':'标准抽选')}
        </div>
        <h1>{room.phase === 'lobby' ? '房间准备' : '对弈牌桌'}</h1>
        <div className="table-identity">{isCompetitive(room.mode)?<strong>{competitiveSummary[room.mode]}</strong>:room.mode==='kingdoms'?<strong>魏、蜀、吴、群与野心家</strong>:<IdentityComposition size={room.size} counts={room.roleCounts}/> }</div>
      </div>
      {children}
      <button className="room-code" onClick={copy} title="复制邀请链接">
        <span>房号</span>
        <b>{room.code}</b>
        <Icon name="copy" size={16} />
      </button>
    </div>
  )
}
export function Lobby({ room, run, open, busy, copy }: TableProps) {
  const filled = room.seats.filter((s) => s.kind !== 'empty').length
  const human = room.seats.some((s) => s.mine && s.kind === 'human')
  const needsBudget = (s: Room['seats'][number]) => s.kind === 'model' && s.provider !== inverseProvider && s.limit !== undefined && (s.calls ?? 0) >= s.limit
  const pendingModels = room.seats.filter(s=>s.needsKey || needsBudget(s))
  const canInverse = supportsInverse(room)
  const emptyCount = room.size - filled
  async function quickFillLocalAI() {
    const firstEmpty = room.seats.find((s) => s.kind === 'empty')
    if (!firstEmpty) return
    const index = firstEmpty.index
    const ok = await run('seat', { index, kind: 'model', provider: inverseProvider })
    if (ok && emptyCount > 1) {
      await run('fillModels', { index: firstEmpty.index })
    }
  }
  return (
    <div className="ready-room page-in">
      <TableHeading room={room} copy={copy} />
      <div className="lobby-top">
        <div>
          <span className="eyebrow light">
            <span />
            入席
          </span>
          <h2>{pendingModels.length ? '等待模型就绪' : filled === room.size ? '全员就位' : '虚席以待'}</h2>
          <div className="room-readiness" aria-label="席位准备进度">
            {room.seats.map(s => <i key={s.index} data-kind={s.needsKey || needsBudget(s) ? 'pending' : s.kind}/>)}
          </div>
          <p>{pendingModels.length ? pendingModels.map(s=>(s.index+1)+'号席').join('、')+' 待补全模型配置' : filled === room.size ? '所有席位已就绪' : '还可入座 '+(room.size-filled)+' 人'}</p>
        </div>
        <div className="seat-meter">
          <b>{filled}</b>
          <span> / {room.size} 席</span>
        </div>
      <div className="lobby-header-actions">
        <span>
          <Icon name={room.host ? 'crown' : 'eye'} size={17} />
          {room.host ? '你是房主' : human ? '已入座' : '旁观席'}
        </span>
        {room.host ? (
          <>
            {canInverse && emptyCount > 0 && (
              <button
                type="button"
                className="btn paper"
                disabled={busy}
                onClick={() => void quickFillLocalAI()}
                title="用墨阵 V16 Inverse 补满空席，无需 API Key"
              >
                <Icon name="chip" size={16} />
                一键补满墨阵 V16
              </button>
            )}
            <button
              className="btn primary"
              disabled={busy || filled !== room.size || pendingModels.length > 0}
              onClick={() => run('start')}
            >
              <Icon name="play" size={16} />
              开始对局
            </button>
          </>
        ) : (
          <span>等待房主开局</span>
        )}
      </div>
      </div>
      <div className="seat-grid">
        {room.seats.map((s) => (
          <article className={'lobby-seat kind-' + s.kind} key={s.index}>
            <div className="seat-top">
              <Numbered index={s.index} />
              {s.mine && <small>我的席位</small>}
            </div>
            <div className="seat-avatar">
              <Icon
                name={
                  s.kind === 'human'
                    ? 'user'
                    : s.kind === 'model'
                      ? 'chip'
                      : 'plus'
                }
                size={25}
              />
            </div>
            <h3>{s.kind === 'empty' ? '空席' : s.name}</h3>
            <p>
              {s.kind === 'model' ? (
                <>
                  {s.model}
                  <br />由 {s.ownerName} 提供
                  {s.needsKey && <strong className="model-setup-note">待补 API Key</strong>}
                  {needsBudget(s) && <strong className="model-setup-note">调用次数已用完</strong>}
                </>
              ) : s.kind === 'human' ? (
                '真人玩家'
              ) : (
                '待人入座'
              )}
            </p>
            <div className="seat-actions">
              {s.kind === 'empty' ? (
                <>
                  {!human && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run('seat', { index: s.index, kind: 'human' })
                      }
                    >
                      入座
                    </button>
                  )}
                  {canInverse && (
                    <button disabled={busy}
                      onClick={() => run('seat', { index: s.index, kind: 'model', provider: inverseProvider })}>
                      墨阵 V16
                    </button>
                  )}
                  {!room.dualCommand && <button
                    disabled={busy}
                    onClick={() => open({ type: 'model', index: s.index })}
                  >
                    接入模型
                  </button>}
                </>
              ) : s.mine ? (
                <>
                  {s.kind === 'model' && s.provider !== inverseProvider && (
                    <button
                      onClick={() => open({ type: 'model', index: s.index })}
                    >
                      {s.needsKey ? '重新接入' : needsBudget(s) ? '调整调用上限' : '配置'}
                    </button>
                  )}
                  <button
                    disabled={busy}
                    onClick={() =>
                      open({
                        type: 'confirm',
                        op: s.kind === 'model' ? 'revoke' : 'unseat',
                        index: s.index,
                      })
                    }
                  >
                    {s.kind === 'model' ? '撤销' : '离座'}
                  </button>
                </>
              ) : (
                <span>已入座</span>
              )}
            </div>
            {s.kind === 'model' && s.mine && !s.needsKey && filled < room.size && (
              <div className="fill-model-seats">
                <button type="button" disabled={busy}
                  onClick={() => run('fillModels', { index: s.index })}>
                  <Icon name="copy" size={14} />
                  填充其余 {room.size - filled} 个空席
                </button>
                <small>{s.provider === inverseProvider ? '每席独立判断，无需 API Key' : '沿用此模型，每席上限 ' + s.limit + ' 次'}</small>
              </div>
            )}
          </article>
        ))}
      </div>

    </div>
  )
}
export function Battle({
  room,
  run,
  open,
  busy,
  viewAs, openReplay,
}: TableProps & { viewAs: string; openReplay: () => void }) {
  const g = room.game!
  const [reviewTable, setReviewTable] = useState<string | null>(null)
  const seconds = useDecisionSeconds(room)
  const my = room.seats.find((s) => s.mine && s.kind === 'human' && (!room.dualCommand || s.index===room.controlledSeat))
  const p = g.players.find((player) => player.seat === my?.index)
  const watchedSeat = !p && viewAs !== '' && viewAs !== 'all'
    ? g.players.find((player) => player.seat === Number(viewAs))
    : undefined
  const suitGlyph: Record<string, string> = { 黑桃: '♠', 红桃: '♥', 梅花: '♣', 方块: '♦' }
  const rankGlyph: Record<number, string> = { 0: '—', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
  const fallen = room.phase === 'playing' && p?.alive === false
  const [dockChoice, setDockChoice] = useState<{key:string; open:boolean} | null>(null)
  const decision = room.decision
  const mine =
    !!decision &&
    my?.index === decision.seat &&
    !room.paused &&
    room.phase === 'playing'
  const blocked =
    room.blockedSeat === null ? null : room.seats[room.blockedSeat]
  const batch=useCardBatch(room.code+'/'+viewAs,mine?decision:null,busy,seconds===0,run)
  const act = (id: string) => {
    if (mine && !busy && decision && !batch)
      void run('act', { decisionId: decision.id, optionId: id })
  }
  const allyIndex=my&&room.mode==='team2v2'?3-my.index:undefined
  const ally=allyIndex!=null&&g.competition?{...g.competition.rosters[allyIndex],name:g.players[allyIndex].name}:undefined
  const heroPick=mine&&decision&&(decision.options[0]?.id.startsWith('hero:')||
    decision.options[0]?.id.startsWith('pick-general:')&&(room.mode==='team3v3'&&decision.options.every(o=>o.heroId)||room.mode==='duel1v1'&&room.edition==='mobile'))
  const targetOptions: Record<number, string> = {}
  if (mine && decision && !batch) {
    for (const option of decision.options) {
      if (option.targetSeat !== undefined)
        targetOptions[option.targetSeat] = option.id
    }
  }
  const choosingTarget = Object.keys(targetOptions).length > 0
  const dockKey = (decision?.id ?? 'idle') + ':' + (mine ? 'mine' : 'watch')
  const dockOpen = dockChoice?.key === dockKey ? dockChoice.open : !choosingTarget
  const inBattle = room.phase === 'playing' && g.phase !== '选将' && !!p
  function inspectPlayer(player: Player) {
    open({ type: 'player', index: player.seat })
  }
  const rematch = room.host ? (
    <button className="btn primary compact" type="button" disabled={busy}
      onClick={() => open({type:'confirm',op:'rematch'})}>
      <Icon name="play" size={15}/>再来一局
    </button>
  ) : <span className="rematch-wait">等待房主决定是否再来一局</span>
  if (room.phase === 'ended' && g.winner && reviewTable !== room.code) {
    return <Endgame game={g} code={room.code} personal={my?.index} back={() => setReviewTable(room.code)} inspect={inspectPlayer}>{rematch}<button className="btn" onClick={openReplay}>观看与保存回放</button></Endgame>
  }
  return (
    <BattleViewport>
      {room.phase==='ended' && <div className="battle-review-actions">
        <button onClick={() => setReviewTable(null)}><Icon name="flag" size={15}/>查看终局战报</button>{rematch}
      </div>}
      {room.paused && (
        <div className="pause-banner" role="status">
          <Icon name="time" />
          <div>
            <strong>牌局已暂停</strong>
            <p>{room.paused}</p>
          </div>
          {(!blocked || blocked.mine) && (
            <button
              className="btn paper compact"
              disabled={busy}
              onClick={() => run('resume')}
            >
              继续
            </button>
          )}
          {blocked?.mine && (
            <button
              className="btn paper compact"
              onClick={() => open({ type: 'model', index: blocked.index })}
            >
              调整模型
            </button>
          )}
        </div>
      )}
      {room.notice && <p className="room-notice">{room.notice}</p>}
      {heroPick&&decision&&<DraftPicker key={room.code+'/'+decision.id} decision={decision} duel={room.mode==='duel1v1'} free={room.draftMode==='free'} godZhaoyunEdition={room.game?.godZhaoyunEdition} seconds={seconds} busy={busy} confirm={act} ally={ally} onPreview={ally?(hero)=>run('preselect',{hero,decisionId:decision.id}):undefined}/>}
      <div className="battle-workspace">
        <div className="battle-field">
        <span className="field-deck" data-deck-anchor aria-label={'牌堆剩余 '+g.deckCount+' 张'} title="牌堆">
          <Icon name="stack" size={15}/><b>{g.deckCount}</b>
        </span>
        <RoundTable
          room={room}
          send={run}
          anchor={
            my?.index ??
            (viewAs !== '' && viewAs !== 'all' ? Number(viewAs) : 0)
          }
          personal={my?.index}
          focused={p?.seat ?? -1}
          viewKey={room.code + '/' + viewAs}
          viewAs={viewAs}
          seconds={seconds}
          targetOptions={targetOptions}
          inspect={inspectPlayer}
          choose={(player) => {
            const option = targetOptions[player.seat]
            if (option !== undefined) act(option)
            else {
              inspectPlayer(player)
            }
          }}
        />
        </div>
        {room.phase === 'playing' && (fallen || !!room.deathWatch?.incoming.length) &&
          <Suspense fallback={null}><DeathWatch room={room} fallen={fallen} run={run} busy={busy}/></Suspense>}
        {mine && p && decision && !heroPick && <TableDecision key={decision.id} room={room} player={p}
          decision={decision} batch={batch} seconds={seconds} busy={busy} act={act} run={run}/>}
          {p && (!fallen || mine) && g.phase !== '选将' && <div className="battle-console" data-dock-open={inBattle ? dockOpen : undefined}>
            <Suspense fallback={<div role="status">正在整理手牌…</div>}>
              <BottomCommandDeck player={p} decision={mine ? decision : null} batch={batch} busy={busy}
                act={act} inspectCard={card=>open({type:'card',index:card.id})}
                dockToggle={inBattle && <button className="dock-toggle" type="button" aria-expanded={dockOpen}
                  aria-controls="personal-hand-cards" aria-label={dockOpen ? '收起手牌' : '展开手牌'}
                  onClick={() => setDockChoice({key:dockKey,open:!dockOpen})}><Icon name="down" size={16}/></button>}/>
            </Suspense>
          </div>}
          {!p && watchedSeat && g.phase !== '选将' && (
            <section className="spectator-hand-dock" aria-label="观战手牌预览">
              <div className="spectator-hand-head">
                <strong>{watchedSeat.seat + 1}号 · {watchedSeat.hero || watchedSeat.name}</strong>
                <span>观战手牌 {watchedSeat.hand?.length ?? watchedSeat.handCount} 张</span>
              </div>
              {watchedSeat.hand && watchedSeat.hand.length > 0 ? (
                <div className="spectator-hand-strip">
                  {watchedSeat.hand.map((c) => (
                    <button key={c.id} type="button" className="spectator-hand-chip"
                      onClick={() => open({ type: 'card', index: c.id })}>
                      <small data-red={c.suit === '红桃' || c.suit === '方块' || undefined}>
                        {suitGlyph[c.suit] ?? ''}{rankGlyph[c.rank] ?? c.rank}
                      </small>
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="spectator-hand-empty">当前手牌为空或未公开。</p>
              )}
            </section>
          )}
      </div>
    </BattleViewport>
  )
}
