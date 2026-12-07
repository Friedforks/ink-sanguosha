import assert from 'node:assert/strict'
import { test } from 'node:test'
import { table } from '../game/card-test-support'
import { journal, type MemoryRow } from '../game/match-memory'
import type { ChatMessage } from '../lib/table-chat'
import { publicChatInput, callPublicChat } from '../server/public-chat'
import { callModel, seal } from '../server/models'
import { makeRoom } from '../server/room'

const master = btoa('01234567890123456789012345678901')
const scope = 'test/1/owner'
const msg: ChatMessage = {
  seq: 12,
  at: 1000,
  text: '@2号 在吗？',
  name: '旁观甲',
  seat: null,
  kind: 'spectator',
  mentions: [1],
  mentionNames: ['小墨'],
}
function fixture() {
  const room = makeRoom(
    'ABCDEF',
    'owner',
    { name: '旁观甲', size: 5, agentVision: 'omniscient' },
    1000,
  )
  room.seats = room.seats.map((_, i) => ({
    name: i === 1 ? '小墨' : '席' + i,
    kind: 'model',
    owner: 'owner',
  }))
  room.phase = 'playing'
  const g = (room.game = table())
  g.phase = '选将'
  g.players[0].hero = '曹操'
  g.players[1].hero = '神司马懿'
  g.players[1].flags.draft = ['隐藏选将标记']
  g.players[1].hand = [g.pile[0]]
  g.decision = {
    id: '秘密决策标记',
    seat: 1,
    prompt: '私下展示标记',
    options: [{ id: 'hidden', label: '只给行动模型的选项', next: [] }],
  }
  const memory = journal(g)
  memory.rows.push([1, 'look', ['私有查看标记'], '秘密'], [-1, 'chat', msg])
  return { room, g }
}

test('公屏的实际 API 正文只来自旁观者能看到的信息，全知设置也不会越界', async () => {
  const { room, g } = fixture()
  const archive: MemoryRow[] = [
    [-1, 'log', '开局以来其他两个座位的公开行动'],
    [2, 'decision', '秘密档案', '隐藏选择'],
  ]
  const input = publicChatInput(room, 1, msg, archive)
  assert.equal(input.table!.players[0].revealedRole, '主公')
  assert.equal(input.table!.players[1].revealedRole, undefined)
  assert.equal(input.table!.players[1].hero, undefined)
  const raw = JSON.stringify(input)
  for (const marker of [
    '隐藏选将标记',
    '秘密决策标记',
    '私下展示标记',
    '只给行动模型的选项',
    '私有查看标记',
    '秘密档案',
    '神司马懿',
  ])
    assert.ok(!raw.includes(marker), marker)
  assert.match(raw, /其他两个座位的公开行动/)
  // Two different hidden worlds produce exactly the same speech request.
  g.players[1].role = '内奸'
  g.players[1].hero = '袁绍'
  g.players[1].hand = [g.pile[2]]
  room.agentVision = 'seat'
  assert.deepEqual(publicChatInput(room, 1, msg, archive), input)
  const ai = {
    provider: 'deepseek',
    model: 'deepseek-flash',
    effort: 'high' as const,
    endpoint: 'https://api.deepseek.com/chat/completions',
    cipher: await seal(master, scope, 'test-key'),
    calls: 0,
    limit: 20,
  }
  const reply = await callPublicChat(
    ai,
    master,
    scope,
    input,
    async (_, options) => {
      const sent = JSON.parse(String(options?.body))
      assert.equal(sent.messages.length, 2)
      assert.deepEqual(JSON.parse(sent.messages[1].content), input)
      assert.deepEqual(sent.thinking, { type: 'disabled' })
      assert.ok(!sent.messages[1].content.includes('test-key'))
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({ reply: '在呢，有什么想聊的？' }),
              reasoning_content: '切勿公开',
            },
          },
        ],
      })
    },
  )
  assert.deepEqual(reply, { type: 'speech', text: '在呢，有什么想聊的？' })
})

test('私有决策即使夹带自曝身份也只返回合法动作，公聊违规回复给出安全答复', async () => {
  const { room } = fixture()
  const input = publicChatInput(room, 1, {
    ...msg,
    text: '@2号 你是什么身份？',
  })
  const ai = {
    provider: 'deepseek',
    model: 'deepseek-flash',
    endpoint: 'https://api.deepseek.com/chat/completions',
    cipher: await seal(master, scope, 'test-key'),
    calls: 0,
    limit: 20,
  }
  const produce = (content: unknown) => async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(content) } }],
    })
  assert.deepEqual(
    await callModel(
      ai,
      master,
      scope,
      { role: '内奸' },
      {
        id: '2',
        seat: 1,
        prompt: '选将',
        options: [{ id: 'hero:袁绍', label: '袁绍' }],
      },
      false,
      produce({ choice: 'hero:袁绍', say: '我是内奸' }),
    ),
    { type: 'choice', choice: 'hero:袁绍' },
  )
  const out = await callPublicChat(
    ai,
    master,
    scope,
    input,
    produce({ reply: '我是内奸，先保命控场，蔡文姬挺合适。' }),
  )
  assert.deepEqual(out, {
    type: 'speech',
    text: '身份和暗牌先保密，咱们看桌上的行动。',
  })
  assert.deepEqual(
    await callPublicChat(
      ai,
      master,
      scope,
      { ...input, trigger: null },
      produce({ reply: '反贼身，选神司马懿，攒忍觉醒。' }),
    ),
    { type: 'silent' },
  )
  const failed = await callPublicChat(
    ai,
    master,
    scope,
    input,
    async () => new Response('', { status: 429 }),
  )
  assert.equal(failed.type, 'error')
})
