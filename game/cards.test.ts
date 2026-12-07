import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardMeta, deck, standardHeroes as heroes } from './catalog';
import { attackRange, canSlash, cardOptions, distance } from './cards';
import { getDecision } from './engine';
import { remove } from './shared';
import { conserved, find, give, pick, play, run, table } from './card-test-support';

test('经典牌堆全部花色、点数、EX牌及其定义',()=>{
  assert.equal(new Set(heroes.map(v=>v.portrait)).size,25);
  assert.equal(deck.length,108);
  assert.deepEqual([1,2,3,4].map((_,i)=>deck.filter(c=>c.suit===['黑桃','红桃','梅花','方块'][i]).length),[27,27,27,27]);
  const extra:Record<string,string>={黑桃:'寒冰剑',红桃:'闪电',梅花:'仁王盾',方块:'无懈可击'};
  for(const [suit,name] of Object.entries(extra)) {
    const exRank=['黑桃','梅花'].includes(suit)?2:12;
    for(let rank=1;rank<=13;rank++)assert.equal(deck.filter(c=>c.rank===rank&&c.suit===suit).length,rank===exRank?3:2);
    assert.ok(deck.some(c=>c.suit===suit&&c.rank===exRank&&c.name===name));
  }
  for(const c of deck) assert.ok(cardMeta[c.name]?.description);
  for(const [name,n] of Object.entries({杀:30,闪:15,桃:8,无懈可击:4,决斗:3,顺手牵羊:5,过河拆桥:6}))
    assert.equal(deck.filter(c=>c.name===name).length,n);
});

test('攻击距离按存活座次及装备计算，作为转换费用的装备提前扣除',()=>{
  const g=table(), mount=give(g,0,'赤兔','equip'), w=give(g,0,'麒麟弓','equip');
  assert.equal(attackRange(g,0),5);
  assert.equal(distance(g,0,2),1);
  give(g,2,'绝影','equip');assert.equal(distance(g,0,2),2);
  assert.equal(distance(g,0,2,[mount]),3);
  assert.equal(canSlash(g,0,2,[mount,w]),false);
  g.players[1].alive=false;assert.equal(distance(g,0,2,[mount]),2);
  g.players[0].hero='马超';assert.equal(distance(g,0,2,[mount]),1);
});

test('吕布的杀需要两张闪，首张不会提前抵消',()=>{
  const g=table();g.players[0].hero='吕布';
  const slash=give(g,0,'杀'),dodge=give(g,1,'闪');
  play(g,slash);pick(g,'seat:1');assert.match(getDecision(g)!.prompt,/2张闪/);
  pick(g,'card:'+dodge);
  assert.equal(g.players[1].hp,3);assert.equal(g.discard.includes(slash),true);
  assert.deepEqual(g.lastPlay?.targets,[1]);conserved(g);
});

test('仁王盾抵消黑杀；青釭剑忽略仁王盾',()=>{
  for(const piercing of [false,true]){
    const g=table();give(g,1,'仁王盾','equip');
    if(piercing)give(g,0,'青釭剑','equip');
    const id=give(g,0,'杀','hand','黑桃');play(g,id);pick(g,'seat:1');
    assert.equal(g.players[1].hp,piercing?3:4);conserved(g);
  }
});

test('无懈可击可被反制，群体锦囊后续目标独立结算',()=>{
  const g=table(),a=give(g,0,'万箭齐发'), n1=give(g,1,'无懈可击'),n2=give(g,2,'无懈可击');
  play(g,a);assert.equal(g.decision?.seat,1);pick(g,'card:'+n1);pick(g,'card:'+n2);
  assert.deepEqual(g.players.map(p=>p.hp),[4,3,3,3,3]);
  conserved(g);
  const h=table(),a2=give(h,0,'南蛮入侵'),n=give(h,2,'无懈可击');
  play(h,a2);pick(h,'card:'+n);assert.deepEqual(h.players.map(p=>p.hp),[4,4,3,3,3]);conserved(h);
});

test('五谷丰登的五张牌可选且只被取走一次',()=>{
  const g=table(),id=give(g,0,'五谷丰登');play(g,id);
  for(let s=0;s<5;s++){
    const d=getDecision(g)!;assert.equal(d.seat,s);assert.equal(d.options.length,5-s);
    pick(g,d.options[0].id);
  }
  assert.deepEqual(g.players.map(p=>p.hand.length),[1,1,1,1,1]);
  assert.equal(g.table.length,0);conserved(g);
});

test('顺手牵羊暗选不暴露牌名，过河拆桥可以移除判定区',()=>{
  const g=table(),steal=give(g,0,'顺手牵羊'),hidden=give(g,1,'桃'),destroy=give(g,0,'过河拆桥');
  const delayed=give(g,2,'闪电','judge');play(g,steal);pick(g,'seat:1');
  assert.deepEqual(getDecision(g)!.options,[{id:'hand',label:'随机一张手牌'}]);pick(g,'hand');
  assert.ok(g.players[0].hand.includes(hidden));
  play(g,destroy);pick(g,'seat:2');pick(g,'visible:'+delayed);
  assert.ok(g.discard.includes(delayed));conserved(g);
});

