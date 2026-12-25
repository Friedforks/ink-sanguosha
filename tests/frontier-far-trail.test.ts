import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, options, top } from './mobile-identity-fixture'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

import { view } from '../game/engine'
import { draw, discard } from '../game/shared'

test('身份#603 阻进 · 受伤不为最低方可出杀，同回合各用一次闪与杀',()=>{
  const g=board(603),p=g.players[1]
  p.hp=2
  const peach=give(g,1,'桃'),wine=give(g,1,'酒')
  start(g)
  assert.ok(!has(g,'zujin:'+peach))
  reset(g,2)
  play(g,give(g,2,'杀'),2)
  choose(g,'seat:1','zujin:'+wine)
  assert.equal(p.hp,2)
  g.active=1;g.turn.slashes=0;g.players[3].hp=1
  run(g,{k:'play',seat:1})
  choose(g,'zujin:'+peach,'seat:2')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.turn.farUses[1]['阻进杀'],1)
  assert.equal(g.turn.farUses[1]['阻进闪'],1)
  checkCardOwnership(g)
})
test('身份#603 节谏 · 交牌与转移唯一目标，至该角色回合结束比较体力',()=>{
  const g=board(603),p=g.players[1],gift=give(g,1,'杀')
  run(g,{k:'turnPreparation',seat:1})
  choose(g,card(gift),'target:2')
  assert.ok(g.players[2].hand.includes(gift))
  reset(g,3)
  const n=p.hand.length
  play(g,give(g,3,'杀'),3);choose(g,'seat:2','invoke')
  assert.equal(p.hand.length,n+1)
  if(has(g,'pass'))pick(g,'pass')
  assert.equal(g.players[2].hp,4);assert.equal(p.hp,2)
  reset(g,2);run(g,{k:'nextTurn',seat:2})
  assert.equal(p.hand.length,n+3);assert.equal(g.players[2].flags.farAdvice,undefined)
  checkCardOwnership(g)
})
test('身份#605 漫卷 · 成组摸牌中自选牌置顶，弃牌堆按不同类别回补且可取消',()=>{
  const g=board(605),a=find(g,'闪'),b=find(g,'杀'),c=find(g,'决斗')
  discard(g,c,'move');top(g,a,b)
  run(g,{k:'draw',seat:1,n:2})
  choose(g,card(a),'done')
  assert.equal(g.pile.at(-1),a);assert.deepEqual(g.players[1].hand,[b,c])
  run(g,{k:'draw',seat:1,n:2});pick(g,'pass')
  assert.equal(g.players[1].flags.farScroll.n,1)
  checkCardOwnership(g)
})
test('身份#605 养名/共砺 · 三张手牌离手触发，身份局无协同加成，同花色仅能用一张',()=>{
  const g=board(605)
  for(const name of ['杀','闪','桃'])discard(g,give(g,1,name))
  const a=find(g,'酒'),other=g.pile.find(i=>g.cards[i].suit===g.cards[a].suit&&g.cards[i].name==='杀')!
  const n=new Set(g.discard.map(i=>g.cards[i].suit)).size
  assert.ok(n>=2)
  top(g,a,other);run(g,{k:'play',seat:1});choose(g,'end','invoke')
  assert.equal(pile(g,1,'名').length,n)
  pick(g,card(a))
  assert.ok(!has(g,card(other)))
  if(has(g,'pass'))pick(g,'pass')
  assert.equal(g.turn.wine,1);assert.ok(g.discard.includes(other))
  checkCardOwnership(g)
})
test('身份#608 谮构/诽离 · 私看同名手牌换杀后移诬防止伤害，禁选该席',()=>{
  const g=board(608),a=give(g,1,'闪'),b=give(g,2,'闪')
  start(g);choose(g,'skill:谮构','target:2')
  assert.ok(g.decision?.privateToActor)
  assert.doesNotMatch(JSON.stringify(view(g,3)),/私人查看/)
  choose(g,'ok','swap','name:闪')
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  for(const s of [1,2])assert.match(g.cards[g.players[s].hand[0]].name,/杀/)
  assert.equal(fireHandLimit(g,1),4)
  reset(g,2);run(g,{k:'damage',from:2,to:1,n:2,name:'杀'})
  pick(g,'erase')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[1].hand.length,3)
  reset(g);start(g);pick(g,'skill:谮构');assert.ok(!has(g,'target:2'))
  checkCardOwnership(g)
})
test('身份#610 符济 · 逐张指定后收牌者使用杀，获得同花色牌且伤害加一',()=>{
  const g=board(610),a=give(g,1,'杀'),suit=g.cards[a].suit
  start(g);choose(g,'skill:符济',card(a),'target:2')
  assert.ok(g.players[1].flags.farFavor)
  reset(g,2);play(g,a,2);pick(g,'seat:3')
  assert.equal(g.players[3].hp,2);assert.equal(g.players[2].hand.length,1)
  assert.equal(g.cards[g.players[2].hand[0]].suit,suit)
  checkCardOwnership(g)
})
test('身份#610 道转 · 取消不扣资源，弃置当前行动者一张牌作闪后本轮禁用',()=>{
  const g=board(610),a=give(g,2,'过河拆桥')
  reset(g,2);play(g,give(g,2,'杀'),2)
  choose(g,'seat:1','daozhuan:闪','pass','daozhuan:闪','active','hand')
  assert.ok(g.discard.includes(a));assert.equal(g.players[1].hp,3)
  reset(g);give(g,1,'闪');start(g);assert.ok(!has(g,'daozhuan:杀'))
  checkCardOwnership(g)
})
test('身份#612 惩凶/妄专 · 同色弃牌造成非游戏牌伤害，再摸一张并令当前行动者失效',()=>{
  const g=board(612),a=give(g,2,'杀','hand','黑桃')
  play(g,give(g,1,'过河拆桥','hand','黑桃'),1)
  choose(g,'seat:2','target:2','hand','invoke')
  assert.ok(g.discard.includes(a));assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].hand.length,1);assert.equal(skill(g,1,'惩凶',true),false)
  checkCardOwnership(g)
})
test('身份#613 无双/利驭 · 无响应增伤，取两张后补两张并按三类牌授予临时技能',()=>{
  const g=board(613),a=give(g,2,'藤甲','equip'),b=give(g,2,'决斗')
  top(g,find(g,'杀'),find(g,'闪'))
  play(g,give(g,1,'火杀'),1)
  choose(g,'seat:2','take:2',card(a),'hand','gain')
  assert.equal(g.players[2].hp,1)
  assert.ok(g.players[1].hand.includes(b));assert.ok(skill(g,2,'无双',true))
  g.turns++;reset(g,2);run(g,{k:'nextTurn',seat:2})
  assert.equal(skill(g,2,'无双',true),false)
  checkCardOwnership(g)
})
test('身份#613 无双 · 对手只出一闪仍受伤但不会追加伤害',()=>{
  const g=board(613),a=give(g,2,'闪')
  play(g,give(g,1,'杀'),1);choose(g,'seat:2',card(a))
  assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})
