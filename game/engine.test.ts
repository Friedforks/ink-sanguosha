import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createGame, getDecision, settle, view } from './engine';
import { heroes } from './catalog';
import { generalOptions } from './generals';
import { canSlash, cardOptions } from './cards';
import { push } from './shared';
import type { Game, Task } from './types';

function fixture(names:string[]=[]):Game{
  const g=createGame(['甲','乙','丙','丁','戊'],621,'standard','random','standard');
  g.active=0;g.round=1;g.phase='出牌阶段';g.turn={slashes:0};g.decision=null;g.stack=[];
  for(const [seat,p] of g.players.entries()){
    const h=heroes.find(h=>h.name===(names[seat]??'张飞'))!;
    p.hero=h.name;p.faction=h.faction;p.gender=h.gender;p.role=['主公','反贼','忠臣','内奸','反贼'][seat];
    p.hp=p.maxHp=h.hp+(seat===0?1:0);p.flags={};
  }
  return g;
}
function card(g:Game,seat:number,name:string,zone:'hand'|'equip'='hand',suit?:string):number{
  const i=g.pile.findIndex(id=>g.cards[id].name===name&&(!suit||g.cards[id].suit===suit));
  assert.notEqual(i,-1,name);const id=g.pile.splice(i,1)[0];g.players[seat][zone].push(id);return id;
}
function top(g:Game,suit:string){
  const i=g.pile.findIndex(id=>g.cards[id].suit===suit),id=g.pile.splice(i,1)[0];g.pile.push(id);return id;
}
function run(g:Game,...tasks:Task[]){push(g,...tasks);settle(g);}
function pick(g:Game,...ids:string[]){
  for(const id of ids){const d=getDecision(g);assert.ok(d,'缺少决策 '+id);
    assert.ok(d.options.some(o=>o.id===id),d.prompt+' 找不到 '+id+' 可选 '+d.options.map(o=>o.id));
    act(g,d.seat,d.id,id);
  }
}
function activate(g:Game,name:string,seat=0){const o=generalOptions(g,seat).find(o=>o.id==='skill:'+name);assert.ok(o,name);run(g,...o.next);}
function play(g:Game,option:string,seat=0){const o=cardOptions(g,seat).find(o=>o.id===option);assert.ok(o,option);run(g,...o.next);}
function conserved(g:Game){
  const zones=[g.pile,g.table,g.discard,...g.players.flatMap(p=>[p.hand,p.equip,p.judge])];
  assert.deepEqual(zones.flat().sort((a,b)=>a-b),g.cards.map(c=>c.id));
}

test('各座位获得互斥私有候选；选将中途隐藏其他人的选择；失效命令无副作用',()=>{
  const g=createGame(Array.from({length:8},(_,i)=>String(i)),23);
  const lord=g.active,d=getDecision(g)!;assert.equal(d.options.length,5);
  assert.throws(()=>act(g,(lord+1)%8,d.id,d.options[0].id));
  pick(g,d.options[0].id);const after=JSON.stringify(g);
  assert.throws(()=>act(g,lord,d.id,d.options[0].id));assert.equal(JSON.stringify(g),after);
  const seen=new Set<string>();
  for(let j=0;j<7;j++){
    const next=getDecision(g)!;assert.equal(next.options.length,3);
    for(const o of next.options){assert.ok(!seen.has(o.id));seen.add(o.id);}
    pick(g,next.options[0].id);
    if(j!==6)assert.equal(view(g,null).players[next.seat].hero,'');
  }
  assert.equal(seen.size,21);assert.equal(view(g,null).players.filter(p=>p.role).length,1);
  assert.equal(view(g,null).players.filter(p=>p.hand).length,0);assert.equal(view(g,2).players.filter(p=>p.hand).length,1);
  assert.equal(view(g,null,true).players.filter(p=>p.hand).length,8);
  assert.deepEqual(getDecision(JSON.parse(JSON.stringify(g))),getDecision(g));
});

