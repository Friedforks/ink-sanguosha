import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {HarvestChoice} from './reveal-tray'
import { useHandMotion } from './hand-motion'
import { Endgame } from './endgame'
import { DraftPicker, IdentityComposition } from './draft-picker'
import { RoundTable, Timer, useDecisionSeconds } from './round-table'
import { PersonalStatuses } from './player-statuses'
import { BatchProgress, useCardBatch } from './multi-card-picker'
import {KingdomDraft} from './kingdom-table'
import {seatHero} from '../../game/seat-skills'
import {tableModes} from '../../game/room-rules'
import {modeDeckSize} from './card-sources'
import { heroes, rulesetName } from '../../game/catalog'
import { HandCard, optionCard, playerState } from './player-cards'
import { SkillControls, skillOwnsOption } from './skill-controls'
import { Camp } from './library'
import { Icon, Portrait } from './visuals'
import type { Action, Dialog, Player, Room } from './types'
import './battle-layout.css'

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
          {tableModes[room.mode??'identity']} · {room.size} 人 · {modeDeckSize(room.mode??'identity')} 张牌 · {room.mode==='kingdoms'?'同势力双将':rulesetName(room.ruleset)+' · '+(room.draftMode==='free'?'自由选将':'标准抽选')}
        </div>
        <h1>{room.phase === 'lobby' ? '房间准备' : '对弈牌桌'}</h1>
        <div className="table-identity">{room.mode==='kingdoms'?<strong>魏、蜀、吴、群与野心家</strong>:<IdentityComposition size={room.size} counts={room.roleCounts}/> }</div>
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
  const needsBudget = (s: Room['seats'][number]) => s.kind === 'model' && s.limit !== undefined && (s.calls ?? 0) >= s.limit
  const pendingModels = room.seats.filter(s=>s.needsKey || needsBudget(s))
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
          <button
            className="btn primary"
            disabled={busy || filled !== room.size || pendingModels.length > 0}
            onClick={() => run('start')}
          >
            <Icon name="play" size={16} />
            开始对局
          </button>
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
                  <button
                    disabled={busy}
                    onClick={() => open({ type: 'model', index: s.index })}
                  >
                    接入模型
                  </button>
                </>
              ) : s.mine ? (
                <>
                  {s.kind === 'model' && (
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
                <small>沿用此模型，每席上限 {s.limit} 次</small>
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
  copy,
  viewAs,
  setView,
}: TableProps & { viewAs: string; setView: (v: string) => void }) {
  const g = room.game!
  const [logOpen, setLogOpen] = useState(false)
  const [reviewTable, setReviewTable] = useState<string | null>(null)
  const seconds = useDecisionSeconds(room)
  const my = room.seats.find((s) => s.mine && s.kind === 'human')
  const p = g.players.find((player) => player.seat === my?.index)
  const hero = seatHero(p)
  const handRow = useHandMotion(p?.hand)
  const consolePanel = useRef<HTMLDivElement>(null)
  const [dockChoice, setDockChoice] = useState<{key:string; open:boolean} | null>(null)
  const [showDockShortcut, setShowDockShortcut] = useState(false)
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
  const handOptions = mine && decision ? decision.options : []
  const freePick=mine&&room.draftMode==='free'&&decision?.options[0]?.id.startsWith('hero:')
  const ownHand = new Set(p?.hand?.map((c) => c.id) || [])
  const ordinaryOptions =
    decision?.options.filter((option) => {
      if(batch)return false
      if (!mine || !p) return true
      // Put the server-authorized dodge alongside the normal response and pass buttons.
      if(option.id==='longhun:闪')return true
      const cardId = optionCard(option)
      if (cardId !== undefined && ownHand.has(cardId)) return false
      return !skillOwnsOption(decision, option)
    }) || []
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
  useEffect(() => {
    const el = consolePanel.current
    if (!el || !inBattle || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => setShowDockShortcut(!entry.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [inBattle])
  useLayoutEffect(() => {
    if (choosingTarget && matchMedia('(max-width:680px), (orientation:landscape) and (max-width:959px) and (max-height:550px)').matches) {
      const stage = consolePanel.current?.parentElement?.querySelector<HTMLElement>('.round-stage')
      if (stage && !stage.contains(document.activeElement) && stage.getBoundingClientRect().bottom < innerHeight / 2)
        stage.scrollIntoView({block:'center',behavior:'instant'})
    }
  }, [choosingTarget, dockKey])
  function toggleDock(open: boolean, scroll = false) {
    setDockChoice({key:dockKey,open})
    if (scroll) requestAnimationFrame(() => consolePanel.current?.scrollIntoView({block:'start',behavior:'instant'}))
  }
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
    return <Endgame game={g} code={room.code} personal={my?.index} back={() => setReviewTable(room.code)} inspect={inspectPlayer}>{rematch}</Endgame>
  }
  return (
    <div className="battle-page page-in">
      <TableHeading room={room} copy={copy}>
      <div className="match-controls">
        <span>
          <Icon name={my ? 'user' : 'eye'} size={16} />
          {my ? '你的席位 · ' + nums[my.index] : '旁观席'}
        </span>
        {room.pureAI && room.mode!=='kingdoms' && (
          <label>
            观战视角{' '}
            <select
              aria-label="观战视角"
              value={viewAs}
              onChange={(e) => {
                setView(e.target.value)
              }}
            >
              <option value="">公开视角</option>
              {room.seats.map((s) => (
                <option key={s.index} value={s.index}>
                  {s.name} · {nums[s.index]}席
                </option>
              ))}
              <option value="all">全局明牌</option>
            </select>
          </label>
        )}
        <button className="text-action" aria-expanded={logOpen} aria-controls="battle-log" onClick={() => setLogOpen(!logOpen)}>
          <Icon name="scroll" size={17} />
          战报
        </button>
        {room.phase==='ended' && <button className="text-action" onClick={()=>setReviewTable(null)}><Icon name="flag" size={17}/>查看终局战报</button>}
        {room.phase==='ended' && rematch}
      </div>
      </TableHeading>
      {logOpen && (
        <section className="combat-log" id="battle-log" aria-label="战报">
          <div>
            <h3>战报</h3>
            <button className="icon-btn" onClick={() => setLogOpen(false)} aria-label="收起战报">
              <Icon name="close" size={16} />
            </button>
          </div>
          <ol>{[...g.log].reverse().map((entry, i) => <li key={g.log.length - i}>{entry}</li>)}</ol>
        </section>
      )}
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
      {freePick&&decision&&<DraftPicker key={room.code+'/'+decision.id} decision={decision} godZhaoyunEdition={room.game?.godZhaoyunEdition} seconds={seconds} busy={busy} confirm={act}/>}
      <div className="battle-workspace">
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
        <div className="battle-console" ref={consolePanel} data-dock-open={inBattle ? dockOpen : undefined} data-picking-target={choosingTarget || undefined}>
          {inBattle && <button className="dock-toggle" type="button" aria-expanded={dockOpen} aria-controls="hand-and-actions"
            onClick={() => toggleDock(!dockOpen)}>
            <Icon name="cards" size={18}/><b>{choosingTarget ? '选择目标' : mine ? '当前操作' : '我的手牌'}</b>
            <span>{p.handCount} 张手牌</span><i>{dockOpen?'收起':'展开'}</i>
          </button>}
          {mine && decision && !freePick && (
            <section
              className={'decision-panel' + (mine ? ' my-decision' : '')}
            >
              <div className="decision-head">
                <div className="eyebrow">
                  <span />
                  {mine ? '轮到你了' : '席位决策'}
                </div>
                <Timer seconds={seconds} />
              </div>
              <h3>{batch ? decision.skillUI?.name || decision.prompt.split(/[·：（(]/)[0].trim() : decision.prompt}</h3>
              {batch && <BatchProgress batch={batch} hint={
                decision.skillUI?.name==='龙魂' && batch.meta.min===1 && (batch.meta.cards[0]?.effectiveSuit??batch.meta.cards[0]?.suit)==='梅花'
                  ? batch.meta.max===1 ? '点一张梅花，打出龙魂闪。' : '一张梅花就能打出闪。选两张时，再从当前回合角色的牌中弃置一张（如有）。'
                  : undefined
              }/>}
              {g.kingdomCandidates&&decision.options[0]?.id.startsWith('kgHero:')?
                <KingdomDraft names={g.kingdomCandidates} decision={decision} busy={busy} act={act}/>:<div className="decision-options">
                {ordinaryOptions.map((o) => {
                  const h = o.id.startsWith('hero:')
                    ? heroes.find((item) => item.name === o.label)
                    : undefined
                  return (
                    <button
                      key={o.id}
                      className={h ? 'hero-option' : ''}
                      aria-label={h?.name}
                      data-target-choice={o.targetSeat !== undefined || undefined}
                      disabled={!mine || busy}
                      onClick={() => act(o.id)}
                    >
                      {h ? <>
                        <Portrait index={h.portrait}/>
                        <span className="hero-option-copy"><b>{h.name}</b><small>{h.faction} · {h.hp} 体力</small>
                          <em>{h.skills.map(s=>s.name).join('、')}</em></span>
                      </> : o.id.startsWith('pick:') && decision.prompt.startsWith('五谷丰登') ? <HarvestChoice rows={g.reveals??[]} id={o.id} label={o.label}/> : <span>{o.id==='longhun:闪'?'龙魂 · 用梅花打出闪':o.label}</span>}
                    </button>
                  )
                })}
              </div>}
            </section>
          )}
          {p ? (
            <section
              className="hand-section personal-hand"
              id="hand-and-actions"
              aria-label="我的状态和手牌"
              data-personal-seat={p.seat}
            >
              <header className="hand-heading">
                <h2>我的手牌 <small>{p.handCount} 张</small></h2>
                <button className="text-action" onClick={() => inspectPlayer(p)}>
                  <Icon name="info" size={15} />
                  角色详情
                </button>
              </header>
              <div className="own-status">
                {hero && <Camp faction={hero.faction} />}
                <strong>{p.kingdom?[p.kingdom.head??'暗置主将',p.kingdom.deputy??'暗置副将'].join(' · '):p.hero || '待选武将'}</strong>
                <span>{p.role || '身份未亮明'}</span>
                <span>{playerState(p, room)}</span>
                <span className="hand-hp">
                  <Icon name="heart" size={14} />
                  体力 {p.maxHp ? p.hp + ' / ' + p.maxHp : '待定'}
                </span>
              </div>
              <PersonalStatuses player={p} inspect={() => inspectPlayer(p)} />
              <div className="hand-row" ref={handRow} data-hand-seat={p.seat}>
                {p.hand?.length ? (
                  p.hand.map((card) => (
                    <HandCard
                      key={card.id}
                      card={card}
                      decision={mine ? decision : null}
                      busy={busy}
                      choices={handOptions.filter(
                        (o) => optionCard(o) === card.id,
                      )}
                      batch={batch}
                      act={act}
                      inspect={() => open({ type: 'card', index: card.id })}
                    />
                  ))
                ) : (
                  <p>{p.hero || p.kingdom ? '当前没有手牌。' : '选将后发放手牌。'}</p>
                )}
              </div>
              {(p.equip.length > 0 || p.judge.length > 0) && (
                <div className="own-zones">
                  {p.equip.map((c) => (
                    <button key={c.id} data-batch-card={batch?.contains(c.id)?c.id:undefined} aria-pressed={batch?.contains(c.id)?batch.selected.some(card=>card.id===c.id):undefined}
                      disabled={batch?.contains(c.id)?batch.locked||!batch.allows(c.id):false}
                      onClick={() => batch?.contains(c.id)?batch.toggle(c.id):inspectPlayer(p)}>
                      装备 · {c.name}
                    </button>
                  ))}
                  {p.judge.map((c) => (
                    <button key={c.id} data-batch-card={batch?.contains(c.id)?c.id:undefined} aria-pressed={batch?.contains(c.id)?batch.selected.some(card=>card.id===c.id):undefined}
                      disabled={batch?.contains(c.id)?batch.locked||!batch.allows(c.id):false}
                      onClick={() => batch?.contains(c.id)?batch.toggle(c.id):inspectPlayer(p)}>
                      判定 · {c.name}
                    </button>
                  ))}
                </div>
              )}
              {(hero||batch) && (
                <SkillControls
                  player={p}
                  tablePlayers={g.players}
                  decision={mine ? decision : null}
                  batch={batch}
                  busy={busy}
                  act={act}
                  commitOrder={(decisionId, top, bottom) =>
                    void run('act', {
                      decisionId,
                      optionId: 'stargaze-layout',
                      layout: JSON.stringify({ top, bottom }),
                    })
                  }
                />
              )}
            </section>
          ) : (
            <section
              className="hand-section spectator-panel"
              aria-label="观战状态"
            >
              <span className="spectator-symbol">
                <Icon name="eye" size={23} />
              </span>
              <div>
                <h2>观战席</h2>
                {room.pureAI && viewAs !== '' && (
                  <p>
                    当前为
                    {viewAs === 'all'
                      ? '全局明牌'
                      : (room.seats[Number(viewAs)]?.name || '席位') + '视角'}
                    ，可见手牌位于对应角色详情中。
                  </p>
                )}
              </div>
              {g.log.length > 0 && <div className="spectator-recent">
                <h3>最近战况</h3>
                <ol>{g.log.slice(-4).reverse().map((entry, i) =>
                  <li key={g.log.length - i}>{entry}</li>
                )}</ol>
              </div>}
            </section>
          )}
        </div>
      </div>
      {inBattle && showDockShortcut && <button className="dock-shortcut" type="button"
        onClick={() => toggleDock(true,true)} aria-label="查看手牌和当前操作">
        <Icon name="cards" size={16}/>{choosingTarget ? '目标选项' : mine ? '轮到你了' : '我的手牌'}<b>{p.handCount}</b>
      </button>}
      {room.phase === 'playing' &&
        room.seats.some((s) => s.mine && s.kind === 'model') && (
          <details className="keys-detail">
            <summary>我的模型席位</summary>
            {room.seats
              .filter((s) => s.mine && s.kind === 'model')
              .map((s) => (
                <div key={s.index}>
                  <span>
                    {s.name} · 已用 {s.calls}/{s.limit} 次
                  </span>
                  <button
                    className="text-action"
                    onClick={() =>
                      open({ type: 'confirm', op: 'revoke', index: s.index })
                    }
                  >
                    撤销凭据
                  </button>
                </div>
              ))}
          </details>
        )}
    </div>
  )
}
