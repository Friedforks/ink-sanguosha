import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash, distance } from '../game/cards'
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
import { remove } from '../game/shared'
import { storeCards } from '../game/expansions/frontier/west/core'
import { targets } from '../game/cards'
test('身份#233 集智/奇才 · 锦囊摸基本可弃换上限，防具不可弃但能被顺走',()=>{
  const g=board(233),draw=give(g,1,'无中生有'),basic=find(g,'杀')
  top(g,basic);play(g,draw,1);choose(g,'invoke',card(basic))
  assert.equal(fireHandLimit(g,1),4);assert.equal(g.players[1].hand.length,2)
  g.pile.push(...g.players[1].hand.splice(0));give(g,1,'藤甲','equip')
  assert.ok(!targets(g,2,'过河拆桥',[]).includes(1))
  assert.ok(targets(g,2,'顺手牵羊',[]).includes(1))
  give(g,3,'桃');assert.ok(targets(g,1,'顺手牵羊',[]).includes(3));checkCardOwnership(g)
})
test('身份#236 结姻/枭姬 · 移装备给男性触发枭姬，体力较少者回复',()=>{
  const g=board(236),armor=give(g,1,'藤甲','equip')
  g.players[1].hp=2
  start(g);choose(g,'skill:结姻','target:2','put:'+armor,'invoke')
  assert.equal(g.players[1].hand.length,2);assert.equal(g.players[1].hp,3)
  assert.deepEqual(g.players[2].equip,[armor]);assert.equal(g.players[2].hand.length,1)
  assert.ok(!has(g,'skill:结姻'));checkCardOwnership(g)
})
test('身份#240 观微 · 两张同花色用牌后弃牌，行动者获得额外出牌阶段',()=>{
  const g=board(240),fee=give(g,1,'闪')
  const a=give(g,2,'杀','hand','黑桃'),b=give(g,2,'杀','hand','黑桃')
  start(g,2);choose(g,card(a),'seat:3',card(b),'seat:3','end',card(fee))
  assert.equal(g.decision?.seat,2);assert.equal(g.players[2].hand.length,2)
  assert.ok(g.discard.includes(fee));pick(g,'end');assert.equal(g.decision,null);checkCardOwnership(g)
})
test('身份#240 公清 · 短武器限制多点伤害，长武器增伤',()=>{
  const g=board(240)
  run(g,{k:'damage',from:2,to:1,n:2});assert.equal(g.players[1].hp,2)
  g.players[1].hp=3;give(g,2,'方天画戟','equip')
  run(g,{k:'damage',from:2,to:1,n:1});assert.equal(g.players[1].hp,1);checkCardOwnership(g)
})
test('身份#241 翊赞/龙渊 · 至少一张基本牌，第三次使用后准备阶段升级',()=>{
  const g=board(241),a=give(g,1,'决斗'),b=give(g,1,'闪'),c=give(g,1,'藤甲')
  g.players[1].flags.westSupport=2
  start(g);choose(g,'skill:翊赞',card(a));assert.ok(!has(g,card(c)))
  choose(g,card(b),'name:火杀','seat:2');assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].flags.westSupport,3)
  reset(g);run(g,{k:'turnPreparation',seat:1});assert.ok(g.players[1].flags.westDragon)
  reset(g,2);const id=give(g,1,'桃')
  run(g,{k:'slash',from:2,to:1,name:'杀'});choose(g,'skill:翊赞',card(id))
  assert.equal(g.players[1].hp,4);assert.ok(g.discard.includes(id));checkCardOwnership(g)
})
test('身份#242 秉正/舍宴 · 令受赠者手牌数等于体力后补牌，五谷可减少目标',()=>{
  const g=board(242)
  g.players[2].hp=1
  start(g);choose(g,'end','target:2','draw')
  assert.equal(g.players[1].hand.length,1);pick(g,card(g.players[1].hand[0]))
  assert.equal(g.players[2].hand.length,2)
  reset(g,2);play(g,give(g,2,'五谷丰登'),2);pick(g,'remove:3')
  assert.ok(!g.lastPlay?.targets.includes(3));assert.equal(g.lastPlay?.targets.length,4);checkCardOwnership(g)
})
test('身份#243 威虏 · 下回合出牌阶段失至一点，回合末按原损失数值恢复',()=>{
  const g=board(243);g.active=2
  run(g,{k:'damage',from:2,to:1,n:1},{k:'startTurn',seat:1})
  assert.equal(g.players[2].hp,1);pick(g,'end')
  assert.equal(g.players[2].hp,4);checkCardOwnership(g)
})
test('身份#243 赠刀 · 每次造成伤害只消耗一张',()=>{
  const g=board(243),a=give(g,1,'藤甲','equip'),b=give(g,1,'青釭剑','equip')
  run(g,{k:'endPhase',seat:1});choose(g,card(a),card(b),'target:2')
  assert.deepEqual(pile(g,2,'赠刀'),[a,b])
  run(g,{k:'damage',from:2,to:3,n:1})
  assert.equal(g.players[3].hp,2);assert.deepEqual(pile(g,2,'赠刀'),[b]);checkCardOwnership(g)
})
test('身份#244 过论/送丧 · 交换点数较小摸牌，未伤时送丧增加上限并触发展骥',()=>{
  const g=board(244),small=contestCard(g,1,1),large=contestCard(g,2,13)
  start(g);choose(g,'skill:过论','target:2','hand',card(small))
  assert.equal(g.players[1].hand.length,2);assert.ok(g.players[1].hand.includes(large));assert.deepEqual(g.players[2].hand,[small])
  reset(g);run(g,{k:'forestDeath',to:3,from:null,direct:true});pick(g,'invoke')
  assert.equal(g.players[1].maxHp,4);assert.ok(skill(g,1,'展骥'))
  run(g,{k:'draw',seat:1,n:2});assert.equal(g.players[1].hand.length,5);checkCardOwnership(g)
})
test('身份#245 击虚 · 有杀时追加猜错的远处目标，未猜错则结束阶段',()=>{
  const g=board(245),attack=give(g,1,'杀')
  start(g);choose(g,'skill:击虚','target:3','done','no',card(attack),'seat:2')
  assert.equal(g.players[3].hp,3);assert.equal(g.players[2].hp,3);assert.equal(g.players[1].hand.length,1)
  const h=board(245);start(h);choose(h,'skill:击虚','target:3','done','no')
  assert.equal(h.decision,null);checkCardOwnership(g);checkCardOwnership(h)
})
test('身份#246 清忠/卫境 · 额外两张须在阶段末与最少者交换，每轮一次无牌使用闪',()=>{
  const g=board(246)
  start(g);pick(g,'invoke');assert.equal(g.players[1].hand.length,2)
  const hand=[...g.players[1].hand]
  choose(g,'end','target:2');assert.deepEqual(g.players[2].hand,hand)
  reset(g,3);run(g,{k:'slash',from:3,to:1,name:'杀'});pick(g,'skill:卫境')
  run(g,{k:'slash',from:3,to:1,name:'杀'});assert.equal(g.players[1].hp,2)
  g.round++;run(g,{k:'slash',from:3,to:1,name:'杀'});assert.ok(has(g,'skill:卫境'));checkCardOwnership(g)
})
test('身份#248 集军/方统 · 自己装备武器后判定收方，三十六点造成三点雷伤',()=>{
  const g=board(248),weapon=give(g,1,'青釭剑'),a=contestCard(g,1,13),b=contestCard(g,1,12),c=contestCard(g,1,11)
  top(g,a);play(g,weapon,1);choose(g,'invoke',card(a))
  assert.deepEqual(pile(g,1,'方'),[a]);storeCards(g,1,'方',[b])
  run(g,{k:'endPhase',seat:1});choose(g,card(c),card(a),card(b),'target:2')
  assert.equal(g.players[2].hp,1);assert.ok(g.events?.some(e=>e.type==='damage'&&e.nature==='thunder'&&e.amount===3))
  assert.equal(pile(g,1,'方').length,0);checkCardOwnership(g)
})
test('身份#256 问计/屯江 · 获得同名牌不可响应，若指定别人则不得屯江',()=>{
  const g=board(256),attack=give(g,3,'杀')
  give(g,2,'闪');start(g);choose(g,'target:3',card(attack),card(attack),'seat:2')
  assert.equal(g.players[2].hp,3);pick(g,'end')
  run(g,{k:'endPhase',seat:1});assert.equal(g.decision,null)
  reset(g);start(g);choose(g,'pass','end');run(g,{k:'endPhase',seat:1});pick(g,'invoke')
  assert.equal(g.players[1].hand.length,new Set(g.players.map(p=>p.faction)).size);checkCardOwnership(g)
})
test('身份#257 机捷/急援 · 底牌仅本人可看，交给其他人可令其补牌',()=>{
  const g=board(257),id=g.pile[0]
  start(g);pick(g,'skill:机捷');assert.equal(g.decision?.privateToActor,true)
  assert.deepEqual(g.decision?.skillContext?.revealed,[id])
  choose(g,'target:2','invoke');assert.equal(g.players[2].hand.length,2);assert.ok(g.players[2].hand.includes(id))
  assert.ok(!has(g,'skill:机捷'));checkCardOwnership(g)
})
test('身份#260 贪狈/伺盗 · 对特定目标可越距再出杀并连续指定后顺手牵羊',()=>{
  const g=board(260),a=give(g,1,'杀'),b=give(g,1,'杀'),cost=give(g,1,'闪'),gift=give(g,3,'桃')
  start(g);choose(g,'skill:贪狈','target:3','allow',card(a),'seat:3',card(b))
  assert.ok(!has(g,'seat:2'));choose(g,'seat:3','target:3',card(cost),'hand')
  assert.equal(g.players[3].hp,2);assert.ok(g.players[1].hand.includes(gift));checkCardOwnership(g)
})
test('身份#261 凶镬/杀绝 · 发放暴戾提升伤害，重伤进入濒死回收杀与标记',()=>{
  const g=board(261),attack=give(g,1,'杀')
  assert.equal(g.players[1].flags.westCruel,3)
  g.players[2].hp=1;give(g,2,'桃')
  start(g);choose(g,'skill:凶镬','target:2',card(attack),'seat:2')
  assert.equal(g.players[2].hp,-1);assert.equal(g.players[1].flags.westCruel,3)
  assert.ok(g.players[1].hand.includes(attack));checkCardOwnership(g)
})

