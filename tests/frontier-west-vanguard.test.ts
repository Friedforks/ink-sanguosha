import assert from 'node:assert/strict'
import test from 'node:test'
import { distance, playable, targets } from '../game/cards'
import { conserved, find, give, pick, play, run } from '../game/card-test-support'
import { view } from '../game/engine'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { board, card, contestCard, options, reload, top } from './mobile-identity-fixture'

function choose(g:Game,...ids:string[]){for(const id of ids)pick(g,id)}
function start(g:Game){run(g,{k:'playPhase',seat:1})}
function has(g:Game,id:string){return options(g).some(o=>o.id===id)}

test('身份#58 影箭/释衅 · 准备时越距出杀，仅免疫火伤',()=>{
  const g=board(58)
  run(g,{k:'damage',from:2,to:1,n:2,nature:'fire'},{k:'damage',from:2,to:1,n:1,nature:'thunder'})
  assert.equal(g.players[1].hp,2)
  assert.equal(distance(g,1,3),2)
  run(g,{k:'turnPreparation',seat:1})
  pick(g,'target:3')
  assert.equal(g.players[3].hp,3)
  assert.equal(g.turn.slashes,0)
  conserved(g)
})

test('身份#61 天命 · 弃二摸二后只有体力唯一最高者能跟随',()=>{
  const g=board(61)
  const a=give(g,1,'杀'),b=give(g,1,'桃')
  give(g,0,'杀');give(g,0,'闪')
  top(g,find(g,'杀'),find(g,'决斗'))
  run(g,{k:'slash',from:2,to:1,name:'杀'})
  pick(g,'invoke')
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.equal(g.players[1].hand.length,2)
  assert.equal(g.decision?.seat,0)
  pick(g,'pass')
  assert.equal(g.players[1].hp,2)
  conserved(g)
})
test('身份#61 密诏 · 赠牌后密选拼点，胜者对负者出杀，阶段内不可重用',()=>{
  let g=board(61)
  const high=contestCard(g,1,13),low=contestCard(g,3,2)
  start(g);choose(g,'skill:密诏','target:2','target:3',card(high))
  assert.deepEqual(g.players[2].hand,[high])
  assert.equal(g.players[1].hand.length,0)
  assert.equal(view(g,3).players[2].hand,undefined)
  g=reload(g);pick(g,card(low))
  assert.equal(g.players[3].hp,3)
  assert.equal(g.lastPlay?.from,2)
  assert.ok(!has(g,'skill:密诏'));conserved(g)
})
test('身份#67 马术/决死 · 越过原距离，目标弃非杀时虚拟决斗',()=>{
  const g=board(67)
  assert.equal(distance(g,1,3),1)
  const fee=give(g,1,'雷杀'),cost=give(g,3,'闪')
  start(g);choose(g,'skill:决死',card(fee),'target:3',card(cost))
  assert.equal(g.lastPlay?.name,'决斗')
  assert.equal(g.players[3].hp,3)
  assert.ok(g.discard.includes(fee)&&g.discard.includes(cost))
  conserved(g)
})
test('身份#69 追击/誓仇 · 对体力不高于自己者的距离固定为一，少一点体力可杀两人',()=>{
  const g=board(69)
  g.players[1].hp=3;g.players[3].hp=3
  assert.equal(distance(g,1,3),1)
  assert.equal(distance(g,1,4),2)
  play(g,give(g,1,'火杀'),1)
  choose(g,'seat:2','seat:3')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,2)
  assert.equal(g.turn.slashes,1);conserved(g)
})
test('身份#72 缜略 · 阻断延时锦囊，不为普通锦囊开无懈窗口',()=>{
  const g=board(72)
  assert.ok(!targets(g,2,'乐不思蜀',[]).includes(1))
  assert.ok(!playable(g,1,'闪电',[]))
  give(g,3,'无懈可击');play(g,give(g,1,'无中生有'),1)
  assert.equal(g.players[1].hand.length,2);assert.equal(g.decision,null)
  conserved(g)
})
test('身份#72 间书 · 黑色手牌赠出后拼点，同点两人均失去体力',()=>{
  const g=board(72),black=give(g,1,'杀','hand','黑桃'),match=contestCard(g,3,g.cards[black].rank)
  start(g);choose(g,'skill:间书',card(black),'target:2','target:3',card(black),card(match))
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,3)
  assert.ok(!has(g,'skill:间书'));conserved(g)
})
test('身份#72 拥嫡 · 提升另一名男性体力上限并启用其印刷主公技',()=>{
  const g=board(72)
  assert.equal(skill(g,4,'激将'),false)
  run(g,{k:'damage',from:3,to:1,n:1});pick(g,'target:4')
  assert.equal(skill(g,4,'激将'),true)
  assert.equal(g.players[4].maxHp,5);assert.equal(g.players[4].hp,4)
  run(g,{k:'damage',from:3,to:1,n:1});assert.equal(g.decision,null)
})
test('身份#73 伪溃 · 查看他人手牌仅当事人可见，发现闪强制免费杀',()=>{
  const g=board(73),dodge=give(g,3,'闪')
  start(g);choose(g,'skill:伪溃','target:3')
  assert.equal(g.players[1].hp,3); assert.ok(g.decision?.privateToActor)
  assert.deepEqual(g.decision?.skillContext?.revealed,[dodge])
  pick(g,'done')
  assert.equal(g.lastPlay?.name,'杀')
  assert.equal(distance(g,1,3),1)
  assert.equal(g.turn.slashes,0);pick(g,card(dodge))
  assert.equal(g.players[3].hp,4);conserved(g)
})
test('身份#73 励战 · 结束回合可选多名受伤角色，满体力者不可选',()=>{
  const g=board(73)
  g.players[1].hp--;g.players[3].hp--
  run(g,{k:'nextTurn',seat:1})
  assert.ok(!has(g,'target:2'))
  choose(g,'target:1','target:3')
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[3].hand.length,1)
  conserved(g)
})
test('身份#85 甚贤 · 回合外他人弃基本牌可摸一张，弃锦囊不触发',()=>{
  const g=board(85)
  g.active=2
  run(g,{k:'discard',card:give(g,2,'决斗')})
  assert.equal(g.decision,null)
  run(g,{k:'discard',card:give(g,2,'火杀')});pick(g,'invoke')
  assert.equal(g.players[1].hand.length,1);conserved(g)
})
test('身份#85 枪舞 · 判定后低点杀越距，高点杀不占次数',()=>{
  const g=board(85)
  const cards=g.pile.filter(i=>g.cards[i].name==='杀').sort((a,b)=>g.cards[a].rank-g.cards[b].rank)
  const low=cards[0],high=cards.at(-1)!
  for(const i of [low,high]){g.pile.splice(g.pile.indexOf(i),1);g.players[1].hand.push(i)}
  top(g,g.pile.find(i=>g.cards[i].rank===7)!)
  start(g);pick(g,'skill:枪舞')
  assert.equal(g.turn.westSpear,7)
  choose(g,card(low),'seat:3',card(high),'seat:2')
  assert.equal(g.turn.slashes,1);assert.equal(g.players[3].hp,3);assert.equal(g.players[2].hp,3)
  conserved(g)
})
test('身份#98 残蚀/归命/仇海 · 主公统计其他吴将并支付用牌代价，空手增伤',()=>{
  const g=board(98,0)
  const attack=give(g,0,'杀')
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,3)
  play(g,attack,0);pick(g,'seat:4')
  pick(g,card(g.players[0].hand[0]))
  assert.equal(g.players[0].hand.length,1)
  run(g,{k:'discard',card:g.players[0].hand[0]},{k:'damage',from:2,to:0,n:1})
  assert.equal(g.players[0].hp,g.players[0].maxHp-2)
  conserved(g)
})
