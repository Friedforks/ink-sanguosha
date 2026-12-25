import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, options, reload, top } from './mobile-identity-fixture'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

import { discard } from '../game/shared'
import { attackRange } from '../game/cards'

test('身份#632 令法/治暗 · 杀违令受伤，装备后可弃手牌取走，第三轮获得奸雄且治暗不叠加',()=>{
  const g=board(632);g.round=1;delete g.players[1].flags.westRound
  const w=give(g,2,'诸葛连弩','equip'),cost=give(g,1,'闪')
  reset(g,2);run(g,{k:'turnPreparation',seat:2})
  if(has(g,'invoke'))pick(g,'invoke')
  assert.equal(g.players[1].flags.westRound.令法,1)
  reset(g,2);const a=give(g,2,'杀')
  play(g,a,2);choose(g,'seat:3','pass');assert.equal(g.players[2].hp,3)
  reset(g,2);const b=give(g,2,'藤甲')
  play(g,b,2);choose(g,'take',card(cost))
  assert.ok(g.players[1].hand.includes(b));assert.ok(g.players[2].equip.includes(w))
  reset(g);g.round=3;run(g,{k:'turnPreparation',seat:1})
  assert.equal(skill(g,1,'令法'),false);assert.ok(skill(g,1,'奸雄'))
  assert.equal(g.players[1].flags.gainedSkills.filter((name:string)=>name==='治暗').length,0)
  checkCardOwnership(g)
})
test('身份#639 权宠/任行 · 结束弃光手牌并插入额外回合，任行摸牌，非唯一最高失去体力',()=>{
  const g=board(639),p=g.players[1]
  const a=give(g,1,'杀');run(g,{k:'endPhase',seat:1},{k:'nextTurn',seat:1})
  assert.ok(g.discard.includes(a))
  pick(g,'draw')
  assert.equal(p.hp,2);assert.equal(g.active,1);assert.equal(p.hand.length,4)
  assert.equal(p.flags.farCourt,undefined);assert.ok(has(g,'end'))
  checkCardOwnership(g)
})
test('身份#640 肆恣/挟志 · 蓄力过量提高上限，杀增伤，回合结束结算扣体力及补充蓄力',()=>{
  const g=board(640),p=g.players[1]
  assert.equal(p.flags.farPower,4)
  run(g,{k:'loseHp',to:1,n:1});assert.equal(fireHandLimit(g,1),4)
  const a=give(g,1,'杀');start(g);choose(g,'skill:肆恣','cost:3',card(a),'seat:2','end')
  assert.equal(g.players[2].hp,2);assert.equal(p.flags.farPower,1)
  run(g,{k:'nextTurn',seat:1})
  assert.equal(p.hp,2);assert.equal(p.flags.farPower,2);assert.equal(p.hand.length,2)
  assert.equal(p.flags.farReign.remaining,2);checkCardOwnership(g)
})
test('身份#640 迂难/克昌 · 本轮先有人阵亡，主公令他人濒死时觉醒，群阵营获得远距杀',()=>{
  const g=board(640,0),p=g.players[0]
  g.players[1].role='忠臣';g.players[2].role='反贼';g.players[3].role='反贼';g.players[4].role='内奸'
  g.players[2].faction='群';g.players[3].hp=1;g.players[1].hp=1
  run(g,{k:'damage',from:4,to:3,n:1,name:'杀'})
  assert.equal(g.players[3].alive,false)
  assert.ok(canSlash(g,2,0))
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(p.faction,'群');assert.ok(p.flags.farAwake)
  reset(g,0);const b=give(g,2,'闪')
  play(g,give(g,0,'杀'),0);pick(g,'seat:2')
  assert.ok(g.players[2].hand.includes(b));assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})
