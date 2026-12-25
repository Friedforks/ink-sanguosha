import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, reload, top } from './mobile-identity-fixture'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}

import { discard } from '../game/shared'
import { targets } from '../game/cards'
import { draft } from './mobile-identity-fixture'
import { view } from '../game/engine'
import { relatedSkillTexts } from '../game/skill-references'

test('身份#273 掠命/屯军 · 猜中两伤、猜错随机获得，限定装备保留原防具',()=>{
  const g=board(273),armor=give(g,1,'藤甲','equip'),judge=find(g,'闪')
  top(g,judge);start(g);choose(g,'skill:掠命','target:2','rank:'+g.cards[judge].rank)
  assert.equal(g.players[2].hp,2);assert.ok(!has(g,'skill:掠命'))
  const other=give(g,2,'杀'),next=find(g,'桃');top(g,next);reset(g);start(g)
  choose(g,'skill:掠命','target:2','rank:'+(g.cards[next].rank%13+1))
  assert.ok(g.players[1].hand.includes(other))
  choose(g,'skill:屯军','target:1')
  assert.ok(g.players[1].equip.includes(armor));assert.equal(g.players[1].equip.length,3)
  assert.ok(!has(g,'skill:屯军'));checkCardOwnership(g)
})
test('身份#275 断粮/截辎 · 只对手牌不少于自己的角色不限距离，跳摸触发一次',()=>{
  const g=board(275),id=give(g,1,'杀','hand','黑桃')
  assert.ok(!targets(g,1,'兵粮寸断',[id]).includes(3))
  give(g,3,'闪');start(g);choose(g,'duanliang:'+id,'seat:3')
  assert.deepEqual(g.players[3].judge,[id]);reset(g,3)
  top(g,find(g,'桃','红桃'));run(g,{k:'judgmentPhase',seat:3},{k:'drawPhase',seat:3})
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[3].hand.length,1);checkCardOwnership(g)
})
test('身份#276 祸首/再起 · 南蛮改来源，入弃牌堆的红牌决定可选人数',()=>{
  const g=board(276)
  g.active=2;play(g,give(g,2,'南蛮入侵'),2)
  assert.equal(g.players[1].hp,4);assert.ok(g.events?.some(e=>e.type==='damage'&&e.from===1&&e.to===3))
  reset(g);g.players[1].hp=2
  discard(g,give(g,1,'桃'));discard(g,give(g,1,'闪','hand','方块'));discard(g,give(g,1,'杀','hand','黑桃'))
  const n=g.players[3].hand.length
  run(g,{k:'discardPhase',seat:1});choose(g,'target:2','target:3','heal','draw')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[3].hand.length,n+1);checkCardOwnership(g)
})
test('身份#277 巨象/烈刃 · 取得他人南蛮，指定杀的目标后先拼点，没赢交换两牌',()=>{
  const g=board(277),invasion=give(g,2,'南蛮入侵')
  g.active=2;play(g,invasion,2)
  assert.equal(g.players[1].hp,4);assert.ok(g.players[1].hand.includes(invasion))
  reset(g);const low=contestCard(g,1,2),high=contestCard(g,2,12)
  play(g,give(g,1,'杀'),1);choose(g,'seat:2','invoke',card(low),card(high))
  assert.ok(g.players[1].hand.includes(high));assert.ok(g.players[2].hand.includes(low));checkCardOwnership(g)
})
test('身份#278 观潮 · 第二张开始严格递增摸牌，反向后无法续接',()=>{
  const g=board(278),cards=['诸葛连弩','八卦阵','绝影','赤兔'].map(n=>give(g,1,n))
  cards.sort((a,b)=>g.cards[a].rank-g.cards[b].rank)
  const [a,b,c,d]=cards
  assert.ok(g.cards[a].rank<g.cards[d].rank)
  start(g);choose(g,'up',card(a));assert.equal(g.players[1].hand.length,3)
  pick(g,card(d));assert.equal(g.players[1].hand.length,3)
  choose(g,card(b),card(c))
  assert.equal(g.players[1].hand.length,1);checkCardOwnership(g)
})
test('身份#278 逊贤 · 回合外响应闪交给他人，每回合一次',()=>{
  const g=board(278),dodge=give(g,1,'闪')
  g.active=2;give(g,3,'杀');play(g,give(g,2,'杀'),2)
  choose(g,'seat:1',card(dodge),'target:3');assert.ok(g.players[3].hand.includes(dodge))
  const another=give(g,1,'闪')
  play(g,give(g,2,'杀'),2);choose(g,'seat:1',card(another))
  assert.ok(g.discard.includes(another));assert.equal(g.decision,null);checkCardOwnership(g)
})
test('身份#279 安东 · 两种分支，查看手牌时隔离其他席位',()=>{
  let g=board(279)
  const heart=give(g,2,'桃','hand','红桃'),black=give(g,2,'杀','hand','黑桃')
  g.active=2;run(g,{k:'damage',from:2,to:1,n:1});pick(g,'prevent')
  assert.equal(g.players[1].hp,3);assert.equal(fireHandLimit(g,2),5)
  reset(g,2);run(g,{k:'damage',from:2,to:1,n:1});pick(g,'show')
  assert.ok(g.decision?.privateToActor);assert.equal(view(g,3).players[2].hand,undefined)
  g=reload(g);pick(g,'ok');assert.equal(g.players[1].hp,2)
  assert.deepEqual(g.players[1].hand,[heart]);assert.deepEqual(g.players[2].hand,[black])
  checkCardOwnership(g)
})
test('身份#279 应势 · 用杀伤害取一酬，被置酬者阵亡归还剩余酬',()=>{
  const g=board(279),a=give(g,1,'桃','hand','红桃'),b=give(g,1,'闪','hand','红桃')
  start(g);choose(g,'target:2','end');assert.deepEqual(pile(g,2,'酬'),[a,b])
  run(g,{k:'damage',name:'杀',from:3,to:2,n:1});pick(g,card(b))
  assert.ok(g.players[3].hand.includes(b))
  run(g,{k:'forestDeath',from:null,to:2,direct:true})
  assert.deepEqual(g.players[1].hand,[a]);assert.deepEqual(pile(g,2,'酬'),[]);checkCardOwnership(g)
})
test('身份#280 姝勇/镇南 · 用杀取得判定牌，对低体力多目标牌使用者先反击',()=>{
  const g=board(280),delay=give(g,2,'乐不思蜀','judge')
  play(g,give(g,1,'杀'),1);choose(g,'seat:2','target:2',card(delay))
  assert.ok(g.players[1].hand.includes(delay));assert.equal(g.players[2].hand.length,1)
  reset(g,3);g.players[3].hp=3
  play(g,give(g,3,'南蛮入侵'),3);pick(g,card(delay))
  assert.equal(g.players[3].hp,2);assert.ok(g.discard.includes(delay));checkCardOwnership(g)
})
test('身份#280 许身 · 因失去体力濒死，授予最后救起者武圣、当先',()=>{
  const g=board(280),peach=give(g,2,'桃')
  g.players[4].gender='女'
  start(g);choose(g,'skill:许身',card(peach),'grant')
  assert.equal(g.players[1].hp,1);assert.ok(skill(g,2,'武圣')&&skill(g,2,'当先'))
  assert.ok(!has(g,'skill:许身'));checkCardOwnership(g)
})
test('身份#281 纵傀/骨疽/拜假 · 低血优先、一轮一次、七次伤害觉醒并蚕食攻防',()=>{
  const g=board(281),p=g.players[1]
  g.round++;g.players[2].hp=1;run(g,{k:'turnPreparation',seat:1});pick(g,'target:3')
  assert.ok(g.players[2].flags.westPuppet&&g.players[3].flags.westPuppet)
  reset(g);g.pile.push(...p.hand.splice(0));g.players[2].hp=g.players[2].maxHp=10
  for(let i=0;i<7;i++)run(g,{k:'damage',from:3,to:2,n:1})
  assert.equal(p.hand.length,7);assert.equal(p.flags.westWound,7)
  reset(g);run(g,{k:'turnPreparation',seat:1});pick(g,'pass')
  assert.equal(p.maxHp,4);assert.equal(p.hp,4);assert.ok(skill(g,1,'蚕食'));assert.ok(!skill(g,1,'骨疽'))
  assert.match(relatedSkillTexts('拜假')[0].description,/傀/)
  reset(g);g.pile.push(...p.hand.splice(0))
  play(g,give(g,1,'杀'),1);choose(g,'seat:2','target:3','done')
  assert.equal(g.players[2].hp,2);assert.equal(g.players[3].hp,3);assert.ok(!g.players[3].flags.westPuppet)
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:1','invoke')
  assert.equal(p.hp,4);assert.ok(!g.players[2].flags.westPuppet);checkCardOwnership(g)
})

