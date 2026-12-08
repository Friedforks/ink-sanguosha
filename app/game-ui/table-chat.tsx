'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { AtSign, ChevronDown, MessageCircle, Send, X } from 'lucide-react'
import {
  chatLimit as limit,
  tidyChat,
  type ChatMessage,
  type ChatMember,
} from '../../lib/table-chat'
import type { Action, Room } from './types'
import './table-chat.css'

const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
type Target = ChatMember & { model: boolean }

function targets(room: Room): Target[] {
  const seats: Target[] = room.seats
    .filter((s) => s.kind !== 'empty' && !!s.name)
    .map((s) => ({
      name: s.name,
      seat: s.index,
      model: s.kind === 'model',
    }))
  for (const member of room.chatMembers || []) {
    if (!seats.some((s) => s.name === member.name && s.seat === member.seat))
      seats.push({ ...member, model: false })
  }
  return seats
}

function words(entry: ChatMessage, room: Room) {
  const names = new Set(entry.mentionNames || [])
  for (const seat of entry.mentions) {
    names.add(seat + 1 + '号')
    const name = room.seats[seat]?.name
    if (name) names.add(name)
  }
  if (!names.size) return entry.text
  const tokens = Array.from(names).sort((a, b) => b.length - a.length)
  const pieces: React.ReactNode[] = []
  let start = 0
  for (const at of entry.text.matchAll(/[@＠]/gu)) {
    const found = at.index
    if (
      found < start ||
      (found > 0 && /[A-Za-z0-9_.-]/.test(entry.text[found - 1]))
    )
      continue
    const rest = entry.text.slice(found + 1)
    const token = tokens.find(
      (t) =>
        rest.startsWith(t) &&
        !(
          /[A-Za-z0-9_]$/.test(t) && /^[A-Za-z0-9_]/.test(rest.slice(t.length))
        ),
    )
    if (!token) continue
    pieces.push(
      entry.text.slice(start, found),
      <mark key={found}>
        {at[0]}
        {token}
      </mark>,
    )
    start = found + token.length + 1
  }
  pieces.push(entry.text.slice(start))
  return pieces
}

