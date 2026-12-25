import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, top } from './mobile-identity-fixture'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

import { view } from '../game/engine'
import { draw, discard } from '../game/shared'
import { storeCards } from '../game/expansions/frontier/west/core'
import { disabled } from '../game/expansions/thunder'
import { draft } from './mobile-identity-fixture'

test('身份#600 酣战/振锋 · 可取消重设，体力基准与存活人数基准分别保存，双方补牌再决斗',()=>{
  const g=board(600),p=g.players[1];p.hp=1
  for(let i=0;i<4;i++)give(g,3,'闪')
  start(g);choose(g,'skill:振锋','change','pass')
  assert.ok(!p.flags.farVow)
  choose(g,'skill:振锋','change','name:体力值','name:存活人数','skill:酣战','target:3')
  assert.equal(p.hand.length,1);assert.equal(g.players[3].hp,3)
  assert.ok(!has(g,'skill:振锋')&&!has(g,'skill:酣战'))
  assert.equal(p.flags.farSecond,'存活人数')
  checkCardOwnership(g)
})
test('身份#600 战烈 · 近程限制、记烈和烈满六强化伤害与摸牌',()=>{
  const g=board(600),p=g.players[1]
  for(let i=0;i<2;i++)discard(g,give(g,2,'杀'))
  run(g)
  assert.equal(p.flags.farBlaze,1)
  p.flags.farBlaze=6;start(g)
  choose(g,'end','invoke','mode:1','mode:3','target:2')
  assert.equal(p.flags.farBlaze,0);assert.equal(p.hand.length,2)
  assert.equal(g.players[2].hp,2);assert.equal(g.turn.slashes,0)
  checkCardOwnership(g)
})
test('身份#601 雄进/镇边 · 失血补手牌，弃光非基本牌，四种花色后提升上限并清空',()=>{
  const g=board(601),p=g.players[1]
  p.hp=2
  const id=give(g,1,'决斗')
  top(g,find(g,'闪'));start(g);pick(g,'invoke')
  assert.equal(p.hand.length,2);assert.equal(fireHandLimit(g,1),3)
  pick(g,'end');run(g,{k:'discardPhase',seat:1})
  assert.ok(g.discard.includes(id));assert.equal(p.hand.length,1)
  for(const suit of ['梅花','黑桃','红桃','方块'])if(!p.flags.farCrown.includes(suit))
    discard(g,g.pile.find(i=>g.cards[i].suit===suit)!)
  assert.equal(p.maxHp,4);assert.deepEqual(p.flags.farCrown,[])
  checkCardOwnership(g)
})
test('身份#601 暴袭 · 同批两张基本牌触发决斗，取消不损上限，支付后本轮不重发',()=>{
  const g=board(601),p=g.players[1],id=give(g,1,'闪')
  function pair(){for(let i=0;i<2;i++)discard(g,give(g,2,'杀','hand','黑桃'));run(g)}
  pair();choose(g,card(id),'pass')
  assert.equal(p.maxHp,3)
  pair();choose(g,card(id),'target:2')
  assert.equal(p.maxHp,2);assert.equal(g.players[2].hp,3)
  pair();assert.equal(g.decision,null)
  checkCardOwnership(g)
})
test('身份#611 间计 · 未翻开前密牌不可见，拼点双方可同时改选同一实体牌，伤害各一次',()=>{
  const g=board(611),id=give(g,1,'杀')
  give(g,2,'闪');give(g,3,'酒')
  start(g);choose(g,'skill:间计',card(id),'target:2','target:3','secret')
  assert.equal(g.decision?.privateToActor,true)
  assert.doesNotMatch(JSON.stringify(view(g,4)),/暗选的牌/)
  pick(g,'secret')
  assert.deepEqual([g.players[2].hp,g.players[3].hp],[3,3])
  assert.equal(g.discard.filter(i=>i===id).length,1)
  checkCardOwnership(g)
})
test('身份#611 远谟 · 受伤后移动武器，失牌者按攻击范围减少人数摸牌',()=>{
  const g=board(611),w=give(g,2,'麒麟弓','equip')
  run(g,{k:'damage',from:3,to:1,n:1,name:'杀'})
  choose(g,'move:'+w,'target:3','draw')
  assert.ok(g.players[3].equip.includes(w))
  assert.equal(g.players[2].hand.length,2)
  checkCardOwnership(g)
})
test('身份#621 浮图/净土/佛宗 · 结算时依伤害与回复收黑红业，取回后才有免计上限及增伤',()=>{
  const g=board(621),p=g.players[1]
  assert.equal(skill(g,1,'佛宗'),false)
  p.hp=3
  run(g,{k:'damage',from:1,to:2,n:2,name:'杀'},{k:'heal',from:1,to:2,n:1})
  const black=find(g,'决斗','黑桃'),red=find(g,'桃')
  top(g,black,red);run(g,{k:'nextTurn',seat:1})
  assert.deepEqual(pile(g,1,'业'),[black,red]);checkCardOwnership(g)
  reset(g);run(g,{k:'damage',from:2,to:1,n:2,name:'杀'});pick(g,card(red))
  assert.equal(p.hp,3)
  start(g);choose(g,'skill:净土','black','target:2')
  assert.equal(g.players[2].hp,2);assert.ok(p.hand.includes(black))
  assert.ok(!skill(g,1,'浮图')&&skill(g,1,'佛宗'))
  assert.equal(fireHandLimit(g,1),4)
  reset(g);run(g,{k:'damage',from:1,to:3,n:1,name:'杀'})
  assert.equal(g.players[3].hp,2)
  checkCardOwnership(g)
})
test('身份#621 劫辨 · 本阶段无伤，允许无手牌改用业拼点，胜者决定造成伤害',()=>{
  const g=board(621),a=contestCard(g,1,13),b=contestCard(g,2,1)
  storeCards(g,1,'业',[a]);reset(g,2);start(g,2)
  choose(g,'end','target:2',card(a),card(b),'hit')
  assert.equal(g.players[2].hp,3);assert.equal(pile(g,1,'业').length,0)
  checkCardOwnership(g)
})
test('身份#622 飞径/骁戈 · 路上暗选共同展示，追加同色目标防伤并回收其牌，原目标正常受伤',()=>{
  const g=board(622),a=give(g,1,'南蛮入侵'),b=give(g,3,'闪'),c=give(g,4,'决斗','hand','黑桃')
  g.players[1].hp=3
  start(g);choose(g,'feijing:'+a,'seat:2','path:1',card(c),card(b),'black')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[4].hp,4)
  assert.equal(g.players[1].hp,4);assert.ok(g.players[1].hand.includes(c))
  assert.ok(g.discard.includes(b));checkCardOwnership(g)
})
test('身份#622 骁戈 · 单一目标在杀结算完毕后再决斗',()=>{
  const g=board(622)
  play(g,give(g,1,'杀'),1);pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  assert.deepEqual(g.events?.filter(e=>e.type==='card'&&e.stage==='start').map(e=>e.label).slice(-2),['杀','决斗'])
})
test('身份#631 清蹈/修耕 · 受伤后找闪，未受伤找杀，记录数相等同时加摸和上限',()=>{
  const g=board(631)
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:1','find')
  const dodge=g.players[1].hand[0]
  assert.equal(g.cards[dodge].name,'闪')
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:1',card(dodge),'find')
  assert.equal(g.cards[g.players[1].hand[0]].name,'杀')
  reset(g);run(g,{k:'turnPreparation',seat:1});choose(g,'target:1','done')
  assert.equal(g.players[1].hand.length,5);assert.equal(fireHandLimit(g,1),3)
  checkCardOwnership(g)
})
test('身份#631 陈赦 · 濒死依次弃三张同花色牌救回至上限并永久失技',()=>{
  const g=board(631),ids=[1,2,3].map(s=>give(g,s,'杀','hand','黑桃'))
  run(g,{k:'damage',from:3,to:2,n:4,name:'杀'})
  choose(g,'invoke',card(ids[0]),'hand','hand')
  assert.equal(g.players[2].hp,4);assert.equal(skill(g,1,'陈赦'),false)
  assert.ok(ids.every(i=>g.discard.includes(i)))
  checkCardOwnership(g)
})
test('身份#633 诫节/清识 · 私看后弃尽异花色，同阵营互摸，保留花色无限杀',()=>{
  const g=board(633),a=give(g,2,'杀','hand','黑桃'),b=give(g,2,'杀','hand','黑桃'),c=give(g,2,'闪')
  g.players[2].role=g.players[1].role='反贼'
  reset(g,2);start(g,2);pick(g,'teach:1')
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'suit:黑桃');assert.ok(g.discard.includes(c));assert.equal(g.players[1].hand.length,1)
  choose(g,card(a),'seat:3')
  assert.ok(has(g,card(b)));assert.ok(!has(g,'teach:1'))
  checkCardOwnership(g)
})
test('身份#635 急筹/机论 · 虚拟锦囊只记一次，禁止使用同名实体，赠出后受伤按记录摸牌',()=>{
  const g=board(635),a=give(g,1,'无中生有')
  start(g);choose(g,'skill:急筹','name:无中生有')
  assert.ok(!has(g,card(a)));assert.equal(g.players[1].hand.length,3)
  choose(g,'skill:急筹赠',card(a),'target:2')
  assert.ok(g.players[2].hand.includes(a))
  reset(g);run(g,{k:'damage',from:3,to:1,n:1,name:'杀'});pick(g,'draw')
  assert.equal(g.players[1].hand.length,3);checkCardOwnership(g)
})
test('身份#636 摧阵/溃离 · 开局废除三个武器栏，摸牌加三封顶，伤害来源恢复武器栏',()=>{
  const g=draft({1:636})
  choose(g,'target:2','target:3','target:4')
  for(const i of [2,3,4])assert.ok(disabled(g,i,'武器'))
  reset(g)
  const n=g.players[1].hand.length;run(g,{k:'drawPhase',seat:1})
  assert.equal(g.players[1].hand.length,n+5)
  run(g,{k:'damage',to:1,from:2,n:1,name:'杀'})
  assert.ok(!disabled(g,2,'武器'));checkCardOwnership(g)
})
test('身份#638 好施 · 仅指定席看到可借用手牌，响应时最后一张触发补至三张',()=>{
  const g=board(638),a=give(g,1,'闪')
  run(g,{k:'endPhase',seat:1});pick(g,'target:2')
  reset(g,3);play(g,give(g,3,'杀'),3);pick(g,'seat:2')
  assert.ok(has(g,'haoshi:'+a))
  assert.doesNotMatch(JSON.stringify(view(g,4)),/好施 · 闪/)
  pick(g,'haoshi:'+a);assert.equal(g.players[1].hand.length,3)
  assert.equal(g.players[2].hp,4);checkCardOwnership(g)
})
test('身份#638 缔盟 · 手牌相差三张仍可交换，手牌较少者按发动者已损失体力摸牌',()=>{
  const g=board(638),ids=['闪','杀','酒'].map(n=>give(g,2,n))
  g.players[1].hp=2
  start(g);choose(g,'skill:缔盟','target:2','target:3','draw')
  assert.deepEqual(g.players[3].hand,ids);assert.equal(g.players[2].hand.length,1)
  checkCardOwnership(g)
})

