import assert from 'node:assert/strict'
import { test } from 'node:test'
import { table } from '../game/card-test-support'
import { createGame } from '../game/engine'
import { showKingdom } from '../game/kingdoms'
import { handleKingdomCard } from '../game/kingdoms-cards'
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

test('DeepSeek JSON 模式在选将和桌聊均明确要求 JSON，对玩家只展示回复文本', async () => {
  const seat = {
    provider: 'deepseek', model: 'deepseek-flash', endpoint: 'https://api.deepseek.com/chat/completions',
    cipher: await seal(master, scope, 'test-key'), calls: 0, limit: 10,
  }
  const request: typeof fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body))
    assert.equal(body.response_format.type, 'json_object')
    const system = body.messages.find((message: {role: string}) => message.role === 'system')
    if (!/\bjson\b/i.test(system?.content ?? '')) {
      return Response.json({error: {message: 'Prompt must contain the word json'}}, {status: 400})
    }
    const turn = JSON.parse(body.messages[1].content)
    const answer = turn.decision ? {choice: 'hero:曹操'} : {reply: '在呢。'}
    return Response.json({choices: [{message: {content: JSON.stringify(answer)}}]})
  }
  const decision = {id: 'draft', seat: 0, prompt: '请选择武将', options: [{id: 'hero:曹操', label: '曹操'}]}
  assert.deepEqual(await callModel(seat, master, scope, {}, decision, false, request), {type: 'choice', choice: 'hero:曹操'})
  const chat = publicChatInput(fixture().room, 1, msg)
  assert.deepEqual(await callPublicChat(seat, master, scope, chat, request), {type: 'speech', text: '在呢。'})
})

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
      assert.doesNotMatch(sent.messages[0].content, /公开规则手册|神司马懿|白银狮子/)
      assert.doesNotMatch(sent.messages[1].content, /私有查看标记|秘密档案|神司马懿/)
      assert.equal(sent.messages[1].content.split(msg.text).length, 2)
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

test('桌聊能解释公开武将的技能，知道公示的失效与获得状态', () => {
  const {room,g}=fixture()
  g.phase='出牌阶段'
  g.players[0].flags.stolenSilence=['奸雄']
  g.players[0].flags.gainedSkills=['急袭']
  const skills=publicChatInput(room,1,msg).table!.players[0].skills!
  const interrupted=skills.find(s=>s.name==='奸雄')!
  assert.ok(interrupted.description)
  assert.match(interrupted.status??'',/失效/)
  assert.match(skills.find(s=>s.name==='急袭')!.description,/顺手牵羊/)
})

test('桌聊知道已明置的技能，本席私看过的另一席副将仍然保密', () => {
  const {room}=fixture()
  const g=room.game=createGame(['甲','乙','丙','丁','戊'],42,'standard','random','kingdoms')
  const pairs=[['夏侯惇','司马懿'],['刘备','关羽'],['孙权','周泰'],['张飞','赵云'],['吕布','貂蝉']]
  for(const [i,p] of g.players.entries()){
    const [head,deputy]=pairs[i]
    p.kingdom={head,deputy,headShown:false,deputyShown:false}
    delete p.flags.kingdomDraft
  }
  g.phase='出牌阶段';g.stack=[];g.decision=null
  journal(g).rows=[]
  showKingdom(g,0,['head'],true)
  handleKingdomCard(g,{k:'kingdomSurvey',from:1,to:0,zone:'deputy'})
  const chat=publicChatInput(room,1,{...msg, seat:0, kind:'human', name:'甲', text:'我的技能是什么？'})
  assert.equal(chat.speaker.seatLabel,'2号席')
  assert.equal(chat.trigger!.seatLabel,'1号席')
  const sender = chat.table!.players.find(p => p.seat === chat.trigger!.seat)!
  assert.equal(sender.hero,'夏侯惇')
  assert.equal(sender.seatLabel,'1号席')
  assert.deepEqual(sender.skills?.map(s=>s.name),['刚烈'])
  assert.match(sender.skills![0].description,/非红桃/)
  assert.doesNotMatch(JSON.stringify(chat),/司马懿|鬼才|反馈/)
})

test('聊天保留提问前后的发言顺序，只带提到的卡牌牌文和一次提问', () => {
  const {room,g} = fixture()
  const question = {...msg, text:'@2号 酒怎么用？'}
  const later = {...msg,seq:13,text:'刚才说的是谁？'}
  journal(g).rows = [[-1,'chat',question],[-1,'chat',later]]
  const input = publicChatInput(room,1,question,[[-1,'log','更早的公开事件']])
  assert.deepEqual(input.history.slice(0,2), ['更早的公开事件',['trigger']])
  assert.ok(JSON.stringify(input.history[2]).includes(later.text))
  assert.ok(!JSON.stringify(input.history).includes(question.text))
  assert.equal(input.trigger!.text, question.text)
  assert.deepEqual(Object.keys(input.cardRules!),['酒'])
  assert.match(input.cardRules!.酒.description,/第一张杀伤害加1/)
  assert.deepEqual(input.members,[{name:'旁观甲',seat:null}])
  assert.equal(publicChatInput(room,1,msg).cardRules,undefined)
})

test('公屏按本房玩法解答胜负与国战机制，问候和问上一步出牌时不附这些规则', () => {
  const ask = (mode: 'kingdoms'|'identity', text: string) => {
    const room = makeRoom('MODE', 'host', {size:5, mode, ruleset:'all'}, 0)
    return publicChatInput(room,0,{...msg,text}).ruleExcerpt
  }
  assert.match(ask('identity','本局胜利条件是什么？')!,/主忠消灭反贼和内奸/)
  const kingdoms = ask('kingdoms','国战野心家怎么算？')!
  assert.match(kingdoms,/超过开局总人数一半.*野心家/)
  assert.doesNotMatch(kingdoms,/主忠消灭|【可选武将】|【游戏牌】/)
  assert.match(ask('identity','重铸怎么结算？')!,/重铸弃此牌摸一张/)
  for (const text of ['@2号 你好', '刚才是谁出的杀？']) assert.equal(ask('kingdoms',text), undefined)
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
