import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash, distance } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, reload, top } from './mobile-identity-fixture'
import { jileiLocked } from '../game/expansions/mobile-council'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

test('身份#174 司敌 · 使用闪后屯一张牌，敌将进入出牌阶段时减杀',()=>{
  const g=board(174),dodge=give(g,1,'闪')
  run(g,{k:'slash',from:2,to:1,name:'杀'})
  choose(g,card(dodge),'invoke')
  const [token]=pile(g,1,'钤')
  assert.ok(token!=null)
  reset(g,3);const id=give(g,3,'杀')
  start(g,3);pick(g,card(token))
  assert.equal(has(g,card(id)),false);assert.ok(g.discard.includes(token));checkCardOwnership(g)
})
test('身份#175 慎断 · 黑色基本牌弃置后转为无距离限制的兵粮',()=>{
  const g=board(175),id=give(g,1,'杀','hand','黑桃')
  run(g,{k:'discard',card:id});pick(g,'target:3')
  assert.deepEqual(g.players[3].judge,[id]);assert.ok(!g.discard.includes(id));checkCardOwnership(g)
})
test('身份#175 勇略 · 移走判定牌，虚拟杀未中摸一张',()=>{
  const g=board(175),judge=give(g,2,'乐不思蜀','judge'),dodge=give(g,2,'闪')
  run(g,{k:'judgmentPhase',seat:2});choose(g,card(judge),card(dodge))
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].hp,4)
  assert.ok(g.discard.includes(judge));checkCardOwnership(g)
})
test('身份#179 强识 · 展示其他人手牌后使用同类牌可摸一张',()=>{
  const g=board(179),attack=give(g,1,'杀')
  give(g,2,'桃')
  start(g);choose(g,'target:2','hand',card(attack),'seat:2','invoke')
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].hp,3);checkCardOwnership(g)
})
test('身份#179 献图 · 摸两张再交两张，目标没杀敌失去一点体力',()=>{
  const g=board(179)
  start(g,2);pick(g,'invoke')
  const ids=[...g.players[1].hand]
  assert.equal(ids.length,2)
  choose(g,...ids.map(card),'end')
  assert.deepEqual(g.players[2].hand,ids);assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})
