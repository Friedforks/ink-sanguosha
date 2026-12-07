import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cardMeta,deck} from './catalog';
import {attackRange,canSlash,cardOptions,distance} from './cards';
import {getDecision,view} from './engine';
import {draw,remove} from './shared';
import {conserved,give,pick,play,run,table} from './card-test-support';
import type {Game} from './types';

// Independent transcription of the print-edition distribution. Columns are ♠ ♥ ♣ ♦.
const printMatrix=`杀 78899TT TTJ 2345678899TTJJ 6789TK
闪 - 22K - 223456789TJJ
桃 - 346789Q - Q
决斗 A - A A
过河拆桥 34Q Q 34 -
顺手牵羊 34J - - 34
无中生有 - 789J - -
借刀杀人 - - QK -
南蛮入侵 7K - 7 -
万箭齐发 - A - -
桃园结义 - A - -
五谷丰登 - 34 - -
无懈可击 J - QK Q
乐不思蜀 6 6 6 -
闪电 A Q - -
诸葛连弩 - - A A
雌雄双股剑 2 - - -
青釭剑 6 - - -
青龙偃月刀 5 - - -
丈八蛇矛 Q - - -
贯石斧 - - - 5
方天画戟 - - - Q
麒麟弓 - 5 - -
寒冰剑 2 - - -
八卦阵 2 - 2 -
仁王盾 - - 2 -
的卢 - - 5 -
绝影 5 - - -
爪黄飞电 - K - -
赤兔 - 5 - -
大宛 K - - -
紫骍 - - - K`;
const namesWithBehavior=new Set<string>();
const hp=(g:Game)=>g.players.map(p=>p.hp);
const available=(g:Game,seat:number,id:number)=>cardOptions(g,seat).some(o=>o.id==='card:'+id);
function effect(name:string,subject:string,check:(g:Game,id:number)=>void,size=5) {
  if(namesWithBehavior.has(name))throw new Error('duplicate coverage '+name);
  namesWithBehavior.add(name);
  test(name+' · '+subject,()=>{
    const g=table(size),id=give(g,0,name);
    check(g,id);conserved(g);
  });
}
function top(g:Game,suit:string,rank:number) {
  const id=g.pile.find(c=>g.cards[c].suit===suit&&g.cards[c].rank===rank)!;
  assert.ok(id!==undefined);remove(g,id);g.pile.push(id);return id;
}
function equip(g:Game,id:number,range?:number) {
  play(g,id);assert.ok(g.players[0].equip.includes(id));assert.ok(!g.discard.includes(id));
  if(range!==undefined)assert.equal(attackRange(g,0),range);
}