for(const n of [5,6,7,8])test(n+' 人完整牌局、随机合法动作、断点恢复与逐步守恒',()=>{
  for(let seed=1;seed<=4;seed++){
    let g=createGame(Array.from({length:n},(_,i)=>'将'+i),seed),rng=seed+997;
    let steps=0;
    while(!g.winner&&steps++<14000){
      if(steps%31===0)g=JSON.parse(JSON.stringify(g));
      const d=getDecision(g)!;assert.ok(d);
      rng=(Math.imul(rng,1664525)+1013904223)>>>0;
      const selected=d.options[Math.floor(rng/4294967296*d.options.length)];act(g,d.seat,d.id,selected.id);conserved(g);
    }
    assert.ok(g.winner);assert.equal(getDecision(g),null);assert.ok(g.round<=120);
  }
});

test('护驾与八卦阵、鬼才改判、天妒获得最终判定牌',()=>{
  const g=fixture(['曹操','甄姬','司马懿','郭嘉']);
  const black=card(g,1,'杀','hand','黑桃');
  run(g,{k:'response',seat:0,name:'闪',success:[{k:'heal',to:0,n:1}],failure:[]});
  pick(g,'lord','card:'+black);assert.ok(g.discard.includes(black));
  const judgeId=top(g,'黑桃'), replacement=card(g,2,'桃');
  run(g,{k:'judge',seat:3,then:{k:'message',text:'判定完成'}});
  pick(g,'card:'+replacement,'invoke');assert.ok(g.players[3].hand.includes(replacement));assert.ok(g.discard.includes(judgeId));
  card(g,3,'八卦阵','equip');top(g,'红桃');
  run(g,{k:'response',seat:3,name:'闪',success:[{k:'message',text:'成功出闪'}],failure:[]});
  pick(g,'armor','invoke');assert.equal(g.log.at(-1),'成功出闪');conserved(g);
});

test('濒死可反复求桃，急救与救援可以在负体力救活主公',()=>{
  const g=fixture(['孙权','华佗','甘宁']);g.active=4;g.players[0].hp=1;
  const red=card(g,1,'闪','hand','红桃'),peach=card(g,2,'桃');
  run(g,{k:'damage',from:3,to:0,n:3});
  pick(g,'card:'+red,'card:'+peach);assert.equal(g.players[0].hp,1);assert.equal(g.winner,null);conserved(g);
});

test('击杀反贼获赏，主公杀忠弃光，唯一内奸击败主公取胜',()=>{
  const g=fixture();run(g,{k:'damage',from:2,to:1,n:8});
  assert.equal(g.players[1].alive,false);assert.equal(g.players[2].hand.length,3);
  card(g,0,'杀');card(g,0,'仁王盾','equip');run(g,{k:'damage',from:0,to:2,n:8});
  assert.deepEqual(g.players[0].hand,[]);assert.deepEqual(g.players[0].equip,[]);
  run(g,{k:'damage',from:3,to:4,n:8},{k:'damage',from:3,to:0,n:8});assert.equal(g.winner,'内奸');conserved(g);
});

test('裸衣只增加本回合杀或决斗的伤害；刚烈可选择弃两张手牌',()=>{
  const g=fixture(['许褚','夏侯惇']);
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke');assert.equal(g.players[0].hand.length,1);
  const a=card(g,0,'杀'),b=card(g,0,'闪');top(g,'黑桃');
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'});pick(g,'invoke','discard','card:'+a,'card:'+b);
  assert.equal(g.players[1].hp,2);assert.ok(g.discard.includes(a)&&g.discard.includes(b));
  run(g,{k:'damage',from:0,to:2,n:1,name:'南蛮入侵'});assert.equal(g.players[2].hp,3);
});

test('奸雄只取得正在结算的伤害牌；反馈对手牌暗选',()=>{
  const g=fixture(['张飞','曹操','司马懿']);const id=g.pile.pop()!;g.table.push(id);
  run(g,{k:'damage',from:0,to:1,n:1,card:id},{k:'finishCard',card:id});pick(g,'invoke');
  assert.ok(g.players[1].hand.includes(id));assert.ok(!g.discard.includes(id));
  const stolen=card(g,0,'杀');run(g,{k:'damage',from:0,to:2,n:1});
  const o=getDecision(g)!.options;assert.deepEqual(o.map(x=>x.id),['hand','pass']);pick(g,'hand');assert.ok(g.players[2].hand.includes(stolen));
});

