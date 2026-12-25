import assert from 'node:assert/strict'
import test from 'node:test'
import { distance } from '../game/cards'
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

import { moveToHand, discard, label } from '../game/shared'
import { view } from '../game/engine'
import { cardOrigin } from '../game/card-sources'
import { setFameFace } from '../game/expansions/limit-fame-support'
import { seatHero } from '../game/seat-skills'
test('身份#691 筑殿/罗材 · 选牌排除同点，授予罗材与上限，按牌名共字或点数收取',()=>{
  const g=board(691)
  const a=give(g,1,'杀'),b=contestCard(g,1,g.cards[a].rank)
  start(g);choose(g,'skill:筑殿',card(a))
  assert.equal(has(g,card(b)),false)
  pick(g,'target:2')
  assert.deepEqual(pile(g,2,'筑殿'),[a])
  assert.equal(g.players[1].hand.length,2)
  assert.equal(fireHandLimit(g,1),6)
  assert.ok(skill(g,2,'罗材'))
  assert.equal(g.players[2].flags.frSources.罗材,'mobile:identity:691')
  reset(g,2)
  const x=find(g,'雷杀'),y=g.pile.find(i=>i!==x&&g.cards[i].rank===g.cards[a].rank&&!g.cards[i].name.includes('杀'))!
  const z=g.pile.find(i=>!g.cards[i].name.includes('杀')&&g.cards[i].rank!==g.cards[a].rank)!
  top(g,x,y,z);start(g,2);pick(g,'skill:罗材')
  assert.deepEqual(g.players[2].hand,[x,y]);assert.ok(g.discard.includes(z))
  assert.ok(!has(g,'skill:罗材'))
  reset(g);start(g);choose(g,'skill:筑殿','pile:2',card(a),'recast')
  assert.ok(!skill(g,2,'罗材'));assert.equal(fireHandLimit(g,1),5)
  assert.ok(g.discard.includes(a));checkCardOwnership(g)
})
test('身份#691 筑殿/罗材 · 驳回大点数追加，五张亮五、九张初伤触发、十三张完成阵营胜利',()=>{
  const g=board(691)
  const picks=Array.from({length:13},(_,i)=>contestCard(g,1,13-i))
  const equal=contestCard(g,1,5)
  start(g);choose(g,'skill:筑殿',...picks.slice(0,9).map(card),'target:2')
  assert.equal(g.players[1].hand.length,8)
  reset(g);start(g);choose(g,'skill:筑殿',card(equal))
  assert.ok(!has(g,'target:2'));pick(g,'pass')
  resetChoices(g);run(g,{k:'damage',from:1,to:2,n:1})
  pick(g,'invoke')
  const row=g.reveals?.findLast(v=>v.title==='罗材')
  assert.equal(row?.cards.length,5)
  reset(g);start(g);choose(g,'skill:筑殿',...picks.slice(9).map(card),'target:2')
  const role=g.players[1].role
  assert.equal(g.winner,role==='主公'||role==='忠臣'?'主公与忠臣':role)
  checkCardOwnership(g)
})
test('身份#692 隐锋/陇骁 · 获得伤害实体牌，受伤后降低上限，加一次摸牌，不重复结算',()=>{
  const g=board(692)
  const a=give(g,1,'杀')
  play(g,a,1);choose(g,'seat:2','take')
  assert.deepEqual(g.players[2].hand,[a])
  assert.equal(g.players[2].maxHp,3);assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].hand.length,1)
  assert.equal(g.events?.filter(e=>e.label==='陇骁').length,1)
  checkCardOwnership(g)
})
test('身份#692 隐锋 · 双方本回合都不能回复，无牌伤害没有拿牌选择，下回合解除',()=>{
  const g=board(692)
  g.players[2].hp--
  run(g,{k:'damage',from:2,to:1,n:1})
  assert.ok(!has(g,'take'));pick(g,'ban')
  run(g,{k:'heal',to:1,n:1},{k:'heal',to:2,n:1})
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3)
  reset(g,2);run(g,{k:'heal',to:1,n:1});assert.equal(g.players[1].hp,4)
  checkCardOwnership(g)
})
test('身份#692 决仇/马术/陇骁 · 距离修正影响范围，上限变化分别触发，仅可额外对失血较少者出杀',()=>{
  const g=board(692)
  g.players[1].hp-=2;g.players[2].hp-=2;g.players[3].hp--
  assert.equal(distance(g,1,3),1)
  const a=give(g,1,'杀');g.turn.slashes=1
  play(g,a,1)
  assert.ok(!has(g,'seat:2'));assert.ok(has(g,'seat:3'))
  reset(g);start(g);pick(g,'skill:决仇')
  assert.equal(g.players[2].maxHp,2);assert.equal(g.players[3].maxHp,3)
  const changed=g.players.filter(p=>p.maxHp<4).length
  assert.equal(g.players[1].hand.length,1+changed)
  assert.equal(has(g,'skill:决仇'),false)
  checkCardOwnership(g)
})
test('身份#698 维清 · 魔将可选势力，只记录首次非转化锦囊，翻面摸牌后梅花越距不限次',()=>{
  const g=board(698)
  assert.equal(g.players[1].faction,'蜀')
  assert.equal(seatHero(g.players[1])?.faction,'魔')
  const fake=give(g,2,'杀')
  reset(g,2)
  run(g,{k:'cardCommit',from:2,name:'无中生有',chosen:[],costs:[fake],conversion:'测试'})
  assert.equal(g.players[2].flags.farFirstTrick,undefined)
  const trick=give(g,2,'无中生有')
  play(g,trick,2);assert.equal(g.players[1].hand.length,1)
  play(g,give(g,2,'无中生有'),2)
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].flags.farFirstTrick,trick)
  reset(g);start(g);choose(g,'skill:维清','first:2','flip')
  assert.equal(g.players[1].hand.length,3);assert.ok(g.players[1].hand.includes(trick))
  assert.equal(g.players[1].flags.flipped,true)
  const a=give(g,1,'杀','hand','梅花')
  resetChoices(g);g.turn.slashes=2
  play(g,a,1);assert.ok(has(g,'seat:3'));pick(g,'seat:3')
  assert.equal(g.turn.slashes,2)
  checkCardOwnership(g)
})
function resetChoices(g:Game){g.stack=[];g.decision=null}
test('身份#698 式微 · 七梅花入境，仅收取非使用弃牌，梅花锦囊额外取一张，翻面清境',()=>{
  const g=board(698)
  g.players[1].flags.farClubs=0
  const ids=g.pile.filter(i=>g.cards[i].suit==='梅花').slice(0,7)
  for(const id of ids)moveToHand(g,1,id)
  assert.equal(g.players[1].flags.farRealm,true)
  const club=g.pile.find(i=>g.cards[i].suit==='梅花'&&['过河拆桥','借刀杀人','铁索连环','决斗','无懈可击'].includes(g.cards[i].name))!
  reset(g,2)
  const used=give(g,2,'无中生有');play(g,used,2)
  moveToHand(g,2,club);discard(g,club)
  const n=g.players[1].hand.length
  run(g,{k:'nextTurn',seat:2})
  assert.ok(g.players[1].hand.includes(club))
  assert.ok(!g.players[1].hand.includes(used))
  assert.equal(g.players[1].hand.length,n+2)
  setFameFace(g,1,true)
  assert.ok(!g.players[1].flags.farRealm)
  checkCardOwnership(g)
})
test('身份#698 黍离 · 不改原生酒，红桃衍生牌无点数且不占上限，用后返回，待同花色锦囊解锁',()=>{
  const g=board(698),cost=give(g,1,'桃','hand','红桃'),trick=give(g,1,'无中生有','hand','红桃')
  const count=g.cards.length
  const wine=g.cards.filter(c=>c.name==='酒').map(c=>({...c}))
  start(g);choose(g,'skill:黍离',card(cost),'cup')
  assert.deepEqual(g.cards.filter(c=>c.name==='酒'),wine)
  assert.equal(g.cards.length,count+1)
  assert.deepEqual(g.cards[count],{id:count,name:'愁醴',suit:'红桃',rank:0})
  assert.ok(!label(g,count).includes('0'))
  assert.equal(cardOrigin('愁醴')?.physical.length,0)
  assert.equal(cardOrigin('愁醴')?.skills[0].hero,'魔曹植')
  assert.equal(fireHandLimit(g,1),4)
  pick(g,card(count));assert.ok(g.players[1].hand.includes(count));assert.equal(g.turn.wine,1)
  assert.ok(view(g,1).players[1].statuses?.some(s=>s.id==='farCupLock'))
  assert.ok(!view(g,2).players[1].statuses?.some(s=>s.id==='farCupLock'))
  reset(g);start(g);assert.ok(!has(g,card(count)))
  pick(g,card(trick))
  assert.ok(has(g,card(count)));checkCardOwnership(g)
})
test('身份#698 黍离 · 另一选项取两张同花色牌，取消没有代价',()=>{
  const g=board(698),cost=give(g,1,'闪','hand','方块')
  start(g);choose(g,'skill:黍离',card(cost),'pass')
  assert.ok(g.players[1].hand.includes(cost))
  choose(g,'skill:黍离',card(cost),'find')
  assert.equal(g.players[1].hand.length,2)
  assert.ok(g.players[1].hand.every(i=>g.cards[i].suit==='方块'))
  assert.ok(!has(g,'skill:黍离'))
  checkCardOwnership(g)
})