effect('杀','范围、伤害及本阶段用牌次数',(g,id)=>{
  const second=give(g,0,'杀');play(g,id);
  assert.deepEqual(getDecision(g)!.options.map(o=>o.id),['seat:1','seat:4','cancel']);
  pick(g,'seat:1');assert.deepEqual(hp(g),[4,3,4,4,4]);assert.equal(available(g,0,second),false);
});
effect('闪','只在响应窗口打出并抵消伤害',(g,id)=>{
  assert.equal(available(g,0,id),false);g.active=1;
  const strike=give(g,1,'杀');play(g,strike,1);pick(g,'seat:0');pick(g,'card:'+id);
  assert.equal(g.players[0].hp,4);assert.ok(g.discard.includes(id));
});
effect('桃','正常使用只治疗受伤的自己，濒死时可以救其他人',(g,id)=>{
  assert.equal(available(g,0,id),false);g.players[0].hp=3;play(g,id);assert.equal(g.players[0].hp,4);
  const rescue=give(g,0,'桃');g.players[1].hp=1;run(g,{k:'damage',from:2,to:1,n:1});
  pick(g,'card:'+rescue);assert.equal(g.players[1].hp,1);assert.equal(g.players[1].alive,true);
});
effect('决斗','先由目标出杀，使用者也可能受到伤害',(g,id)=>{
  const answer=give(g,2,'杀');play(g,id);pick(g,'seat:2');assert.equal(getDecision(g)!.seat,2);
  pick(g,'card:'+answer);assert.deepEqual(hp(g),[3,4,4,4,4]);assert.ok(g.discard.includes(answer));
});
effect('过河拆桥','无距离限制，可拆掉国色转换的延时牌',(g,id)=>{
  const delayed=give(g,2,'闪','judge');g.players[2].flags.delayedAs={[delayed]:'乐不思蜀'};
  play(g,id);pick(g,'seat:2');
  assert.match(getDecision(g)!.options[0].label,/乐不思蜀.*闪/);
  pick(g,'visible:'+delayed);assert.ok(g.discard.includes(delayed));assert.equal(g.players[2].flags.delayedAs[delayed],undefined);
});
effect('顺手牵羊','只能选择距离一的目标，获得暗牌时保密',(g,id)=>{
  const hidden=give(g,1,'麒麟弓');give(g,2,'桃');play(g,id);
  assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:2'));pick(g,'seat:1');
  assert.deepEqual(getDecision(g)!.options,[{id:'hand',label:'随机一张手牌'}]);
  pick(g,'hand');assert.ok(g.players[0].hand.includes(hidden));assert.doesNotMatch(g.log.join(' '),/麒麟弓/);
});
effect('无中生有','自己摸两张，其他座位看不到牌面',(g,id)=>{
  const expected=[g.pile.at(-1),g.pile.at(-2)];play(g,id);
  assert.deepEqual(g.players[0].hand,expected);assert.deepEqual(g.players.slice(1).map(p=>p.hand.length),[0,0,0,0]);
});
effect('借刀杀人','持刀者可按要求杀锦囊使用者，保留武器',(g,id)=>{
  const w=give(g,1,'青釭剑','equip'),s=give(g,1,'杀');
  play(g,id);pick(g,'seat:1');pick(g,'seat:0');pick(g,'card:'+s);
  assert.deepEqual(hp(g),[3,4,4,4,4]);assert.ok(g.players[1].equip.includes(w));
});
for(const [name,answer] of [['南蛮入侵','杀'],['万箭齐发','闪']]) {
  effect(name,'逐个响应，已响应角色和施放者免受此次伤害',(g,id)=>{
    const a=give(g,1,answer),b=give(g,4,answer);
    play(g,id);assert.equal(getDecision(g)!.seat,1);pick(g,'card:'+a);
    assert.equal(getDecision(g)!.seat,4);pick(g,'card:'+b);
    assert.deepEqual(hp(g),[4,4,3,3,4]);
  });
}
effect('桃园结义','包括使用者在内的受伤角色各回一点',(g,id)=>{
  [1,4,2,4,3].forEach((v,i)=>g.players[i].hp=v);play(g,id);
  assert.deepEqual(hp(g),[2,4,3,4,4]);
});
effect('五谷丰登','被无懈的座位跳过选牌，多余展示牌归弃牌堆',(g,id)=>{
  const counter=give(g,0,'无懈可击');
  play(g,id);pick(g,'card:'+counter);
  for(const i of [1,2,3,4]){
    const d=getDecision(g)!;assert.equal(d.seat,i);assert.equal(d.options.length,6-i);pick(g,d.options[0].id);
  }
  assert.deepEqual(g.players.map(p=>p.hand.length),[0,1,1,1,1]);assert.equal(g.discard.length,3);
});
effect('无懈可击','只能响应锦囊；抵消后原目标不执行效果',(g,id)=>{
  assert.equal(available(g,0,id),false);g.active=1;const trick=give(g,1,'无中生有');
  play(g,trick,1);pick(g,'card:'+id);assert.equal(g.players[1].hand.length,0);
  assert.ok(g.discard.includes(trick)&&g.discard.includes(id));
});
effect('乐不思蜀','同名不能重复放置，红桃判定保留出牌阶段',(g,id)=>{
  const again=give(g,0,'乐不思蜀');play(g,id);pick(g,'seat:1');play(g,again);
  assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:1'));pick(g,'cancel');
  top(g,'红桃',4);run(g,{k:'delayed',seat:1,card:id});assert.ok(!g.turn.skipPlay);
  assert.ok(g.discard.includes(id)&&g.players[0].hand.includes(again));
});
effect('闪电','黑桃2和9命中，A与10及异花色均传递',(g,id)=>{
  for(const [suit,rank,hit] of [['黑桃',1,false],['黑桃',2,true],['黑桃',9,true],['黑桃',10,false],['红桃',2,false]] as const){
    const copy=structuredClone(g);play(copy,id);top(copy,suit,rank);run(copy,{k:'delayed',seat:0,card:id});
    assert.equal(copy.players[0].hp,hit?1:4);assert.equal(copy.players[1].judge.includes(id),!hit);conserved(copy);
  }
});
effect('诸葛连弩','卸下后恢复本阶段出杀次数限制',(g,id)=>{
  equip(g,id,1);const a=give(g,0,'杀'),b=give(g,0,'杀'),c=give(g,0,'杀');
  for(const strike of [a,b]){play(g,strike);pick(g,'seat:1');}
  const newWeapon=give(g,0,'寒冰剑');equip(g,newWeapon,2);
  assert.ok(g.discard.includes(id));assert.equal(available(g,0,c),false);
});
effect('雌雄双股剑','异性目标可弃手牌使使用者不能摸牌',(g,id)=>{
  equip(g,id,2);g.players[1].gender='女';const d=give(g,1,'闪'),s=give(g,0,'杀');
  play(g,s);pick(g,'seat:1');pick(g,'invoke');pick(g,'discard:'+d);
  assert.equal(g.players[0].hand.length,0);assert.equal(g.players[1].hp,3);assert.ok(g.discard.includes(d));
});
effect('青釭剑','忽略八卦阵，防具仍留在玩家装备区',(g,id)=>{
  equip(g,id,2);const armor=give(g,1,'八卦阵','equip'),s=give(g,0,'杀'),judgment=top(g,'红桃',2);
  play(g,s);pick(g,'seat:1');assert.equal(g.players[1].hp,3);assert.ok(g.players[1].equip.includes(armor));
  assert.equal(g.pile.at(-1),judgment);
});
effect('青龙偃月刀','流离至范围外的角色闪避后仍可追杀',(g,id)=>{
  equip(g,id,3);g.players[3].hero='大乔';
  const cost=give(g,3,'桃'),dodge=give(g,4,'闪'),s=give(g,0,'杀'),extra=give(g,0,'杀');
  assert.equal(distance(g,0,4),4);
  play(g,s);pick(g,'seat:3');pick(g,'liuli:'+cost);pick(g,'seat:4');
  pick(g,'card:'+dodge);pick(g,'card:'+extra);assert.equal(g.players[4].hp,3);
  assert.equal(g.players[3].hp,4);assert.equal(g.turn.slashes,1);
},8);
effect('丈八蛇矛','可在决斗中打出两张手牌组成的杀',(g,id)=>{
  equip(g,id,3);g.active=1;const a=give(g,0,'桃'),b=give(g,0,'闪'),duel=give(g,1,'决斗');
  play(g,duel,1);pick(g,'seat:0');pick(g,'spear');pick(g,'card:'+a);pick(g,'card:'+b);
  assert.deepEqual(hp(g),[4,3,4,4,4]);assert.ok(g.discard.includes(a)&&g.discard.includes(b));
});
effect('贯石斧','费用不能包括斧本身，只有一张可弃牌就不能强制命中',(g,id)=>{
  equip(g,id,3);const s=give(g,0,'杀'),sole=give(g,0,'桃'),d=give(g,1,'闪');
  play(g,s);pick(g,'seat:1');pick(g,'card:'+d);
  assert.equal(g.players[1].hp,4);assert.ok(g.players[0].hand.includes(sole));assert.equal(g.decision,null);
});
effect('方天画戟','杀并非最后一张手牌时不能添加额外目标',(g,id)=>{
  equip(g,id,4);const s=give(g,0,'杀');give(g,0,'桃');play(g,s);pick(g,'seat:2');
  assert.equal(g.decision,null);assert.deepEqual(hp(g),[4,4,3,4,4]);assert.deepEqual(g.lastPlay!.targets,[2]);
});
effect('麒麟弓','可在两匹坐骑中选择一匹弃置',(g,id)=>{
  equip(g,id,5);const off=give(g,2,'紫骍','equip'),def=give(g,2,'爪黄飞电','equip'),s=give(g,0,'杀');
  play(g,s);pick(g,'seat:2');pick(g,'horse:'+def);
  assert.deepEqual(g.players[2].equip,[off]);assert.ok(g.discard.includes(def));assert.equal(g.players[2].hp,3);
});
effect('寒冰剑','可以放弃武器效果，照常造成伤害',(g,id)=>{
  equip(g,id,2);const held=give(g,1,'桃'),s=give(g,0,'杀');play(g,s);pick(g,'seat:1');pick(g,'hit');
  assert.ok(g.players[1].hand.includes(held));assert.equal(g.players[1].hp,3);
});
effect('八卦阵','一次闪的判定失败后仍能用手牌，不能重复进行同次判定',(g,id)=>{
  equip(g,id);g.active=1;const d=give(g,0,'闪'),s=give(g,1,'杀');top(g,'梅花',3);
  play(g,s,1);pick(g,'seat:0');pick(g,'armor');
  assert.ok(!getDecision(g)!.options.some(o=>o.id==='armor'));pick(g,'card:'+d);assert.equal(g.players[0].hp,4);
});
effect('仁王盾','黑杀直接无效，红杀照常造成伤害',(g,id)=>{
  equip(g,id);g.active=1;
  for(const [color,expected] of [['黑桃',4],['红桃',3]] as const){
    g.turn.slashes=0;const s=give(g,1,'杀','hand',color);play(g,s,1);pick(g,'seat:0');assert.equal(g.players[0].hp,expected);
  }
});
for(const [name,defensive] of [
  ['的卢',true],['绝影',true],['爪黄飞电',true],['赤兔',false],['大宛',false],['紫骍',false]
] as const) {
  effect(name,defensive?'令他人到你的距离增加一，替换同栏坐骑':'令你到他人的距离减少一，替换同栏坐骑',(g,id)=>{
    const old=give(g,0,defensive?(name==='的卢'?'绝影':'的卢'):(name==='赤兔'?'大宛':'赤兔'),'equip');
    equip(g,id);assert.deepEqual(g.players[0].equip,[id]);assert.ok(g.discard.includes(old));
    assert.equal(distance(g,0,2),defensive?2:1);assert.equal(distance(g,2,0),defensive?3:2);
    assert.equal(canSlash(g,1,0),!defensive);assert.equal(canSlash(g,0,2),!defensive);
  });
}