test('借刀杀人的拒绝和使用分支保留正确武器与伤害来源',()=>{
  for(const attack of [false,true]){
    const g=table(),knife=give(g,0,'借刀杀人'),w=give(g,1,'青釭剑','equip');
    const slash=attack?give(g,1,'杀'):null;
    play(g,knife);pick(g,'seat:1');pick(g,'seat:2');
    if(slash!==null)pick(g,'card:'+slash);
    assert.equal(g.players[0].hand.includes(w),!attack);assert.equal(g.players[2].hp,attack?3:4);conserved(g);
  }
});

test('寒冰剑连续弃两张而防止伤害，贯石斧在闪后弃两张命中',()=>{
  const g=table();give(g,0,'寒冰剑','equip');
  const s=give(g,0,'杀');give(g,1,'桃');const horse=give(g,1,'大宛','equip');
  play(g,s);pick(g,'seat:1');pick(g,'ice');pick(g,'hand');pick(g,'visible:'+horse);
  assert.equal(g.players[1].hp,4);assert.equal(g.players[1].hand.length+g.players[1].equip.length,0);conserved(g);
  const h=table();give(h,0,'贯石斧','equip');const a=give(h,0,'杀'),x=give(h,0,'桃'),y=give(h,0,'桃'),d=give(h,1,'闪');
  play(h,a);pick(h,'seat:1');pick(h,'card:'+d);pick(h,'axe:'+x);pick(h,'axe:'+y);
  assert.equal(h.players[1].hp,3);assert.equal(h.players[0].equip.length,1);conserved(h);
});

test('方天画戟一次杀三个目标并只消耗一次用杀次数',()=>{
  const g=table();give(g,0,'方天画戟','equip');const s=give(g,0,'杀');
  play(g,s);for(const i of [1,2,3])pick(g,'seat:'+i);
  assert.deepEqual(g.players.map(p=>p.hp),[4,3,3,3,4]);assert.equal(g.turn.slashes,1);conserved(g);
});

test('国色用方块放置乐不思蜀；闪电判定未命中传递，命中造成三点无来源伤害',()=>{
  const g=table();g.players[0].hero='大乔';const diamond=give(g,0,'闪','hand','方块');
  const guose=cardOptions(g,0).find(o=>o.id==='guose:'+diamond)!;run(g,...guose.next);pick(g,'seat:1');
  assert.equal(g.players[1].flags.delayedAs[diamond],'乐不思蜀');
  const judge=find(g,'杀','黑桃');remove(g,judge);g.pile.push(judge);
  run(g,{k:'delayed',seat:1,card:diamond});assert.equal(g.turn.skipPlay,true);conserved(g);
  const lightning=give(g,1,'闪电','judge'),miss=find(g,'桃','红桃');remove(g,miss);g.pile.push(miss);
  run(g,{k:'delayed',seat:1,card:lightning});assert.ok(g.players[2].judge.includes(lightning));
  const hit=g.pile.find(id=>g.cards[id].suit==='黑桃' && g.cards[id].rank>=2 && g.cards[id].rank<=9)!;remove(g,hit);g.pile.push(hit);
  run(g,{k:'delayed',seat:2,card:lightning});assert.equal(g.players[2].hp,1);conserved(g);
});

test('方天画戟先问流离，再依行动次序结算，已有目标可被杀两次',()=>{
  const g=table();g.players[3].hero='大乔';give(g,0,'方天画戟','equip');
  const cost=give(g,3,'桃'), first=give(g,1,'闪'),s=give(g,0,'杀');play(g,s);
  for(const i of [3,2,1])pick(g,'seat:'+i);
  assert.equal(g.decision!.seat,3);
  pick(g,'liuli:'+cost);pick(g,'seat:2');assert.equal(g.decision!.seat,1);
  pick(g,'card:'+first);
  assert.deepEqual(g.players.map(p=>p.hp),[4,4,2,4,4]);conserved(g);
});

test('铁骑改判早于雌雄双股剑，红色判定令目标不能出闪',()=>{
  const g=table();g.players[0].hero='马超';g.players[1].gender='女';
  give(g,0,'雌雄双股剑','equip');const s=give(g,0,'杀'),d=give(g,1,'闪'),red=find(g,'桃','红桃');
  remove(g,red);g.pile.push(red);
  play(g,s);pick(g,'seat:1');assert.match(g.decision!.prompt,/铁骑/);pick(g,'invoke');
  assert.match(g.decision!.prompt,/雌雄双股剑/);pick(g,'invoke');pick(g,'draw');
  assert.ok(g.players[1].hand.includes(d));assert.equal(g.players[1].hp,3);conserved(g);
});

test('青龙偃月刀可在目标闪后追加杀，仍只耗一次回合配额',()=>{
  const g=table();give(g,0,'青龙偃月刀','equip');
  const s=give(g,0,'杀'), extra=give(g,0,'杀'),d=give(g,1,'闪');
  play(g,s);pick(g,'seat:1');pick(g,'card:'+d);pick(g,'card:'+extra);
  assert.equal(g.players[1].hp,3);assert.equal(g.turn.slashes,1);conserved(g);
});

