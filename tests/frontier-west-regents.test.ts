import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash, distance } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, reload, top } from './mobile-identity-fixture'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>run(g,{k:'playPhase',seat})
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)

test('身份#95 战意 · 弃基本牌后首次基本牌增伤，转化不另扣血',()=>{
  const g=board(95),fee=give(g,1,'杀'),id=give(g,1,'闪')
  start(g);choose(g,'skill:战意',card(fee),'skill:化用',card(id),'name:火杀','seat:2')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,2)
  assert.ok(!has(g,'skill:战意'));checkCardOwnership(g)
})
test('身份#95 战意 · 锦囊分支禁无懈，装备分支弃二取一',()=>{
  const g=board(95),fee=give(g,1,'决斗'),draw=give(g,1,'无中生有')
  give(g,4,'无懈可击');start(g);choose(g,'skill:战意',card(fee),card(draw))
  assert.equal(g.players[1].hand.length,5);assert.equal(g.decision?.seat,1)
  const h=board(95),armor=give(h,1,'藤甲'),attack=give(h,1,'杀')
  const a=give(h,2,'桃'),b=give(h,2,'闪')
  start(h);choose(h,'skill:战意',card(armor),card(attack),'seat:2',card(a),card(b),card(b))
  assert.deepEqual(h.players[1].hand,[b]);assert.ok(h.discard.includes(a));assert.equal(h.players[2].hp,3)
  checkCardOwnership(g);checkCardOwnership(h)
})
test('身份#96 穆穆 · 获得防具后当前回合不能使用或打出杀',()=>{
  const g=board(96),armor=give(g,2,'藤甲','equip'),attack=give(g,1,'杀')
  start(g);pick(g,'keep:'+armor)
  assert.ok(g.players[1].hand.includes(armor))
  assert.equal(has(g,card(attack)),false)
  g.stack=[];g.decision=null
  run(g,{k:'response',seat:1,name:'杀',success:[],failure:[]})
  assert.equal(g.decision,null);checkCardOwnership(g)
})
test('身份#96 魅步 · 指定对方获得止息，锦囊使用后结束阶段',()=>{
  const g=board(96)
  g.active=2
  const fee=give(g,1,'桃'),draw=give(g,2,'无中生有')
  start(g,2);pick(g,card(fee));assert.ok(skill(g,2,'止息'))
  assert.equal(distance(g,2,1),1)
  pick(g,card(draw))
  assert.equal(g.decision,null);assert.equal(g.players[2].hand.length,2);checkCardOwnership(g)
})
test('身份#97 镇卫 · 杀无效且本回合结束返还使用者，牌区和重连一致',()=>{
  let g=board(97)
  g.active=3;g.players[2].hp=2
  const attack=give(g,3,'杀'),fee=give(g,1,'闪')
  play(g,attack,3);choose(g,'seat:2',card(fee),'return')
  assert.equal(g.players[2].hp,2)
  assert.ok(!g.players[3].hand.includes(attack));checkCardOwnership(g)
  g=reload(g);run(g,{k:'nextTurn',seat:3})
  assert.ok(g.players[3].hand.includes(attack));checkCardOwnership(g)
})
test('身份#97 镇卫 · 黑色锦囊改由文聘承受，先摸一张',()=>{
  const g=board(97)
  g.active=3;g.players[2].hp=2
  const attack=give(g,3,'过河拆桥','hand','黑桃'),fee=give(g,1,'闪'),victim=give(g,2,'桃')
  top(g,find(g,'杀'));play(g,attack,3)
  choose(g,'seat:2',card(fee),'take','hand')
  assert.deepEqual(g.players[2].hand,[victim]);assert.equal(g.players[1].hand.length,0)
  assert.deepEqual(g.lastPlay?.targets,[1]);checkCardOwnership(g)
})
test('身份#127 巧说/纵适 · 拼点胜出拿低点牌，下一张杀增加一个目标',()=>{
  const g=board(127)
  const high=contestCard(g,1,13),low=contestCard(g,2,1),attack=give(g,1,'杀')
  start(g);choose(g,'target:2',card(high),card(low),'invoke')
  assert.ok(g.players[1].hand.includes(low))
  choose(g,card(attack),'seat:0','target:2')
  assert.equal(g.players[0].hp,4);assert.equal(g.players[2].hp,3)
  assert.ok(!g.turn.westTalk);checkCardOwnership(g)
})
test('身份#132 惴恐 · 已受伤，赢得回合开始的拼点，主动者无法指定其他人',()=>{
  const g=board(132)
  g.active=2;g.players[1].hp--
  const high=contestCard(g,1,13),low=contestCard(g,2,1)
  run(g,{k:'turnPreparation',seat:2});choose(g,'invoke',card(high),card(low))
  assert.ok(g.turn.mobileOnlySelf)
  assert.equal(canSlash(g,2,1),false)
  checkCardOwnership(g)
})
test('身份#132 求援 · 被求援者交闪后仅伏皇后响应，拒绝则一起成为目标',()=>{
  for(const supply of [true,false]){
    const g=board(132)
    const dodge=give(g,3,'闪')
    run(g,{k:'slash',name:'杀',from:2,to:1});choose(g,'target:3',supply?card(dodge):'pass')
    if(supply){pick(g,card(dodge));assert.equal(g.players[1].hp,3)}
    else {pick(g,'pass');assert.equal(g.players[1].hp,2);assert.equal(g.players[3].hp,3)}
    checkCardOwnership(g)
  }
})
test('身份#136 贞烈 · 失去一点体力使杀无效并弃置出牌者手牌',()=>{
  const g=board(136),cost=give(g,2,'桃')
  run(g,{k:'slash',name:'杀',from:2,to:1});choose(g,'invoke','hand')
  assert.equal(g.players[1].hp,2)
  assert.ok(g.discard.includes(cost));assert.ok(!g.events?.some(e=>e.type==='damage'));checkCardOwnership(g)
})
test('身份#136 秘计 · 自选摸牌数，分给多名其他角色',()=>{
  const g=board(136)
  g.players[1].hp=1
  run(g,{k:'endPhase',seat:1});pick(g,'draw:2')
  const [a,b]=g.players[1].hand
  choose(g,card(a),card(b),'target:2','target:3')
  assert.deepEqual(g.players[2].hand,[a]);assert.deepEqual(g.players[3].hand,[b])
  checkCardOwnership(g)
})
test('身份#147 不屈 · 创点数不同回复到一，重复时仍需救援',()=>{
  const g=board(147)
  g.players[1].hp=1
  const ids=g.pile.filter(i=>g.cards[i].rank===5).slice(0,2)
  top(g,...ids)
  run(g,{k:'damage',to:1,from:2,n:2})
  assert.equal(g.players[1].hp,1);assert.equal(fireHandLimit(g,1),1)
  run(g,{k:'damage',to:1,from:2,n:1})
  assert.ok(g.discard.includes(ids[1]));assert.equal(g.players[1].alive,false)
  checkCardOwnership(g)
})
test('身份#147 奋激 · 空手者回合结束可获两张，周泰失去一点体力',()=>{
  const g=board(147)
  run(g,{k:'nextTurn',seat:2});pick(g,'invoke')
  assert.equal(g.players[2].hand.length,2);assert.equal(g.players[1].hp,3)
  checkCardOwnership(g)
})
test('身份#148 蛊惑 · 非红桃真杀被质疑仍有效，缠怨只在一点体力封锁其他技能',()=>{
  const g=board(148)
  const real=give(g,1,'杀','hand','黑桃')
  give(g,1,'闪');start(g)
  choose(g,'skill:蛊惑',card(real),'declare:杀','seat:0','challenge')
  assert.equal(g.players[0].hp,4);assert.ok(skill(g,2,'缠怨'))
  assert.ok(skill(g,2,'咆哮'));g.players[2].hp=1;assert.equal(skill(g,2,'咆哮'),false)
  assert.ok(!has(g,'skill:蛊惑'));checkCardOwnership(g)
})
test('身份#148 蛊惑 · 假杀被质疑直接作废，质疑方不摸牌',()=>{
  const g=board(148)
  const fake=give(g,1,'闪');start(g)
  choose(g,'skill:蛊惑',card(fake),'declare:杀','seat:0','challenge')
  assert.equal(g.players[0].hp,5);assert.equal(g.players[2].hand.length,0)
  assert.ok(!skill(g,2,'缠怨'));assert.ok(g.discard.includes(fake));checkCardOwnership(g)
})
test('身份#149 雷击/鬼道 · 用闪后不能判自己，改判为梅花先回血再造成雷伤',()=>{
  const g=board(149)
  g.players[1].hp=2
  const dodge=give(g,1,'闪'),black=give(g,1,'杀','hand','梅花'),original=find(g,'桃')
  top(g,original)
  run(g,{k:'slash',name:'杀',from:2,to:1});pick(g,card(dodge))
  assert.equal(has(g,'target:1'),false);choose(g,'target:2',card(black))
  assert.equal(g.players[2].hp,3);assert.equal(g.players[1].hp,3)
  assert.ok(g.players[1].hand.includes(original));checkCardOwnership(g)
})
test('身份#149 黄天 · 群势力向主公交闪，每阶段至多一次',()=>{
  const g=board(149,0,{1:151}),a=give(g,1,'闪')
  give(g,1,'闪电');g.active=1;start(g)
  choose(g,'skill:黄天',card(a))
  assert.ok(g.players[0].hand.includes(a));assert.ok(!has(g,'skill:黄天'))
  checkCardOwnership(g)
})
test('身份#152 仁德 · 送第二张后可使用虚拟基本牌，不能重复送给同一人',()=>{
  const g=board(152),a=give(g,1,'闪'),b=give(g,1,'桃')
  give(g,1,'杀');start(g)
  choose(g,'skill:仁德',card(a),card(b),'done','target:3','name:杀','seat:2')
  assert.deepEqual(g.players[3].hand,[a,b]);assert.equal(g.players[2].hp,3)
  choose(g,'skill:仁德',card(g.players[1].hand[0]))
  assert.ok(!has(g,'target:3'));checkCardOwnership(g)
})
test('身份#152 激将 · 主公请其他蜀将提供杀响应',()=>{
  const g=board(152,0)
  const id=give(g,2,'杀')
  run(g,{k:'response',seat:0,name:'杀',success:[{k:'draw',seat:0,n:1}],failure:[]})
  choose(g,'lord',card(id))
  assert.equal(g.players[0].hand.length,1);assert.ok(g.discard.includes(id))
  checkCardOwnership(g)
})