test('逐项核对32种牌的全部108张花色点数，且每个牌名均注册了实际效果测试',()=>{
  const expected:string[]=[];
  for(const row of printMatrix.split('\n')){
    const [name,...suits]=row.split(' ');
    suits.forEach((ranks,i)=>{
      if(ranks==='-')return;
      for(const char of ranks)expected.push([name,['黑桃','红桃','梅花','方块'][i],' A23456789TJQK'.indexOf(char)].join('/'));
    });
  }
  assert.equal(expected.length,108);
  assert.deepEqual(deck.map(c=>[c.name,c.suit,c.rank].join('/')).sort(),expected.sort());
  assert.equal(namesWithBehavior.size,32);assert.deepEqual([...namesWithBehavior].sort(),Object.keys(cardMeta).sort());
});

test('青龙追击忽略距离，但诸葛亮打出最后一张闪后不再是合法目标',()=>{
  const g=table();g.players[0].hero='刘备';g.players[2].faction='蜀';g.players[1].hero='诸葛亮';
  give(g,0,'青龙偃月刀','equip');const s=give(g,0,'杀'),d=give(g,1,'闪'),ally=give(g,2,'杀');
  play(g,s);pick(g,'seat:1');pick(g,'card:'+d);
  assert.equal(g.decision,null,'不能对空城角色发动青龙或转而请求激将');
  assert.ok(g.players[2].hand.includes(ally));assert.equal(g.players[1].hp,4);conserved(g);
});

