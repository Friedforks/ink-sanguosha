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
import { view } from '../game/engine'
import { remove, skillChanges } from '../game/shared'
import { cardMeta } from '../game/catalog'

test('身份#209 芳魂/扶汉 · 杀伤获梅影，闪转杀再获梅影，替换武将并继承累计上限',()=>{
  const g=board(209),a=give(g,1,'杀')
  play(g,a,1);pick(g,'seat:2');assert.equal(g.players[1].flags.westPetals,1)
  reset(g);const b=give(g,1,'闪');start(g);choose(g,'fanghun:'+b,'seat:2')
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[1].flags.westFaded,1)
  assert.equal(g.players[1].flags.westPetals,1)
  reset(g);run(g,{k:'startTurn',seat:1});pick(g,'invoke')
  assert.equal(options(g).length,5);assert.equal(g.decision?.privateToActor,true)
  const h=reload(g),choice=options(h)[0];pick(h,choice.id)
  assert.equal(h.players[1].heroId,choice.id.slice(5));assert.equal(h.players[1].faction,'蜀')
  assert.equal(h.players[1].maxHp,2);assert.equal(h.players[1].flags.westPetals,0)
  checkCardOwnership(h)
})
test('身份#209 芳魂 · 雷杀可换闪，响应后摸牌并扣标记',()=>{
  const g=board(209),id=give(g,1,'雷杀')
  g.players[1].flags.westPetals=1
  run(g,{k:'slash',from:2,to:1,name:'杀'});pick(g,'fanghun:'+id)
  assert.equal(g.players[1].hp,4);assert.equal(g.players[1].hand.length,1)
  assert.equal(g.players[1].flags.westPetals,0);checkCardOwnership(g)
})
test('身份#210 绮胄/闪袭 · 装备花色变化同步技能，弃闪后只向发动者开放对方手牌',()=>{
  const g=board(210)
  for(const suit of ['红桃','黑桃','方块','梅花']){
    const id=g.pile.find(i=>g.cards[i].suit===suit&&['武器','防具','+1马','-1马'].includes(cardMeta[g.cards[i].name]?.type))!
    remove(g,id);g.players[1].equip.push(id)
  }
  for(const name of ['马术','英姿','短兵','奋威'])assert.ok(skill(g,1,name))
  const lost=g.players[1].equip.pop()!;g.pile.push(lost)
  assert.equal(skill(g,1,'奋威'),false);assert.ok(skillChanges(g,1).extraSkills?.includes('短兵'))
  const cost=give(g,1,'闪'),dodge=give(g,2,'闪'),keep=give(g,2,'桃')
  g.rng=1;start(g);choose(g,'skill:闪袭',card(cost),'target:2','hand')
  assert.equal(g.decision?.seat,1);assert.ok(g.decision?.privateToActor)
  assert.deepEqual(g.decision?.skillContext?.revealed,[keep]);pick(g,'ok')
  assert.ok(g.discard.includes(dodge));assert.ok(!has(g,'skill:闪袭'));checkCardOwnership(g)
})
test('身份#212 下书 · 交手牌后领取暗牌，不公开未亮出的牌面',()=>{
  const g=board(212),shown=give(g,2,'桃'),hidden=give(g,2,'闪'),gift=give(g,1,'酒')
  start(g);choose(g,'target:2',card(shown),'done')
  assert.deepEqual(g.decision?.skillContext?.revealed,[shown]);assert.equal(view(g,1).players[2].hand,undefined)
  pick(g,'hidden')
  assert.deepEqual(g.players[1].hand,[hidden,gift]);assert.deepEqual(g.players[2].hand,[shown]);checkCardOwnership(g)
})
test('身份#212 宽释 · 只防大伤害且消耗一次，下回合跳摸牌',()=>{
  const g=board(212)
  run(g,{k:'endPhase',seat:1});pick(g,'target:2')
  run(g,{k:'damage',from:3,to:2,n:1},{k:'damage',from:3,to:2,n:2},{k:'damage',from:3,to:2,n:1})
  assert.equal(g.players[2].hp,2);assert.ok(g.players[1].flags.westForgive)
  run(g,{k:'startTurn',seat:1});assert.equal(g.players[1].hand.length,0)
  assert.ok(g.turn.skipDraw);assert.ok(!g.players[1].flags.westForgive);checkCardOwnership(g)
})
test('身份#213 连计/谋逞 · 青釭剑永久变七宝刀，随机杀命中满血目标立即觉醒',()=>{
  const g=board(213),sword=find(g,'青釭剑')
  for(const id of g.pile.slice())if(id!==sword&&cardMeta[g.cards[id].name]?.type==='武器'){remove(g,id);g.discard.push(id)}
  g.rng=1;g.players[1].flags.westPlans=1
  start(g);choose(g,'skill:连计','target:2','target:3')
  assert.equal(g.cards[sword].name,'七宝刀');assert.deepEqual(g.players[2].equip,[sword])
  assert.equal(g.players[3].hp,2);assert.equal(g.players[1].flags.westPlans,3)
  assert.equal(g.players[1].hp,4);assert.ok(skill(g,1,'矜功'));assert.ok(!skill(g,1,'连计'))
  assert.equal(g.turn.slashes,0);checkCardOwnership(g)
})
test('身份#213 谋逞 · 矜功衍生锦囊可无懈，未造成伤害在结束阶段失去体力',()=>{
  const g=board(213),cost=give(g,1,'杀'),nullify=give(g,3,'无懈可击')
  g.players[1].flags.gainedSkills=['矜功'];g.turn.westSchemeNames=['笑里藏刀','决斗','顺手牵羊']
  start(g);choose(g,'skill:矜功',card(cost),'name:笑里藏刀','seat:2',card(nullify))
  assert.equal(g.players[2].hp,4);assert.ok(!has(g,'skill:矜功'));pick(g,'end')
  run(g,{k:'endPhase',seat:1});assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})