test('身份#641 开济/慑叛 · 非基本牌额外摸牌，摸到等手牌数取消对自己的杀',()=>{
  const g=board(641),a=find(g,'决斗')
  top(g,a);run(g,{k:'turnPreparation',seat:1});pick(g,'target:2')
  assert.equal(g.players[1].hand.length,3);assert.deepEqual(g.players[2].hand,[a])
  const h=g.players[1].hand;g.pile.push(...h.splice(0))
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:1','draw')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[1].hand.length,1)
  checkCardOwnership(g)
})
test('身份#644 共谋/正朔 · 交换获得奇策和看破，正朔重发四张，临时技能在回合后消失',()=>{
  const g=board(644),a=give(g,1,'桃'),b=give(g,2,'闪')
  run(g,{k:'turnPreparation',seat:1});pick(g,'target:2')
  assert.ok(g.players[1].hand.includes(b)&&g.players[2].hand.includes(a))
  assert.ok(skill(g,1,'奇策')&&skill(g,2,'看破'))
  assert.ok(has(g,'skill:奇策'));choose(g,'skill:正朔','invoke')
  assert.ok(g.players.every(p=>p.hand.length===4));assert.ok(!has(g,'skill:正朔'))
  resetWithKeep(g,1);run(g,{k:'nextTurn',seat:1})
  assert.ok(!skill(g,1,'奇策')&&!skill(g,2,'看破'));checkCardOwnership(g)
})
function resetWithKeep(g:Game,s:number){g.active=s;g.stack=[];g.decision=null}
test('身份#647 冲垒/荡势/合御 · 非基本手牌成为闪，响应后取牌，身份不扩展基本牌，荡势可承伤',()=>{
  const g=board(647),a=give(g,2,'借刀杀人'),b=give(g,2,'桃')
  play(g,give(g,1,'杀'),1);pick(g,'seat:2')
  assert.ok(!has(g,'chonglei:'+b));choose(g,'chonglei:'+a,'hand','target:2','hit')
  assert.ok(g.players[1].hand.includes(b));assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})
