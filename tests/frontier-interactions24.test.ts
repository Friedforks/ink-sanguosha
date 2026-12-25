import assert from 'node:assert/strict'
import test from 'node:test'
import {act, applyCardBatch, getDecision, view} from '../game/engine'
import {give, pick, play, run} from '../game/card-test-support'
import {describeCard} from '../game/match-memory'
import {discard, draw, label} from '../game/shared'
import type {Game} from '../game/types'
import {modelTable} from '../server/model-context'
import {makeRoom, project} from '../server/room'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {arena, assign, batch, choose, ids} from './frontier-north-fixture'
import {board, card, draft, reload} from './mobile-identity-fixture'

function room(g: Game) {
  const r = makeRoom('CROSSX','p0',{size:5,ruleset:'all',edition:'mobile',draftMode:'free'},0)
  r.game = g
  r.phase = 'playing'
  r.seats = g.players.map((p,i) => ({kind:'human',owner:'p'+i,name:p.name}))
  return r
}

function samePublicView(g: Game, alternative: Game, owner: number) {
  const left = room(g), right = room(alternative)
  // Reload strips undefined values. Compare exactly what crosses the wire.
  const same = (a:unknown,b:unknown) => JSON.stringify(a) === JSON.stringify(b)
  // Swapping a private decision cannot change *any* public projection. This
  // catches older fields like skillState as well as new status descriptions.
  for (const viewer of [...g.players.keys(), null]) {
    if (viewer === owner) continue
    const uid = viewer == null ? 'spectator' : 'p'+viewer
    assert.ok(same(project(left,uid,null,0),project(right,uid,null,0)),uid+' 可区分秘密选择')
    if (viewer != null) assert.ok(same(modelTable(g,viewer,false),modelTable(alternative,viewer,false)),uid+' 模型可区分秘密选择')
  }
  checkCardOwnership(g)
  checkCardOwnership(alternative)
}

test('明任两种扣牌在其他席、旁观与模型上不可区分，重连和失效后仍只显示一份任', () => {
  const first = draft({1:569}), second = reload(first)
  const [a,b] = first.players[1].hand
  assert.ok(first.decision?.privateToActor)
  assert.notEqual(describeCard(first,a),describeCard(first,b))
  pick(first,card(a))
  pick(second,card(b))
  const restored = reload(first)
  assert.equal(restored.players[1].flags.ren,a)
  const owner = view(restored,1).players[1].statuses!.filter(s => s.label === '任')
  assert.equal(owner.length,1)
  assert.ok(owner[0].detail.includes(label(restored,a)) || owner[0].detail.includes(describeCard(restored,a)))
  samePublicView(restored,second,1)
  for (const g of [restored,second]) {
    g.turn.btSilenced = {1:true}
    assert.equal(view(g,null).players[1].statuses?.filter(s => s.label === '任').length,1)
  }
  samePublicView(restored,second,1)
})

test('精策预测不会暴露给目标席，回合间重连后只有猜中者收到一次奖励', () => {
  const g = board(607), selected = g.pile.slice(-3).reverse()
  run(g,{k:'turnPreparation',seat:1})
  pick(g,'end')
  pick(g,card(selected[0]))
  const other = reload(g)
  assert.ok(g.decision?.privateToActor)
  assert.ok(project(room(g),'p1',null,0).decision?.prompt.includes(label(g,selected[0])))
  assert.equal(project(room(g),'p2',null,0).decision,null)
  pick(g,'target:2')
  pick(other,'target:3')
  for (const id of selected.slice(1)) {
    for (const copy of [g,other]) {
      pick(copy,card(id))
      pick(copy,'none')
    }
    samePublicView(g,other,1)
  }
  assert.equal(g.active,2)
  assert.equal(g.pile.at(-1),selected[0])
  for (const [copy,reward] of [[reload(g),1],[reload(other),0]] as const) {
    const before = copy.players[1].hand.length
    draw(copy,2,1)
    assert.ok(copy.players[2].hand.includes(selected[0]))
    pick(copy,'end')
    assert.equal(copy.players[1].hand.length,before+reward)
    checkCardOwnership(copy)
  }
})

