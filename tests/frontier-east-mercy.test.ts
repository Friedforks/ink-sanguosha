import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find} from '../game/card-test-support'
import {attackRange,playable} from '../game/cards'
import {ruleFor} from '../game/military'
import {mercyCards,storeMercy} from '../game/expansions/frontier/east/mercy'
import {checkCardOwnership} from '../scripts/simulate-mobile'

test('身份#306 破橹 · 首次生成方块九唯一霹雳车，造成伤害后弃光装备，弃牌堆可复用',()=>{
  let g=board(306)
  const length=g.cards.length
  give(g,2,'藤甲','equip')
  give(g,2,'青釭剑','equip')
  run(g,{k:'startTurn',seat:1})
  const id=g.players[1].equip[0]
  assert.deepEqual(g.cards[id],{name:'霹雳车',suit:'方块',rank:9,id:length})
  assert.equal(attackRange(g,1),9)
  g=reload(g)
  g.stack=[];g.decision=null
  run(g,{k:'damage',from:1,to:2,n:1,name:'决斗'})
  pick(g,'invoke')
  assert.equal(g.players[2].equip.length,0)
  run(g,{k:'discard',card:id},{k:'startTurn',seat:1})
  assert.equal(g.cards.length,length+1)
  assert.deepEqual(g.players[1].equip,[id])
  checkCardOwnership(g)
})

test('身份#306 破橹/筹略 · 无车受伤补牌并使用随机武器，接受赠牌后复用上次伤害牌',()=>{
  const g=board(306),p=g.players[1],gift=give(g,2,'闪')
  run(g,{k:'damage',from:3,to:1,n:1,name:'决斗'})
  assert.equal(p.hand.length,1)
  assert.equal(ruleFor(g.cards[p.equip[0]].name).type,'武器')
  const hp=g.players[3].hp
  run(g,{k:'play',seat:1})
  pick(g,'target:2')
  pick(g,card(gift))
  assert.ok(p.hand.includes(gift))
  pick(g,'seat:3')
  assert.equal(g.players[3].hp,hp-1)
  checkCardOwnership(g)
})

test('身份#412 渊清/疏陈 · 用牌类别各取一张入仁，四张濒死时全取回复，公共区随重连恢复',()=>{
  let g=board(412)
  const slash=give(g,1,'杀'),coal=give(g,1,'无中生有')
  run(g,{k:'play',seat:1})
  pick(g,card(slash))
  pick(g,'seat:2')
  pick(g,card(coal))
  pick(g,'end')
  assert.deepEqual(new Set(mercyCards(g)),new Set([slash,coal]))
  storeMercy(g,g.pile.slice(0,2))
  const ids=mercyCards(g).slice()
  g=reload(g)
  run(g,{k:'damage',from:2,to:3,n:4,name:'决斗'})
  assert.equal(g.players[3].hp,1)
  assert.equal(mercyCards(g).length,0)
  assert.ok(ids.every(i=>g.players[1].hand.includes(i)))
  checkCardOwnership(g)
})

test('身份#417 济世/病论 · 无伤牌入仁，有伤牌不入，六张容量及溢出不摸，取出补一后可延迟治疗',()=>{
  const g=board(417),p=g.players[1]
  const a=give(g,1,'无中生有'),b=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  pick(g,card(a))
  assert.deepEqual(mercyCards(g),[a])
  pick(g,card(b))
  pick(g,'seat:2')
  assert.ok(!mercyCards(g).includes(b))
  const n=p.hand.length,ids=g.pile.slice(0,6)
  storeMercy(g,ids)
  assert.equal(mercyCards(g).length,6)
  assert.ok(g.discard.includes(a))
  assert.equal(p.hand.length,n)
  pick(g,'skill:病论')
  pick(g,card(ids[0]))
  pick(g,'target:2')
  pick(g,'heal')
  assert.equal(p.hand.length,n+1)
  assert.ok(!options(g).some(o=>o.id==='skill:病论'))
  pick(g,'end')
  g.active=2
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[2].hp,g.players[2].maxHp)
  checkCardOwnership(g)
})

test('身份#417 疗疫 · 手牌较少时从仁取差额，较多时至多回存四张',()=>{
  for(const low of [false,true]){
    const g=board(417),v=g.players[2],ids=g.pile.slice(0,4)
    if(low)storeMercy(g,ids)
    else for(let i=0;i<9;i++)give(g,2,'杀')
    run(g,{k:'startTurn',seat:2})
    pick(g,'invoke')
    const selected=low?ids:v.hand.slice(0,4)
    for(const id of selected)pick(g,card(id))
    assert.equal(mercyCards(g).length,low?0:4)
    assert.equal(v.hand.length,low?6:7)
    assert.equal(g.players[1].hand.length,low?1:0)
    checkCardOwnership(g)
  }
})

test('身份#418 戈帛/颂蜀 · 真实回复将牌入仁，体力更高者改取仁后不得指定其他角色',()=>{
  const g=board(418),id=find(g,'杀')
  top(g,id)
  g.players[2].hp--
  run(g,{k:'heal',from:2,to:2,n:1})
  assert.deepEqual(mercyCards(g),[id])
  g.active=2
  run(g,{k:'drawPhase',seat:2})
  pick(g,'invoke')
  pick(g,card(id))
  assert.deepEqual(g.players[2].hand,[id])
  assert.equal(playable(g,2,'杀',[id]),false)
  assert.equal(mercyCards(g).length,0)
  checkCardOwnership(g)
})