test('身份#649 陷坚/折锐/合御 · 杀置入防具栏，可令持有者决定陷坚，失去时恢复原名并受伤，身份无合御摸牌',()=>{
  const g=board(649),a=give(g,1,'杀')
  play(g,a,1);choose(g,'seat:2','place','slot:防具')
  assert.ok(g.players[2].equip.includes(a));assert.equal(g.cards[a].name,'陷坚·防具')
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:3','invoke')
  assert.equal(g.decision?.seat,2);choose(g,'draw',card(a))
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].hp,2)
  assert.equal(g.cards[a].name,'杀');assert.ok(g.discard.includes(a));checkCardOwnership(g)
})
test('身份#650 藏铗/堕洄/跃渊 · 记录回合外花色，免疫未缴费的异花色杀，摸牌再清除记录',()=>{
  const g=board(650),p=g.players[1]
  p.flags.farSuits=[]
  reset(g,2)
  const a=give(g,2,'杀','hand','黑桃')
  run(g,{k:'turnPreparation',seat:2});choose(g,card(a),'draw')
  assert.deepEqual(p.flags.farSuits,['黑桃'])
  reset(g,2);play(g,give(g,2,'杀','hand','红桃'),2);choose(g,'seat:1','pass')
  assert.equal(p.hp,3)
  reset(g);start(g);assert.ok(has(g,card(a)))
  choose(g,'skill:跃渊','suit:黑桃')
  assert.equal(p.hand.length,2);assert.ok(!has(g,card(a)))
  checkCardOwnership(g)
})
test('身份#654 巧变/料势 · 费用分属不同区域，跳摸与弃，巧变取牌后转杀且限一次',()=>{
  const g=board(654),a=give(g,1,'桃'),b=give(g,1,'藤甲','equip'),c=give(g,2,'闪')
  run(g,{k:'turnPreparation',seat:1})
  choose(g,card(a),card(b),'skip:drawPhase','skip:discardPhase','target:2')
  assert.deepEqual(g.players[1].hand,[c]);choose(g,'liaoshi:'+c,'seat:2')
  assert.equal(g.players[2].hp,3);assert.equal(g.turn.farUses[1]['料势'],1)
  checkCardOwnership(g)
})
test('身份#656 震袭/扬师 · 首伤增加攻击范围，再受伤找杀，背水弃手牌并移装备',()=>{
  const g=board(656)
  for(let i=0;i<2;i++)run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  assert.equal(attackRange(g,1),2);const a=g.players[1].hand[0]
  assert.match(g.cards[a].name,/杀/)
  const b=give(g,3,'闪'),w=give(g,3,'青釭剑','equip')
  play(g,a,1);choose(g,'seat:3','both','count:1','move:'+w,'target:2')
  assert.ok(g.discard.includes(b));assert.ok(g.players[2].equip.includes(w));assert.equal(g.players[3].hp,3)
  checkCardOwnership(g)
})
test('身份#657 驭雳/霆威/寂灭 · 不选进入连环，雷伤提高，消耗八霆后驭雳攻防两项再解锁',()=>{
  const g=board(657),p=g.players[1]
  play(g,give(g,1,'雷杀'),1);choose(g,'seat:2','target:2','done')
  assert.equal(g.players[2].hp,2);assert.equal(p.flags.farBolts,4)
  reset(g);play(g,give(g,1,'杀'),1);choose(g,'seat:2','target:2','done')
  assert.equal(p.flags.farBolts,8)
  start(g);choose(g,'end','target:3')
  assert.equal(p.flags.farBolts,0);assert.ok(p.flags.farExhausted.attack)
  const n=p.hand.length;reset(g,4);run(g,{k:'damage',from:4,to:1,n:2,nature:'thunder',name:'杀'})
  assert.equal(p.flags.farExhausted,undefined);assert.equal(p.hand.length,n+2)
  assert.equal(p.hp,p.maxHp);checkCardOwnership(g)
})
test('身份#657 霆威 · 非锁定技失效持续至目标下回合结束，技能恢复后不再禁用',()=>{
  const g=board(657),b=give(g,2,'闪')
  play(g,give(g,1,'杀'),1)
  choose(g,'seat:2','target:2','mode:0','done',card(b))
  assert.equal(g.players[1].flags.farBolts,3);assert.ok(g.players[2].flags.farThunderSeal)
  reset(g,2);g.turns++;run(g,{k:'nextTurn',seat:2});assert.ok(!g.players[2].flags.farThunderSeal)
})
test('身份#658 驱乘/羌勇 · 首杀只能命中相邻席，闪避后转向下一席，弃空手牌增伤且退还次数',()=>{
  const g=board(658),d=give(g,2,'闪'),e=give(g,3,'桃')
  give(g,1,'麒麟弓','equip')
  assert.equal(canSlash(g,1,3),false)
  play(g,give(g,1,'杀'),1);choose(g,'seat:2',card(d),'hand')
  assert.equal(g.players[3].hp,2);assert.equal(g.turn.slashes,0)
  assert.ok(g.discard.includes(e));checkCardOwnership(g)
})


test('身份#658 驱乘 · 上下家起手分别沿原方向越过连续藤甲与闪，抵达自己前停止',()=>{
  for(const route of [[2,3,4,0],[0,4,3,2]]){
    const g=board(658)
    const a=give(g,1,'杀')
    give(g,route[0],'藤甲','equip')
    give(g,route[1],'藤甲','equip')
    const d1=give(g,route[2],'闪'),d2=give(g,route[3],'闪')
    play(g,a,1);pick(g,'seat:'+route[0])
    assert.equal(g.decision?.seat,route[2]);pick(g,card(d1))
    const resumed=reload(g)
    assert.equal(resumed.decision?.seat,route[3])
    pick(resumed,card(d2))
    assert.equal(resumed.decision,null)
    assert.equal(resumed.turn.slashes,0)
    assert.deepEqual(resumed.events?.filter(e=>e.type==='skill'&&e.label==='驱乘').map(e=>e.to),route.slice(0,3))
    assert.ok(resumed.players.every(p=>p.hp===p.maxHp))
    assert.equal(resumed.resolutionStack?.length,0)
    checkCardOwnership(resumed)
  }
})