test('伺锋分置多人后，所有持有者看不到扣牌次序，来源死亡会清空各牌区', () => {
  const g = board(665), selected = g.pile.slice(-3).reverse()
  run(g,{k:'endPhase',seat:1})
  pick(g,'invoke')
  const swapped = reload(g)
  const recipients = [2,3,2]
  for (const [copy,sequence] of [[g,selected],[swapped,[...selected].reverse()]] as const) {
    for (const [index,id] of sequence.entries()) {
      pick(copy,card(id))
      pick(copy,'target:'+recipients[index])
    }
  }
  samePublicView(g,swapped,1)
  const restored = reload(g)
  for (const [seat,n] of [[2,2],[3,1]]) {
    const statuses = view(restored,seat).players[seat].statuses
    assert.equal(statuses?.find(s => s.label === '伺锋')?.value,n)
  }
  run(restored,{k:'loseHp',to:1,n:restored.players[1].hp})
  assert.equal(restored.players[1].alive,false)
  assert.deepEqual(new Set(restored.discard),new Set(selected))
  assert.equal(restored.discard.length,selected.length)
  for (const seat of new Set(recipients)) {
    assert.ok(!view(restored,seat).players[seat].statuses?.some(s => s.label === '伺锋'))
    assert.equal(restored.players[seat].flags.northAmbusher,undefined)
  }
  checkCardOwnership(restored)
})

test('好施借闪通过真实响应，越权和重发均不扣牌，来源下回合撤销借用', () => {
  const g = board(638), dodge = give(g,1,'闪')
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:2')
  g.active = 3
  g.phase = '出牌阶段'
  play(g,give(g,3,'杀'),3)
  pick(g,'seat:2')
  const pending = getDecision(g)!
  const id = 'haoshi:'+dodge
  const r = room(g)
  assert.ok(project(r,'p2',null,0).decision?.options.some(o => o.id === id))
  assert.equal(project(r,'p3',null,0).decision,null)
  const visible = (seat:number) => modelTable(g,seat,false).players[2].statuses?.find(s => s.label === '好施')
  assert.ok(visible(2)?.detail.includes(label(g,dodge)))
  assert.ok(!visible(3)?.detail.includes(label(g,dodge)))
  const restored = reload(g)
  assert.throws(() => act(restored,3,pending.id,id))
  assert.deepEqual(restored,reload(g))
  const before = restored.players[2].hp
  act(restored,2,pending.id,id)
  assert.equal(restored.players[2].hp,before)
  assert.equal(restored.players[1].hand.length,3)
  assert.ok(restored.discard.includes(dodge))
  const settled = JSON.stringify(restored)
  assert.throws(() => act(restored,2,pending.id,id))
  assert.equal(JSON.stringify(restored),settled)
  run(restored,{k:'startTurn',seat:1})
  assert.ok(!view(restored,2).players[2].statuses?.some(s => s.label === '好施'))
  checkCardOwnership(restored)
})

function turnAt(g:Game, seat:number) {
  g.stack = []
  g.decision = null
  g.active = seat
  g.phase = '出牌阶段'
  g.turn = {slashes:0}
}

test('甘露交换陷坚与白银狮子，折锐和回复各一次，转入的陷坚仍占防具栏', () => {
  const g = board(649,1,{3:107})
  const slash = give(g,1,'杀'), shield = give(g,3,'白银狮子','equip')
  play(g,slash,1)
  choose(g,'seat:2','place','slot:防具')
  assert.equal(g.cards[slash].name,'陷坚·防具')
  const hp = g.players[2].hp
  turnAt(g,3)
  g.players[3].hp--
  run(g,{k:'play',seat:3})
  choose(g,'skill:甘露','target:2')
  const restored = reload(g)
  pick(restored,'target:3')
  assert.deepEqual(restored.players[2].equip,[shield])
  assert.equal(restored.players[2].hp,hp-1)
  assert.equal(restored.players[3].hp,restored.players[3].maxHp)
  assert.deepEqual(restored.players[3].equip,[slash])
  const target = view(restored,null).players[3]
  assert.equal(target.equip[0].name,'陷坚·防具')
  assert.equal(target.statuses?.find(s => s.label === '陷坚')?.sourceSeat,1)
  assert.ok(!view(restored,null).players[2].statuses?.some(s => s.label === '陷坚'))
  checkCardOwnership(restored)
  turnAt(restored,4)
  discard(restored,slash)
  run(restored)
  assert.equal(restored.players[3].hp,restored.players[3].maxHp-1)
  assert.equal(restored.cards[slash].name,'杀')
  assert.ok(restored.discard.includes(slash))
  assert.ok(!view(restored,null).players[3].statuses?.some(s => s.label === '陷坚'))
  checkCardOwnership(restored)
})

