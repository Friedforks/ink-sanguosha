import {fireHandLimit} from '../game/fire'
import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, top } from './mobile-identity-fixture'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

import { discard, draw, moveToHand } from '../game/shared'
import { view } from '../game/engine'
test('身份#660 逆固/戮连 · 暗选后缺交牌者转为增伤，类别用尽且双条件达成才乘势',()=>{
  const g=board(660)
  const cost=give(g,1,'桃'),gift=give(g,2,'无中生有'),a=give(g,1,'杀')
  start(g);choose(g,'skill:逆固',card(cost),'done')
  assert.equal(g.decision?.seat,2)
  assert.equal(g.decision?.privateToActor,true)
  choose(g,card(gift));assert.equal(g.turn.farIncrease,1)
  choose(g,card(a),'seat:2')
  assert.equal(g.players[2].hp,2)
  assert.equal(g.players[2].flags.chained,true)
  assert.ok(!has(g,'target:2'));assert.ok(has(g,'target:0'))
  assert.equal(g.players[1].hand.length,2)
  pick(g,'target:0')
  assert.equal(g.players[0].hp,4)
  assert.equal(g.turn.farIncrease,0)
  checkCardOwnership(g)
})
test('身份#660 戮连 · 仅体力条件不产生摸牌和乘势',()=>{
  const g=board(660),a=give(g,1,'杀')
  give(g,2,'诸葛连弩','equip');play(g,a,1);choose(g,'seat:2')
  assert.ok(g.players[2].flags.chained)
  assert.equal(g.players[1].hand.length,0);assert.ok(!g.decision)
})
test('身份#661 凶图/先率 · 首个花色的杀不占次数，非凶图伤害摸牌，零成本再发动',()=>{
  const g=board(661),a=give(g,1,'杀')
  give(g,3,'闪');give(g,4,'桃')
  start(g);choose(g,card(a),'seat:2')
  assert.equal(g.turn.slashes,0);assert.equal(g.players[1].hand.length,1)
  for(const suit of ['黑桃','红桃','梅花','方块']){
    const id=g.pile.find(i=>g.cards[i].suit===suit)!
    discard(g,id,'move')
  }
  choose(g,'skill:凶图','target:3','damage')
  assert.equal(g.players[3].hp,3);assert.equal(g.players[1].hand.length,1)
  choose(g,'skill:凶图','target:4','discard')
  assert.equal(g.players[4].hand.length,0)
  assert.ok(!has(g,'skill:凶图'))
  checkCardOwnership(g)
})
test('身份#662 炽沄/焰洄 · 每阶段首获、赠牌同色展示、重复亮牌被弃，阶段结束二选一',()=>{
  const g=board(662)
  const gift=find(g,'桃'),a=give(g,1,'杀');top(g,gift)
  run(g,{k:'draw',seat:1,n:1})
  choose(g,'target:2',card(gift),'done','show')
  assert.deepEqual(g.turn.farShown,[gift]);assert.equal(g.players[2].hp,3)
  run(g,{k:'draw',seat:1,n:1});assert.equal(g.decision,null)
  play(g,a,1);choose(g,'seat:2','target:2')
  assert.ok(g.discard.includes(gift));assert.equal(g.players[2].hp,2)
  run(g,{k:'discardPhase',seat:1})
  assert.ok(has(g,'draw'));choose(g,'target:2');assert.equal(g.players[2].hp,1)
  checkCardOwnership(g)
})
test('身份#662 雄姿/焚涛 · 雄姿保留第一项，连环后续递增，自己回合外不再发动',()=>{
  const g=board(662)
  run(g,{k:'turnPreparation',seat:1});pick(g,'first')
  assert.equal(g.players[1].flags.farTideMode,1)
  assert.equal(g.players[1].hand.length,2)
  reset(g)
  g.players[2].flags.chained=g.players[3].flags.chained=true
  run(g,{k:'damage',from:1,to:2,n:1,nature:'fire'})
  assert.ok(!has(g,'discard'));choose(g,'spread','spread')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,2)
  reset(g,3);g.players[2].flags.chained=true
  run(g,{k:'damage',from:3,to:2,n:1,nature:'fire'})
  assert.equal(g.decision,null);assert.equal(g.players[2].hp,2)
})
test('身份#662 焚涛 · 弃半向上取整并于受伤后恢复连环',()=>{
  const g=board(662),a=give(g,2,'桃'),b=give(g,2,'闪')
  give(g,2,'杀');g.players[2].flags.chained=true
  run(g,{k:'damage',from:1,to:2,n:1,nature:'fire'})
  choose(g,'discard',card(a),card(b))
  assert.deepEqual(g.players[2].hand.length,1);assert.ok(g.players[2].flags.chained)
  checkCardOwnership(g)
})
test('身份#663 箜声/良姻 · 失去体力后扣置，给人摸牌，结束时用一张，余牌回手触发弃牌',()=>{
  const g=board(663),a=give(g,1,'诸葛连弩'),b=give(g,1,'闪')
  run(g,{k:'loseHp',to:1,n:1});choose(g,card(a),card(b),'target:3')
  assert.equal(g.players[3].hand.length,1)
  assert.deepEqual(pile(g,1,'箜声·2'),[a,b])
  run(g,{k:'endPhase',seat:1})
  assert.equal(g.decision?.privateToActor,true);assert.ok(!JSON.stringify(view(g,2).players[1].statuses).includes('诸葛连弩'))
  choose(g,card(a),'target:1',card(b))
  assert.ok(g.players[1].equip.includes(a));assert.ok(g.discard.includes(b))
  assert.deepEqual(pile(g,1,'箜声·2'),[])
  checkCardOwnership(g)
})
test('身份#663 良姻 · 轮末唯一被指定者可回复一点',()=>{
  const g=board(663)
  const a=give(g,1,'闪')
  run(g,{k:'loseHp',to:1,n:1});choose(g,card(a),'target:1')
  reset(g,4);run(g,{k:'nextTurn',seat:4});pick(g,'heal')
  assert.equal(g.players[1].hp,g.players[1].maxHp)
  checkCardOwnership(g)
})
test('身份#664 负隅/瞻势 · 赢时杀额外执行，押中后摸三，拼点前隐去暗选手牌',()=>{
  const g=board(664),x=give(g,1,'杀'),a=contestCard(g,1,13),b=contestCard(g,2,2),cost=give(g,1,'桃')
  play(g,x,1);choose(g,'seat:2','invoke',card(a),card(b),'target:1')
  assert.ok(!has(g,card(a)))
  choose(g,card(cost))
  assert.equal(g.players[2].hp,2)
  assert.equal(g.players[1].hand.length,3)
  assert.equal(g.players[1].flags.farLastStand,true)
  checkCardOwnership(g)
})
test('身份#664 负隅 · 同点使用者未赢，取消当前目标；重复相同结果摸二',()=>{
  const g=board(664)
  for(let i=0;i<2;i++){
    reset(g)
    const x=give(g,1,'杀'),a=contestCard(g,1,6),b=contestCard(g,2,6)
    play(g,x,1);choose(g,'seat:2','invoke',card(a),card(b))
    assert.equal(g.players[2].hp,4)
    assert.equal(g.players[1].hand.length,i*2)
  }
  checkCardOwnership(g)
})
test('身份#666 音洄/合韵 · 获得当前印次的咆哮，合韵主动放弃后恢复次数限制',()=>{
  const g=board(666)
  g.round++;run(g,{k:'turnPreparation',seat:1})
  pick(g,'learn:2:咆哮')
  assert.ok(skill(g,1,'咆哮'));assert.equal(g.players[1].flags.frSources.咆哮,'mobile:identity:3')
  reset(g);start(g);choose(g,'skill:合韵','target:2','drop:咆哮')
  assert.equal(skill(g,1,'咆哮'),false);assert.equal(g.players[2].hand.length,2)
  assert.ok(!has(g,'skill:合韵'))
  checkCardOwnership(g)
})
test('身份#667 拒战 · 蜀将初始阴，第三次自己出杀时乘势，取回杀并封锁重复目标',()=>{
  const g=board(667)
  assert.equal(g.players[1].flags.拒战,true)
  for(const s of [2,3]){
    reset(g,s);const x=give(g,s,'杀')
    play(g,x,s);choose(g,'seat:'+(s+1))
  }
  reset(g);const x=give(g,1,'杀'),gift=give(g,2,'桃')
  play(g,x,1);choose(g,'seat:2','target:2','hand')
  assert.equal(g.players[1].flags.拒战,false)
  assert.equal(g.turn.moreSlashes,1);assert.ok(g.players[1].hand.includes(gift));assert.ok(g.players[1].hand.includes(x))
  assert.equal(canSlash(g,1,2),false)
  checkCardOwnership(g)
})
test('身份#668 奉迎 · 范围内各用一张无中生有，最高体力上限奖励额外回合',()=>{
  const g=board(668),a=give(g,1,'桃'),b=give(g,4,'闪')
  start(g);choose(g,'skill:奉迎','target:0',card(a),card(b))
  assert.equal(g.players[0].hand.length,4)
  assert.deepEqual(g.turn.extraQueue,[1]);assert.ok(!has(g,'skill:奉迎'))
  checkCardOwnership(g)
})
test('身份#668 征辟 · 对方选择三张，收牌后等量回赠，下次扩充人数',()=>{
  const g=board(668)
  const ids=['杀','桃','闪'].map(name=>give(g,2,name))
  const before=give(g,1,'无中生有')
  run(g,{k:'turnPreparation',seat:1})
  choose(g,'target:2','count:3','hand','hand','hand',card(before),card(ids[0]),card(ids[1]))
  assert.deepEqual(g.players[1].flags.farHired,[2])
  assert.ok(g.players[1].hand.includes(ids[2]))
  assert.equal(g.players[2].hand.length,3);assert.ok(g.players[2].hand.includes(before))
  checkCardOwnership(g)
})
test('身份#669 避锋/宿望 · 无人响应则失体力，未受伤可于回合结束存牌并替代摸牌',()=>{
  const g=board(669)
  reset(g,2)
  play(g,give(g,2,'杀'),2);choose(g,'seat:1','invoke')
  assert.equal(g.players[1].hp,2)
  const id=g.pile.at(-1)!
  run(g,{k:'nextTurn',seat:2})
  assert.deepEqual(pile(g,1,'宿望'),[id])
  reset(g);run(g,{k:'drawPhase',seat:1})
  choose(g,'invoke','target:4')
  assert.deepEqual(g.players[1].hand,[id]);assert.equal(g.players[4].hand.length,2)
  checkCardOwnership(g)
})
test('身份#669 避锋 · 群体牌被其他人响应后摸两张',()=>{
  const g=board(669)
  reset(g,2)
  const a=give(g,3,'闪')
  play(g,give(g,2,'万箭齐发'),2)
  choose(g,'invoke',card(a))
  assert.equal(g.players[1].hp,3);assert.equal(g.players[1].hand.length,2)
  checkCardOwnership(g)
})


