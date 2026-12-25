'use client'
import { useRef, useState, type PointerEvent } from 'react'
import { seatHero } from '../../game/seat-skills'
import { offeredSkillText } from '../../game/skill-references'
import { RelatedSkills, SkillReferenceLinks } from './skill-references'
import {
  printedSkillClass,
  type DecisionOption,
  type DecisionView,
  type Layout,
} from '../../game/skill-ui'
import { moveStar, type StarZone } from './skill-layout'
import CardArt from './card-art'
import type {CardBatch} from './multi-card-picker'
import type { Player } from './types'
import './skill-controls.css'

type Props = {
  player?: Player | null
  decision?: DecisionView | null
  batch?:CardBatch|null
  tablePlayers?:Player[]
  busy: boolean
  act: (id: string) => unknown
  commitOrder: (decisionId: string, top: number[], bottom: number[]) => unknown
}
const suitIcons: Record<string, string> = {
  黑桃: '♠',
  红桃: '♥',
  梅花: '♣',
  方块: '♦',
}
const rank = (n: number) =>
  ({ 0: '—', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[n] ?? String(n)
const zoneNames: Record<StarZone, string> = { top: '牌堆顶', bottom: '牌堆底' }
const zones: StarZone[] = ['top', 'bottom']
type VisibleFace = {suit:string;rank:number;name:string}
const cardName = (c: VisibleFace) => c.suit + rank(c.rank) + ' ' + c.name

export function skillOwnsOption(
  d: DecisionView | null | undefined,
  o: DecisionOption,
) {
  return !!d?.skillUI && (d.skillUI.mode !== 'menu' || !!o.skillName)
}

function CardFace({ card, detail }: { card: VisibleFace; detail?: string }) {
  return (
    <span
      className={
        'sg-skill-face ' +
        (['红桃', '方块'].includes(card.suit) ? 'sg-red' : '')
      }
    >
      <small aria-hidden="true">
        {suitIcons[card.suit]} {rank(card.rank)}
      </small>
      <CardArt name={card.name} sizes="62px" />
      <b>{card.name}</b>
      {detail && <em>{detail}</em>}
    </span>
  )
}
type DropSpot = { zone: StarZone; anchor?: number; after?: boolean }
function dropSpot(
  x: number,
  y: number,
  board: HTMLElement | null,
): DropSpot | null {
  const hit = document.elementFromPoint(x, y)
  if (!hit || !board?.contains(hit)) return null
  const lane = hit.closest<HTMLElement>('[data-star-zone]')
  if (!lane) return null
  const zone = lane.dataset.starZone as StarZone
  const target = hit.closest<HTMLElement>('[data-star-card]')
  if (!target) return { zone }
  const box = target.getBoundingClientRect()
  return {
    zone,
    anchor: Number(target.dataset.starCard),
    after: x > box.left + box.width / 2,
  }
}
function Stargaze({
  decision,
  busy,
  commitOrder,
}: {
  decision: DecisionView
  busy: boolean
  commitOrder: Props['commitOrder']
}) {
  const info = decision.skillUI!
  const initial = info.layout!
  const [layout, setLayout] = useState<Layout>(() => ({
    top: [...initial.top],
    bottom: [...initial.bottom],
  }))
  const [selected, setSelected] = useState<number | null>(null)
  const [drag, setDrag] = useState<{
    id: number
    x: number
    y: number
    spot: DropSpot | null
  } | null>(null)
  const pointer = useRef<{
    id: number
    pointerId: number
    x: number
    y: number
    moved: boolean
  } | null>(null)
  const board = useRef<HTMLDivElement>(null)
  const lookup = new Map(info.cards.map((c) => [c.id, c]))
  const selectedZone =
    selected !== null && layout.bottom.includes(selected) ? 'bottom' : 'top'
  const index = selected === null ? -1 : layout[selectedZone].indexOf(selected)
  function start(e: PointerEvent<HTMLButtonElement>, id: number) {
    if (busy || !e.isPrimary || e.button !== 0) return
    pointer.current = {
      id,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    setSelected(id)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const p = pointer.current
    if (!p || p.pointerId !== e.pointerId) return
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return
    p.moved = true
    setDrag({
      id: p.id,
      x: e.clientX,
      y: e.clientY,
      spot: dropSpot(e.clientX, e.clientY, board.current),
    })
  }
  function end(e: PointerEvent<HTMLButtonElement>, cancel = false) {
    const p = pointer.current
    if (!p || p.pointerId !== e.pointerId) return
    pointer.current = null
    if (!cancel && p.moved) {
      const spot = dropSpot(e.clientX, e.clientY, board.current)
      if (spot)
        setLayout((value) =>
          moveStar(value, p.id, spot.zone, spot.anchor, spot.after),
        )
    }
    setDrag(null)
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const shift = (delta: -1 | 1) => {
    if (
      selected === null ||
      index + delta < 0 ||
      index + delta >= layout[selectedZone].length
    )
      return
    setLayout(
      moveStar(
        layout,
        selected,
        selectedZone,
        layout[selectedZone][index + delta],
        delta === 1,
      ),
    )
  }
  return (
    <div ref={board} className="sg-stars" data-stargaze>
      <strong>观星 · 调整牌序</strong>
      <p>拖动卡牌，或选中后用下方按钮移动。</p>
      {zones.map((zone) => (
        <section
          className={
            'sg-star-lane ' + (drag?.spot?.zone === zone ? 'sg-hover' : '')
          }
          data-star-zone={zone}
          key={zone}
          aria-label={zoneNames[zone]}
        >
          <header>
            <b>{zoneNames[zone]}</b>
            <span>{zone === 'top' ? '左起先摸' : '左起先进入摸牌顺序'}</span>
          </header>
          <div className="sg-stars-row">
            {layout[zone].map((id, i) => {
              const c = lookup.get(id)!
              const hover = drag?.spot?.anchor === id && drag.id !== id
              return (
                <button
                  type="button"
                  key={id}
                  data-star-card={id}
                  aria-label={
                    zoneNames[zone] + '第' + (i + 1) + '张 ' + cardName(c)
                  }
                  aria-pressed={id === selected}
                  className={
                    'sg-star-card ' +
                    (drag?.id === id ? 'sg-lifted ' : '') +
                    (hover ? (drag.spot?.after ? 'sg-after' : 'sg-before') : '')
                  }
                  disabled={busy}
                  onPointerDown={(e) => start(e, id)}
                  onPointerMove={move}
                  onPointerUp={(e) => end(e)}
                  onPointerCancel={(e) => end(e, true)}
                  onLostPointerCapture={(e) => end(e, true)}
                  onClick={() => setSelected(id)}
                >
                  <CardFace card={c} detail={String(i + 1)} />
                </button>
              )
            })}
            {!layout[zone].length && (
              <span className="sg-star-empty">拖到这里</span>
            )}
          </div>
        </section>
      ))}
      <div className="sg-skill-actions sg-star-tools">
        <button
          type="button"
          disabled={busy || index <= 0}
          onClick={() => shift(-1)}
        >
          前移
        </button>
        <button
          type="button"
          disabled={
            busy || index < 0 || index + 1 >= layout[selectedZone].length
          }
          onClick={() => shift(1)}
        >
          后移
        </button>
        <button
          type="button"
          disabled={busy || selected === null}
          onClick={() => {
            if (selected !== null)
              setLayout(
                moveStar(
                  layout,
                  selected,
                  selectedZone === 'top' ? 'bottom' : 'top',
                ),
              )
          }}
        >
          移至{zoneNames[selectedZone === 'top' ? 'bottom' : 'top']}
        </button>
      </div>
      <div aria-live="polite" className="sg-skill-muted">
        {selected !== null && lookup.has(selected)
          ? cardName(lookup.get(selected)!) +
            ' · ' +
            zoneNames[selectedZone] +
            '第' +
            (index + 1) +
            '张'
          : '已排好 ' +
            layout.top.length +
            ' 张在顶、' +
            layout.bottom.length +
            ' 张在底'}
      </div>
      <div className="sg-skill-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setLayout({ top: [...initial.top], bottom: [...initial.bottom] })
            setSelected(null)
          }}
        >
          恢复原序
        </button>
        <button
          type="button"
          className="sg-skill-primary"
          disabled={busy}
          onClick={() => commitOrder(decision.id, layout.top, layout.bottom)}
        >
          确认牌序
        </button>
      </div>
      {drag && (
        <span
          aria-hidden="true"
          className="sg-star-ghost"
          style={{ left: drag.x + 8, top: drag.y + 8 }}
        >
          <CardFace card={lookup.get(drag.id)!} />
        </span>
      )}
    </div>
  )
}

function BatchZoneCards({batch,player,tablePlayers}:{batch:CardBatch,player?:Player|null,tablePlayers?:Player[]}) {
  const hand=new Set((player?.hand??[]).map(c=>c.id))
  const cards=batch.meta.cards.filter(c=>!hand.has(c.id))
  function zoneTitle(c:(typeof cards)[number]){
    if(c.group)return c.group
    if(c.blind)return '对方手牌'
    if(c.zone==='所见手牌')return '对方手牌 · 已查看'
    const owner=tablePlayers?.find(p=>p.equip.some(card=>card.id===c.id)||p.judge.some(card=>card.id===c.id))
    if (owner && owner.seat === player?.seat) return '我的' + c.zone
    return owner?(owner.hero||owner.name)+' · '+c.zone:c.zone
  }
  const groups=[...new Set(cards.map(zoneTitle))]
  if(!cards.length)return null
  return <div className="sg-batch-zones" aria-label="其他可选牌区">
    {groups.map(group=><section key={group} aria-label={group}>
      <h4>{group}</h4>
      <div className="sg-skill-actions">{cards.filter(c=>zoneTitle(c)===group).map(c=>{
        const selected=batch.selected.some(item=>item.id===c.id)
        const blind=c.blind===true || c.id<0
        return <button key={c.id} type="button" className="sg-skill-card" data-batch-card={c.id}
          disabled={batch.locked||!batch.allows(c.id)} aria-label={blind?'随机手牌（第 '+(-c.id)+' 个抽取位）':group+' · '+cardName(c)} aria-pressed={selected}
          onClick={()=>batch.toggle(c.id)}>
          {blind?<span className="batch-card-back"><i aria-hidden="true"/><b>随机手牌</b></span>:
            <CardFace card={c} detail={c.effectiveSuit && c.effectiveSuit!==c.suit?'视为'+c.effectiveSuit:undefined}/>}
        </button>
      })}</div>
    </section>)}
  </div>
}

function SkillBar({ player, decision, batch, tablePlayers, busy, act, commitOrder }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const info = decision?.skillUI,
    hero = seatHero(player)
  const menu = !batch && info?.mode === 'menu'
  const cards = new Map(info?.cards.map((c) => [c.id, c]))
  const active = menu ? decision!.options.filter((o) => o.skillName) : []
  const availableSkills = hero?.skills.filter(skill => active.some(option => option.skillName === skill.name)) ?? []
  const context = {heroName:player?.hero, heroId:player?.heroId, kingdoms:!!player?.kingdom, edition:player?.godZhaoyunEdition}
  function pick(o: DecisionOption) {
    const c = o.cardId === undefined ? undefined : cards.get(o.cardId)
    const reference = offeredSkillText(o.id, context.edition, player, tablePlayers)
    const action = (
      <button
        type="button"
        className={c ? 'sg-skill-card' : ''}
        disabled={busy}
        onClick={() => act(o.id)}
        key={o.id}
        aria-label={c ? o.label + ' ' + cardName(c) : o.label}
        data-skill-choice={o.id}
      >
        {c ? (
          <CardFace
            card={c}
            detail={[o.id.startsWith('recast:')?'重铸':o.id.startsWith('lianhuan:')?'使用铁索':o.skillName, c.zone].filter(Boolean).join(' · ')}
          />
        ) : (
          o.label
        )}
      </button>
    )
    return reference ? <div key={o.id} className="sg-offered-skill">
      {action}<SkillReferenceLinks label="技能说明" skills={[reference]} context={{...context,heroId:reference.sourceId??context.heroId}}/>
    </div> : action
  }
  const prior = (ids: number[], heading: string) => {
    if (!ids.length) return null
    return (
      <div className="sg-skill-picked">
        <small>{heading}</small>
        {ids.map((id) => {
          const c = cards.get(id)
          return (
            c && (
              <span key={id} title={cardName(c)} aria-label={cardName(c)}>
                <CardFace card={c} />
              </span>
            )
          )
        })}
      </div>
    )
  }
  if (!hero && !info && !batch) return null
  return (
    <div className="sg-skill-controls" data-skill-controls>
      {info?.mode === 'stargaze' && decision && (
        <Stargaze decision={decision} busy={busy} commitOrder={commitOrder} />
      )}
      {batch && <BatchZoneCards batch={batch} player={player} tablePlayers={tablePlayers}/>}
      {batch && info?.selected.length ? prior(info.selected,'此前已选') : null}
      {!batch && info?.mode === 'choose' && decision && (
        <div className="sg-skill-choice">
          <strong>
            {decision.prompt.includes(info.name ?? '')
              ? decision.prompt
              : info.name + ' · ' + decision.prompt}
          </strong>
          {prior(info.revealed, '本次可见')}
          {prior(info.selected, '已选牌')}
          {info.selectedSeats.length > 0 && (
            <div className="sg-skill-muted">
              已选目标{' '}
              {info.selectedSeats.map((s) => '第' + (s + 1) + '席').join('、')}
            </div>
          )}
          {decision.options.some((o) => o.targetSeat !== undefined) && (
            <div className="sg-skill-muted">
              点击牌桌上亮起的角色头像选择目标。
            </div>
          )}
          <div className="sg-skill-actions">
            {decision.options
              .filter((o) => o.targetSeat === undefined)
              .map(pick)}
          </div>
        </div>
      )}
      {availableSkills.length > 0 && (
        <div className="sg-skill-list">
          {availableSkills.map((s) => {
            const choices = active.filter((o) => o.skillName === s.name)
            const sovereign = s.description.startsWith('主公技')
            const disabled = !!player?.silenced || !!player?.disabledSkills?.includes(s.name)
            const gained = !!player?.extraSkills?.includes(s.name)
            const sourceContext = {...context,heroId:player?.extraSkillSources?.[s.name]??context.heroId}
            const canUse = !disabled && choices.length > 0
            const expanded = open === s.name
            return (
              <div className="sg-skill-item" key={s.name}>
                <button
                  type="button"
                  className={'sg-skill-name ' + (canUse ? 'sg-can-use' : '')}
                  aria-expanded={expanded}
                  disabled={busy && canUse}
                  title={s.description}
                  onClick={() => {
                    if (
                      canUse && choices.length === 1 &&
                      choices[0].cardId === undefined
                    ) {
                      act(choices[0].id)
                      return
                    }
                    setOpen(expanded ? null : s.name)
                  }}
                >
                  <b>{s.name}</b>
                  <small>
                    {disabled ? '失效 · ' : gained ? '获得 · ' : ''}{sovereign ? '主公 · ' : ''}
                    {printedSkillClass(player?.hero,s.name,sourceContext.heroId)}
                  </small>
                  <span>{canUse ? choices.every(o=>o.cardId!==undefined) ? '选牌' : '发动' : expanded ? '收起' : '说明'}</span>
                </button>
                {canUse && choices.length === 1 && choices[0].cardId === undefined &&
                  <SkillReferenceLinks skills={[s]} context={sourceContext} label="技能说明"/>}
                {expanded && (
                  <div className="sg-skill-detail">
                    <p>{s.description}</p>
                    <RelatedSkills name={s.name} context={sourceContext}/>
                    {sovereign && player?.role && player.role !== '主公' && (
                      <p>本局身份为{player.role}，无法发动主公技。</p>
                    )}
                    {canUse && (
                      <div className="sg-skill-actions">
                        {choices.map(pick)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {active.some(
        (o) => !hero?.skills.some((s) => s.name === o.skillName),
      ) && (
        <div className="sg-skill-actions">
          {active
            .filter((o) => !hero?.skills.some((s) => s.name === o.skillName))
            .map(pick)}
        </div>
      )}
    </div>
  )
}

export function SkillControls(props: Props) {
  return (
    <SkillBar
      key={
        (props.player?.seat ?? 'view') + '-' + (props.decision?.id ?? 'idle')
      }
      {...props}
    />
  )
}
