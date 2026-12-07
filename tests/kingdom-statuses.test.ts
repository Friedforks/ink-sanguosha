import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from '../game/card-test-support'
import { attackRange, distance } from '../game/cards'
import { view } from '../game/engine'
import { kingdomCanShow, showKingdom } from '../game/kingdoms'
import { kingdomDeck } from '../game/kingdoms-catalog'
import { kingdomActiveOptions } from '../game/kingdoms-generals'
import { kingdomAndRuleStatuses } from '../game/kingdom-statuses'
import { describeCard } from '../game/match-memory'
import { discard } from '../game/shared'
import type { Game } from '../game/types'

function nationalTable() {
  const g = table()
  g.mode = 'kingdoms'
  g.cards = kingdomDeck.map((card, id) => ({ ...card, id }))
  g.pile = g.cards.map(c => c.id)
  g.kingdomFirstReveal = true
  for (const [i, p] of g.players.entries()) {
    p.role = ''
    p.kingdom = {head: ['丁奉','蔡文姬','马腾','甄姬','周瑜'][i], deputy: ['孙权','邹氏','张角','曹仁','孙尚香'][i], headShown: false, deputyShown: false}
  }
  return g
}

const status = (g: Game, seat: number, id: string, own = false) =>
  kingdomAndRuleStatuses(g,seat,own).find(s => s.id === id)

test('奋迅显示有向距离的两端和来源，目标死亡或换回合后消失', () => {
  const g = nationalTable()
  showKingdom(g,0,['head'])
  const card = give(g,0,'闪')
  run(g,...kingdomActiveOptions(g,0).find(o => o.id === 'skill:奋迅')!.next)
  pick(g,'card:'+card)
  assert.equal(status(g,2,'fenxun'),undefined)
  pick(g,'target:2')
  assert.deepEqual([distance(g,0,2),distance(g,2,0)],[1,2])
  assert.equal(status(g,0,'fenxun')?.label,'奋迅')
  assert.equal(status(g,2,'fenxun')?.sourceSeat,0)
  assert.equal(status(g,4,'fenxun'),undefined)
  g.players[2].alive = false
  assert.equal(status(g,0,'fenxun'),undefined)
  g.players[2].alive = true
  run(g,{k:'startTurn',seat:1})
  assert.equal(status(g,0,'fenxun'),undefined)
  assert.equal(status(g,2,'fenxun'),undefined)
})

test('祸水仅在明置且有效时禁止明置；断肠标出正确将位且不泄露暗将身份', () => {
  const g = nationalTable()
  g.active = 1
  assert.equal(status(g,2,'huoshui-block',true),undefined)
  showKingdom(g,1,['deputy'])
  assert.equal(kingdomCanShow(g,2),false)
  assert.equal(status(g,1,'huoshui')?.sourceSeat,1)
  assert.equal(status(g,2,'huoshui-block')?.sourceSeat,1)
  run(g,{k:'kgSever',seat:3,to:1})
  pick(g,'deputy')
  assert.equal(kingdomCanShow(g,2),true)
  assert.equal(status(g,2,'huoshui-block'),undefined)
  assert.equal(status(g,1,'sever-deputy')?.label,'断肠·副将')
  run(g,{k:'kgSever',seat:3,to:2})
  pick(g,'head')
  for (const own of [false,true]) {
    assert.equal(status(g,2,'sever-head',own)?.label,'断肠·主将')
    assert.doesNotMatch(JSON.stringify(kingdomAndRuleStatuses(g,2,own)),/马腾|张角|马术|雄异|雷击|鬼道/)
  }
})

test('饮酒加伤在使用下一张杀时消耗，跳过阶段的标记于对应阶段收回', () => {
  const g = table(5,'identity')
  play(g,give(g,0,'酒'))
  assert.equal(status(g,0,'wine')?.value,'+1')
  assert.equal(status(g,1,'wine'),undefined)
  play(g,give(g,0,'杀'))
  pick(g,'seat:1')
  assert.equal(status(g,0,'wine'),undefined)
  assert.equal(g.players[1].hp,2)

  for (const [name, phase, id] of [['兵粮寸断','drawPhase','skip-draw'],['乐不思蜀','playPhase','skip-play']]) {
    g.players[1].hero = '司马懿'
    if (!g.players[1].hand.length) give(g,1,'闪')
    const delayed = give(g,0,name,'judge')
    g.players[0].flags.indulgenceBy = {[delayed]:1}
    const spade = g.pile.find(i => g.cards[i].suit === '黑桃')!
    g.pile = [...g.pile.filter(i => i !== spade),spade]
    run(g,{k:'delayed',card:delayed,seat:0},{k:'judge',seat:0,then:{k:'message',text:'判定结束'}},{k:phase,seat:0})
    pick(g,'pass')
    assert.equal(status(g,0,id)?.sourceSeat,1)
    const restored: Game = JSON.parse(JSON.stringify(g))
    delete restored.turn.shortageSkip
    delete restored.turn.indulgenceSkip
    assert.ok(status(restored,0,id))
    assert.equal(status(restored,0,id)?.sourceSeat,undefined)
    assert.doesNotMatch(status(restored,0,id)!.detail,/神速|乐不思蜀|兵粮寸断/)
    pick(g,'pass')
    assert.equal(status(g,0,id),undefined)
  }
})

