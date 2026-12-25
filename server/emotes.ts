import {
  emoteCooldown,
  tableEmotes,
  type EmoteKind,
  type TableEmote,
} from '../lib/table-emotes'
import { fail } from './models'
import { rememberLog } from '../game/match-memory'
import type { Data, Room } from './room'

export type EmoteFeed = {
  seq: number
  recent: TableEmote[]
  senders: Record<string, { at: number; ids: string[] }>
}
export function publicEmotes(room: Room, now: number) {
  return (room.emoteFeed?.recent || []).filter((row) => now - row.at <= 6500)
}
/** Returns false when a prior write with the same id already succeeded. */
export function sendTableEmote(
  room: Room,
  uid: string,
  payload: Data,
  now: number,
) {
  if (!room.game || !['playing', 'ended'].includes(room.phase))
    fail('开局后可以发送桌边表情。', 409)
  const from = room.seats.findIndex(
    (s) => s.kind === 'human' && s.owner === uid,
  )
  if (from < 0) fail('入座的真人玩家可以发送桌边表情。', 403)
  const { to, kind, clientId, sentAt } = payload
  if (
    typeof to !== 'number' ||
    !Number.isInteger(to) ||
    !room.seats[to] ||
    room.seats[to].kind === 'empty' ||
    to === from
  )
    fail('请选择其他已入座的玩家。')
  if (typeof kind !== 'string' || !Object.hasOwn(tableEmotes, kind))
    fail('未知的桌边表情。')
  if (kind === 'seal' && !room.game.players[from]?.flags.eastRoyalSeal)
    fail('仅受擅立所授的席位可使用玉玺。', 403)
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(clientId))
    fail('表情编号无效。')
  if (
    typeof sentAt !== 'number' ||
    !Number.isFinite(sentAt) ||
    now - sentAt > 25000 ||
    sentAt - now > 5000
  )
    fail('这个表情已过期，请重新发送。', 409)
  const feed = (room.emoteFeed ??= { seq: 0, recent: [], senders: {} })
  const sender = feed.senders[uid]
  if (sender?.ids.includes(clientId)) return false
  if (sender && now - sender.at < emoteCooldown)
    fail('请间隔三秒再发送表情。', 429)
  const recent = feed.recent.filter((e) => now - e.at <= 6500)
  if (recent.filter((e) => now - e.at < 3000).length >= 6)
    fail('桌边表情较多，请稍后再试。', 429)
  feed.recent = [
    ...recent,
    { seq: ++feed.seq, from, to, kind: kind as EmoteKind, at: now },
  ]
  feed.senders[uid] = {
    at: now,
    ids: [...(sender?.ids ?? []).slice(-15), clientId],
  }
  rememberLog(
    room.game,
    from +
      1 +
      '号向' +
      (to + 1) +
      '号' +
      tableEmotes[kind as EmoteKind].action +
      '。',
  )
  return true
}