import { mountainPrepare } from '../game/expansions/mountain'
import { settle } from '../game/engine'
test('身份#282 行殇/放逐 · 受伤时目标自选弃牌失血，阵亡时可以改为回复',()=>{
  const g=board(282),cost=give(g,2,'闪')
  run(g,{k:'damage',from:2,to:1,n:1});choose(g,'target:2','discard')
  assert.equal(g.players[2].hp,3);assert.ok(g.discard.includes(cost));assert.ok(!g.players[2].flags.flipped)
  const id=give(g,2,'杀')
  run(g,{k:'forestDeath',from:null,to:2,direct:true});pick(g,'heal')
  assert.equal(g.players[1].hp,3);assert.ok(g.discard.includes(id))
  const other=give(g,3,'藤甲','equip')
  run(g,{k:'forestDeath',from:null,to:3,direct:true});pick(g,'take')
  assert.ok(g.players[1].hand.includes(other));checkCardOwnership(g)
})
test('身份#282 颂威 · 其他魏势力判定黑色可令主公摸牌',()=>{
  const g=board(282,0),judge=find(g,'杀','黑桃')
  g.players[1].faction='魏';top(g,judge)
  run(g,{k:'judge',seat:1,then:{k:'message',text:'判定完成'}});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,1);checkCardOwnership(g)
})
test('身份#283 英魂/破虏 · 英魂按损失体力补牌，击杀和死亡各算一次破虏',()=>{
  const g=board(283)
  g.players[1].hp=2;run(g,{k:'turnPreparation',seat:1});pick(g,'target:2')
  pick(g,options(g)[0].id);pick(g,options(g)[0].id);assert.equal(g.players[2].hand.length,1)
  reset(g);run(g,{k:'forestDeath',from:1,to:3,direct:true});choose(g,'target:2','done')
  assert.equal(g.players[2].hand.length,2)
  run(g,{k:'forestDeath',from:4,to:1,direct:true});choose(g,'target:2','done')
  assert.equal(g.players[2].hand.length,4);checkCardOwnership(g)
})
test('身份#285 勤国 · 使用装备回血并额外出杀，同栏换装不重复回血',()=>{
  const g=board(285);g.players[1].hp=1
  play(g,give(g,1,'诸葛连弩'),1)
  assert.equal(g.players[1].hp,2);pick(g,'target:2')
  assert.equal(g.players[2].hp,3);assert.equal(g.turn.slashes,0)
  g.players[1].hp=1;play(g,give(g,1,'青釭剑'),1);pick(g,'pass')
  assert.equal(g.players[1].hp,1)
  const armor=give(g,1,'藤甲','equip')
  discard(g,armor);settle(g)
  assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})