test('借刀公开指定目标后，最后一张无懈引发空城则持刀者交出武器',()=>{
  const g=table();g.players[2].hero='诸葛亮';
  const dagger=give(g,0,'借刀杀人'),undo=give(g,0,'无懈可击'),counter=give(g,2,'无懈可击');
  const w=give(g,1,'寒冰剑','equip'),s=give(g,1,'杀');
  play(g,dagger);pick(g,'seat:1');pick(g,'seat:2');pick(g,'pass');pick(g,'card:'+counter);pick(g,'card:'+undo);
  assert.equal(g.players[2].hp,4);assert.ok(g.players[0].hand.includes(w));assert.ok(g.players[1].hand.includes(s));
  assert.ok(g.events?.some(e=>e.type==='skill'&&e.label==='空城'&&e.from===2));conserved(g);
});

test('无懈在判定时抵消乐不思蜀或移动闪电，均不消耗牌堆顶',()=>{
  for(const n of ['乐不思蜀','闪电']){
    const g=table();const delayed=give(g,0,n),counter=give(g,2,'无懈可击');
    play(g,delayed);const seat=n==='闪电'?0:1;if(seat)pick(g,'seat:1');
    assert.equal(g.decision,null);assert.ok(g.players[seat].judge.includes(delayed));
    const before=[...g.pile];run(g,{k:'delayed',card:delayed,seat});pick(g,'card:'+counter);
    assert.deepEqual(g.pile,before);assert.ok(!g.turn.skipPlay);assert.equal(g.players[seat].hp,4);
    if(n==='闪电')assert.ok(g.players[1].judge.includes(delayed));
    else assert.ok(g.discard.includes(delayed));conserved(g);
  }
});

