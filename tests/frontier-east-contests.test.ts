import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {view} from '../game/engine'
import {ruleFor} from '../game/military'

test('身份#403 引裾 · 不出杀者下次跳过出牌和弃牌，再下次恢复',()=>{
  const g=board(403)
  for(let i=0;i<5;i++)contestCard(g,3,i+1)
  run(g,{k:'play',seat:1})
  pick(g,'skill:引裾');pick(g,'target:3')
  if(options(g).some(o=>o.id==='pass'))pick(g,'pass')
  assert.equal(g.players[3].flags.eastTug,true)
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:3})
  assert.equal(g.players[3].hand.length,7)
  assert.equal(g.players[3].flags.eastTug,undefined)
  assert.notEqual(reload(g).decision?.seat,3)
  conserved(g)
})

test('身份#403 持节 · 仅首次单目标判定，七点取消，不再重复',()=>{
  const g=board(403),p=g.players[1]
  top(g,contestCard(g,2,7))
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[1]})
  pick(g,'invoke')
  assert.equal(p.hp,3)
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[1]})
  assert.equal(p.hp,2)
  conserved(g)
})

test('身份#411 明伐 · 先展示再拼点，六点胜过七点，取一牌并按原点数得到五点牌',()=>{
  const g=board(411),a=contestCard(g,1,6),b=contestCard(g,3,7)
  const gear=give(g,3,'藤甲','equip')
  run(g,{k:'endPhase',seat:1})
  pick(g,card(a))
  run(g,{k:'startTurn',seat:1})
  pick(g,'target:3');pick(g,card(b));pick(g,card(gear))
  assert.ok(g.players[1].hand.includes(gear))
  assert.equal(g.cards[g.players[1].hand.at(-1)!].rank,5)
  assert.equal(g.players[1].flags.eastOpen,undefined)
  conserved(g)
})

test('身份#411 戎备 · 保持原武器，分别装备空置的防具与两种坐骑，限定技不可再用',()=>{
  const g=board(411),weapon=give(g,3,'青釭剑','equip')
  run(g,{k:'play',seat:1})
  pick(g,'skill:戎备');pick(g,'target:3')
  const gear=g.players[3].equip
  assert.ok(gear.includes(weapon))
  assert.deepEqual(new Set(gear.map(i=>ruleFor(g.cards[i].name).type)),new Set(['武器','防具','+1马','-1马']))
  assert.ok(!options(g).some(o=>o.id==='skill:戎备'))
  conserved(g)
})

test('身份#421 奉节 · 指定参照者，跟随其体力补到四张和弃至两张',()=>{
  const g=board(421)
  run(g,{k:'turnPreparation',seat:1})
  pick(g,'target:3')
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:2})
  assert.equal(g.players[1].hand.length,4)
  g.players[3].hp=2
  run(g,{k:'endPhase',seat:4})
  for(let i=0;i<2;i++)pick(g,card(g.players[1].hand[0]))
  assert.equal(g.players[1].hand.length,2)
  conserved(g)
})

test('身份#421 请决 · 拼点胜取消目标，未胜由自己承受，整轮一次',()=>{
  for(const wins of [false,true]){
    const g=board(421),a=contestCard(g,1,wins?12:1),b=contestCard(g,2,7)
    g.players[3].hp=3
    top(g,find(g,'桃'))
    run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[3]})
    pick(g,'invoke');pick(g,card(a));pick(g,card(b))
    assert.equal(g.players[3].hp,3)
    assert.equal(g.players[1].hp,wins?3:2)
    run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[3]})
    assert.equal(g.players[3].hp,2)
    conserved(g)
  }
})

test('身份#422 直辩 · 拼点胜同时移入装备并回复，跳过紧接的一次摸牌',()=>{
  const g=board(422),a=contestCard(g,1,12),b=contestCard(g,3,7),gear=give(g,3,'藤甲','equip')
  g.players[1].hp=2
  run(g,{k:'turnPreparation',seat:1})
  pick(g,'target:3');pick(g,card(a));pick(g,card(b));pick(g,'both:'+gear)
  assert.equal(g.players[1].hp,3)
  assert.deepEqual(g.players[1].equip,[gear])
  g.stack=[];g.decision=null
  assert.equal(g.players[1].hand.length,0)
  run(g,{k:'drawPhase',seat:1})
  assert.equal(g.players[1].hand.length,2)
  conserved(g)
})

test('身份#422 御严 · 高体力出实体杀需交出更大点数的牌，拒交取消，虚拟杀无此限制',()=>{
  for(const pays of [true,false]){
    const g=board(422),payment=contestCard(g,2,13),slash=give(g,2,'杀')
    run(g,{k:'cardCommit',from:2,name:'杀',costs:[slash],chosen:[1]})
    pick(g,pays?card(payment):'pass')
    assert.equal(g.players[1].hand.includes(payment),pays)
    if(options(g).some(o=>o.id==='pass'))pick(g,'pass')
    assert.equal(g.players[1].hp,pays?2:3)
    run(g,{k:'slash',from:2,to:1})
    if(options(g).some(o=>o.id==='pass'))pick(g,'pass')
    assert.equal(g.players[1].hp,pays?1:2)
    conserved(g)
  }
})

test('身份#428 雅俊/尊嫡 · 多摸且仅能以新牌拼点，置顶黑牌后判定受益人摸三',()=>{
  const g=board(428),old=contestCard(g,1,7),a=contestCard(g,1,13)
  const b=g.pile.find(i=>g.cards[i].rank<12&&g.cards[i].suit==='黑桃')!
  top(g,a,b)
  const second=contestCard(g,3,1)
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].hand.length,4)
  assert.ok(!options(g).some(o=>o.id===card(old)))
  pick(g,card(a));pick(g,'target:3');pick(g,card(second));pick(g,card(second))
  assert.equal(g.pile.at(-1),second)
  top(g,b)
  pick(g,'skill:尊嫡');pick(g,card(old));pick(g,'target:3')
  assert.equal(g.players[3].hand.length,3)
  assert.ok(g.discard.includes(old))
  conserved(g)
})

test('身份#435 司敌 · 私密预测不泄漏，重连后猜中他人可取消并反伤或摸牌',()=>{
  for(const cancel of [true,false]){
    let g=board(435)
    run(g,{k:'cardCommit',from:1,name:'青釭剑',costs:[give(g,1,'青釭剑')],chosen:[]})
    pick(g,'target:2')
    assert.doesNotMatch(JSON.stringify(view(g,2)),/预测其唯一目标/)
    pick(g,'target:3')
    g=reload(g)
    assert.doesNotMatch(JSON.stringify(view(g,3)),/eastSidi/)
    run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[3]})
    pick(g,cancel?'cancel-card':'draw')
    assert.equal(g.players[3].hp,cancel?4:3)
    assert.equal(g.players[2].hp,cancel?3:4)
    assert.equal(g.players[1].hand.length,cancel?0:2)
    assert.equal(g.players[1].flags.eastSidi[2],undefined)
    conserved(g)
  }
})