test('遗计可以分别分配两次伤害摸到的四张牌；突袭从两人各取一张',()=>{
  const g=fixture(['张辽','郭嘉']);run(g,{k:'damage',from:0,to:1,n:2});
  pick(g,'invoke');const id=g.players[1].hand[0];pick(g,'card:'+id,'target:3','keep','invoke','keep');
  assert.equal(g.players[1].hand.length,3);assert.deepEqual(g.players[3].hand,[id]);
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke','target:1','target:3');assert.equal(g.players[0].hand.length,2);assert.deepEqual(g.players[3].hand,[]);
});

test('观星由将领按顺序置顶置底；洛神取得黑牌并在红牌时结束',()=>{
  const g=fixture(['诸葛亮','甄姬']);const original=g.pile.slice(-5).reverse();
  run(g,{k:'stargazeOffer',seat:0});pick(g,'invoke','bottom:'+original[1],'top:'+original[4],'keep');
  assert.equal(g.pile.at(-1),original[4]);assert.equal(g.pile[0],original[1]);
  top(g,'红桃');const black=top(g,'黑桃');run(g,{k:'luoshen',seat:1});pick(g,'invoke','invoke');
  assert.ok(g.players[1].hand.includes(black));assert.equal(g.decision,null);conserved(g);
});

test('仁德第二张回复一次；激将由蜀将提供牌但由刘备使用',()=>{
  const g=fixture(['刘备','关羽']);g.players[0].hp=2;
  const a=card(g,0,'杀'),b=card(g,0,'桃'),c=card(g,0,'闪');
  for(const id of [a,b,c]){activate(g,'仁德');pick(g,'card:'+id,'target:1');}
  assert.equal(g.players[0].hp,3);
  activate(g,'激将');pick(g,'target:4','card:'+b);assert.equal(g.players[4].hp,3);assert.equal(g.turn.slashes,1);assert.ok(g.discard.includes(b));
});

test('孙权制衡可同时弃手牌和装备；孙尚香结姻治疗双方、枭姬响应失去装备',()=>{
  const g=fixture(['孙权','孙尚香']);const a=card(g,0,'杀'),armor=card(g,0,'仁王盾','equip');
  activate(g,'制衡');pick(g,'card:'+a,'card:'+armor);assert.equal(g.players[0].hand.length,2);assert.deepEqual(g.players[0].equip,[]);
  g.players[0].hp--;g.players[1].hp--;const b=card(g,1,'闪'),c=card(g,1,'杀');
  activate(g,'结姻',1);pick(g,'card:'+b,'card:'+c,'target:0');assert.equal(g.players[1].hp,3);assert.equal(g.players[0].hp,g.players[0].maxHp);
  const horse=card(g,1,'的卢','equip');run(g,{k:'discard',card:horse});pick(g,'invoke');assert.equal(g.players[1].hand.length,2);
});

test('苦肉先失去体力、获救后摸牌；青囊只能对受伤角色使用一次',()=>{
  const g=fixture(['黄盖','华佗']);g.players[0].hp=1;
  const peach=card(g,1,'桃');activate(g,'苦肉');pick(g,'card:'+peach);assert.equal(g.players[0].hp,1);assert.equal(g.players[0].hand.length,2);
  const id=card(g,1,'杀');activate(g,'青囊',1);pick(g,'card:'+id,'target:0');assert.equal(g.players[0].hp,2);assert.ok(!generalOptions(g,1).some(o=>o.id==='skill:青囊'));
});

test('反间由目标猜花色，发动者转交牌；英姿比普通摸牌多一张',()=>{
  const g=fixture(['周瑜']);const id=card(g,0,'桃','hand','红桃');
  activate(g,'反间');pick(g,'target:1','suit:黑桃');assert.ok(g.players[1].hand.includes(id));assert.equal(g.players[1].hp,3);
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke');assert.equal(g.players[0].hand.length,3);
});

test('离间由第二人发起，第一人先响应；闭月、克己和连营有独立触发时机',()=>{
  const g=fixture(['貂蝉','吕蒙','陆逊']);const id=card(g,0,'杀');
  activate(g,'离间');pick(g,'card:'+id,'target:1','target:2');assert.equal(g.players[1].hp,3);
  run(g,{k:'endPhase',seat:0});pick(g,'invoke');assert.equal(g.players[0].hand.length,1);
  for(let i=0;i<4;i++)card(g,1,'杀');run(g,{k:'discardPhase',seat:1});pick(g,'invoke');assert.equal(g.players[1].hand.length,4);
  const last=card(g,2,'杀');run(g,{k:'discard',card:last});pick(g,'invoke');assert.equal(g.players[2].hand.length,1);
});