test('闪电跳过已有闪电的座位，被阻断一圈则留在原判定区',()=>{
  for(const twoAlive of [false,true]){
    const g=table();const own=give(g,0,'闪电','judge'),next=give(g,1,'闪电','judge');
    if(twoAlive)g.players.slice(2).forEach(p=>p.alive=false);
    top(g,'红桃',2);run(g,{k:'delayed',seat:0,card:own});
    assert.deepEqual(g.players[1].judge,[next]);assert.deepEqual(g.players[twoAlive?0:2].judge,[own]);conserved(g);
  }
});

test('同名装备替换仍触发枭姬，卡牌在所有牌区始终只占一个位置',()=>{
  const g=table();g.players[0].hero='孙尚香';
  const old=give(g,0,'八卦阵','equip'),next=give(g,0,'八卦阵');
  play(g,next);assert.match(g.decision!.prompt,/枭姬/);pick(g,'invoke');
  assert.ok(g.discard.includes(old));assert.deepEqual(g.players[0].equip,[next]);assert.equal(g.players[0].hand.length,2);conserved(g);
});

test('公开事件只报告生效的主动转化；预览、取消和观战快照不泄漏手牌',()=>{
  const g=table();g.players[0].hero='甘宁';
  const card=give(g,0,'杀','hand','黑桃');give(g,1,'麒麟弓');
  const original=structuredClone(g.events??[]);
  const opts=cardOptions(g,0);assert.deepEqual(g.events??[],original);
  const converted=opts.find(o=>o.id==='qixi:'+card)!;run(g,...converted.next);pick(g,'cancel');
  assert.deepEqual(g.events??[],original);run(g,...converted.next);pick(g,'seat:1');
  const publicEvents=(g.events??[]).slice(original.length);
  assert.deepEqual(publicEvents.map(e=>[e.type,e.label,e.from,e.to]),[['skill','奇袭',0,1],['card','过河拆桥',0,1]]);
  assert.ok(!JSON.stringify(view(g,null)).includes('麒麟弓'));
  assert.deepEqual(g.events?.slice(original.length),publicEvents);conserved(g);
});

