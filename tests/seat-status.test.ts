import assert from 'node:assert/strict'
import { test } from 'node:test'
import { table, give, pick, run } from '../game/card-test-support'
import { view } from '../game/engine'
import { describeCard } from '../game/match-memory'
import { modelTable } from '../server/model-context'
import { publicChatInput } from '../server/public-chat'
import { makeRoom, project } from '../server/room'

test('头像与模型看到相同的状态，暗置牌面与候选化身只按席位公开', () => {
  const g = table()
  const secret = give(g, 1, '桃')
  const face = describeCard(g, secret)
  Object.assign(g.players[1].flags, { stars: [secret], campOwner: 0, avatars: ['荀彧','典韦'], closedSlots: ['武器'], flipped: true })
  for (const board of [view(g, 1), view(g, null, true)]) {
    assert.match(board.players[1].statuses!.find(s=>s.id==='stars')!.detail, new RegExp(face))
    const detail = board.players[1].skillState ?? []
    assert.ok(detail.some(s => s.includes(face)))
    assert.ok(detail.some(s => s.includes('荀彧')))
  }
  for (const board of [view(g, 0), view(g, null)]) {
    assert.equal(board.players[1].statuses!.find(s=>s.id==='stars')?.value, 1)
    assert.ok(!JSON.stringify(board.players[1].statuses).includes(face))
    assert.ok(!JSON.stringify(board.players[1].statuses).includes('荀彧'))
    const detail = board.players[1].skillState ?? []
    assert.ok(detail.includes('星 · 1 张'))
    assert.ok(detail.includes('持有营标记'))
    assert.ok(detail.includes('武将牌背面朝上'))
    assert.ok(detail.includes('已废除装备栏 · 武器'))
    assert.ok(!detail.some(s => s.includes('荀彧') || s.includes(face)))
  }
})

test('大雾在目标席的牌桌、模型与公聊同时出现，到来源的下回合一起解除', () => {
  const g = table()
  g.ruleset = 'all'
  g.players[0].hero = '神诸葛亮'
  const room = makeRoom('WEATHR','host',{size:5},1000)
  room.game = g
  const star = g.pile.pop()!
  g.players[0].flags.stars = [star]
  const publicTable = () => publicChatInput(room, 1, null).table!
  assert.ok(!JSON.stringify(publicTable().players[0].statuses).includes(describeCard(g,star)))
  run(g,{k:'godsWeather',name:'大雾',seat:0})
  pick(g,'card:'+star)
  pick(g,'target:1')
  const views = () => [view(g,1), view(g,null), modelTable(g,3,false), publicTable()]
  for (const board of views()) {
    const fog = board.players[1].statuses?.find(s=>s.id==='fog')
    assert.equal(fog?.sourceSeat,0)
    assert.match(fog!.detail,/非雷电伤害/)
    assert.ok(!board.players[0].statuses?.some(s=>s.id==='fog'))
  }
  run(g,{k:'damage',from:2,to:1,n:1,nature:'fire'})
  assert.equal(g.players[1].hp,4)
  run(g,{k:'startTurn',seat:0})
  for (const board of views()) assert.ok(!board.players[1].statuses?.some(s=>s.id==='fog'))
})

test('笔伐只在目标的决策中翻开，缺少私看字段的存档也不会给旁观者亮牌', () => {
  const g = table()
  const room = makeRoom('BRUSHH','host',{size:5},1000)
  room.game = g
  room.phase = 'playing'
  room.seats = room.seats.map((_,i)=>({kind:'model',owner:'host',name:'模型'+i}))
  const card = give(g,0,'桃')
  run(g,{k:'mobileBrushPlace',seat:0,to:1,card})
  run(g,{k:'mobileReadBrush',seat:1})
  for (const legacy of [false,true]) {
    if (legacy) {
      delete g.decision!.privateToActor
      delete g.decision!.skillContext
    }
    for (const as of [null,1,'all']) {
      const observer = project(room,'observer',as)
      assert.equal(observer.decision,null)
      const mark = observer.game!.players[1].statuses?.find(s=>s.id==='bifa')
      assert.equal(mark?.sourceSeat,0)
      assert.ok(!mark?.detail.includes(describeCard(g,card)))
    }
  }
  room.seats[1] = {kind:'human',owner:'reader',name:'乙'}
  assert.match(project(room,'reader',null).decision!.prompt,/桃/)
})