test('身份#289 守邺 · 双方暗选后揭示，成功防止并取得实体牌，失败正常受伤',()=>{
  let g=board(289),id=give(g,2,'杀')
  g.active=2;play(g,id,2);choose(g,'seat:1','raid')
  assert.ok(g.decision?.privateToActor);assert.doesNotMatch(JSON.stringify(options(g)),/奇袭粮道/)
  g=reload(g);pick(g,'surround')
  assert.equal(g.players[1].hp,3);assert.ok(g.players[1].hand.includes(id))
  play(g,give(g,2,'杀'),2);pick(g,'seat:1')
  assert.equal(g.players[1].hp,2)
  reset(g,2);play(g,give(g,2,'杀'),2);choose(g,'seat:1','lure','surround')
  assert.equal(g.players[1].hp,1);checkCardOwnership(g)
})
test('身份#289 烈直 · 依次拆两名目标，受伤后至结束阶段前失效',()=>{
  const g=board(289),hand=give(g,2,'闪'),judge=give(g,3,'乐不思蜀','judge')
  run(g,{k:'turnPreparation',seat:1});choose(g,'target:2','target:3','hand',card(judge))
  assert.ok(g.discard.includes(hand)&&g.discard.includes(judge));reset(g)
  give(g,2,'杀');run(g,{k:'damage',from:2,to:1,n:1},{k:'turnPreparation',seat:1})
  assert.ok(g.players[1].flags.westDelay);assert.notEqual(g.decision?.skillContext?.skill,'烈直')
  reset(g);run(g,{k:'endPhase',seat:1},{k:'turnPreparation',seat:1})
  assert.equal(g.decision?.skillContext?.skill,'烈直');checkCardOwnership(g)
})
test('身份#291 挑衅/志继 · 可选远方目标，空手觉醒后界观星能在结束阶段重开',()=>{
  const g=board(291),a=give(g,3,'闪')
  start(g);choose(g,'skill:挑衅','target:3','hand','end')
  assert.ok(g.discard.includes(a));mountainPrepare(g,1);settle(g);pick(g,'draw')
  assert.equal(g.players[1].maxHp,3);assert.ok(skill(g,1,'观星'))
  g.phase='准备阶段';run(g,{k:'stargazeOffer',seat:1});pick(g,'invoke')
  assert.equal(g.table.length,5)
  for(const id of [...g.table])pick(g,'bottom:'+id)
  run(g,{k:'endPhase',seat:1});assert.equal(g.decision?.skillContext?.skill,'观星')
  assert.match(relatedSkillTexts('志继',{heroName:'界姜维'})[0].description,/结束阶段/)
  checkCardOwnership(g)
})
test('身份#292 悲歌/断肠 · 红桃按伤害回复，方块摸三，伤害来源杀死本人后失去技能',()=>{
  const g=board(292),heart=find(g,'桃','红桃'),diamond=find(g,'闪','方块')
  top(g,heart,diamond)
  for(const n of [2,1]){
    const c=give(g,1,'杀');run(g,{k:'damage',name:'杀',from:2,to:3,n});pick(g,card(c))
    if(n===2)assert.equal(g.players[3].hp,4)
  }
  assert.equal(g.players[3].hand.length,3);assert.ok(skill(g,2,'咆哮'))
  run(g,{k:'forestDeath',from:2,to:1,direct:true})
  assert.ok(!skill(g,2,'咆哮'));checkCardOwnership(g)
})
test('身份#294 化身/新生 · 三张私有起始化身，换掉未亮出的两张，每点伤害获得一张',()=>{
  let g=draft({1:294}),f=g.players[1].flags
  assert.equal(f.avatars.length,3)
  const masks=[...f.avatars]
  pick(g,options(g)[0].id);reset(g)
  const open=f.avatarHero,hidden=masks.filter(n=>n!==open)
  assert.ok(skill(g,1,f.avatarSkill))
  assert.ok(!JSON.stringify(view(g,2).players[1]).includes(hidden[0]))
  run(g,{k:'mountAvatar',seat:1});choose(g,'exchange','mask:'+hidden[0])
  g=reload(g);pick(g,'mask:'+hidden[1]);f=g.players[1].flags
  assert.equal(f.avatars.length,3);assert.ok(f.avatars.includes(open))
  assert.ok(hidden.every(h=>!f.avatars.includes(h)))
  run(g,{k:'damage',to:1,from:null,n:2})
  assert.equal(new Set(f.avatars).size,5);checkCardOwnership(g)
})
test('身份#295 激昂/魂姿/制霸 · 红杀摸牌，二血觉醒后英姿强制多摸，主公拼点收牌',()=>{
  const g=board(295,0)
  play(g,give(g,0,'杀','hand','红桃'));choose(g,'seat:1','invoke')
  assert.equal(g.players[0].hand.length,1)
  g.players[0].hp=2;mountainPrepare(g,0);assert.ok(skill(g,0,'英魂')&&skill(g,0,'英姿'))
  assert.equal(fireHandLimit(g,0),g.players[0].maxHp)
  run(g,{k:'drawPhase',seat:0});assert.equal(g.players[0].hand.length,4)
  const low=contestCard(g,1,1),high=contestCard(g,0,13)
  start(g);choose(g,'skill:制霸','accept',card(low),card(high),'invoke')
  assert.ok(g.players[0].hand.includes(low)&&g.players[0].hand.includes(high));checkCardOwnership(g)
})
test('身份#296 直谏/固政 · 装备交出和自己使用都摸牌，归还弃牌后取余牌',()=>{
  const g=board(296),horse=give(g,1,'赤兔'),gear=give(g,1,'八卦阵')
  start(g);choose(g,'skill:直谏',card(horse),'target:2',card(gear),'end')
  assert.ok(g.players[2].equip.includes(horse)&&g.players[1].equip.includes(gear));assert.equal(g.players[1].hand.length,2)
  reset(g,2);g.players[2].hp=1;const a=give(g,2,'杀'),b=give(g,2,'闪')
  give(g,2,'桃');run(g,{k:'discardPhase',seat:2});choose(g,card(a),card(b),card(a),'take')
  assert.ok(g.players[2].hand.includes(a)&&g.players[1].hand.includes(b));checkCardOwnership(g)
})
test('身份#297 享乐/放权/若愚 · 不弃基本牌杀无效，放权增加手牌上限并安排额外回合，若愚只限主公',()=>{
  const g=board(297)
  play(g,give(g,0,'杀'));pick(g,'seat:1');assert.equal(g.players[1].hp,3)
  g.players[1].hp=1;const pay=give(g,1,'闪')
  start(g);pick(g,'fangquan');assert.equal(fireHandLimit(g,1),3)
  run(g,{k:'endPhase',seat:1});choose(g,card(pay),'target:3')
  assert.equal(g.turn.extraTo,3);mountainPrepare(g,1);assert.ok(!skill(g,1,'激将'));checkCardOwnership(g)
  const lord=board(297,0,{2:4}),p=lord.players[0];assert.ok(!p.flags.若愚);p.hp=2
  mountainPrepare(lord,0);settle(lord);assert.ok(skill(lord,0,'激将'));assert.equal(p.maxHp,5);assert.equal(p.hp,3)
})
test('身份#298 仁释/武缘/怀子 · 受伤时收杀扣上限，交出红色火杀同时回血多摸',()=>{
  const g=board(298),attack=give(g,2,'杀')
  g.players[1].hp=4;g.players[2].hp=2
  play(g,attack,2);pick(g,'seat:1')
  assert.equal(g.players[1].hp,4);assert.ok(g.players[1].hand.includes(attack));assert.equal(fireHandLimit(g,1),5)
  const fire=give(g,1,'火杀','hand','红桃');start(g);choose(g,'skill:武缘',card(fire),'target:2')
  assert.equal(g.players[1].hp,5);assert.equal(g.players[2].hp,3)
  assert.ok(g.players[2].hand.includes(fire));assert.equal(g.players[2].hand.length,3)
  assert.ok(!has(g,'skill:武缘'));checkCardOwnership(g)
})