test('身份#670 绮胄/闪袭 · 新装备可标记杀，再装备奖励两张应机，转决斗对同一人限一次',()=>{
  const g=board(670)
  const x=give(g,1,'杀'),a=give(g,1,'诸葛连弩'),b=give(g,1,'白银狮子')
  start(g);choose(g,card(a),'target:1',card(x))
  assert.deepEqual(g.turn.farReady,[x])
  choose(g,card(b),'target:1',card(x))
  assert.equal(g.turn.farReady.length,3)
  choose(g,'skill:闪袭',card(x),'target:2')
  assert.equal(g.players[2].hp,3)
  choose(g,'skill:闪袭',card(g.players[1].hand[0]))
  assert.ok(!has(g,'target:2'))
  checkCardOwnership(g)
})
test('身份#670 绮胄 · 摸牌阶段额外获得两张应机，回合末所有手中的应机一起移入弃牌堆',()=>{
  const g=board(670)
  run(g,{k:'drawPhase',seat:1})
  assert.equal(g.players[1].hand.length,4)
  const [a,b]=g.turn.farReady
  moveToHand(g,2,a)
  run(g,{k:'nextTurn',seat:1})
  assert.ok(g.discard.includes(a));assert.ok(g.discard.includes(b))
  assert.equal(g.players[1].hand.length,2)
  checkCardOwnership(g)
})
test('身份#672 武翊 · 从真实响应记录，逐级解锁虚拟杀、次数、距离与四张手牌',()=>{
  const g=board(672)
  const x=give(g,1,'闪')
  run(g,{k:'response',seat:1,from:2,name:'闪',success:[],failure:[],prompt:'杀'})
  pick(g,card(x))
  assert.deepEqual(g.players[1].flags.farWuyi,['闪'])
  start(g);choose(g,'skill:武翊','seat:2')
  assert.equal(g.players[2].hp,3)
  assert.ok(!has(g,'skill:武翊'))
  const wine=give(g,1,'酒'),attack=give(g,1,'杀'),heal=give(g,1,'桃')
  reset(g);g.turn.slashes=2
  play(g,wine,1);play(g,attack,1);pick(g,'seat:2')
  assert.ok(canSlash(g,1,3))
  g.players[1].hp=3;play(g,heal,1)
  assert.equal(g.players[1].hand.length,4)
  run(g,{k:'draw',seat:1,n:1})
  pick(g,card(g.players[1].hand[0]))
  assert.equal(g.players[1].hand.length,4)
  checkCardOwnership(g)
})
test('身份#672 摧锋 · 回合内打出过一张杀，回合末虚拟决斗造成两点伤害，每轮两次',()=>{
  const g=board(672)
  const x=give(g,3,'杀')
  reset(g,2)
  run(g,{k:'response',seat:3,name:'杀',from:2,prompt:'南蛮入侵',respondOnly:true,success:[],failure:[]})
  pick(g,card(x))
  run(g,{k:'nextTurn',seat:2});pick(g,'invoke')
  assert.equal(g.players[2].hp,2)
  reset(g,3);g.pile.push(...g.players[3].hand.splice(0));run(g,{k:'nextTurn',seat:3});pick(g,'invoke')
  assert.equal(g.players[3].hp,3)
  reset(g,4);run(g,{k:'nextTurn',seat:4})
  assert.equal(g.active,0)
  checkCardOwnership(g)
})
test('身份#674 裨阙/忠纯 · 私看后不能给同名牌，按牌名数补牌，弃牌返还后可用',()=>{
  const g=board(674),a=give(g,1,'杀'),b=give(g,1,'桃'),x=give(g,2,'杀')
  start(g);choose(g,'skill:裨阙','target:2')
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'ok');assert.ok(!has(g,card(a)))
  pick(g,card(b))
  assert.ok(g.players[2].hand.includes(b));assert.equal(g.players[1].hand.length,1)
  reset(g,2);run(g,{k:'discard',card:x},{k:'endPhase',seat:2})
  choose(g,card(x),'invoke','seat:1')
  assert.equal(g.players[1].hp,2);assert.ok(g.discard.includes(x))
  checkCardOwnership(g)
})
test('身份#674 裨阙 · 给出两个不同名字后从空手补至两张',()=>{
  const g=board(674),a=give(g,1,'桃'),b=give(g,1,'闪')
  give(g,2,'杀');start(g);choose(g,'skill:裨阙','target:2','ok',card(a),card(b),'invoke')
  assert.equal(g.players[1].hand.length,2);assert.equal(g.players[2].hand.length,3)
  checkCardOwnership(g)
})


test('身份#672 武翊 · 一体力且记录四种基本牌时，弃牌阶段不反复弃三补三，正常交接回合',()=>{
  const g=board(672)
  g.players[1].hp=1
  g.players[1].flags.farWuyi=['闪','桃','酒','杀']
  for(const name of ['闪','闪','桃','杀'])give(g,1,name)
  const held=[...g.players[1].hand]
  assert.equal(fireHandLimit(g,1),4)
  run(g,{k:'discardPhase',seat:1},{k:'endPhase',seat:1},{k:'nextTurn',seat:1})
  assert.deepEqual(g.players[1].hand,held)
  assert.equal(g.active,2)
  assert.ok(has(g,'end'))
  checkCardOwnership(g)
})