test('身份#216 谦雅/说盟 · 成为锦囊目标时移交手牌，出牌结束拼点胜后摸两张',()=>{
  const g=board(216),gift=give(g,1,'桃')
  play(g,give(g,2,'过河拆桥'),2);choose(g,'seat:1',card(gift),'target:4')
  assert.deepEqual(g.players[4].hand,[gift])
  reset(g);const a=contestCard(g,1,13),b=contestCard(g,2,1)
  start(g);choose(g,'end','target:2',card(a),card(b))
  assert.equal(g.players[1].hand.length,2);checkCardOwnership(g)
})
test('身份#217 矫诏/殚心 · 最近敌人声明，受伤两次后任意手牌改作普通锦囊',()=>{
  const g=board(217),cost=give(g,1,'闪')
  start(g);choose(g,'skill:矫诏',card(cost))
  assert.ok(!has(g,'target:3'));pick(g,'target:2')
  assert.ok(!has(g,'name:决斗'));choose(g,'name:杀','skill:诏令',card(cost),'name:杀','seat:2')
  assert.equal(g.players[2].hp,3)
  reset(g);run(g,{k:'damage',from:2,to:1,n:1},{k:'damage',from:2,to:1,n:1});choose(g,'up','up')
  assert.equal(g.players[1].flags.westGrade,3)
  const a=give(g,1,'酒'),b=give(g,1,'闪')
  start(g);choose(g,'skill:矫诏',card(a),'name:酒','skill:诏令',card(b))
  assert.ok(!has(g,'name:桃'));choose(g,'name:决斗','seat:2')
  assert.equal(g.players[2].hp,2);assert.deepEqual(g.players[1].hand,[a]);checkCardOwnership(g)
})
test('身份#218 督粮/腹鳞 · 查看顶牌后取得基本牌，原手牌仍计入上限',()=>{
  const g=board(218),taken=give(g,2,'闪'),trick=find(g,'决斗'),basic=find(g,'桃')
  for(let i=0;i<4;i++)give(g,1,'杀')
  top(g,trick,basic);start(g);choose(g,'skill:督粮','target:2','hand','now')
  assert.equal(g.decision?.seat,2);assert.equal(g.decision?.privateToActor,true)
  choose(g,'ok','end');assert.equal(g.pile.at(-1),trick);assert.deepEqual(g.players[2].hand,[basic])
  run(g,{k:'discardPhase',seat:1})
  assert.equal(fireHandLimit(g,1),4);assert.ok(!has(g,card(taken)));assert.equal(options(g).length,4)
  checkCardOwnership(g)
})
test('身份#220 止戈/宗祚 · 体力按势力数增加，要求攻击者交装备或杀',()=>{
  const g=board(220),max=2+new Set(g.players.map(p=>p.faction)).size
  assert.equal(g.players[1].maxHp,max);assert.equal(g.players[1].hp,max)
  const armor=give(g,2,'藤甲','equip')
  g.players[1].hp=1;give(g,1,'桃');give(g,1,'闪')
  start(g);choose(g,'skill:止戈','target:2','pass',card(armor))
  assert.ok(g.players[1].hand.includes(armor));assert.ok(!has(g,'skill:止戈'))
  reset(g);g.players[2].faction='魏'
  run(g,{k:'forestDeath',to:2,from:null,direct:true})
  assert.equal(g.players[1].maxHp,max-1);checkCardOwnership(g)
})
test('身份#221 极奢/链祸 · 上限最低一，空手横置两人后增加首段火伤并传导',()=>{
  const g=board(221)
  start(g);choose(g,'skill:极奢','skill:极奢')
  assert.equal(fireHandLimit(g,1),1);assert.ok(!has(g,'skill:极奢'));pick(g,'end')
  g.pile.push(...g.players[1].hand.splice(0))
  run(g,{k:'endPhase',seat:1});choose(g,'target:1','target:2','done')
  run(g,{k:'damage',nature:'fire',from:0,to:1,n:1})
  assert.equal(g.players[1].hp,1);assert.equal(g.players[2].hp,2)
  assert.ok(!g.players[1].flags.chained);checkCardOwnership(g)
})
test('身份#222 讥谀/瑰藻 · 黑桃弃置翻面且封花色，弃牌阶段弃异花色回复',()=>{
  const g=board(222),lock=give(g,1,'杀','hand','黑桃'),b=give(g,2,'杀','hand','黑桃')
  give(g,1,'桃')
  start(g);choose(g,'skill:讥谀','target:2',card(b))
  assert.ok(!has(g,card(lock)));assert.ok(has(g,'skill:讥谀'))
  assert.ok(g.players[1].flags.flipped);assert.equal(g.players[2].hp,3)
  reset(g);g.players[1].hp=2;const other=give(g,1,'杀','hand','梅花')
  give(g,1,'闪')
  run(g,{k:'discardPhase',seat:1});choose(g,card(lock),card(other),'heal')
  assert.equal(g.players[1].hp,3);checkCardOwnership(g)
})
test('身份#223 寝情/贿生 · 只对伤害来源亮牌，一次生效后不可再贿赂同一人',()=>{
  const g=board(223),a=give(g,1,'桃')
  run(g,{k:'damage',from:2,to:1,n:2});pick(g,card(a))
  assert.ok(g.decision?.privateToActor);assert.equal(g.decision?.seat,2)
  pick(g,card(a));assert.equal(g.players[1].hp,3);assert.deepEqual(g.players[2].hand,[a])
  give(g,1,'酒');run(g,{k:'damage',from:2,to:1,n:1})
  assert.equal(g.players[1].hp,2)
  run(g,{k:'endPhase',seat:1});choose(g,'target:4','done')
  assert.equal(g.players[4].hand.length,1);assert.equal(g.players[1].hand.length,2);checkCardOwnership(g)
})
test('身份#223 贿生 · 取消展示后正常承伤，藤甲修正只发生一次',()=>{
  const g=board(223);give(g,1,'藤甲','equip')
  run(g,{k:'damage',from:2,to:1,n:1,nature:'fire'});pick(g,'pass')
  assert.equal(g.players[1].hp,1);checkCardOwnership(g)
})
test('身份#224 滔乱 · 仿用同名牌本局一次，拒绝补牌会关闭技能到回合末',()=>{
  const g=board(224),a=give(g,1,'闪'),gift=give(g,2,'桃')
  start(g);choose(g,'skill:滔乱',card(a),'name:无中生有','target:2',card(gift))
  assert.equal(g.players[1].hand.length,3)
  choose(g,'skill:滔乱',card(gift));assert.ok(!has(g,'name:无中生有'))
  choose(g,'name:杀','seat:2','target:2','refuse')
  assert.equal(g.players[1].hp,2);assert.equal(g.players[2].hp,3);assert.ok(!has(g,'skill:滔乱'))
  reset(g);start(g);assert.ok(has(g,'skill:滔乱'));checkCardOwnership(g)
})

