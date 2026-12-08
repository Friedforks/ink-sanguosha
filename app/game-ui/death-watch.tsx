import { useRef, useState } from 'react'
import { seatHero } from '../../game/seat-skills'
import type { DeathWatchRequest } from '../../lib/death-watch'
import { InkSheet } from './ink-sheet'
import { Face } from './player-cards'
import { ZoneSheet } from './seat-zones'
import type { Action, Player, Room } from './types'
import { Icon, Portrait } from './visuals'
import './death-watch.css'

function seatName(room: Room, seat: number) {
  return (seat + 1) + '号席 ' + room.seats[seat].name
}

function ObservedHand({player}: {player: Player}) {
  const [cardId, setCardId] = useState<number>()
  return <section className="death-watch-hand" aria-label="观战手牌">
    <div className="death-watch-cards">{player.hand?.length ? player.hand.map(card =>
      <button type="button" className="printed-card" key={card.id}
        aria-label={'查看' + card.name + '，' + card.suit + card.rank} onClick={() => setCardId(card.id)}>
        <Face card={card}/>
      </button>
    ) : <p>该席当前没有手牌。</p>}</div>
    {cardId !== undefined && <ZoneSheet player={player} zone="hand" cardId={cardId} close={() => setCardId(undefined)}/>}
  </section>
}

export default function DeathWatch({room, fallen, busy, run}: {room: Room; fallen: boolean; busy: boolean; run: Action}) {
  const [panel, setPanel] = useState<'pick' | 'manage' | null>(null)
  const [failed, setFailed] = useState(false)
  const retry = useRef<{target: number; previous?: string; key: string} | null>(null)
  const outgoing = room.deathWatch?.outgoing
  const incoming = (room.deathWatch?.incoming ?? []).filter(r => r.status === 'pending' || r.status === 'approved')
  const pending = incoming.filter(r => r.status === 'pending').length
  const players = room.game?.players ?? []
  const target = players.find(p => p.seat === outgoing?.target && p.alive)
  const watching = outgoing?.status === 'approved' && !!target
  const waiting = outgoing?.status === 'pending' && !!target
  const candidates = players.filter(p => p.alive)
  const matchNumber = room.matchNumber ?? 1
  const caption = outgoing && target ? seatName(room, target.seat) : ''
  const title = panel === 'pick' ? '选择观战席位' : '观战授权'

  function show(next: 'pick' | 'manage') {
    setFailed(false)
    setPanel(next)
  }

  async function requestWatch(seat: number) {
    // Reuse the key when the reply to a submitted request was lost.
    if (retry.current?.target !== seat || retry.current.previous !== outgoing?.id) {
      const key = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('')
      retry.current = {target:seat, previous:outgoing?.id, key}
    }
    const ok = await run('requestWatch', {target:seat, requestId:retry.current.key, matchNumber})
    setFailed(!ok)
    if (ok) {
      retry.current = null
      setPanel(null)
    }
  }

  async function answer(request: DeathWatchRequest, choice: 'approve' | 'decline' | 'revoke') {
    const ok = await run('answerWatch', {requestId:request.id, answer:choice, matchNumber})
    setFailed(!ok)
    if (ok) setPanel(null)
  }

  if (!fallen && !incoming.length) return null
  return <div className="death-watch">
    <div className="death-watch-bar">
      {fallen && <>
        <div className="death-watch-caption" role="status">
          <Icon name="eye" size={17}/>
          <div>
            <strong>{watching ? caption + '的手牌' : '你已阵亡'}</strong>
            <small>{watching ? '观战中 · ' + target.handCount + ' 张' : waiting ? '等待' + caption + '授权' :
              outgoing?.status === 'declined' ? caption + '已拒绝申请' : outgoing?.status === 'revoked' ? '观战授权已结束' : '可申请查看存活席位的手牌'}</small>
          </div>
        </div>
        {waiting || watching ? <button type="button" disabled={busy} onClick={() => void run('leaveWatch', {requestId:outgoing!.id, matchNumber})}>
          {watching ? '退出观战' : '取消申请'}
        </button> : <button className="death-watch-primary" type="button" onClick={() => show('pick')}>申请观战</button>}
      </>}
      {!!incoming.length && <button className="death-watch-inbox" type="button" onClick={() => show('manage')}
        aria-label={pending ? '观战申请' : '管理观战'}>
        <Icon name="eye" size={16}/>{pending ? '观战申请' : '管理观战'}
        <span aria-hidden="true">{pending || incoming.length}</span>
      </button>}
    </div>
    {watching && <ObservedHand key={outgoing.id} player={target}/>}
    {(panel === 'pick' && fallen && !waiting && !watching || panel === 'manage' && incoming.length > 0) &&
      <InkSheet title={title} className="death-watch-sheet" close={() => setPanel(null)}>
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="关闭" data-initial-focus
          onClick={() => setPanel(null)}><Icon name="close" size={18}/></button></header>
        {panel === 'pick' ? <>
          <p>选择一席申请查看手牌。真人席由本人同意，模型席由提供者同意。</p>
          <div className="death-watch-seats">{candidates.map(p => {
            const hero = seatHero(p)
            return <button type="button" key={p.seat} disabled={busy}
              aria-label={'申请观战 ' + seatName(room,p.seat)} onClick={() => void requestWatch(p.seat)}>
              {hero ? <Portrait index={hero.portrait}/> : <span className="death-watch-unknown"><Icon name="user" size={20}/></span>}
              <span><strong>{seatName(room,p.seat)}</strong><small>{hero?.name ?? '暗将'} · {room.seats[p.seat].kind === 'model' ? '模型' : '真人'}</small></span>
              <Icon name="chev" size={15}/>
            </button>
          })}</div>
        </> : <div className="death-watch-requests">{incoming.map(r =>
          <article key={r.id}><div><strong>{seatName(room,r.viewer)}</strong>
            <p>{r.status === 'pending' ? '申请查看' : '正在查看'}{seatName(room,r.target)}的手牌</p></div>
            <div className="death-watch-actions">{r.status === 'approved' ?
              <button type="button" disabled={busy} onClick={() => void answer(r,'revoke')}>撤回授权</button> : <>
                <button type="button" disabled={busy} onClick={() => void answer(r,'decline')}>拒绝</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void answer(r,'approve')}>同意</button>
              </>}</div>
          </article>
        )}</div>}
        {failed && <p className="form-error" role="alert">操作未成功，请重试。</p>}
      </InkSheet>}
  </div>
}