test('大攻车阻止陷坚装备时，弃牌堆保留原牌名，无虚假的折锐标记', () => {
  const g = arena(593)
  assign(g,649,1)
  run(g,{k:'playPhase',seat:0})
  choose(g,'defense','target:2')
  const cart = g.players[2].equip[0]
  turnAt(g,1)
  const slash = give(g,1,'杀')
  play(g,slash,1)
  choose(g,'seat:2','place')
  const restored = reload(g)
  pick(restored,'slot:防具')
  assert.deepEqual(restored.players[2].equip,[cart])
  assert.equal(restored.players[2].hp,restored.players[2].maxHp)
  assert.ok(restored.discard.includes(slash))
  assert.equal(restored.cards[slash].name,'杀')
  const statuses = view(restored,null).players[2].statuses!
  assert.ok(!statuses.some(s => s.label === '陷坚'))
  assert.equal(statuses.find(s => s.id === 'north-cart')?.value,2)
  checkCardOwnership(restored)
})

test('谏牌的持有者保留手牌，苦谏来源阵亡后不再显示或结算奖励', () => {
  const g = board(566)
  const a = give(g,1,'闪'), b = give(g,1,'闪')
  run(g,{k:'play',seat:1})
  pick(g,'skill:苦谏')
  batch(g,a,b)
  choose(g,'target:2','end')
  const status = (copy:Game,observer:number|null) =>
    view(copy,observer).players[2].statuses?.find(s => s.label === '谏')
  assert.equal(status(g,null)?.value,2)
  assert.ok(status(g,2)?.detail.includes(label(g,a)))
  assert.ok(!status(g,4)?.detail.includes(label(g,a)))
  run(g,{k:'loseHp',to:1,n:g.players[1].hp})
  const restored = reload(g)
  assert.equal(restored.players[1].alive,false)
  assert.deepEqual(restored.players[2].hand,[a,b])
  for (const observer of [2,3,null]) assert.equal(status(restored,observer),undefined)
  run(restored,{k:'response',name:'闪',seat:2,success:[],failure:[]})
  pick(restored,card(a))
  assert.deepEqual(restored.players[2].hand,[b])
  checkCardOwnership(restored)
})

test('好施受益者阵亡后关闭双方标识，死者不能借此继续查看来源新摸的牌', () => {
  const g = board(638)
  give(g,1,'闪')
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:2')
  const previous = modelTable(g,2,false).players[2].statuses?.find(s => s.label === '好施')
  assert.equal(previous?.sourceSeat,1)
  run(g,{k:'loseHp',to:2,n:g.players[2].hp})
  const restored = reload(g)
  assert.equal(restored.players[2].alive,false)
  const fresh = restored.pile.at(-1)!
  draw(restored,1,1)
  assert.ok(restored.players[1].hand.includes(fresh))
  const dead = project(room(restored),'p2',null,0).game!
  assert.equal(dead.players[1].hand,undefined)
  for (const seat of [1,2]) {
    assert.ok(!dead.players[seat].statuses?.some(s => s.label === '好施'))
    assert.ok(!modelTable(restored,2,false).players[seat].statuses?.some(s => s.label === '好施'))
  }
  checkCardOwnership(restored)
})