test('摸牌、暗中顺手牵羊和公开装备的事件遵守不同可见性',()=>{
  const g=table(),steal=give(g,0,'顺手牵羊'),hidden=give(g,1,'麒麟弓');
  play(g,steal);pick(g,'seat:1');pick(g,'hand');
  assert.ok(g.players[0].hand.includes(hidden));assert.doesNotMatch(JSON.stringify(g.events),/麒麟弓/);
  equip(g,hidden);assert.ok(g.events?.some(e=>e.type==='equip'&&e.label==='麒麟弓'&&e.from===0));
  const trick=give(g,0,'无中生有');play(g,trick);
  const drawn=g.events!.findLast(e=>e.type==='draw')!;
  assert.deepEqual([drawn.type,drawn.label,drawn.to,drawn.amount],['draw','摸牌',0,2]);
  const beforeDrawSequence=g.events!.at(-1)!.seq;
  for(let i=0;i<52;i++)draw(g,0,1);
  const history=g.events!;
  assert.equal(history.length,48);assert.equal(history.at(-1)!.seq,beforeDrawSequence+52);
  assert.ok(history.every((e,i)=>e.label==='摸牌'&&(i===0||e.seq===history[i-1].seq+1)));
  assert.deepEqual(view(JSON.parse(JSON.stringify(g)),null).events,history);conserved(g);
});

test('距离和次数锁定技只在实际使用依赖该技能的牌后产生事件',()=>{
  const g=table();g.players[0].hero='马超';const strike=give(g,0,'杀');
  play(g,strike);assert.ok(!g.events?.some(e=>e.type==='skill'&&e.label==='马术'));
  pick(g,'seat:2');assert.ok(g.events?.some(e=>e.label==='马术'&&e.from===0&&e.to===2));
  pick(g,'pass');conserved(g);
  const h=table();h.players[0].hero='黄月英';give(h,2,'桃');
  play(h,give(h,0,'顺手牵羊'));pick(h,'seat:2');assert.ok(h.events?.some(e=>e.label==='奇才'));
  pick(h,'pass');pick(h,'hand');assert.ok(!h.events?.some(e=>e.label==='集智'));conserved(h);
  const z=table();z.players[0].hero='张飞';
  for(let i=0;i<2;i++){play(z,give(z,0,'杀'));pick(z,'seat:1');}
  assert.equal(z.events?.filter(e=>e.label==='咆哮').length,1);conserved(z);
});

test('方天多目标杀在指定阶段锁定无双，吕布被首目标刚烈反杀后其余目标仍须两闪',()=>{
  const g=table();g.players[0].hero='吕布';g.players[0].role='忠臣';g.players[0].hp=1;
  g.players[4].role='主公';g.players[1].hero='夏侯惇';
  give(g,0,'方天画戟','equip');const s=give(g,0,'杀'),a=give(g,2,'闪'),b=give(g,2,'闪');
  top(g,'黑桃',6);play(g,s);pick(g,'seat:1');pick(g,'seat:2');pick(g,'confirm');
  pick(g,'invoke');pick(g,'damage');assert.equal(g.players[0].alive,false);
  assert.match(g.decision!.prompt,/2张闪/);pick(g,'card:'+a);assert.match(g.decision!.prompt,/1张闪/);
  pick(g,'card:'+b);assert.equal(g.players[2].hp,4);conserved(g);
});
