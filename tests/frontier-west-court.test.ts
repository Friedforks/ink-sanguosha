import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash, distance } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, options, reload, top } from './mobile-identity-fixture'

function choose(g:Game,...ids:string[]){for(const id of ids)pick(g,id)}
function start(g:Game){run(g,{k:'playPhase',seat:1})}
function clear(g:Game,seat=1){g.stack=[];g.decision=null;g.active=seat;g.turn={slashes:0}}
function has(g:Game,id:string){return options(g).some(o=>o.id===id)}
test('身份#62 竭缘 · 黑牌增伤，红牌减伤至零，同一伤害不反复询问',()=>{
  const g=board(62)
  const black=give(g,1,'杀','hand','黑桃'),red=give(g,1,'闪')
  run(g,{k:'damage',from:1,to:2,n:1},{k:'damage',from:3,to:1,n:1})
  choose(g,card(black),card(red))
  assert.equal(g.players[2].hp,2);assert.equal(g.players[1].hp,3)
  assert.ok(!g.events?.some(e=>e.type==='damage'&&e.to===1))
  checkCardOwnership(g)
})
test('身份#62 焚心 · 非主公可与死者交换身份，一局一次',()=>{
  const g=board(62)
  const other=g.players.findIndex((p,i)=>i!==0&&p.role!==g.players[1].role)
  const old=g.players[other].role,role=g.players[1].role
  run(g,{k:'damage',from:1,to:other,n:6})
  pick(g,'invoke')
  assert.equal(g.players[1].role,old);assert.equal(g.players[other].role,role)
  assert.equal(g.players[other].alive,false);assert.ok(g.players[1].flags.westSwitched)
  checkCardOwnership(g)
})
test('身份#63 庸肆/觊玺 · 界袁术按势力数摸牌，弃牌后满三个平安回合觉醒',()=>{
  const g=board(63),p=g.players[1]
  run(g,{k:'drawPhase',seat:1})
  assert.equal(p.hand.length,3)
  run(g,{k:'discardPhase',seat:1});pick(g,card(p.hand[0]))
  assert.equal(p.hand.length,2)
  for(let i=0;i<3;i++){
    clear(g);run(g,{k:'nextTurn',seat:1})
    if(i<2)assert.equal(p.flags.westCalm,i+1)
  }
  pick(g,'pride');assert.ok(skill(g,1,'妄尊'))
  assert.equal(p.maxHp,5);assert.equal(p.hp,5);checkCardOwnership(g)
})
test('身份#74 陈情 · 四种花色弃牌救援，重复濒死不能重用',()=>{
  const g=board(74)
  g.players[2].hp=1
  const ids=['黑桃','梅花','红桃','方块'].map(s=>g.pile.find(i=>g.cards[i].suit===s)!)
  top(g,...ids)
  run(g,{k:'damage',to:2,from:0,n:1})
  choose(g,'target:3',...ids.map(card))
  assert.equal(g.players[2].hp,1);assert.equal(g.players[3].hand.length,0)
  assert.ok(ids.every(i=>g.discard.includes(i)))
  run(g,{k:'damage',to:2,from:0,n:1})
  assert.equal(g.players[2].alive,false);checkCardOwnership(g)
})
test('身份#74 默识 · 结束阶段依次重用前两张牌，不能把本次出牌再记入',()=>{
  const g=board(74),first=give(g,1,'无中生有'),second=give(g,1,'杀')
  play(g,first,1);play(g,second,1);pick(g,'seat:2')
  run(g,{k:'endPhase',seat:1})
  pick(g,card(g.players[1].hand[0]))
  pick(g,card(g.players[1].hand[0]));pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  assert.deepEqual(g.turn.westMemo,['无中生有','杀'])
  checkCardOwnership(g)
})
test('身份#77 雪恨/虎啸/武继 · 展示牌仅能作杀，升级后结算摸牌，背水同时解距和火伤',()=>{
  const g=board(77)
  const fee=give(g,1,'闪'),snow=give(g,1,'桃')
  run(g,{k:'damage',from:2,to:1,n:1});pick(g,card(snow))
  start(g);choose(g,'skill:武继','skill:虎啸','both',card(fee),'target:3')
  assert.equal(g.players[3].hp,3)
  assert.equal(distance(g,1,3),2);assert.ok(canSlash(g,1,3))
  choose(g,card(snow),'seat:3')
  assert.equal(g.players[3].hp,2);assert.equal(g.turn.slashes,0)
  assert.equal(g.players[1].hand.length,1)
  assert.ok(!has(g,'skill:虎啸'));assert.ok(!has(g,'skill:武继'))
  checkCardOwnership(g)
})
test('身份#79 星舞/落雁 · 存牌授予天香与流离，凑齐三花色移除并先弃装备后伤害',()=>{
  let g=board(79)
  const armor=give(g,2,'藤甲','equip')
  for(const suit of ['黑桃','红桃','梅花']){
    const id=give(g,1,'杀','hand',suit)
    run(g,{k:'discardPhase',seat:1});pick(g,card(id))
    if(suit!=='梅花'){
      assert.ok(skill(g,1,'天香')&&skill(g,1,'流离'))
      g=reload(g)
    }
    checkCardOwnership(g)
  }
  pick(g,'target:2')
  assert.ok(g.discard.includes(armor))
  assert.equal(g.players[2].hp,2);assert.equal(skill(g,1,'天香'),false)
  checkCardOwnership(g)
})
test('身份#86 引兵/绝地 · 受杀减少存牌，绝地赠余牌并回复补牌',()=>{
  const g=board(86)
  const a=give(g,1,'无中生有'),b=give(g,1,'决斗')
  run(g,{k:'endPhase',seat:1});choose(g,card(a),card(b))
  checkCardOwnership(g)
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  pick(g,card(a));g.players[2].hp=2
  run(g,{k:'turnPreparation',seat:1});pick(g,'target:2')
  assert.ok(g.discard.includes(a));assert.ok(g.players[2].hand.includes(b))
  assert.equal(g.players[2].hp,3);assert.equal(g.players[2].hand.length,2)
  checkCardOwnership(g)
})
test('身份#116 马术/潜袭 · 摸弃后指定距离一者，同色手牌无法用于闪',()=>{
  const g=board(116)
  const cost=give(g,1,'桃'),attack=give(g,1,'杀'),dodge=give(g,3,'闪')
  assert.equal(distance(g,1,3),1)
  run(g,{k:'turnPreparation',seat:1})
  choose(g,'invoke',card(cost),'target:3',card(attack),'seat:3')
  assert.equal(g.players[3].hp,3);assert.ok(g.players[3].hand.includes(dodge))
  checkCardOwnership(g)
})
test('身份#128 陷嗣 · 逆为独立牌区，对手移去两张逆视为出杀',()=>{
  const g=board(128)
  const a=give(g,2,'桃'),b=give(g,3,'杀')
  run(g,{k:'turnPreparation',seat:1})
  choose(g,'target:2','target:3','hand','hand')
  checkCardOwnership(g);clear(g,2)
  run(g,{k:'playPhase',seat:2});pick(g,'xiansi:1')
  if(has(g,'pass')&&g.decision?.seat===1)pick(g,'pass')
  assert.equal(g.players[1].hp,3);assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.equal(g.turn.slashes,1);checkCardOwnership(g)
})
test('身份#130 纵玄/直言 · 按选择顺序置顶，将摸到的装备直接安装并回复',()=>{
  const g=board(130)
  const armor=give(g,1,'藤甲'),other=give(g,1,'决斗')
  run(g,{k:'discard',cards:[other,armor]});choose(g,card(armor),card(other))
  assert.deepEqual(g.pile.slice(-2),[other,armor])
  g.players[2].hp=2
  run(g,{k:'endPhase',seat:1});pick(g,'target:2')
  assert.ok(g.players[2].equip.includes(armor));assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})
