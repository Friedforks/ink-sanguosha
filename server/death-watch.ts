import type { DeathWatchRequest, DeathWatchView } from '../lib/death-watch'
import { fail } from './models'
import type { Data, Room } from './room'

// One entry per applicant. Retain the last client nonce after cancellation so
// a delayed retransmission cannot reopen the same request.
export interface StoredDeathWatch {
  clientId: string
  request: DeathWatchRequest
  left?: boolean
}

function eligible(room: Room, {viewer, target}: Pick<DeathWatchRequest, 'viewer' | 'target'>) {
  const game = room.game
  return room.phase === 'playing' && !!game && !game.winner &&
    room.seats[viewer]?.kind === 'human' && game.players[viewer]?.alive === false &&
    game.players[target]?.alive === true
}

export function expireDeathWatches(room: Room) {
  if (!room.deathWatch) return
  if (room.game?.winner) {
    delete room.deathWatch
    return
  }
  for (const entry of room.deathWatch) {
    if (!eligible(room, entry.request)) entry.left = true
  }
}

export function deathWatchView(room: Room, uid: string): DeathWatchView | undefined {
  let outgoing: DeathWatchRequest | undefined
  const incoming: DeathWatchRequest[] = []
  for (const {request, left} of room.deathWatch ?? []) {
    if (left || !eligible(room, request)) continue
    if (room.seats[request.viewer].owner === uid) outgoing = {...request}
    if (room.seats[request.target].owner === uid &&
        (request.status === 'pending' || request.status === 'approved')) incoming.push({...request})
  }
  if (outgoing) return {outgoing, incoming}
  return incoming.length ? {incoming} : undefined
}

function requestHand(room: Room, uid: string, target: unknown, clientId: string) {
  const viewer = room.seats.findIndex(s => s.kind === 'human' && s.owner === uid)
  if (viewer < 0 || room.game?.players[viewer]?.alive !== false) fail('只有已阵亡的玩家可以申请观战。', 403)
  if (typeof target !== 'number' || !Number.isInteger(target) || !eligible(room,{viewer,target})) {
    fail('请选择一名仍然存活的玩家。', 409)
  }
  const entries = room.deathWatch ??= []
  const previous = entries.findIndex(e => e.request.viewer === viewer)
  const entry = entries[previous]
  if (entry?.clientId === clientId) {
    if (entry.request.target !== target) fail('观战申请编号已使用。', 409)
    return
  }
  if (entry && !entry.left && eligible(room, entry.request) &&
      (entry.request.status === 'pending' || entry.request.status === 'approved')) {
    fail('请先取消当前申请或退出观战。', 409)
  }
  // Approval refers to this unique server ID, even if a browser reuses an old client nonce.
  const next: StoredDeathWatch = {clientId, request:{id:crypto.randomUUID(),viewer,target,status:'pending'}}
  if (previous < 0) entries.push(next)
  else entries[previous] = next
}

export function changeDeathWatch(room: Room, uid: string, data: Data) {
  if (room.phase !== 'playing' || !room.game || room.game.winner) fail('本局观战已经结束。', 409)
  if (data.matchNumber !== (room.matchNumber ?? 1)) fail('牌局已更新，请刷新牌桌。', 409)
  const id = data.requestId
  if (typeof id !== 'string' || !/^[-A-Za-z0-9_:.]{1,96}$/.test(id)) fail('观战申请编号无效。')
  if (data.op === 'requestWatch') return requestHand(room,uid,data.target,id)

  const entry = room.deathWatch?.find(e => e.request.id === id)
  if (!entry) fail('观战申请已失效。', 409)
  const {request} = entry
  if (data.op === 'leaveWatch') {
    if (room.seats[request.viewer].owner !== uid) fail('只能退出自己的观战。', 403)
    entry.left = true
    return
  }
  if (room.seats[request.target].owner !== uid) fail('只有被申请的玩家或该模型的提供者可以处理申请。', 403)
  if (entry.left || !eligible(room, request)) fail('观战申请已失效。', 409)
  const status = data.answer === 'approve' ? 'approved' : data.answer === 'decline' ? 'declined' :
    data.answer === 'revoke' ? 'revoked' : null
  if (!status) fail('请选择有效的观战操作。')
  if (request.status === status) return
  if (request.status !== (status === 'revoked' ? 'approved' : 'pending')) fail('此观战申请的状态已变化。', 409)
  request.status = status
}