test('麒麟弓的使用者选择坐骑；八卦红判定抵消杀',()=>{
  const g=table();give(g,0,'麒麟弓','equip');
  const horse=give(g,1,'赤兔','equip'),shield=give(g,1,'八卦阵','equip'),s=give(g,0,'杀');
  const red=find(g,'桃','红桃');remove(g,red);g.pile.push(red);
  play(g,s);pick(g,'seat:1');pick(g,'armor');
  assert.equal(g.players[1].hp,4);assert.ok(g.players[1].equip.includes(horse));
  g.turn.slashes=0;const s2=give(g,0,'杀');
  play(g,s2);pick(g,'seat:1');pick(g,'pass');pick(g,'horse:'+horse);
  assert.deepEqual(g.players[1].equip,[shield]);assert.equal(g.players[1].hp,3);conserved(g);
});

test('丈八两张黑牌得到黑杀、混色杀穿过仁王盾；诸葛连弩解除次数限制',()=>{
  for(const color of ['黑桃','红桃']) {
    const g=table();give(g,0,'丈八蛇矛','equip');give(g,1,'仁王盾','equip');
    const a=give(g,0,'杀','hand','黑桃'),b=give(g,0,'杀','hand',color);
    run(g,...cardOptions(g,0).find(o=>o.id==='spear')!.next);pick(g,'spear:'+a);pick(g,'spear:'+b);pick(g,'seat:1');
    assert.equal(g.players[1].hp,color==='黑桃'?4:3);conserved(g);
  }
  const g=table(),s=give(g,0,'杀'),x=give(g,0,'杀'),w=give(g,0,'诸葛连弩');
  play(g,s);pick(g,'seat:1');assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+x));
  play(g,w);play(g,x);pick(g,'seat:1');assert.equal(g.players[1].hp,2);conserved(g);
});

test('决斗交替响应，吕布要求先出两张杀；桃园结义与无中生有效果',()=>{
  const g=table();g.players[0].hero='吕布';const duel=give(g,0,'决斗'),s=give(g,1,'杀');
  play(g,duel);pick(g,'seat:1');assert.match(g.decision!.prompt,/2张杀/);pick(g,'card:'+s);
  assert.equal(g.players[1].hp,3);
  g.players[2].hp=2;const garden=give(g,0,'桃园结义');
  play(g,garden);assert.deepEqual(g.players.map(p=>p.hp),[4,4,3,4,4]);
  const draw=give(g,0,'无中生有');play(g,draw);assert.equal(g.players[0].hand.length,2);conserved(g);
});

test('武将与卡牌交互覆盖武圣、龙胆、奇袭、谦逊、空城与集智',()=>{
  for(const [hero,name,card,suit,prefix] of [
    ['关羽','杀','桃','红桃','wusheng'],['赵云','杀','闪','方块','longdan'],['甘宁','过河拆桥','杀','梅花','qixi']
  ]) {
    const g=table();g.players[0].hero=hero;give(g,1,'桃');const cost=give(g,0,card,'hand',suit);
    const choice=cardOptions(g,0).find(o=>o.id===prefix+':'+cost)!;run(g,...choice.next);pick(g,'seat:1');
    if(name==='过河拆桥')pick(g,'hand');
    assert.equal(g.lastPlay?.name,name);assert.equal(g.players[1].hp,name==='杀'?3:4);conserved(g);
  }
  const g=table();g.players[0].hero='黄月英';g.players[1].hero='陆逊';g.players[2].hero='诸葛亮';
  give(g,1,'桃');give(g,3,'桃');const target=give(g,0,'顺手牵羊'), duel=give(g,0,'决斗');
  play(g,duel);assert.ok(!g.decision!.options.some(o=>o.id==='seat:2'));pick(g,'cancel');
  play(g,target);assert.ok(!g.decision!.options.some(o=>o.id==='seat:1'));pick(g,'seat:3');
  assert.match(g.decision!.prompt,/集智/);pick(g,'invoke');pick(g,'hand');
  assert.equal(g.players[0].hand.length,3);conserved(g);
});

test('借刀杀人保留方天额外目标，也按武圣支付后的距离校验',()=>{
  const g=table();const dagger=give(g,0,'借刀杀人');give(g,1,'方天画戟','equip');
  const s=give(g,1,'杀');play(g,dagger);pick(g,'seat:1');pick(g,'seat:2');pick(g,'card:'+s);
  pick(g,'seat:3');pick(g,'confirm');
  assert.deepEqual(g.players.map(p=>p.hp),[4,4,3,3,4]);conserved(g);
  const h=table();h.players[1].hero='关羽';
  const dagger2=give(h,0,'借刀杀人'),bow=give(h,1,'麒麟弓','equip');
  play(h,dagger2);pick(h,'seat:1');pick(h,'seat:3');
  assert.ok(h.players[0].hand.includes(bow),'作为杀支付麒麟弓后不能再攻击距离二的角色');
  assert.equal(h.players[3].hp,4);conserved(h);
});