for (const [choice,name] of [['spear','丈八蛇矛'],['fuhun','父魂']]) {
  test('冲垒下用'+name+'响应南蛮，两步选牌和批量支付均不能消耗锦囊', () => {
    const g = board(647,1,{2:137})
    const a = give(g,2,'闪'), b = give(g,2,'闪'), trick = give(g,2,'无中生有')
    give(g,2,'丈八蛇矛','equip')
    play(g,give(g,1,'南蛮入侵'),1)
    pick(g,choice)
    const select = getDecision(g)!
    assert.equal(select.seat,2)
    assert.ok(!ids(g).includes(card(trick)))
    const r = room(g)
    const shown = project(r,'p2',null,0).decision!
    assert.ok(shown.multiCards)
    assert.ok(!shown.options.some(o => o.id === card(trick)))
    const before = JSON.stringify(g)
    assert.equal(applyCardBatch(g,2,select.id,[trick,a]),null)
    assert.equal(applyCardBatch(g,2,select.id,[b,trick]),null)
    assert.equal(JSON.stringify(g),before)
    const paid = applyCardBatch(g,2,select.id,[a,b])
    assert.ok(paid)
    assert.deepEqual(paid.players[2].hand,[trick])
    const single = reload(g)
    pick(single,card(a))
    assert.ok(!ids(single).includes(card(trick)))
    pick(single,card(b))
    assert.deepEqual(single.players[2].hand,paid.players[2].hand)
    assert.equal(single.players[2].hp,single.players[2].maxHp)
    assert.equal(getDecision(single)?.prompt,getDecision(paid)?.prompt)
    checkCardOwnership(single)
    checkCardOwnership(paid)
  })
}

test('摧阵先令现有守御车折损一次，余下耐久抵伤，可转走却不能再放回废栏', () => {
  const g = arena(593)
  assign(g,636,1)
  run(g,{k:'playPhase',seat:0})
  choose(g,'defense','target:2')
  const cart = g.players[2].equip[0]
  turnAt(g,1)
  for (let i=0; i<g.players[2].hp; i++) give(g,2,'杀')
  play(g,give(g,1,'杀'),1)
  choose(g,'seat:2','invoke')
  assert.equal(g.players[2].hp,g.players[2].maxHp)
  assert.ok(g.players[2].flags.closedSlots.includes('武器'))
  assert.deepEqual(g.players[2].equip,[cart])
  const durability = (copy:Game,seat:number) =>
    view(copy,null).players[seat].statuses?.find(s => s.id === 'north-cart')?.value
  assert.equal(durability(g,2),1)
  const restored = reload(g)
  turnAt(restored,0)
  run(restored,{k:'playPhase',seat:0})
  pick(restored,'target:3')
  assert.deepEqual(restored.players[3].equip,[cart])
  assert.equal(durability(restored,3),1)
  assert.deepEqual(restored.players[2].equip,[])
  turnAt(restored,0)
  run(restored,{k:'playPhase',seat:0})
  assert.ok(ids(restored).includes('target:1'))
  assert.ok(!ids(restored).includes('target:2'))
  checkCardOwnership(restored)
})

test('冲垒下仅一张基本手牌时，父魂和丈八都不能响应南蛮，锦囊仍可应杀作闪', () => {
  const g = board(647,1,{2:137})
  const dodge = give(g,2,'闪'), trick = give(g,2,'无中生有')
  give(g,2,'丈八蛇矛','equip')
  const other = reload(g)
  play(g,give(g,1,'南蛮入侵'),1)
  assert.equal(g.players[2].hp,g.players[2].maxHp-1)
  assert.deepEqual(g.players[2].hand,[dodge,trick])
  play(other,give(other,1,'杀'),1)
  pick(other,'seat:2')
  assert.ok(ids(other).includes(card(dodge)))
  pick(other,'chonglei:'+trick)
  assert.equal(other.players[2].hp,other.players[2].maxHp)
  assert.deepEqual(other.players[2].hand,[dodge])
  assert.ok(other.discard.includes(trick))
  checkCardOwnership(g)
  checkCardOwnership(other)
})