test('身份#131 胆守 · 多次发动分别弃牌、索牌和造成伤害',()=>{
  const g=board(131)
  const fees=Array.from({length:6},()=>give(g,1,'杀'))
  const armor=give(g,2,'藤甲','equip'),gift=give(g,2,'桃');start(g)
  choose(g,'skill:胆守',card(fees[0]),'target:2',card(armor))
  assert.ok(g.discard.includes(armor))
  choose(g,'skill:胆守',card(fees[1]),card(fees[2]),'target:2',card(gift))
  assert.ok(g.players[1].hand.includes(gift))
  choose(g,'skill:胆守',...fees.slice(3).map(card),'target:2')
  assert.equal(g.players[2].hp,3);checkCardOwnership(g)
})
test('身份#151 妄尊/同疾 · 只减主公本回合手牌上限，手牌过多时强制成为杀的目标',()=>{
  const g=board(151)
  const p=g.players[1]
  g.active=0
  run(g,{k:'turnPreparation',seat:0});pick(g,'invoke')
  assert.equal(p.hand.length,1)
  assert.equal(fireHandLimit(g,0),g.players[0].hp-1)
  while(p.hand.length<=p.hp)give(g,1,'杀')
  assert.ok(canSlash(g,2,1));assert.equal(canSlash(g,2,3),false)
  assert.ok(canSlash(g,3,4));checkCardOwnership(g)
})