test('身份#180 谮毁/骄矜 · 对方拒绝代打成为额外目标，以一件装备抵消男性伤害',()=>{
  const g=board(180),attack=give(g,1,'杀')
  play(g,attack,1);choose(g,'seat:0','target:2','join')
  assert.equal(g.players[0].hp,g.players[0].maxHp-1);assert.equal(g.players[2].hp,3)
  const cost=give(g,1,'藤甲')
  run(g,{k:'damage',from:2,to:1,n:1});pick(g,card(cost))
  assert.equal(g.players[1].hp,3);assert.ok(g.discard.includes(cost));checkCardOwnership(g)
})
test('身份#181 奋励/平寇 · 手牌并列最高可跳过摸牌并于回合末造成伤害',()=>{
  const g=board(181)
  run(g,{k:'drawPhase',seat:1},{k:'nextTurn',seat:1});choose(g,'invoke','target:3')
  assert.equal(g.players[3].hp,3);assert.equal(g.players[1].hand.length,0);checkCardOwnership(g)
})
test('身份#184 窃听/献州 · 借入他人装备后献出，限定技只能一次',()=>{
  const g=board(184),id=give(g,3,'藤甲','equip')
  g.active=3;run(g,{k:'nextTurn',seat:3});pick(g,card(id))
  assert.deepEqual(g.players[1].equip,[id])
  reset(g);g.players[1].hp=2;start(g);choose(g,'skill:献州','target:3','heal')
  assert.ok(g.players[3].hand.includes(id));assert.equal(g.players[1].hp,3)
  give(g,1,'八卦阵','equip');reset(g);start(g)
  assert.equal(has(g,'skill:献州'),false);checkCardOwnership(g)
})
test('身份#196 义舍/布施/米道 · 米可被伤者拿走或改判，最后一张移出回复一次',()=>{
  const g=board(196)
  g.players[1].hp=2;run(g,{k:'endPhase',seat:1});pick(g,'invoke')
  const [a,b]=g.players[1].hand
  choose(g,card(a),card(b));assert.deepEqual(pile(g,1,'米'),[a,b])
  run(g,{k:'damage',from:1,to:2,n:1});pick(g,card(a))
  assert.ok(g.players[2].hand.includes(a));assert.equal(g.players[1].hp,2)
  run(g,{k:'judge',seat:2,then:{k:'message',text:'完成'}})
  const h=reload(g);pick(h,card(b))
  assert.equal(h.players[1].hp,3);assert.ok(h.discard.includes(b));checkCardOwnership(h)
})
test('身份#197 避乱/礼下 · 摸牌换距离，射程外角色结束阶段逐步靠近',()=>{
  const g=board(197),n=new Set(g.players.map(p=>p.faction)).size
  run(g,{k:'drawPhase',seat:1});pick(g,'invoke')
  assert.equal(g.players[1].hand.length,0);assert.equal(distance(g,2,1),1+n)
  run(g,{k:'endPhase',seat:2});pick(g,'target:1')
  assert.equal(g.players[1].hand.length,1);assert.equal(distance(g,2,1),n);checkCardOwnership(g)
})
test('身份#198 乱战 · 伤害次数扩展目标，少选后重计',()=>{
  const g=board(198)
  run(g,{k:'damage',from:1,to:3,n:2});assert.equal(g.players[1].flags.westChaos,1)
  play(g,give(g,1,'杀'),1);choose(g,'seat:0','seat:2')
  assert.equal(g.players[1].flags.westChaos,3);assert.equal(g.players[2].hp,3)
  reset(g);play(g,give(g,1,'杀'),1);choose(g,'seat:2','confirm')
  assert.equal(g.players[1].flags.westChaos,1);checkCardOwnership(g)
})
test('身份#199 雉盗 · 首次造成伤害各拿一个区域的一张，不能再攻击他人',()=>{
  const g=board(199),a=give(g,2,'桃'),b=give(g,2,'诸葛连弩','equip'),c=give(g,2,'闪电','judge')
  run(g,{k:'damage',from:1,to:2,n:1});choose(g,'hand',card(b),card(c))
  assert.deepEqual(g.players[1].hand,[a,b,c]);assert.equal(canSlash(g,1,2,[],true),false);checkCardOwnership(g)
})
test('身份#199 寄篱 · 红色火杀指定距离一的人时追加自己',()=>{
  const g=board(199);g.active=3
  play(g,give(g,3,'火杀'),3);pick(g,'seat:2')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3);checkCardOwnership(g)
})
test('身份#200 征南/撷芳 · 女性减少距离，另一人阵亡后摸三张获得武圣',()=>{
  const g=board(200,1,{3:58})
  assert.equal(distance(g,1,4),1)
  run(g,{k:'forestDeath',to:2,from:null,direct:true});choose(g,'invoke','skill:武圣')
  assert.equal(g.players[1].hand.length,3);assert.equal(skill(g,1,'武圣'),true);checkCardOwnership(g)
})
test('身份#201 鼓舌/激词 · 与饶舌相等可再拼点，未赢取得标记',()=>{
  const g=board(201),a=contestCard(g,1,1),b=contestCard(g,2,2)
  give(g,2,'桃');g.players[1].flags.westTongue=1
  start(g);choose(g,'skill:鼓舌',card(a),'target:2',card(b),'invoke','draw')
  assert.equal(g.players[1].flags.westTongue,2);assert.ok(has(g,'skill:鼓舌'));checkCardOwnership(g)
})
test('身份#201 鼓舌 · 七枚饶舌立即死亡',()=>{
  const g=board(201),a=contestCard(g,1,8),b=contestCard(g,2,9)
  g.players[1].flags.westTongue=6
  start(g);choose(g,'skill:鼓舌',card(a),'target:2',card(b))
  assert.equal(g.players[1].alive,false);checkCardOwnership(g)
})
test('身份#202 郡兵/去疾 · 空手回合末交换一张，弃黑牌为别人回血自身失去体力',()=>{
  const g=board(202),gift=give(g,1,'桃')
  run(g,{k:'endPhase',seat:2});choose(g,'invoke',card(gift))
  assert.deepEqual(g.players[2].hand,[gift]);assert.equal(g.players[1].hand.length,1)
  const cost=give(g,1,'杀','hand','黑桃')
  g.players[1].hp=2;g.players[2].hp=2
  start(g);choose(g,'skill:去疾',card(cost),'target:2')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[1].hp,1);checkCardOwnership(g)
})
test('身份#203 机巧/玲珑 · 弃装备取锦囊，没有坐骑与防具时上限加一且可用八阵',()=>{
  const g=board(203),fee=give(g,1,'藤甲'),trick=find(g,'决斗'),basic=find(g,'杀')
  top(g,trick,basic);start(g);pick(g,card(fee))
  assert.deepEqual(g.players[1].hand,[trick]);assert.ok(g.discard.includes(basic))
  assert.ok(skill(g,1,'奇才'));assert.equal(fireHandLimit(g,1),4)
  reset(g);run(g,{k:'slash',from:2,to:1,name:'杀'})
  assert.ok(has(g,'skill:八阵'));checkCardOwnership(g)
})
test('身份#205 弘德/定叛 · 得两张令他人摸牌，收回装备须受到伤害',()=>{
  const g=board(205),armor=give(g,2,'藤甲','equip')
  run(g,{k:'draw',seat:1,n:2});pick(g,'target:2')
  assert.equal(g.players[2].hand.length,1)
  start(g);choose(g,'skill:定叛','target:2','recover')
  assert.ok(g.players[2].hand.includes(armor));assert.equal(g.players[2].hp,3);checkCardOwnership(g)
})
test('身份#208 连诛/黠慧 · 交出黑色手牌后受赠者锁牌，体力减少解除',()=>{
  const g=board(208),id=give(g,1,'杀','hand','黑桃')
  assert.equal(fireHandLimit(g,1),4)
  start(g);choose(g,'skill:连诛',card(id),'target:2','draw')
  assert.equal(g.players[1].hand.length,2);assert.equal(jileiLocked(g,2,id),true)
  reset(g);run(g,{k:'loseHp',to:2,n:1});assert.equal(jileiLocked(g,2,id),false);checkCardOwnership(g)
})