test('张飞咆哮能在同回合第二次用杀；赵云用龙胆将杀闪互换',()=>{
  const g=fixture(['张飞','赵云']);
  const one=card(g,0,'杀'),two=card(g,0,'杀'),dodge=card(g,1,'杀');
  play(g,'card:'+one);pick(g,'seat:1','card:'+dodge);play(g,'card:'+two);pick(g,'seat:1');
  assert.equal(g.players[1].hp,3);assert.equal(g.turn.slashes,2);
  g.active=1;g.turn={slashes:0};const reverse=card(g,1,'闪');
  play(g,'longdan:'+reverse,1);pick(g,'seat:2');assert.equal(g.players[2].hp,3);conserved(g);
});

test('甘宁黑色装备作过河拆桥，大乔流离不能转移至空城诸葛亮',()=>{
  const g=fixture(['甘宁','大乔','诸葛亮']);
  const equipment=card(g,0,'仁王盾','equip'), stolen=card(g,4,'桃');
  play(g,'qixi:'+equipment);pick(g,'seat:4','hand');assert.ok(g.discard.includes(equipment)&&g.discard.includes(stolen));
  const slash=card(g,0,'杀'),cost=card(g,1,'桃');card(g,1,'方天画戟','equip');
  play(g,'card:'+slash);pick(g,'seat:1','liuli:'+cost);
  assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:2'));pick(g,'seat:3');
  assert.equal(g.players[1].hp,3);assert.equal(g.players[3].hp,3);conserved(g);
});

test('黄月英奇才无视锦囊距离，集智可摸牌；陆逊谦逊排除顺手和乐不思蜀目标',()=>{
  const g=fixture(['黄月英','陆逊']);card(g,1,'桃');const far=card(g,2,'闪');
  const steal=card(g,0,'顺手牵羊'),delay=card(g,0,'乐不思蜀');
  play(g,'card:'+steal);assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:1'));
  pick(g,'seat:2','invoke');assert.match(getDecision(g)!.prompt,/无懈/);
  pick(g,'pass','hand');assert.equal(g.players[0].hand.length,3);assert.ok(g.players[0].hand.includes(far));
  play(g,'card:'+delay);assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:1'));pick(g,'cancel');
  const negate=card(g,0,'无懈可击');run(g,{k:'response',seat:0,name:'无懈可击',success:[],failure:[]});
  pick(g,'card:'+negate,'invoke');assert.equal(g.players[0].hand.length,4);conserved(g);
});

test('马超以马术攻击隔位目标；铁骑红色改判后对方不能出闪',()=>{
  const g=fixture(['马超','司马懿']);const red=card(g,1,'桃'),dodge=card(g,2,'闪'),slash=card(g,0,'杀');top(g,'梅花');
  assert.ok(canSlash(g,0,2));play(g,'card:'+slash);pick(g,'seat:2','invoke','card:'+red);
  assert.equal(g.players[2].hp,3);assert.ok(g.players[2].hand.includes(dodge));conserved(g);
});

test('吕布的决斗需要连续两张杀；不能对空城使用决斗',()=>{
  const g=fixture(['吕布','赵云','诸葛亮']);const duel=card(g,0,'决斗'),only=card(g,1,'闪');
  play(g,'card:'+duel);assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:2'));
  pick(g,'seat:1','card:'+only);assert.equal(g.players[1].hp,3);assert.equal(g.decision,null);conserved(g);
});

test('主忠清场及反贼胜利判定，结算后身份揭晓',()=>{
  const g=fixture();run(g,...[1,3,4].map(to=>({k:'loseHp',to,n:8})));assert.equal(g.winner,'主公与忠臣');
  assert.equal(view(g,null).players.filter(p=>p.role).length,5);
  const h=fixture();run(h,{k:'damage',from:3,to:0,n:8});assert.equal(h.winner,'反贼');
});
