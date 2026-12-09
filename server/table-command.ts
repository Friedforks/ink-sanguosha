import {listModels} from './model-catalog'
import {TableError} from './models'
import {readReplayPage} from './replay'
import type {Data} from './room'
import {handleTable, type Store} from './table'

/** Both HTTP backends share authorization, replay responses and the chat lease. */
export async function tableCommand(
  database: D1Database, store: Store, uid: string, data: Data, master: string,
  background: (job: Promise<unknown>) => void, localRLRequest?: typeof fetch,
  customRequest?: typeof fetch,
) {
  if (data.op === 'replay') return readReplayPage(database, store, uid, data)
  if (data.op === 'models') {
    const entry = typeof data.code === 'string' ? await store.load(data.code.toUpperCase(), Date.now()) : null
    if (!entry?.room.members[uid] || entry.room.phase === 'closed') throw new TableError('请先加入房间。', 403)
    return {models: await listModels(data.provider, data.key)}
  }
  const options = {master, localRLRequest, customRequest}
  const room = await handleTable(store, uid, data, options)
  if (data.op === 'chat' && room.chatReplyPending) {
    // An already-connected client competes for the same saved job lease.
    background(handleTable(store, uid, {op: 'chatTick', code: room.code, matchNumber: room.matchNumber}, options)
      .catch(error => {
        if (!(error instanceof TableError)) console.error('Room chat dispatch failed')
      }))
  }
  return {room}
}