test('身份#261 凶镬 · 处罚随机结果可重放，火伤不会因已清除的标记额外增加',()=>{
  const g=board(261)
  start(g);choose(g,'skill:凶镬','target:3','end')
  reset(g,3);g.rng=1;const h=reload(g)
  for(const game of [g,h]){
    start(game,3);assert.equal(game.players[3].hp,3);assert.equal(game.turn.westCruelBan,1)
    assert.equal(game.players[3].flags.westCauldron,undefined)
    assert.equal(canSlash(game,3,1,[],true),false);checkCardOwnership(game)
  }
  assert.deepEqual(g.turn,h.turn);assert.equal(g.rng,h.rng)
})
test('身份#265 怠攻 · 来源只能交出缺少的花色，一回合不重复',()=>{
  const g=board(265),a=give(g,2,'杀','hand','梅花'),b=give(g,2,'杀','hand','黑桃')
  give(g,1,'杀','hand','梅花')
  run(g,{k:'damage',from:2,to:1,n:1});pick(g,'invoke')
  assert.ok(!has(g,card(a)));assert.ok(has(g,card(b)))
  pick(g,'pass');assert.equal(g.players[1].hp,3)
  run(g,{k:'damage',from:2,to:1,n:1});assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})
test('身份#265 昭心 · 立望补牌，范围内角色摸牌阶段末取得并可被伤害',()=>{
  const g=board(265),a=give(g,1,'桃'),b=give(g,1,'闪')
  start(g);choose(g,'skill:昭心',card(a),card(b),'end')
  assert.deepEqual(pile(g,1,'望'),[a,b]);assert.equal(g.players[1].hand.length,2)
  reset(g,2);run(g,{k:'drawPhase',seat:2},{k:'playPhase',seat:2})
  choose(g,card(a),'invoke')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[2].hand.length,3)
  assert.deepEqual(pile(g,1,'望'),[b]);checkCardOwnership(g)
})
test('身份#266 谦冲/尚俭 · 空装备选基本牌无距无次数，失两张在回合末补齐',()=>{
  const g=board(266),a=give(g,1,'杀'),b=give(g,1,'杀')
  start(g);choose(g,'type:基本',card(a),'seat:3',card(b),'seat:3','end')
  assert.equal(g.players[3].hp,2)
  run(g,{k:'endPhase',seat:1})
  assert.equal(g.players[1].hand.length,2)
  const armor=give(g,1,'藤甲','equip')
  assert.ok(skill(g,1,'帷幕'));assert.ok(!skill(g,1,'明哲'))
  remove(g,armor);g.pile.push(armor);give(g,1,'赤兔','equip')
  assert.ok(skill(g,1,'明哲'));assert.ok(!skill(g,1,'帷幕'));checkCardOwnership(g)
})
test('身份#267 马术/鞬出 · 远座可杀，弃装备禁止闪，弃普通牌让对方拿杀',()=>{
  const g=board(267),gear=give(g,3,'的卢','equip'),dodge=give(g,3,'闪')
  remove(g,gear);g.players[3].hand.push(gear);g.rng=10000
  assert.equal(distance(g,1,3),1)
  play(g,give(g,1,'杀'),1);choose(g,'seat:3','invoke','hand')
  assert.equal(g.players[3].hp,3);assert.deepEqual(g.players[3].hand,[dodge])
  const h=board(267),attack=give(h,1,'杀')
  give(h,3,'桃')
  play(h,attack,1);choose(h,'seat:3','invoke','hand')
  assert.ok(h.players[3].hand.includes(attack));assert.equal(h.players[3].hp,3)
  checkCardOwnership(g);checkCardOwnership(h)
})
test('身份#268 连环/涅槃 · 梅花牌可连三人，出牌阶段主动复原并限一次',()=>{
  const g=board(268),a=give(g,1,'杀','hand','梅花')
  g.players[1].hp=1;g.players[1].flags.flipped=true
  start(g);choose(g,'lianhuan:'+a,'seat:1','seat:2','seat:3')
  assert.ok([1,2,3].every(i=>g.players[i].flags.chained))
  pick(g,'skill:涅槃')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[1].hand.length,3)
  assert.ok(!g.players[1].flags.chained&&!g.players[1].flags.flipped)
  assert.ok(!has(g,'skill:涅槃'));checkCardOwnership(g)
})
test('身份#269 双雄 · 选择红牌后黑色手牌作决斗，因决斗受伤可获得对方的杀',()=>{
  const g=board(269),red=find(g,'桃'),other=find(g,'酒'),dark=give(g,1,'藤甲'),slash=give(g,2,'杀')
  top(g,red,other);run(g,{k:'drawPhase',seat:1});choose(g,'invoke',card(red))
  assert.ok(g.discard.includes(other))
  start(g);assert.ok(!has(g,'shuangxiong:'+red));choose(g,'shuangxiong:'+dark,'seat:2',card(slash),'invoke')
  assert.equal(g.players[1].hp,3);assert.ok(g.players[1].hand.includes(slash));checkCardOwnership(g)
})
test('身份#270 乱击 · 两种花色皆禁重复，响应者补牌，全员闪避按目标数回补',()=>{
  const g=board(270),a=give(g,1,'杀','hand','黑桃'),b=give(g,1,'杀','hand','梅花')
  give(g,1,'杀','hand','黑桃');give(g,1,'杀','hand','梅花')
  const answers=[2,3,4,0].map(i=>give(g,i,'闪'))
  start(g);choose(g,'skill:乱击',card(a),card(b),...answers.map(card))
  assert.ok([0,2,3,4].every(i=>g.players[i].hand.length===1))
  assert.equal(g.players[1].hand.length,6)
  assert.deepEqual(g.turn.westArrowSuits,['黑桃','梅花'])
  if(has(g,'skill:乱击')){
    pick(g,'skill:乱击')
    assert.ok(options(g).filter(o=>o.id.startsWith('card:')).every(o=>!g.turn.westArrowSuits.includes(g.cards[Number(o.id.slice(5))].suit)))
  }
  checkCardOwnership(g)
})
test('身份#270 血裔 · 仅主公获得其他群将对应上限',()=>{
  const g=board(270,0,{1:261,2:245})
  assert.equal(fireHandLimit(g,0),g.players[0].hp+4)
  const h=board(270,1,{2:261});assert.equal(fireHandLimit(h,1),h.players[1].hp)
})