test('吴六剑仅增益已明置同势力；洛神暂存的公开牌于归手后收回标记', () => {
  const g = nationalTable()
  const sword = give(g,0,'吴六剑','equip')
  showKingdom(g,0,['head'])
  assert.equal(status(g,4,'wu-sword',true),undefined)
  showKingdom(g,4,['head'])
  assert.equal(attackRange(g,4),2)
  assert.equal(status(g,4,'wu-sword')?.value,'+1')
  discard(g,sword)
  assert.equal(status(g,4,'wu-sword'),undefined)
  showKingdom(g,3,['head'])
  const spade = g.pile.find(i => g.cards[i].suit === '黑桃')!
  g.pile = [...g.pile.filter(i => i !== spade),spade]
  run(g,{k:'luoshen',seat:3})
  pick(g,'invoke')
  assert.ok(status(g,3,'luoshen')?.detail.includes(describeCard(g,spade)))
  assert.equal(g.players[3].hand.length,0)
  pick(g,'pass')
  assert.equal(status(g,3,'luoshen'),undefined)
  assert.ok(g.players[3].hand.includes(spade))
})

test('雄异已用的信息会随倾城暗置而收回，重新明置后仍记得已用', () => {
  const g = nationalTable()
  showKingdom(g,2,['head','deputy'])
  run(g)
  if (g.decision) pick(g,'pass')
  run(g,{k:'kgXiongyi',seat:2})
  assert.ok(status(g,2,'spent-雄异'))
  const equipment = give(g,1,'八卦阵')
  run(g,{k:'kgHide',seat:1,to:2,slot:'head',card:equipment})
  assert.ok(status(g,2,'spent-雄异',true))
  assert.equal(status(g,2,'spent-雄异'),undefined)
  assert.ok(view(g,2).players[2].statuses?.some(s => s.id === 'spent-雄异'))
  assert.ok(!view(g,null).players[2].statuses?.some(s => s.id === 'spent-雄异'))
  showKingdom(g,2,['head'])
  assert.ok(status(g,2,'spent-雄异'))
})

test('国战暗将周泰选择不屈后亮将，创牌公开至回复时移去', () => {
  const g = nationalTable()
  g.players[4].kingdom!.head = '周泰'
  g.players[4].hp = 1
  run(g,{k:'damage',from:0,to:4,n:1})
  assert.ok(!view(g,null).players[4].statuses?.some(s => s.id === 'windWounds'))
  pick(g,'invoke')
  assert.equal(g.players[4].kingdom!.headShown,true)
  const wound = g.players[4].flags.windWounds[0]
  const mark = view(g,null).players[4].statuses?.find(s => s.id === 'windWounds')
  assert.equal(mark?.value,1)
  assert.ok(mark?.detail.includes(describeCard(g,wound)))
  run(g,{k:'heal',to:4,n:1})
  assert.ok(!view(g,null).players[4].statuses?.some(s => s.id === 'windWounds'))
})

test('神速以杀给对手应答时显示待跳过摸牌，进入出牌阶段后收回', () => {
  const g = table()
  g.ruleset = 'wind'
  g.players[0].hero = '夏侯渊'
  const dodge = give(g,1,'闪')
  run(g,{k:'judgmentPhase',seat:0},{k:'drawPhase',seat:0},{k:'playPhase',seat:0})
  pick(g,'target:1')
  assert.equal(status(g,0,'skip-draw')?.sourceSeat,0)
  assert.match(status(g,0,'skip-draw')!.detail,/神速/)
  pick(g,'card:'+dodge)
  assert.equal(g.phase,'出牌阶段')
  assert.equal(status(g,0,'skip-draw'),undefined)
})