test('身份#225 忠鉴/才识 · 同点同色同时满足，才识增限后不可对他人用牌',()=>{
  const g=board(225),a=give(g,1,'杀','hand','黑桃')
  g.players[2].hp=1
  for(let i=0;i<2;i++){
    const id=g.pile.find(j=>g.cards[j].rank===g.cards[a].rank&&g.cards[j].suit==='梅花')
    if(id==null){const other=contestCard(g,2,g.cards[a].rank);g.cards[other].suit='梅花'}
    else {remove(g,id);g.players[2].hand.push(id)}
  }
  start(g);choose(g,'skill:忠鉴',card(a),'target:2','draw')
  assert.ok(g.turn.westTwice);assert.ok(has(g,'skill:忠鉴'));assert.equal(g.players[1].hand.length,2)
  reset(g);run(g,{k:'drawPhase',seat:1});pick(g,'limit');start(g)
  assert.ok(!has(g,card(a)));assert.equal(fireHandLimit(g,1),4);checkCardOwnership(g)
})
test('身份#226 福绵/怠宴 · 切换增益可追加两个目标，连续选择同一人失体力',()=>{
  const g=board(226),red=give(g,1,'火杀')
  g.players[1].flags.westBless='draw'
  run(g,{k:'turnPreparation',seat:1});pick(g,'target')
  assert.equal(g.turn.westBlessing,2)
  choose(g,card(red),'seat:2','target:3','target:4')
  assert.deepEqual(g.players.slice(2).map(p=>p.hp),[3,3,3])
  assert.equal(g.turn.westBlessing,undefined)
  reset(g);g.players[1].flags.westPriorFeast=3
  run(g,{k:'endPhase',seat:1});pick(g,'target:3')
  assert.equal(g.players[3].hp,2);assert.equal(g.cards[g.players[3].hand[0]].suit,'红桃');checkCardOwnership(g)
})
test('身份#227 问卦 · 非技能拥有者亦能发动，两人从另一端各摸一张',()=>{
  const g=board(227),id=give(g,2,'桃'),[a,b]=g.pile
  start(g,2);choose(g,'skill:问卦',card(id),'top')
  assert.equal(g.pile.at(-1),id);assert.deepEqual(g.players[1].hand,[a]);assert.deepEqual(g.players[2].hand,[b])
  assert.equal(has(g,'skill:问卦'),false);checkCardOwnership(g)
})
test('身份#227 伏诛 · 牌堆只剩两张杀时依次对男性使用，保留属性',()=>{
  const g=board(227),a=find(g,'杀'),b=find(g,'火杀'),c=find(g,'桃')
  top(g,a,b,c);g.discard.push(...g.pile.splice(0,g.pile.length-3))
  run(g,{k:'endPhase',seat:3});pick(g,'invoke')
  assert.equal(g.players[3].hp,2);assert.deepEqual(g.pile,[c])
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.nature==='fire'));checkCardOwnership(g)
})
test('身份#228 守玺 · 指定牌名后拒绝缴牌令杀无效，已用牌名不再出现',()=>{
  const g=board(228)
  play(g,give(g,2,'杀'),2);choose(g,'seat:1','name:桃','pass')
  assert.equal(g.players[1].hp,3);reset(g,2)
  play(g,give(g,2,'杀'),2);pick(g,'seat:1')
  assert.ok(!has(g,'name:桃'));pick(g,'pass')
  assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})
