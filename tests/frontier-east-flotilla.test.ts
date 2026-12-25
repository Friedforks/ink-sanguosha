import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,draft,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {discard} from '../game/shared'
import {fireHandLimit} from '../game/fire'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {pile} from '../game/expansions/frontier/west/core'

test('身份#472 绝勇 · 按入区顺序重放单目标实体牌，不会递归收牌，已离场的来源直接弃置',()=>{
  let g=board(472)
  const a=give(g,2,'杀'),b=give(g,3,'决斗'),lost=give(g,4,'杀')
  for(const [from,id] of [[2,a],[3,b],[4,lost]])
    run(g,{k:'cardCommit',name:g.cards[id].name,from,chosen:[1],costs:[id]})
  assert.deepEqual(pile(g,1,'绝'),[a,b,lost])
  assert.equal(g.players[1].hp,4)
  checkCardOwnership(g)
  g=reload(g)
  g.players[4].alive=false
  run(g,{k:'endPhase',seat:1})
  assert.equal(g.players[1].hp,2)
  assert.deepEqual(g.events?.filter(e=>e.type==='damage').map(e=>e.from),[2,3])
  assert.ok([a,b,lost].every(id=>g.discard.includes(id)))
  assert.equal(pile(g,1,'绝').length,0)
  checkCardOwnership(g)
})

test('身份#472 破降/绝勇 · 转化不收，赠牌清空绝，摸三张不占上限，失去体力并限制次数',()=>{
  const g=board(472),a=give(g,2,'杀'),cost=give(g,1,'桃')
  run(g,{k:'cardCommit',name:'杀',from:2,costs:[a],chosen:[1]})
  run(g,{k:'cardCommit',name:'杀',from:2,costs:[give(g,2,'桃')],chosen:[1],conversion:'武圣'})
  assert.equal(g.players[1].hp,3)
  assert.deepEqual(pile(g,1,'绝'),[a])
  run(g,{k:'play',seat:1})
  pick(g,'skill:破降');pick(g,card(cost));pick(g,'target:2')
  assert.equal(g.players[1].hp,2)
  assert.equal(g.players[1].hand.length,3)
  assert.equal(fireHandLimit(g,1),5)
  assert.ok(g.discard.includes(a))
  assert.ok(g.players[2].hand.includes(cost))
  assert.equal(pile(g,1,'绝').length,0)
  assert.ok(!options(g).some(o=>o.id==='skill:破降'))
  checkCardOwnership(g)
})

test('身份#473 明察 · 改版取顶三张中八点及以下，原序放回其余牌，再从他人随机得牌',()=>{
  const g=board(473),a=contestCard(g,1,8),b=contestCard(g,1,9),c=contestCard(g,1,1),gift=give(g,2,'桃')
  top(g,a,b,c)
  run(g,{k:'drawPhase',seat:1})
  pick(g,'invoke');pick(g,'target:2')
  assert.deepEqual(g.players[1].hand,[a,c,gift])
  assert.equal(g.pile.at(-1),b)
  conserved(g)
})

test('身份#473 敬重 · 弃两张黑牌后标记，下个出牌阶段只拿前三张结算后仍在弃牌堆的牌',()=>{
  const g=board(473)
  const ids=[give(g,1,'杀','hand','黑桃'),give(g,1,'杀','hand','梅花')]
  g.phase='弃牌阶段'
  for(const id of ids)discard(g,id)
  g.turn.phaseDiscards=ids
  run(g,{k:'packAfterDiscard',seat:1})
  pick(g,'target:2')
  g.turn={slashes:0};g.active=2;g.phase='出牌阶段'
  const cards=[]
  for(let i=0;i<4;i++){
    const id=give(g,2,'杀')
    cards.push(id)
    run(g,{k:'cardCommit',name:'杀',from:2,costs:[id],chosen:[i%2?3:4]})
  }
  assert.deepEqual(g.players[1].hand,cards.slice(0,3))
  assert.ok(g.discard.includes(cards[3]))
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[1].flags.eastRespect,undefined)
  conserved(g)
})

test('身份#493 结姻/良助/枭姬 · 开局指定助，赠牌换护甲，收妆后归吴，失去装备摸二再弃场上牌',()=>{
  let g=draft({1:493})
  pick(g,'target:2')
  g.stack=[];g.decision=null;g.active=1;g.turn={slashes:0};g.phase='出牌阶段'
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
  const gift=give(g,2,'桃'),makeup=give(g,3,'青釭剑','equip')
  run(g,{k:'play',seat:1})
  pick(g,'give')
  assert.equal(g.players[2].flags.frontierArmor,1)
  assert.deepEqual(g.players[1].hand,[gift])
  pick(g,'skill:良助');pick(g,card(makeup));pick(g,'draw')
  assert.deepEqual(pile(g,1,'妆'),[makeup])
  assert.equal(g.players[2].hand.length,2)
  checkCardOwnership(g)
  g=reload(g)
  g.stack=[];g.decision=null;g.turn={slashes:0};g.players[1].hp=2
  run(g,{k:'play',seat:1})
  pick(g,'move');pick(g,'remove')
  assert.equal(g.players[1].faction,'吴')
  assert.deepEqual([g.players[1].hp,g.players[1].maxHp],[3,3])
  assert.ok(g.players[1].hand.includes(makeup))
  assert.equal(pile(g,1,'妆').length,0)
  g.stack=[];g.decision=null
  const gear=give(g,3,'藤甲','equip')
  run(g,{k:'discard',card:give(g,1,'白银狮子','equip')})
  pick(g,card(gear))
  assert.equal(g.players[1].hand.length,4)
  assert.ok(g.discard.includes(gear))
  checkCardOwnership(g)
})

test('身份#495 筑舰/断索 · 舰队至少两人，断索先解绑再逐个火伤，未选者不传导',()=>{
  const g=board(495)
  give(g,2,'青釭剑','equip');give(g,4,'藤甲','equip')
  for(const i of [2,3,4])g.players[i].flags.chained=true
  run(g,{k:'play',seat:1})
  pick(g,'skill:筑舰');pick(g,'target:2')
  assert.ok(!options(g).some(o=>o.id==='done'))
  pick(g,'target:4')
  assert.equal(g.players[2].hand.length,1)
  assert.equal(g.players[4].hand.length,1)
  pick(g,'skill:断索');pick(g,'target:2');pick(g,'target:4');pick(g,'done')
  assert.deepEqual([2,3,4].map(i=>g.players[i].hp),[3,4,2])
  assert.deepEqual([2,3,4].map(i=>g.players[i].flags.chained),[false,true,false])
  conserved(g)
})

test('身份#497 燕语/樵拾 · 弃两张不同属性杀令另一人摸六，伤害源同意时回等量体力并摸二',()=>{
  const g=board(497),a=give(g,1,'火杀'),b=give(g,1,'雷杀')
  give(g,1,'杀')
  run(g,{k:'play',seat:1})
  for(const id of [a,b]){pick(g,'skill:燕语');pick(g,card(id))}
  assert.ok(!options(g).some(o=>o.id==='skill:燕语'))
  pick(g,'end');pick(g,'target:2')
  assert.equal(g.players[2].hand.length,6)
  run(g,{k:'damage',from:3,to:1,name:'决斗',n:2})
  assert.equal(g.decision?.seat,3)
  pick(g,'invoke')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[3].hand.length,2)
  run(g,{k:'damage',from:3,to:1,name:'决斗',n:1})
  assert.equal(g.players[1].hp,2);assert.equal(options(g).length,0)
  conserved(g)
})