function readStored(key: string) {
  try {
    return sessionStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
function writeStored(key: string, value: string) {
  try {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  } catch {}
}

function namesSpectator(text: string, name: string) {
  return Array.from(text.matchAll(/[@＠]/gu)).some(({ index }) => {
    if (index && /[A-Za-z0-9_.-]/.test(text[index - 1])) return false
    const rest = text.slice(index + 1)
    return (
      !/^[1-8]号/u.test(rest) &&
      rest.startsWith(name) &&
      !(
        /[A-Za-z0-9_]$/.test(name) &&
        /^[A-Za-z0-9_]/.test(rest.slice(name.length))
      )
    )
  })
}

function ReplyStatus({
  room,
  replies,
}: {
  room: Room
  replies: NonNullable<Room['chatReplies']>
}) {
  if (!replies.length) return null
  return (
    <ul className="table-chat-replies" aria-label="模型回复进度">
      {replies.map((reply) => (
        <li
          key={reply.seq + ':' + reply.seat}
          data-chat-reply-seat={reply.seat}
          data-state={reply.state}
        >
          <span>
            {reply.seat + 1}号 · {room.seats[reply.seat]?.name || '模型'}
          </span>
          <strong>
            {reply.state === 'thinking'
              ? '正在思考'
              : reply.state === 'queued'
                ? '等待回复'
                : '回复失败'}
          </strong>
          {reply.state === 'failed' && (
            <small>{reply.reason || '可以再次提及该席。'}</small>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function TableChat({
  room,
  send,
  chatNetwork,
}: {
  room: Room
  send: Action
  chatNetwork: string
}) {
  const id = useId()
  const channelKey = 'ink-chat/' + room.code + '/' + room.me + ((room.matchNumber ?? 1) > 1 ? '/match-' + room.matchNumber : '')
  const [privateChannel,setPrivateChannel]=useState(false)
  const team=privateChannel
  const key=channelKey+(team?'/team':'')
  const history = (team?room.teamChat:room.chat) || []
  const last = history.at(-1)?.seq || 0
  const [read, setRead] = useState(() =>
    Math.max(0, Number(readStored(key + '/seen')) || 0),
  )
  const [draft, setDraft] = useState(() => readStored(key + '/draft'))
  const [open, setOpen] = useState(false)
  const [delivering, setDelivering] = useState(false)
  const [sendError, setSendError] = useState('')
  const [filter, setFilter] = useState<{
    start: number
    end: number
    value: string
  } | null>(null)
  const [active, setActive] = useState(0)
  const [atEnd, setAtEnd] = useState(true)
  const group = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const historyBox = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)
  const pending = useRef(false)
  const retry = useRef<{ text: string; id: string } | null>(null)
  const members = targets(room)
  const replies = (team?[]:room.chatReplies) || []
  const replySignature = replies
    .map((r) => [r.seq, r.seat, r.state, r.reason].join(':'))
    .join('|')
  const historySeq = new Set(history.map((item) => item.seq))
  const otherReplies = replies.filter((r) => !historySeq.has(r.seq))
  const needle = filter?.value.toLocaleLowerCase() || ''
  const options = members.filter(
    (m) =>
      m.name.toLocaleLowerCase().includes(needle) ||
      (m.seat !== null && (m.seat + 1 + '号席').includes(needle)),
  )
  const selected = Math.max(0, Math.min(active, options.length - 1))
  const count = Array.from(draft).length
  const unread = history.filter((m) => m.seq > read)
  const mySeat = room.seats.find((s) => s.mine && s.kind === 'human')?.index
  const tagged = unread.some((m) =>
    mySeat !== undefined
      ? m.mentions.includes(mySeat)
      : m.mentionNames?.includes(room.me) && namesSpectator(m.text, room.me),
  )

  const markRead = useCallback((seq: number) => {
    setRead((previous) => {
      if (seq <= previous) return previous
      writeStored(key + '/seen', String(seq))
      return seq
    })
  }, [key])
  const latest = useCallback(() => {
    const feed = historyBox.current
    if (feed) feed.scrollTop = feed.scrollHeight
    stick.current = true
    setAtEnd(true)
    if (!document.hidden) markRead(last)
  }, [last, markRead])
  // Preserve the reader's position when polling while they review an older message.
  useLayoutEffect(() => {
    if (open && stick.current) latest()
  }, [last, open, replySignature, chatNetwork, latest])
  useEffect(() => {
    const viewport = window.visualViewport,
      chat = group.current
    if (!open || !viewport || !chat) return
    function fitKeyboard() {
      const bottom =
        chat!.closest('header')?.getBoundingClientRect().bottom || 0
      chat!.style.setProperty(
        '--chat-visible-height',
        Math.max(80, viewport!.height + viewport!.offsetTop - bottom - 12) +
          'px',
      )
      if (stick.current && historyBox.current)
        historyBox.current.scrollTop = historyBox.current.scrollHeight
    }
    fitKeyboard()
    viewport.addEventListener('resize', fitKeyboard)
    viewport.addEventListener('scroll', fitKeyboard)
    return () => {
      viewport.removeEventListener('resize', fitKeyboard)
      viewport.removeEventListener('scroll', fitKeyboard)
      chat.style.removeProperty('--chat-visible-height')
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!group.current?.contains(e.target as Node)) {
        setOpen(false)
        setFilter(null)
      }
    }
    function visible() {
      if (!document.hidden && stick.current) markRead(last)
    }
    document.addEventListener('visibilitychange', visible)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, last, markRead])
  useEffect(() => {
    if (filter)
      document
        .getElementById(id + '-mention-' + selected)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected, filter, id])

  function edit(value: string) {
    setDraft(value)
    writeStored(key + '/draft', value)
    setSendError('')
  }
  function autocomplete(value: string, caret: number) {
    const match = /[@＠]([^@＠\s]{0,36})$/u.exec(value.slice(0, caret))
    setFilter(
      match ? { start: match.index, end: caret, value: match[1] } : null,
    )
    setActive(0)
  }
  function pick(name: string, numericSeat?: number) {
    const el = input.current
    if (!el) return
    const start = filter?.start ?? el.selectionStart
    const end = filter?.end ?? el.selectionEnd
    const token =
      (start > 0 && /[A-Za-z0-9_.-]/.test(draft[start - 1]) ? ' ' : '') +
      '@' +
      (numericSeat === undefined ? name : numericSeat + 1 + '号') +
      ' '
    const after = draft.slice(0, start) + token + draft.slice(end)
    edit(after)
    setFilter(null)
    el.focus({ preventScroll: true })
    requestAnimationFrame(() =>
      el.setSelectionRange(start + token.length, start + token.length),
    )
  }
  function choose(member: Target) {
    const bySeat =
      member.seat !== null &&
      (/^\d/.test(needle) ||
        members.some((m) => m.name === member.name && m.seat !== member.seat))
    pick(member.name, bySeat ? member.seat! : undefined)
  }
  function mentionMenu() {
    const el = input.current
    if (!el) return
    if (filter) {
      setFilter(null)
      el.focus({ preventScroll: true })
      return
    }
    setFilter({ start: el.selectionStart, end: el.selectionEnd, value: '' })
    setActive(0)
    el.focus({ preventScroll: true })
  }
  async function transmit() {
    const text = tidyChat(draft)
    if (!text || count > limit || pending.current) return
    if (retry.current?.text !== text)
      retry.current = {
        text,
        id:
          globalThis.crypto?.randomUUID?.() ||
          Date.now().toString(36) + Math.random().toString(36).slice(2),
      }
    pending.current = true
    setDelivering(true)
    setFilter(null)
    setSendError('')
    try {
      const ok = await send(team?'teamChat':'chat', { text, clientId: retry.current.id })
      if (ok) {
        retry.current = null
        setDraft((value) => {
          if (tidyChat(value) !== text) return value
          writeStored(key + '/draft', '')
          return ''
        })
        latest()
      } else setSendError('发送失败，草稿已保留。')
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : '发送失败，草稿已保留。',
      )
    } finally {
      pending.current = false
      setDelivering(false)
    }
  }
  function close() {
    setOpen(false)
    setFilter(null)
    trigger.current?.focus({ preventScroll: true })
  }
  return (
    <div className="table-chat-shell" ref={group}>
      <button
        ref={trigger}
        type="button"
        className="table-chat-trigger"
        aria-label="房间聊天"
        title="房间聊天"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (open) close()
          else {
            stick.current = true
            setOpen(true)
          }
        }}
      >
        <MessageCircle size={17} />
        <span>聊天</span>
        {!!unread.length && (
          <b
            className={tagged ? 'tagged' : ''}
            aria-label={
              unread.length + '条未读' + (tagged ? '，有人提及你' : '')
            }
          >
            {tagged ? '@' : unread.length > 99 ? '99+' : unread.length}
          </b>
        )}
      </button>
      {open && (
        <section
          id={id}
          className="table-chat-panel"
          aria-label="房间聊天记录"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.stopPropagation()
              if (filter) setFilter(null)
              else close()
            }
          }}
        >
          <header className="table-chat-head">
            <div>
              <small>房间 {room.code}</small>
              <h2>{team?'队伍聊天':'房间聊天'}</h2>
              {(team||room.teamChat!==undefined)&&<select aria-label="聊天频道" disabled={delivering} value={team?'team':'public'} onChange={e=>{const selected=e.target.value==='team',prefix=channelKey+(selected?'/team':'');setPrivateChannel(selected);setDraft(readStored(prefix+'/draft'));setFilter(null);retry.current=null;setRead(Number(readStored(prefix+'/seen'))||0)}}><option value="public">公开聊天</option><option value="team">队伍聊天</option></select>}
            </div>
            <button
              type="button"
              aria-label="收起聊天"
              title="收起聊天"
              onClick={close}
            >
              <X size={19} />
            </button>
          </header>
          <div
            className="table-chat-feed"
            role="log"
            aria-label="近期消息"
            aria-live="polite"
            aria-relevant="additions"
            ref={historyBox}
            onScroll={(e) => {
              const feed = e.currentTarget,
                bottom =
                  feed.scrollHeight - feed.scrollTop - feed.clientHeight < 26
              stick.current = bottom
              setAtEnd(bottom)
              if (bottom && !document.hidden) markRead(last)
            }}
          >
            {!history.length && (
              <p className="table-chat-empty">
                还没有消息，和同桌的人打声招呼吧。
              </p>
            )}
            {history.map((m) => (
              <article
                key={m.seq}
                data-seq={m.seq}
                className={'table-chat-message ' + m.kind}
              >
                <div className="table-chat-byline">
                  <span className="chat-seat">
                    {m.seat === null ? '旁观' : m.seat + 1 + '号'}
                  </span>
                  <button
                    type="button"
                    title={'提及 ' + m.name}
                    aria-label={
                      '提及 ' +
                      m.name +
                      (m.seat !== null &&
                      members.some(
                        (member) =>
                          member.name === m.name && member.seat !== m.seat,
                      )
                        ? '（' + (m.seat + 1) + '号席）'
                        : '')
                    }
                    onClick={() => {
                      const seated = members.find(
                        (member) =>
                          member.name === m.name && member.seat === m.seat,
                      )
                      if (seated) choose(seated)
                      else pick(m.name)
                    }}
                  >
                    {m.name}
                  </button>
                  {m.kind === 'model' && (
                    <span className="chat-model">模型</span>
                  )}
                  <time dateTime={new Date(m.at).toISOString()}>
                    {clock.format(m.at)}
                  </time>
                </div>
                <p>{words(m, room)}</p>
                <ReplyStatus
                  room={room}
                  replies={replies.filter((r) => r.seq === m.seq)}
                />
              </article>
            ))}
            <ReplyStatus room={room} replies={otherReplies} />
            {room.chatReplyPending && !replies.length && (
              <p className="table-chat-connection">模型正在准备回复…</p>
            )}
            {chatNetwork && (
              <p className="table-chat-connection" role="status">
                {chatNetwork}
              </p>
            )}
          </div>
          {!atEnd && (
            <button
              type="button"
              className="table-chat-latest"
              onClick={latest}
            >
              <ChevronDown size={14} />
              {unread.length ? unread.length + ' 条新消息' : '回到最新'}
            </button>
          )}
          <form
            className="table-chat-compose"
            onSubmit={(e) => {
              e.preventDefault()
              void transmit()
            }}
          >
            {filter && (
              <div
                role="listbox"
                id={id + '-list'}
                aria-label="可提及成员"
                className="table-chat-mentions"
              >
                {options.length ? (
                  options.map((m, i) => (
                    <button
                      type="button"
                      role="option"
                      key={(m.seat ?? 'guest') + ':' + m.name}
                      id={id + '-mention-' + i}
                      aria-selected={selected === i}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => choose(m)}
                    >
                      <span>{m.name}</span>
                      <small>
                        {m.seat === null
                          ? '旁观成员'
                          : m.seat + 1 + '号席' + (m.model ? ' · 模型' : '')}
                      </small>
                    </button>
                  ))
                ) : (
                  <p>没有匹配的成员</p>
                )}
              </div>
            )}
            <textarea
              ref={input}
              rows={2}
              value={draft}
              aria-label="聊天内容"
              aria-controls={filter ? id + '-list' : undefined}
              aria-activedescendant={
                filter && options.length
                  ? id + '-mention-' + selected
                  : undefined
              }
              aria-invalid={count > limit}
              aria-describedby={id + '-count'}
              placeholder="发消息，输入 @ 提及同桌"
              onChange={(e) => {
                edit(e.target.value)
                autocomplete(e.target.value, e.target.selectionStart)
              }}
              onClick={(e) =>
                autocomplete(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart,
                )
              }
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)
                  return
                if (
                  filter &&
                  options.length &&
                  ['ArrowUp', 'ArrowDown'].includes(e.key)
                ) {
                  e.preventDefault()
                  setActive(
                    (selected +
                      options.length +
                      (e.key === 'ArrowDown' ? 1 : -1)) %
                      options.length,
                  )
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  if (filter && options.length) choose(options[selected])
                  else void transmit()
                }
              }}
            />
            <div className="table-chat-actions">
              <button
                type="button"
                className="table-chat-at"
                aria-label="提及房间成员"
                aria-haspopup="listbox"
                aria-expanded={!!filter}
                onClick={mentionMenu}
              >
                <AtSign size={16} />
                提及
              </button>
              <small
                id={id + '-count'}
                className={count > limit ? 'chat-over' : ''}
              >
                {count} / {limit}
              </small>
              <button
                type="submit"
                className="table-chat-send"
                disabled={!draft.trim() || count > limit || delivering}
              >
                <Send size={14} />
                {delivering ? '发送中' : '发送'}
              </button>
            </div>
            {sendError && (
              <p className="table-chat-error" role="alert">
                {sendError}
              </p>
            )}
          </form>
        </section>
      )}
    </div>
  )
}