test('身份#616 敢决/筑墼 · 装备出杀越距封闪且不计次，弃同花色手牌装牌得护甲',()=>{
  const g=board(616),a=give(g,1,'藤甲','equip','黑桃'),b=give(g,1,'杀','hand','黑桃'),c=give(g,3,'闪')
  g.turn.slashes=1;start(g);choose(g,'ganjue:'+a,'target:3')
  assert.equal(g.players[3].hp,3);assert.ok(g.players[3].hand.includes(c))
  assert.equal(g.turn.slashes,1);choose(g,'end',card(b),'armor')
  assert.equal(g.players[1].flags.frontierArmor,1);assert.equal(g.cards[g.players[1].equip[0]].suit,'黑桃')
  checkCardOwnership(g)
})
test('身份#617 往烈/弘毅 · 指定手牌越距不可响应，结算后只对自己用牌，毅先清后摸保留原数',()=>{
  const g=board(617),a=give(g,1,'杀'),b=give(g,1,'决斗'),c=give(g,3,'闪')
  assert.equal(g.players[1].flags.farYi,2)
  run(g,{k:'turnPreparation',seat:1});choose(g,'clear',card(a),card(a),'seat:3')
  assert.equal(g.players[3].hp,3);assert.ok(g.players[3].hand.includes(c))
  assert.equal(g.players[1].flags.farYi,1);assert.ok(!has(g,card(b)))
  const n=g.players[1].hand.length
  g.stack=[];g.decision=null;run(g,{k:'endPhase',seat:1})
  assert.equal(g.players[1].hand.length,n+2)
  checkCardOwnership(g)
})
test('身份#618 匡襄/蓄业 · 手牌较多可交换，交接牌失尽时额外蓄业，最多者置顶一张',()=>{
  const g=board(618),a=give(g,1,'酒'),b=give(g,2,'杀')
  start(g);choose(g,'skill:匡襄','target:2',card(b),'seat:2','invoke')
  assert.ok(g.players[2].hand.includes(a))
  const id=g.players[1].hand[0]
  pick(g,card(id));assert.equal(g.pile.at(-1),id)
  assert.equal(g.turn.farUses?.[1]?.['蓄业'],undefined)
  checkCardOwnership(g)
})
test('身份#619 润微 · 本阶段自获牌清理，失去等量后再次分配只能选择未获牌者',()=>{
  const g=board(619),a=give(g,1,'酒'),b=find(g,'闪'),c=find(g,'决斗')
  top(g,b,c)
  start(g);choose(g,'skill:润微','count:2','red','target:1',card(a),'skill:润微','count:1','black')
  assert.ok(!has(g,'target:1'));pick(g,'target:2')
  assert.ok(g.players[2].hand.includes(c));pick(g,'end')
  assert.ok(g.discard.includes(b))
  checkCardOwnership(g)
})
test('身份#619 霜怀 · 同一回合限一次，再护同一目标额外摸牌，保护他人失去体力',()=>{
  const g=board(619)
  const hit=(to=2)=>run(g,{k:'damage',from:4,to,name:'天火',n:1})
  hit();pick(g,'prevent');assert.equal(g.players[2].hp,4)
  hit();assert.equal(g.players[2].hp,3)
  reset(g);hit();pick(g,'prevent')
  assert.equal(g.players[2].hand.length,1);assert.equal(g.players[1].hand.length,1)
  reset(g);hit(0);pick(g,'prevent');assert.equal(g.players[1].hp,2)
  checkCardOwnership(g)
})
test('身份#620 鸱张/断鞅 · 黑桃杀越距，弃红杀锁红色响应，阶段末再打出封存的杀并重铸',()=>{
  const g=board(620),a=give(g,1,'杀'),b=give(g,1,'杀','hand','红桃'),c=give(g,3,'闪')
  start(g);choose(g,card(a),'seat:3',card(b),'invoke')
  assert.equal(g.players[3].hp,3);assert.ok(g.players[3].hand.includes(c))
  assert.deepEqual(pile(g,1,'鞅'),[b]);checkCardOwnership(g)
  choose(g,'end','target:3','pass','invoke','count:1','hand')
  assert.equal(g.players[3].hp,2);assert.equal(g.players[1].hand.length,4)
  assert.equal(g.players[3].hand.length,1);assert.ok(g.discard.includes(c))
  checkCardOwnership(g)
})
test('身份#623 刚鲠/死谏 · 交出全部手牌选择背水，下一张牌后弃牌，最多手牌时结算摸牌',()=>{
  const g=board(623),a=give(g,1,'酒'),b=give(g,1,'桃')
  give(g,2,'闪')
  start(g);choose(g,'skill:刚鲠',card(a),card(b),'target:2','both','target:2')
  assert.equal(g.players[1].hand.length,2);assert.equal(g.players[2].flags.farDissuaded,1)
  g.stack=[];g.decision=null;run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[1].hand.length,3)
  reset(g,2);play(g,a,2);pick(g,card(b))
  assert.ok(g.discard.includes(b));assert.equal(g.players[2].flags.farDissuaded,undefined)
  checkCardOwnership(g)
})