test('身份#228 惠民 · 展示等量手牌，指定起点后按座次发牌',()=>{
  const g=board(228)
  for(const i of [0,1,4])for(let j=0;j<g.players[i].hp;j++)contestCard(g,i,1+j)
  run(g,{k:'endPhase',seat:1});pick(g,'invoke')
  const [a,b]=g.players[1].hand
  choose(g,card(a),card(b),'target:3')
  assert.equal(g.decision?.seat,3);pick(g,card(b));assert.equal(g.decision?.seat,2);pick(g,card(a))
  assert.deepEqual(g.players[3].hand,[b]);assert.deepEqual(g.players[2].hand,[a]);checkCardOwnership(g)
})
test('身份#229 清弦 · 三方依次比较装备，受伤、摸牌、回复均可结算',()=>{
  const g=board(229)
  give(g,1,'藤甲','equip');give(g,3,'八卦阵','equip');give(g,4,'诸葛连弩','equip');give(g,4,'的卢','equip')
  g.players[2].hp=2;const ids=[give(g,1,'杀'),give(g,1,'闪'),give(g,1,'桃')]
  start(g);choose(g,'skill:清弦','target:2','target:3','target:4',...ids.map(card))
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hand.length,1)
  assert.equal(g.players[4].hp,3);assert.equal(g.players[1].hand.length,1);checkCardOwnership(g)
})
test('身份#229 绝响 · 凶手失装备和体力，接收者可弃场上梅花牌继承绝响',()=>{
  const g=board(229),gear=give(g,2,'藤甲','equip'),club=give(g,4,'诸葛连弩','equip','梅花')
  run(g,{k:'forestDeath',to:1,from:2,direct:true})
  assert.ok(g.discard.includes(gear));assert.equal(g.players[2].hp,3)
  choose(g,'target:3',card(club))
  assert.ok(skill(g,3,'残韵'));assert.ok(skill(g,3,'绝响'));assert.ok(g.discard.includes(club));checkCardOwnership(g)
})
test('身份#231 复难/诫训 · 获得他人响应牌，弃光手牌使复难升级',()=>{
  const g=board(231),attack=give(g,1,'杀'),dodge=give(g,2,'闪')
  play(g,attack,1);choose(g,'seat:2',card(dodge),'invoke')
  assert.ok(g.players[1].hand.includes(dodge))
  const cost=give(g,2,'桃')
  run(g,{k:'endPhase',seat:1});choose(g,'suit:红桃','target:2')
  assert.ok(g.discard.includes(cost));assert.ok(g.players[1].flags.westTrained);checkCardOwnership(g)
})
test('身份#231 复难 · 二级所得杀无人响应时摸牌',()=>{
  const g=board(231),attack=give(g,2,'杀')
  g.players[1].flags.westTrained=true
  play(g,give(g,1,'决斗'),1);choose(g,'seat:2',card(attack),'invoke')
  assert.ok(g.players[1].hand.includes(attack));if(g.decision)pick(g,'pass')
  reset(g);play(g,attack,1);pick(g,'seat:2')
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[2].hp,3);checkCardOwnership(g)
})
