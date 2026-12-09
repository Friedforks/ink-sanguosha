import test from 'node:test'
import assert from 'node:assert/strict'
import { sqliteFixture } from './sqlite-fixture'
import { handleTable, d1Store } from '../server/table'
import { effectiveCipher } from '../server/room'
import { vaultDropRoom, vaultGet, credentialMode } from '../server/credential-vault'
import { seatKeyScope, unseal } from '../server/models'
import type { Data } from '../server/room'

const master = Buffer.alloc(32, 7).toString('base64')

async function setup() {
  const { database } = sqliteFixture()
  const db = d1Store(database)
  const opts = { master, clock: () => 123000 }
  const { code } = await handleTable(db, 'host', { op: 'create', size: 5, name: '甲' }, opts)
  const op = (uid: string, action: string, data: Data = {}) =>
    handleTable(db, uid, { code, op: action, ...data }, opts)
  return { db, op, code }
}

test('默认内存托管：未勾选的席位密文不落盘，同进程经保险库可用，重启（清库）后需要重新提供', async () => {
  const previous = process.env.INK_CREDENTIAL_MODE
  delete process.env.INK_CREDENTIAL_MODE
  try {
    const { db, op, code } = await setup()
    await op('guest', 'join', { name: '乙' })
    const configured = { kind: 'model', provider: 'custom', endpoint: 'https://models.example.org/v1', model: 'example', limit: 8, key: 'fixture-key' }
    await op('guest', 'seat', { ...configured, index: 1 })
    // 房间快照（落盘）不含密文
    const persisted = (await db.load(code, 123000))!
    assert.equal(persisted.room.seats[1].ai!.cipher, '')
    assert.doesNotMatch(JSON.stringify(persisted.room), /fixture-key/)
    // 同进程内凭据仍可用（保险库回填）
    assert.notEqual(effectiveCipher(persisted.room, 1), '')
    assert.equal(await unseal(master, seatKeyScope(code, 1, 'guest'), effectiveCipher(persisted.room, 1)), 'fixture-key')
    // 模拟进程重启：清空保险库后，该席需要重新提供凭据
    vaultDropRoom(code)
    const reloaded = (await db.load(code, 123000))!
    assert.equal(effectiveCipher(reloaded.room, 1), '')
    assert.equal((await op('guest', 'state')).seats[1].needsKey, true)
    // 补位后仍可用
    await op('guest', 'seat', { ...configured, index: 1 })
    assert.equal((await op('guest', 'state')).seats[1].needsKey, false)
  } finally {
    if (previous === undefined) delete process.env.INK_CREDENTIAL_MODE
    else process.env.INK_CREDENTIAL_MODE = previous
  }
})

test('显式勾选跨重启保留：密文仍加密落盘并可解封', async () => {
  const previous = process.env.INK_CREDENTIAL_MODE
  delete process.env.INK_CREDENTIAL_MODE
  try {
    const { db, op, code } = await setup()
    await op('host', 'join', { name: '房主' })
    await op('host', 'seat', { kind: 'model', provider: 'custom', endpoint: 'https://models.example.org/v1', model: 'example', key: 'kept-key', keepForRematch: true, index: 0 })
    const persisted = (await db.load(code, 123000))!
    const cipher = persisted.room.seats[0].ai!.cipher
    assert.ok(cipher.length > 0)
    assert.equal(await unseal(master, seatKeyScope(code, 0, 'host'), cipher), 'kept-key')
    assert.equal((await op('host', 'state')).seats[0].needsKey, false)
  } finally {
    if (previous === undefined) delete process.env.INK_CREDENTIAL_MODE
    else process.env.INK_CREDENTIAL_MODE = previous
  }
})

test('persisted 模式（旧 Worker 路径）维持原有落盘行为', async () => {
  const previous = process.env.INK_CREDENTIAL_MODE
  process.env.INK_CREDENTIAL_MODE = 'persisted'
  try {
    assert.equal(credentialMode(), 'persisted')
    const { db, op, code } = await setup()
    await op('guest', 'join', { name: '乙' })
    await op('guest', 'seat', { kind: 'model', provider: 'custom', endpoint: 'https://models.example.org/v1', model: 'example', key: 'legacy-key', index: 1 })
    const persisted = (await db.load(code, 123000))!
    assert.ok(persisted.room.seats[1].ai!.cipher.length > 0)
    assert.equal(vaultGet(seatKeyScope(code, 1, 'guest')), '')
  } finally {
    if (previous === undefined) delete process.env.INK_CREDENTIAL_MODE
    else process.env.INK_CREDENTIAL_MODE = previous
  }
})
