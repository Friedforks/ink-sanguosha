import { useState } from 'react'
import { InkSheet } from './ink-sheet'
import { RoleNoteEditor } from './role-notes'
import { RelatedSkills } from './skill-references'
import { StatusDetails } from './player-statuses'
import { cardOrigin } from './card-sources'
import { cardMeta } from '../../game/catalog'
import { militaryRules } from '../../game/derived-card-rules'
import { seatHero } from '../../game/seat-skills'
import { printedSkillClass } from '../../game/skill-ui'
import CardArt from './card-art'
import type { CardBatch } from './multi-card-picker'
import { Camp } from './library'
import { Icon, Portrait } from './visuals'
import { KingdomPair } from './kingdom-table'
import type { Action, Card, Decision, Player, Room } from './types'
import './player-cards.css'

type Option = Decision['options'][number]
const suits: Record<string, string> = {
  红桃: '♥',
  方块: '♦',
  黑桃: '♠',
  梅花: '♣',
}
const ranks: Record<number, string> = { 0: '—', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const legacyCard =
  /^(?:kg:(?:head|deputy):)?(?:card|recast|lianhuan|wusheng|longdan|qixi|guose|liuli|discard|axe|spear|add):(\d+)(?::lianhuan)?$/
export function optionCard(option: Option) {
  if (option.cardId != null) return option.cardId
  const match = legacyCard.exec(option.id)
  return match ? Number(match[1]) : undefined
}
function faceHint(card: Card) {
  return card.suit + (ranks[card.rank] || card.rank) + ' ' + card.name
}
export function isRecast(option: Option) {
  return /^(?:kg:(?:head|deputy):)?recast:\d+(?::lianhuan)?$/.test(option.id)
}
function actionName(option: Option, decision: Decision) {
  const label = option.label
  if (isRecast(option)) return '重铸'
  const skill = option.skillName || label.split(' · ')[0]
  const converted = label.match(
    /(?:当作|作|当)(杀|闪|桃|过河拆桥|乐不思蜀)(?:使用|打出)?$/,
  )
  if (converted)
    return (skill.length <= 4 ? skill + ' · ' : '') + '作' + converted[1]
  if (option.skillName) return option.skillName
  if (label.includes('弃置') || decision.prompt.includes('弃牌')) return '弃置'
  if (decision.options.some((o) => o.id === 'end')) return '出牌'
  if (/响应|打出|需要|求桃|濒死/.test(decision.prompt)) return '响应'
  return '选择'
}
function HandUsePicker({ card, choices, busy, select, close }: {
  card: Card; choices: Option[]; busy: boolean; select: (id: string) => void; close: () => void
}) {
  return <InkSheet title={card.name + '的用法'} className="hand-use-sheet" close={close}>
    <header>
      <div><h2>{card.name}</h2><small>{card.suit} {ranks[card.rank] || card.rank} · 选择用法</small></div>
      <button type="button" aria-label="关闭" onClick={close}><Icon name="close" size={17}/></button>
    </header>
    <div className="hand-use-list">{choices.map(option => {
      const recast = isRecast(option)
      const converted = /(?:^|:)lianhuan:\d+$/.test(option.id)
      const printed = option.id === 'card:' + card.id && !option.skillName
      const reveal = option.label.match(/^明置[主副]将/)?.[0]
      const title = recast ? (option.skillName ? option.skillName + ' · 重铸' : '重铸') :
        converted ? '使用铁索连环' : printed ? '使用' + card.name : option.label
      const detail = recast ? '将此牌置入弃牌堆，摸一张牌。' : (converted || printed && card.name === '铁索连环')
        ? '选择一至两名角色，改变其连环状态。' : printed ? cardMeta[card.name]?.description : undefined
      return <button type="button" key={option.id} disabled={busy} onClick={() => select(option.id)}>
        <Icon name={recast ? 'stack' : 'cards'} size={21}/>
        <span><strong>{reveal && (recast || converted) ? reveal + ' · ' : ''}{title}</strong>{detail && <small>{detail}</small>}</span>
      </button>
    })}</div>
  </InkSheet>
}
export function Face({ card, large = false }: { card: Card; large?: boolean }) {
  const meta = cardMeta[card.name]
  return (
    <>
      <span className="printed-top">
        <b
          className={
            card.suit === '红桃' || card.suit === '方块' ? 'red-suit' : ''
          }
        >
          {suits[card.suit]} {ranks[card.rank] || card.rank}
        </b>
        <i>{meta?.type || '牌'}</i>
      </span>
      <CardArt
        name={card.name}
        className="printed-art"
        sizes={large ? '(max-width: 680px) 155px, 210px' : '94px'}
      />
      <strong className="printed-name">{card.name}</strong>
    </>
  )
}
export function HandCard({
  card,
  decision,
  choices,
  batch,
  busy,
  act,
  inspect,
}: {
  card: Card
  decision: Decision | null
  choices: Option[]
  batch?: CardBatch | null
  busy: boolean
  act: (id: string) => void
  inspect: () => void
}) {
  const [pickerDecision, setPickerDecision] = useState<string | null>(null)
  const recast = choices.find(isRecast)
  const chooseUse = !!recast && (choices.length > 1 || recast.id.startsWith('kg:'))
  const primary =
    choices.find((o) => o.id === 'card:' + card.id && !o.skillName) ||
    (choices.length === 1 ? choices[0] : undefined)
  const eligible=batch?.contains(card.id)??false
  const selected = eligible && !!batch?.selected.some(c=>c.id===card.id)
  const verb = batch ? (eligible?(selected?'已选':'选择'):'不可选') :
    chooseUse ? '可重铸' : decision && primary
      ? actionName(primary, decision)
      : choices.length
        ? '选择用法'
        : '看牌'
  const name = faceHint(card)
  return (
    <div
      className={'hand-card' + ((batch?eligible:choices.length) ? ' legal' : '')}
      data-hand-card={card.id}
    >
      <button
        type="button"
        className="printed-card"
        aria-pressed={eligible ? selected : undefined}
        data-batch-card={eligible?card.id:undefined}
        disabled={batch?(!eligible || batch.locked || !batch.allows(card.id)):busy && !!choices.length}
        onClick={() => {
          if (batch) batch.toggle(card.id)
          else if (chooseUse && decision) setPickerDecision(decision.id)
          else if (primary) act(primary.id)
          else inspect()
        }}
        title={chooseUse ? '选择这张牌的用法或重铸' : primary ? primary.label : cardMeta[card.name]?.description}
        aria-haspopup={!batch && chooseUse ? 'dialog' : undefined}
        aria-label={verb + ' · ' + name}
      >
        <Face card={card} />
        <span className="printed-action">{selected ? '✓ 已选' : verb}</span>
      </button>
      <button
        className="card-inspect"
        type="button"
        onClick={inspect}
        aria-label={
          '查看' + name + '的效果' + (!batch && choices.length > 1 ? '与其他用法' : '')
        }
      >
        <Icon name="info" size={13} />
      </button>
      {!batch && chooseUse && decision && decision.id === pickerDecision && <HandUsePicker card={card} choices={choices}
        busy={busy} close={() => setPickerDecision(null)} select={id => { setPickerDecision(null); act(id) }}/>}
    </div>
  )
}
export function CardDetail({
  room,
  cardId,
  catalogName,
  busy,
  error,
  run,
  close,
}: {
  room: Room | null
  cardId: number
  catalogName?: string
  busy: boolean
  error: string
  run: Action
  close: () => void
}) {
  if (catalogName && (Object.hasOwn(cardMeta,catalogName)||Object.hasOwn(militaryRules,catalogName))) {
    const info = cardMeta[catalogName]??militaryRules[catalogName]
    const origin=cardOrigin(catalogName,room?.game?.godZhaoyunEdition)
    return (
      <div className="card-read">
        <div className="read-heading">
          <div
            className="printed-card large-face catalog-face"
            aria-hidden="true"
          >
            <span className="printed-top">
              <i>{origin?.physical[0]?.label??'技能衍生'}</i>
              <i>{info.type}</i>
            </span>
            <CardArt
              name={catalogName}
              className="printed-art"
              sizes="(max-width: 680px) 155px, 210px"
            />
            <strong className="printed-name">{catalogName}</strong>
          </div>
          <div>
            <div className="eyebrow">
              <span />
              卡牌图鉴
            </div>
            <h2 id="dialog-title">{catalogName}</h2>
            <p>{info.type}</p>
            {info.range && <p>攻击范围 {info.range}</p>}
          </div>
        </div>
        <section className="read-section">
          <h3>牌的效果</h3>
          <p>{info.description}</p>
        </section>
        {!!origin?.physical.length&&<section className="read-section">
          <h3>实体牌来源</h3>
          <p>{origin.physical.map(s=>s.label+' '+s.count+' 张').join('　·　')}</p>
        </section>}
        {!!origin?.skills.length&&<section className="read-section">
          <h3>技能转化与视为使用</h3>
          <dl className="card-skill-origins" aria-label="技能示例">{origin.skills.map(s=><div key={s.modes.join('/')+s.hero+s.skill}>
            <dt>{s.modes.join(' / ')} · {s.hero} · {s.skill}</dt><dd>{s.description}</dd>
          </div>)}</dl>
        </section>}
      </div>
    )
  }
  const own = room?.seats.find((s) => s.mine && s.kind === 'human')
  const player = room?.game?.players.find((p) => p.seat === own?.index)
  const card = player?.hand?.find((c) => c.id === cardId)
  if (!card)
    return (
      <div className="card-read">
        <h2 id="dialog-title">手牌详情</h2>
        <p>这张牌已离开你的手牌。</p>
      </div>
    )
  const info = cardMeta[card.name]
  const decision =
    room?.phase === 'playing' &&
    !room.paused &&
    room.decision?.seat === own?.index
      ? room.decision
      : null
  const options =
    decision?.multiCards ? [] : decision?.options.filter((o) => optionCard(o) === card.id) || []
  async function play(id: string) {
    if (
      decision &&
      !busy &&
      (await run('act', { decisionId: decision.id, optionId: id }))
    )
      close()
  }
  return (
    <div className="card-read">
      <div className="read-heading">
        <div className="printed-card large-face" aria-hidden="true">
          <Face card={card} large />
        </div>
        <div>
          <div className="eyebrow">
            <span />
            游戏牌
          </div>
          <h2 id="dialog-title">{card.name}</h2>
          <p>
            {card.suit} {card.rank ? ranks[card.rank] || card.rank : ''} ·{' '}
            {info?.type || '游戏牌'}
          </p>
          {info?.range && <p>攻击范围 {info.range}</p>}
        </div>
      </div>
      <section className="read-section">
        <h3>牌的效果</h3>
        <p>{info?.description || '以当前结算提示为准。'}</p>
      </section>
      <section className="read-section">
        <h3>当前用法</h3>
        {decision?.multiCards ? (
          <div className="card-choices"><button type="button" onClick={close}>返回牌桌选牌</button></div>
        ) : options.length ? (
          <div className="card-choices">
            {options.map((option) => (
              <button
                type="button"
                key={option.id}
                disabled={busy}
                onClick={() => play(option.id)}
              >
                {decision && actionName(option, decision)} · {option.label}
              </button>
            ))}
          </div>
        ) : (
          <p>当前没有可以执行的用法。</p>
        )}
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
export function playerState(player: Player, room: Room) {
  if (!player.alive) return '已阵亡'
  if (room.phase === 'ended') return '对局结束'
  if (!player.hero) return '选将中'
  if (player.hp <= 0) return '濒死'
  if (room.pendingSeat === player.seat) return '等待行动'
  if (room.game?.active === player.seat) return '回合中'
  return '存活'
}
function CardZone({ title, cards }: { title: string; cards: Card[] }) {
  return (
    <section className="read-section zone-read">
      <h3>
        {title}
        <small>{cards.length} 张</small>
      </h3>
      {cards.length ? (
        <ul>
          {cards.map((c) => {
            const info = cardMeta[c.name] ?? militaryRules[c.name]
            return (
              <li key={c.id}>
                <CardArt name={c.printedName ?? c.name} className="zone-art" />
                <div>
                  <strong>{c.name}</strong>
                  <small>
                    {c.suit} {ranks[c.rank] || c.rank} ·{' '}
                    {info?.type || '游戏牌'}
                    {c.printedName && ' · 原牌「' + c.printedName + '」'}
                    {info?.range ? ' · 范围 ' + info.range : ''}
                  </small>
                  <p>{info?.description}</p>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p>无{title === '装备区' ? '装备' : '判定牌'}</p>
      )}
    </section>
  )
}
export function PlayerDetail({
  room,
  seat,
}: {
  room: Room | null
  seat: number
}) {
  const player = room?.game?.players.find((p) => p.seat === seat)
  if (!room || !player)
    return (
      <div className="card-read">
        <h2 id="dialog-title">角色详情</h2>
        <p>该席位的对局已结束。</p>
      </div>
    )
  const hero = seatHero(player),
    seatInfo = room.seats[seat]
  return (
    <div className="player-read" data-inspect-seat={seat}>
      <div className="player-dossier">
        {hero ? (
          <div className="dossier-art">
            {player.kingdom?<KingdomPair pair={player.kingdom}/>:<Portrait index={hero.portrait} />}
          </div>
        ) : (
          <div className="dossier-art missing-art">
            <Icon name="fan" size={32} />
          </div>
        )}
        <div>
          <div className="eyebrow">
            <span />第 {seat + 1} 席 · {player.name}
          </div>
          <h2 id="dialog-title">{hero?.name || (player.kingdom?'双将暗置':'待选武将')}</h2>
          <div className="dossier-facts">
            {hero && <Camp faction={player.faction || hero.faction} />}
            <b>{player.role || (player.kingdom?'势力未确定':'身份未亮明')}</b>
            {player.kingdom&&<span>主将{player.kingdom.headShown?'已明置':'暗置'} · 副将{player.kingdom.deputyShown?'已明置':'暗置'}</span>}
            <span>{playerState(player, room)}</span>
          </div>
          <p>
            体力 {player.maxHp ? player.hp + ' / ' + player.maxHp : '待定'}
            <i>·</i>手牌 {player.handCount} 张
          </p>
          {seatInfo?.kind === 'model' && (
            <small>
              {seatInfo.model} · 由 {seatInfo.ownerName} 提供
            </small>
          )}
        </div>
      </div>
      {room.mode==='duel1v1'&&room.game?.competition&&<section className="read-section"><h3>出战阵容</h3><p>待命 {room.game.competition.rosters[seat].lineup?.join('、')||room.game.competition.rosters[seat].remaining+' 将'} · 已阵亡 {room.game.competition.rosters[seat].fallen.join('、')||'无'}</p></section>}
      {room.mode==='team3v3'&&room.game?.competition&&<section className="read-section"><h3>{seat===1||seat===4?'主帅':'前锋'}</h3><p>{room.game.competition.acted.includes(seat)?'本轮已行动':'本轮尚未行动'}</p></section>}
      <StatusDetails player={player} />
      <RoleNoteEditor room={room} player={player} />
      <section className="read-section dossier-skills">
        <h3>武将技能</h3>
        {player.silenced && <p>断肠生效，武将技能已失去。</p>}
        {hero ? (
          hero.skills.map((s) => {
            const heroId = player.extraSkillSources?.[s.name] ?? player.heroId
            const kind = printedSkillClass(player.hero, s.name, heroId)
            return <div className="skill" key={s.name}>
              <h4>{s.name}{(player.silenced || player.disabledSkills?.includes(s.name)) ? ' · 失效' : player.extraSkills?.includes(s.name) ? ' · 获得' : ''}{kind && <small className="dossier-skill-class">{kind}</small>}</h4>
              <p>{s.description}</p>
              {s.description.startsWith('主公技') && player.role && player.role !== '主公' && !(room.mode==='team3v3'&&(seat===1||seat===4)) && <p>本局身份为{player.role}，无法发动主公技。</p>}
              <RelatedSkills name={s.name} context={{heroName:player.hero,heroId,kingdoms:!!player.kingdom,edition:player.godZhaoyunEdition}}/>
            </div>
          })
        ) : (
          <p>选将完成并公开后显示。</p>
        )}
      </section>
      <CardZone title="装备区" cards={player.equip} />
      <CardZone title="判定区" cards={player.judge} />
      <section className="read-section dossier-hand">
        <h3>
          手牌<small>{player.handCount} 张</small>
        </h3>
        {player.hand ? (
          player.hand.length ? (
            <ul>
              {player.hand.map((c) => (
                <li key={c.id}>
                  <span className="printed-card mini-face">
                    <Face card={c} />
                  </span>
                  <span>{(cardMeta[c.name]??militaryRules[c.name])?.description}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>没有手牌。</p>
          )
        ) : (
          <p>当前视角只能看到手牌数量。</p>
        )}
      </section>
    </div>
  )
}
