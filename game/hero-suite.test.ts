import assert from 'node:assert/strict';
import test from 'node:test';
import { standardHeroes as heroes } from './catalog';
import { canSlash, cardOptions, distance } from './cards';
import { act, createGame, getDecision, settle, view } from './engine';
import { generalOptions } from './generals';
import { push } from './shared';
import type { Game, Task } from './types';

// Each registration is a standalone rules scenario, indexed by its catalog owner and skill.
const mobile=process.env.INK_TEST_PRINT==='mobile';
const registered=new Set<string>();
function check(hero:string,skill:string,scenario:string,verify:()=>void){
  const key=hero+' · '+skill;
  assert.ok(!registered.has(key),'重复测试 '+key);
  registered.add(key);
  test(key+' · '+scenario,verify);
}
function arena(...names:string[]):Game {
  const g=createGame(['甲','乙','丙','丁','戊'],71,'standard','random','identity',0,undefined,mobile?'mobile':undefined);
  g.active=0;g.phase='出牌阶段';g.turn={slashes:0};g.stack=[];g.decision=null;
  g.players.forEach((p,i)=>{
    const h=heroes.find(v=>v.name===names[i]);
    p.hero=h?.name??'';p.faction=h?.faction??'群';p.gender=h?.gender??'男';
    p.role=['主公','反贼','忠臣','内奸','反贼'][i];p.hp=p.maxHp=(h?.hp??4)+(i===0?1:0);
  });
  return g;
}
function deal(g:Game,i:number,name:string,zone:'hand'|'equip'|'judge'='hand',suit?:string){
  const n=g.pile.findIndex(id=>g.cards[id].name===name&&(!suit||g.cards[id].suit===suit));
  assert.notEqual(n,-1,'牌堆没有 '+name);
  const id=g.pile.splice(n,1)[0];g.players[i][zone].push(id);return id;
}
function fixTop(g:Game,suit:string){
  const n=g.pile.findIndex(id=>g.cards[id].suit===suit);
  assert.notEqual(n,-1);const id=g.pile.splice(n,1)[0];g.pile.push(id);return id;
}
function run(g:Game,...tasks:Task[]){assert.equal(g.decision,null);push(g,...tasks);settle(g);}
function options(g:Game){const d=getDecision(g);assert.ok(d,'应有待处理决策');return d.options.map(o=>o.id);}
function pick(g:Game,...ids:string[]){
  for(const id of ids){
    const d=getDecision(g);assert.ok(d,'缺少决策 '+id);
    assert.ok(d.options.some(o=>o.id===id),d.prompt+' 中缺少 '+id+'。选项为 '+d.options.map(o=>o.id));
    act(g,d.seat,d.id,id);
  }
}
function use(g:Game,id:string,seat=0){
  const actions=[...generalOptions(g,seat),...cardOptions(g,seat)];
  const option=actions.find(o=>o.id===id);assert.ok(option,'缺少可执行动作 '+id);
  run(g,...option.next);
}
const c=(id:number)=>'card:'+id;
function damage(from:number|null,to:number,n=1,name='杀'):Task{return {k:'damage',from,to,n,name};}
function respond(g:Game,seat:number,name:string){
  run(g,{k:'response',seat,name,success:[{k:'message',text:'已响应'}],failure:[{k:'message',text:'未响应'}]});
}
function used(g:Game,name:string){return view(g,null).events.filter(e=>e.type==='skill'&&e.label===name).length;}
function unavailable(g:Game,name:string,seat=0){
  assert.ok(!generalOptions(g,seat).some(v=>v.id==='skill:'+name),name+' 不应可用');
}

check('曹操','奸雄','只取得尚在结算区的实体牌，可放弃多张牌组成的杀',()=>{
  for(const invoke of [false,true]){
    const g=arena('曹操'),ids=[g.pile.pop()!,g.pile.pop()!];g.table.push(...ids);
    const spent=g.pile.pop()!;g.discard.push(spent);
    run(g,{...damage(1,0),physicals:[...ids,spent]},...ids.map(card=>({k:'finishCard',card})));
    assert.equal(used(g,'奸雄'),0);pick(g,invoke?'invoke':'pass');
    assert.deepEqual(g.players[0].hand,invoke?ids:[]);assert.ok(g.discard.includes(spent));
    assert.equal(used(g,'奸雄'),Number(invoke));
  }
});
check('曹操','护驾','魏将可依次拒绝、代打闪；全员拒绝后主公仍可自出闪',()=>{
  const g=arena('曹操','甄姬','郭嘉','赵云');const own=deal(g,0,'闪'),one=deal(g,1,'杀','hand','黑桃'),two=deal(g,2,'闪');
  respond(g,0,'闪');pick(g,'lord');assert.equal(g.decision?.seat,1);pick(g,'pass');assert.equal(g.decision?.seat,2);
  pick(g,'pass');assert.deepEqual(options(g),[c(own),'pass']);pick(g,c(own));assert.ok(g.players[2].hand.includes(two));
  respond(g,0,'闪');pick(g,'lord',c(one));assert.equal(g.log.at(-1),'已响应');
  g.players[0].role='忠臣';respond(g,0,'闪');assert.equal(g.decision,null);
});
check('司马懿','反馈','盲取手牌、明取装备或放弃；没有来源时不会触发',()=>{
  const g=arena('司马懿'),hidden=deal(g,1,'桃'),mount=deal(g,1,'的卢','equip'),delay=deal(g,1,'闪电','judge');
  run(g,damage(1,0));assert.deepEqual(options(g),['hand','equip:'+mount,'pass']);pick(g,'pass');
  run(g,damage(1,0));pick(g,'equip:'+mount);assert.deepEqual(g.players[0].hand,[mount]);
  run(g,damage(1,0));pick(g,'hand');assert.ok(g.players[0].hand.includes(hidden));assert.deepEqual(g.players[1].judge,[delay]);
  g.players[0].hp=3;run(g,damage(null,0));assert.equal(g.decision,null);assert.equal(used(g,'反馈'),2);
});
check('司马懿','鬼才','只能用手牌替换，郭嘉得到最终判定牌，可拒绝改判',()=>{
  const g=arena('司马懿','郭嘉');const card=deal(g,0,'杀'),equipment=deal(g,0,'的卢','equip');
  const first=fixTop(g,'红桃'),judge={k:'judge',seat:1,then:{k:'message',text:'判定已生效'}};
  run(g,judge);assert.ok(!options(g).includes(c(equipment)));pick(g,'pass','pass');assert.ok(g.discard.includes(first));
  const second=fixTop(g,'方块');run(g,judge);pick(g,c(card),'invoke');
  assert.ok(g.discard.includes(second));assert.deepEqual(g.players[1].hand,[card]);assert.equal(used(g,'鬼才'),1);
});
check('夏侯惇','刚烈','红桃不追责，非红桃可受伤或弃两张不同手牌，装备不计入成本',()=>{
  const g=arena('夏侯惇');const a=deal(g,1,'杀'),b=deal(g,1,'闪'),w=deal(g,1,'麒麟弓','equip');
  run(g,damage(1,0));pick(g,'pass');assert.equal(used(g,'刚烈'),0);
  fixTop(g,'红桃');run(g,damage(1,0));pick(g,'invoke');assert.equal(g.players[1].hp,4);
  fixTop(g,'方块');run(g,damage(1,0));pick(g,'invoke','discard',c(a));assert.ok(!options(g).includes(c(w)));pick(g,c(b));
  fixTop(g,'梅花');run(g,damage(1,0));pick(g,'invoke');assert.deepEqual(options(g),['damage']);pick(g,'damage');assert.equal(g.players[1].hp,3);
});
check('张辽','突袭','可用一至两名不同目标替代摸牌，不能选择空手或自己',()=>{
  const g=arena('张辽'),a=deal(g,2,'闪'),b=deal(g,3,'桃');
  run(g,{k:'drawPhase',seat:0});pick(g,'pass');assert.equal(g.players[0].hand.length,2);
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke');assert.deepEqual(options(g),['target:2','target:3']);
  pick(g,'target:2');assert.ok(!options(g).includes('target:2'));pick(g,'done');assert.ok(g.players[0].hand.includes(a));
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke','target:3');assert.ok(g.players[0].hand.includes(b));assert.equal(g.players[0].hand.length,4);
  run(g,{k:'drawPhase',seat:0});assert.equal(g.decision,null);assert.equal(g.players[0].hand.length,6);
  const h=arena('张辽','陆逊');const first=deal(h,1,'闪'),second=deal(h,3,'桃');
  run(h,{k:'drawPhase',seat:0});pick(h,'invoke','target:3','target:1');
  assert.match(getDecision(h)!.prompt,/连营/);assert.deepEqual(h.players[0].hand,[first]);assert.deepEqual(h.players[3].hand,[second]);
  pick(h,'invoke');assert.deepEqual(h.players[0].hand,[first,second]);assert.equal(h.players[1].hand.length,1);
});
check('许褚','裸衣','少摸一张，限本回合由自己造成的杀或决斗伤害',()=>{
  const g=arena('许褚');run(g,{k:'drawPhase',seat:0});pick(g,'pass');assert.equal(g.players[0].hand.length,2);
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke');assert.equal(g.players[0].hand.length,3);
  run(g,damage(0,1),damage(0,2,1,'决斗'),damage(0,3,1,'南蛮入侵'),damage(1,4));
  assert.deepEqual(g.players.slice(1).map(p=>p.hp),[2,2,3,3]);
  run(g,{k:'startTurn',seat:1});assert.equal(g.turn.luoyi,undefined);assert.equal(used(g,'裸衣'),1);
  const h=arena('','许褚','夏侯惇');h.active=1;h.turn.luoyi=true;h.players[1].hp=1;
  fixTop(h,'梅花');run(h,damage(1,2),damage(1,3));pick(h,'invoke','damage');
  assert.equal(h.players[1].alive,false);assert.equal(h.players[3].hp,3);
  const next=view(h,null).events.find(e=>e.type==='damage'&&e.to===3);
  assert.ok(next);assert.equal(next.from,undefined);assert.equal(next.amount,1);
});
check('郭嘉','天妒','自己可获得最终判定牌或放弃；别人的判定不触发',()=>{
  const g=arena('郭嘉');const a=fixTop(g,'黑桃'),judge=(seat:number)=>({k:'judge',seat,then:{k:'message',text:'完成判定'}});
  run(g,judge(1));assert.equal(g.decision,null);assert.ok(g.discard.includes(a));
  const b=fixTop(g,'红桃');run(g,judge(0));pick(g,'invoke');assert.deepEqual(g.players[0].hand,[b]);
  const d=fixTop(g,'梅花');run(g,judge(0));pick(g,'pass');assert.ok(g.discard.includes(d));assert.equal(used(g,'天妒'),1);
});
check('郭嘉','遗计','每点伤害独立发动；仅能分配该次摸到的牌',()=>{
  const g=arena('郭嘉'),old=deal(g,0,'杀');run(g,damage(1,0,2));pick(g,'invoke');
  assert.ok(!options(g).includes(c(old)));const id=g.players[0].hand[1];pick(g,c(id),'target:2','keep','pass');
  assert.deepEqual(g.players[2].hand,[id]);assert.equal(g.players[0].hand.length,2);assert.equal(used(g,'遗计'),1);
  run(g,{k:'loseHp',to:0,n:1});assert.equal(g.decision,null);
});
check('甄姬','倾国','只可将黑色手牌当闪，黑色装备与红色手牌均不合法',()=>{
  const g=arena('甄姬'),black=deal(g,0,'杀','hand','黑桃'),red=deal(g,0,'桃'),armor=deal(g,0,'仁王盾','equip');
  respond(g,0,'闪');assert.deepEqual(options(g),[c(black),'pass']);pick(g,'pass');assert.equal(used(g,'倾国'),0);
  respond(g,0,'闪');pick(g,c(black));assert.equal(g.log.at(-1),'已响应');
  assert.deepEqual(g.players[0].hand,[red]);assert.deepEqual(g.players[0].equip,[armor]);assert.equal(used(g,'倾国'),1);
});
check('甄姬','洛神','黑牌获得后可主动停止，红牌强制结束，准备阶段起动',()=>{
  const g=arena('甄姬'),red=fixTop(g,'红桃'),black=fixTop(g,'黑桃');run(g,{k:'luoshen',seat:0});
  pick(g,'invoke');assert.ok(g.players[0].hand.includes(black));pick(g,'pass');assert.equal(g.pile.at(-1),red);
  run(g,{k:'luoshen',seat:0});pick(g,'invoke');assert.equal(g.decision,null);assert.ok(g.discard.includes(red));
  run(g,{k:'startTurn',seat:0});assert.equal(g.phase,'准备阶段');assert.match(getDecision(g)!.prompt,/洛神/);assert.equal(used(g,'洛神'),2);
});

check('刘备','仁德','可一次赠送多张手牌或取消，跨过第二张时仅回复一次',()=>{
  const g=arena('刘备');g.players[0].hp=2;const ids=['杀','闪','桃','决斗'].map(n=>deal(g,0,n));
  const equip=deal(g,0,'绝影','equip');use(g,'skill:仁德');assert.ok(!options(g).includes(c(equip)));
  pick(g,c(ids[0]),'add:'+ids[1]);assert.ok(!options(g).includes('target:0'));pick(g,'cancel');
  assert.deepEqual(g.players[0].hand,ids);assert.equal(used(g,'仁德'),0);
  use(g,'skill:仁德');pick(g,c(ids[0]),'add:'+ids[1],'add:'+ids[2],'target:2');assert.equal(g.players[0].hp,3);
  assert.deepEqual(g.players[2].hand,ids.slice(0,3));use(g,'skill:仁德');pick(g,c(ids[3]),'target:3');assert.equal(g.players[0].hp,3);
});
check('刘备','激将','仅主公可请求蜀将，失败不耗杀次数；武圣代出成功后消耗刘备的次数',()=>{
  const g=arena('刘备','关羽','曹操');const weapon=deal(g,1,'麒麟弓','equip'), own=deal(g,0,'闪');
  use(g,'skill:激将');pick(g,'target:4');assert.equal(g.decision?.seat,1);pick(g,'pass');assert.equal(g.turn.slashes,0);
  use(g,'skill:仁德');pick(g,c(own),'target:3');use(g,'skill:激将');pick(g,'target:4',c(weapon));
  assert.ok(g.discard.includes(weapon));assert.equal(g.turn.slashes,1);assert.equal(g.players[4].hp,3);
  assert.equal(g.lastPlay?.from,0);unavailable(g,'激将');g.turn.slashes=0;g.players[0].role='忠臣';unavailable(g,'激将');
});
check('关羽','武圣','可用红色手牌或装备响应；用武器作杀后按剩余距离选择目标',()=>{
  const g=arena('关羽'),bow=deal(g,0,'麒麟弓','equip'),red=deal(g,0,'桃'),black=deal(g,0,'杀','hand','黑桃');
  use(g,'wusheng:'+bow);assert.ok(!options(g).includes('seat:2'));pick(g,'cancel');assert.ok(g.players[0].equip.includes(bow));
  respond(g,0,'杀');assert.ok(options(g).includes(c(red))&&options(g).includes(c(bow))&&options(g).includes(c(black)));
  pick(g,c(red));assert.equal(used(g,'武圣'),1);assert.ok(g.discard.includes(red));
});
check('张飞','咆哮','同回合连续主动用杀，普通武将受限于一次',()=>{
  for(const name of ['张飞','周瑜']){
    const g=arena(name),a=deal(g,0,'杀'),b=deal(g,0,'杀');use(g,c(a));pick(g,'seat:1');
    assert.equal(cardOptions(g,0).some(o=>o.id===c(b)),name==='张飞');
    if(name==='张飞'){use(g,c(b));pick(g,'seat:1');assert.equal(g.players[1].hp,2);assert.equal(g.turn.slashes,2);}
  }
});
check('诸葛亮','观星','数量受存活人数和五张上限约束；可私下改变顶底顺序或拒绝',()=>{
  const g=arena('诸葛亮');g.players[3].alive=false;const before=[...g.pile],ids=before.slice(-4).reverse();
  run(g,{k:'stargazeOffer',seat:0});pick(g,'pass');assert.deepEqual(g.pile,before);
  run(g,{k:'stargazeOffer',seat:0});pick(g,'invoke');assert.equal(options(g).filter(o=>o.startsWith('top:')).length,4);
  pick(g,'bottom:'+ids[0],'bottom:'+ids[1],'top:'+ids[3],'keep');
  assert.deepEqual(g.pile.slice(-2).reverse(),[ids[3],ids[2]]);assert.deepEqual(g.pile.slice(0,2),[ids[1],ids[0]]);
  assert.ok(view(g,null).events.filter(e=>e.label==='观星').every(e=>!Object.hasOwn(e,'card')));
});
check('诸葛亮','空城','只在空手时阻止指定杀与决斗，南蛮仍能伤害他',()=>{
  const g=arena('张飞','诸葛亮'),duel=deal(g,0,'决斗');assert.equal(canSlash(g,0,1),false);
  use(g,c(duel));assert.ok(!options(g).includes('seat:1'));pick(g,'cancel');
  const n=deal(g,0,'南蛮入侵');use(g,c(n));assert.equal(g.players[1].hp,2);
  deal(g,1,'桃');assert.ok(canSlash(g,0,1));use(g,c(duel));assert.ok(options(g).includes('seat:1'));pick(g,'cancel');
});
check('赵云','龙胆','仅杀闪可互换，支持主动出杀及决斗、被杀时的响应',()=>{
  const g=arena('赵云'),a=deal(g,0,'闪'),b=deal(g,0,'杀'),d=deal(g,0,'闪'),peach=deal(g,0,'桃');
  assert.ok(!cardOptions(g,0).some(o=>o.id==='longdan:'+peach));use(g,'longdan:'+a);pick(g,'seat:1');
  assert.equal(g.players[1].hp,3);respond(g,0,'闪');pick(g,c(b));respond(g,0,'杀');pick(g,c(d));
  assert.ok([a,b,d].every(id=>g.discard.includes(id)));assert.deepEqual(g.players[0].hand,[peach]);
});
check('马超','马术','向外距离减一并与双方坐骑叠加，最低为一，反向距离不变',()=>{
  const g=arena('马超');assert.equal(distance(g,0,2),1);assert.equal(distance(g,2,0),2);
  deal(g,2,'绝影','equip');assert.equal(distance(g,0,2),2);const mount=deal(g,0,'赤兔','equip');
  assert.equal(distance(g,0,2),1);assert.equal(distance(g,0,2,[mount]),2);assert.equal(distance(g,0,1),1);
});
check('马超','铁骑','红判定不能闪，黑判定或放弃时可闪，改判会改变结果',()=>{
  for(const branch of ['pass','black','red','changed']){
    const g=arena('马超','司马懿'),s=deal(g,0,'杀'),d=deal(g,2,'闪');fixTop(g,branch==='red'?'红桃':'梅花');
    const replacement=branch==='changed'?deal(g,1,'桃'):undefined;
    use(g,c(s));pick(g,'seat:2',branch==='pass'?'pass':'invoke');if(replacement!==undefined)pick(g,c(replacement));
    const hit=branch==='red'||branch==='changed';
    if(!hit)pick(g,c(d));assert.equal(g.players[2].hp,hit?3:4);assert.equal(g.players[2].hand.includes(d),hit);
  }
});
check('黄月英','集智','普通锦囊与无懈均可摸牌，可放弃；延时锦囊无触发',()=>{
  const g=arena('黄月英'),t=deal(g,0,'无中生有'),delay=deal(g,0,'乐不思蜀');
  use(g,c(t));pick(g,'pass');assert.equal(g.players[0].hand.length,3);
  use(g,c(delay));pick(g,'seat:1');assert.equal(g.decision,null);assert.deepEqual(g.players[1].judge,[delay]);
  const nope=deal(g,0,'无懈可击'),count=g.players[0].hand.length;
  respond(g,0,'无懈可击');pick(g,c(nope),'invoke');assert.equal(g.players[0].hand.length,count);
  assert.equal(used(g,'集智'),1);
});
check('黄月英','奇才','跨距离可用顺手牵羊，杀与谦逊的目标限制仍生效',()=>{
  const g=arena('黄月英','','陆逊');deal(g,2,'桃');const far=deal(g,3,'闪'),take=deal(g,0,'顺手牵羊'),slash=deal(g,0,'杀');
  use(g,c(slash));assert.ok(!options(g).includes('seat:3'));pick(g,'cancel');
  use(g,c(take));assert.ok(!options(g).includes('seat:2'));pick(g,'seat:3','pass','hand');
  assert.ok(g.players[0].hand.includes(far));
});

check('孙权','制衡','弃任意张手牌及装备后摸等量，取消不耗次数，同阶段限一次',()=>{
  const g=arena('孙权'),a=deal(g,0,'杀'),b=deal(g,0,'绝影','equip'),stay=deal(g,0,'闪'),delay=deal(g,0,'闪电','judge');
  use(g,'skill:制衡');assert.ok(!options(g).includes(c(delay)));pick(g,c(a),'cancel');
  assert.ok(g.players[0].hand.includes(a));assert.equal(used(g,'制衡'),0);
  use(g,'skill:制衡');pick(g,c(a),c(b),'done');assert.ok(g.players[0].hand.includes(stay));
  assert.equal(g.players[0].hand.length,3);assert.ok([a,b].every(id=>g.discard.includes(id)));unavailable(g,'制衡');
});
check('孙权','救援','只有吴将救其他濒死主公时桃额外回复一点',()=>{
  for(const variant of ['吴将','他国','自己','非主公']){
    const g=arena('孙权','甘宁');
    if(variant==='他国')g.players[1].faction='蜀';
    if(variant==='非主公')g.players[0].role='忠臣';
    const rescuer=variant==='自己'?0:1,peach=deal(g,rescuer,'桃');g.players[0].hp=1;
    run(g,damage(2,0));pick(g,c(peach));assert.equal(g.players[0].hp,variant==='吴将'?2:1);
    assert.equal(used(g,'救援'),Number(variant==='吴将'));assert.equal(g.players[0].alive,true);
  }
});
check('甘宁','奇袭','黑色装备可作过河拆桥，红色不可；取消保留成本，弃置判定区也合法',()=>{
  const g=arena('甘宁'),black=deal(g,0,'仁王盾','equip'),red=deal(g,0,'桃'),delay=deal(g,2,'闪电','judge');
  assert.ok(!cardOptions(g,0).some(o=>o.id==='qixi:'+red));use(g,'qixi:'+black);pick(g,'cancel');
  assert.ok(g.players[0].equip.includes(black));use(g,'qixi:'+black);pick(g,'seat:2','visible:'+delay);
  assert.ok(g.discard.includes(black)&&g.discard.includes(delay));assert.ok(g.players[0].hand.includes(red));
});
check('吕蒙','克己','出牌阶段用杀或打出杀都不能跳过弃牌，回合外出杀不影响本回合',()=>{
  for(const branch of ['use','answer','outside','decline']){
    const g=arena('吕蒙');g.players[0].hp=2;const slash=deal(g,0,'杀');for(let i=0;i<3;i++)deal(g,0,'桃');
    if(branch==='use'){use(g,c(slash));pick(g,'seat:1');}
    if(branch==='answer'||branch==='outside'){
      if(branch==='outside')g.active=1;
      respond(g,0,'杀');pick(g,c(slash));g.active=0;
    }
    run(g,{k:'discardPhase',seat:0});
    if(branch==='outside'){pick(g,'invoke');assert.equal(g.players[0].hand.length,3);}
    else{
      if(branch==='decline')pick(g,'pass');
      assert.ok(options(g).every(id=>id.startsWith('card:')));
      while(g.decision)pick(g,options(g)[0]);assert.equal(g.players[0].hand.length,2);
    }
  }
});
check('黄盖','苦肉','失去体力不触发伤害技能，无人救则死亡不摸牌，获救后继续摸两张',()=>{
  for(const save of [false,true]){
    const g=arena('黄盖');g.players[0].hp=1;const peach=save?deal(g,2,'桃'):null;use(g,'skill:苦肉');
    if(peach!==null)pick(g,c(peach));
    assert.equal(g.players[0].alive,save);assert.equal(g.players[0].hand.length,save?2:0);
    assert.ok(!view(g,null).events.some(e=>e.type==='damage'));assert.equal(used(g,'苦肉'),1);
  }
});
check('周瑜','英姿','正常摸二或发动摸三，仅摸牌阶段可发动且可放弃',()=>{
  for(const invoke of [false,true]){
    const g=arena('周瑜');run(g,{k:'draw',seat:0,n:1});assert.equal(g.decision,null);
    run(g,{k:'drawPhase',seat:0});pick(g,invoke?'invoke':'pass');
    assert.equal(g.players[0].hand.length,invoke?4:3);assert.equal(used(g,'英姿'),Number(invoke));
  }
});
check('周瑜','反间','目标猜花色并得牌，猜对无伤害，猜错受伤，同阶段不得重用',()=>{
  for(const correct of [false,true]){
    const g=arena('周瑜'),h=deal(g,0,'桃','hand','红桃');
    use(g,'skill:反间');assert.ok(!options(g).includes('target:0'));pick(g,'target:3');
    assert.equal(g.decision?.seat,3);assert.equal(options(g).length,4);
    pick(g,correct?'suit:红桃':'suit:方块');assert.deepEqual(g.players[3].hand,[h]);assert.equal(g.players[3].hp,correct?4:3);
    deal(g,0,'杀');unavailable(g,'反间');assert.equal(used(g,'反间'),1);
  }
});
check('大乔','国色','只用方块转化；谦逊及已有乐的目标非法，转换在公开判定区显示',()=>{
  const g=arena('大乔','陆逊'),diamond=deal(g,0,'闪','hand','方块'),red=deal(g,0,'桃','hand','红桃');
  deal(g,2,'乐不思蜀','judge');assert.ok(!cardOptions(g,0).some(o=>o.id==='guose:'+red));
  use(g,'guose:'+diamond);assert.ok(!options(g).includes('seat:1')&&!options(g).includes('seat:2'));
  pick(g,'seat:3');const [visible]=view(g,null).players[3].judge;
  assert.equal(visible.name,'乐不思蜀');assert.equal(visible.printedName,'闪');assert.equal(visible.suit,'方块');
  fixTop(g,'黑桃');run(g,{k:'delayed',seat:3,card:diamond});assert.equal(g.turn.skipPlay,true);assert.ok(g.discard.includes(diamond));
});
check('大乔','流离','须弃一张牌，扣除作为代价的武器后距离合法，禁止原使用者和空城',()=>{
  const g=arena('张飞','大乔','诸葛亮');const slash=deal(g,0,'杀'),cost=deal(g,1,'桃'),bow=deal(g,1,'麒麟弓','equip');
  use(g,c(slash));pick(g,'seat:1');assert.ok(!options(g).includes('liuli:'+bow));
  pick(g,'liuli:'+cost);assert.ok(!options(g).includes('seat:0')&&!options(g).includes('seat:2'));
  pick(g,'seat:3');assert.ok(g.discard.includes(cost));assert.equal(g.players[1].hp,3);assert.equal(g.players[3].hp,3);
  const again=deal(g,0,'杀'),keep=deal(g,1,'桃');use(g,c(again));pick(g,'seat:1','pass');
  assert.equal(g.players[1].hp,2);assert.ok(g.players[1].hand.includes(keep));
});
check('陆逊','谦逊','顺手与乐不能指定陆逊，过河拆桥和决斗仍可选择',()=>{
  const g=arena('张飞','陆逊');deal(g,1,'杀');deal(g,4,'桃');const rejected=['顺手牵羊','乐不思蜀'];
  for(const name of [...rejected,'过河拆桥','决斗']){
    const id=deal(g,0,name);use(g,c(id));assert.equal(options(g).includes('seat:1'),!rejected.includes(name));pick(g,'cancel');
  }
});
check('陆逊','连营','只在失去最后手牌时触发，可以拒绝；先补的闪可响应无双第二次',()=>{
  const g=arena('吕布','陆逊'),s=deal(g,0,'杀'),d=deal(g,1,'闪');
  const next=g.pile.findIndex(id=>g.cards[id].name==='闪');const follow=g.pile.splice(next,1)[0];g.pile.push(follow);
  use(g,c(s));pick(g,'seat:1',c(d),'invoke');assert.equal(g.decision?.seat,1);pick(g,c(follow),'pass');
  assert.equal(g.players[1].hp,3);assert.deepEqual(g.players[1].hand,[]);assert.equal(used(g,'连营'),1);
  const mount=deal(g,1,'赤兔','equip');run(g,{k:'discard',card:mount});assert.equal(g.decision,null);
});
check('孙尚香','结姻','恰好弃两张手牌，只可选择受伤男性，与目标各回复一点',()=>{
  const g=arena('孙尚香','大乔');const a=deal(g,0,'杀'),b=deal(g,0,'闪'),mount=deal(g,0,'绝影','equip');
  g.players[0].hp--;g.players[1].hp--;g.players[3].hp--;
  use(g,'skill:结姻');assert.ok(!options(g).includes(c(mount)));pick(g,c(a));assert.ok(!options(g).includes(c(a)));
  pick(g,c(b));assert.deepEqual(options(g),['target:3','cancel']);pick(g,'cancel');assert.equal(g.players[0].hand.length,2);
  use(g,'skill:结姻');pick(g,c(b),c(a),'target:3');assert.equal(g.players[0].hp,g.players[0].maxHp);assert.equal(g.players[3].hp,4);
  assert.ok(g.discard.includes(a)&&g.discard.includes(b));unavailable(g,'结姻');
});
check('孙尚香','枭姬','替换装备和被移走装备均可摸二；失去手牌时不触发',()=>{
  const g=arena('孙尚香');const old=deal(g,0,'八卦阵','equip'),fresh=deal(g,0,'仁王盾'),other=deal(g,0,'杀');
  run(g,{k:'discard',card:other});assert.equal(g.decision,null);
  use(g,c(fresh));pick(g,'invoke');assert.deepEqual(g.players[0].equip,[fresh]);assert.ok(g.discard.includes(old));assert.equal(g.players[0].hand.length,2);
  run(g,{k:'moveHand',to:1,card:fresh});pick(g,'pass');assert.deepEqual(g.players[1].hand,[fresh]);assert.equal(used(g,'枭姬'),1);
});

check('华佗','急救','只在回合外可用红色手牌或装备作桃；自己的回合仍可用真正的桃',()=>{
  const g=arena('华佗');const red=deal(g,0,'闪','hand','红桃'),mount=deal(g,0,'赤兔','equip'),black=deal(g,0,'杀','hand','黑桃'),peach=deal(g,0,'桃');
  respond(g,0,'桃');assert.deepEqual(options(g),[c(peach),'pass']);pick(g,'pass');g.active=2;
  respond(g,0,'桃');assert.ok(options(g).includes(c(red))&&options(g).includes(c(mount)));assert.ok(!options(g).includes(c(black)));pick(g,'pass');
  g.players[2].hp=1;run(g,damage(3,2));pick(g,c(mount));assert.equal(g.players[2].hp,1);
  assert.ok(g.discard.includes(mount));assert.equal(used(g,'急救'),1);
});
check('华佗','青囊','可治自己，不能选满体力者，费用只能用手牌且每阶段一次',()=>{
  const g=arena('华佗'),a=deal(g,0,'闪'),b=deal(g,0,'杀'),w=deal(g,0,'麒麟弓','equip');
  unavailable(g,'青囊');g.players[0].hp--;
  use(g,'skill:青囊');assert.ok(!options(g).includes(c(w)));pick(g,c(a));assert.deepEqual(options(g),['target:0','cancel']);
  pick(g,'cancel');assert.ok(g.players[0].hand.includes(a));use(g,'skill:青囊');pick(g,c(b),'target:0');
  assert.equal(g.players[0].hp,g.players[0].maxHp);assert.ok(g.discard.includes(b));g.players[2].hp--;unavailable(g,'青囊');
});
check('吕布','无双','杀需两闪、决斗须连出两杀，双方短缺第二张时才受伤',()=>{
  for(const [name,need] of [['杀','闪'],['决斗','杀']]){
    for(const enough of [false,true]){
      const g=arena('吕布'),initial=deal(g,0,name),first=deal(g,1,need),second=enough?deal(g,1,need):null;
      use(g,c(initial));pick(g,'seat:1',c(first));
      if(second!==null){assert.equal(g.decision?.seat,1);pick(g,c(second));}
      assert.equal(g.players[1].hp,enough?4:3);
      assert.equal(g.players[0].hp,g.players[0].maxHp-(enough&&name==='决斗'?1:0));
    }
  }
});
check('貂蝉','离间',mobile?'移动版发动决斗后可响应无懈':'选两名不同男性；空城不可为决斗目标，第二人发起决斗且无懈不能抵消',()=>{
  const g=arena('貂蝉','诸葛亮','大乔');const cost=deal(g,0,'仁王盾','equip'),counter=deal(g,4,'无懈可击');
  use(g,'skill:离间');pick(g,c(cost));assert.deepEqual(options(g),['target:3','target:4','cancel']);
  pick(g,'target:3');assert.ok(options(g).includes('target:1')&&!options(g).includes('target:3'));pick(g,'cancel');
  assert.ok(g.players[0].equip.includes(cost));use(g,'skill:离间');pick(g,c(cost),'target:3','target:1');
  if(mobile){
    assert.equal(getDecision(g)?.seat,4)
    pick(g,c(counter))
    assert.ok(g.discard.includes(counter))
    assert.equal(g.players[3].hp,4)
    return
  }
  assert.equal(g.players[3].hp,3);assert.ok(g.players[4].hand.includes(counter));assert.ok(g.discard.includes(cost));
  assert.ok(view(g,null).events.some(e=>e.type==='damage'&&e.from===1&&e.to===3));deal(g,0,'闪');unavailable(g,'离间');
});
check('貂蝉','闭月','只在结束阶段摸一张，弃牌之后新牌保留，也可放弃',()=>{
  const g=arena('貂蝉');g.players[0].hp=1;deal(g,0,'桃');const id=deal(g,0,'杀');
  run(g,{k:'discardPhase',seat:0},{k:'endPhase',seat:0});pick(g,c(id));assert.equal(g.phase,'结束阶段');
  pick(g,'invoke');assert.equal(g.players[0].hand.length,2);
  run(g,{k:'endPhase',seat:0});pick(g,'pass');assert.equal(g.players[0].hand.length,2);assert.equal(used(g,'闭月'),1);
});

test('武将技能目录审计 · 每个武将的每一项技能都注册了恰好一个具名行为测试',()=>{
  const listed=heroes.flatMap(h=>h.skills.map(s=>h.name+' · '+s.name));
  assert.equal(heroes.length,25);assert.equal(new Set(listed).size,listed.length);
  assert.deepEqual([...registered].sort(),listed.sort());
});

test('公共事件 · 濒死救援和阵亡顺序、序号与私有信息隔离',()=>{
  const g=arena('孙权','甘宁');g.players[0].hp=1;const peach=deal(g,1,'桃');
  const asViewer=()=>view(g,null).events;
  const effects=()=>asViewer().filter(e=>!e.stage||e.type==='card');
  run(g,damage(2,0));
  assert.deepEqual(asViewer().map(e=>e.type),['damage','dying']);
  assert.equal(used(g,'救援'),0);pick(g,c(peach));
  assert.deepEqual(effects().map(e=>e.type),['damage','dying','card','skill','heal']);
  assert.ok(asViewer().every((e,i)=>e.seq===i+1));assert.equal(effects().at(-1)?.amount,2);
  run(g,damage(3,0,4));assert.deepEqual(effects().slice(-3).map(e=>e.type),['damage','dying','death']);
  const publicFields=['seq','publicOrder','type','label','from','to','amount','playId','stage','targetKey','targets','previousTarget','remaining','result'];
  assert.ok(asViewer().every(e=>Object.keys(e).every(k=>publicFields.includes(k))));
  delete g.events;assert.deepEqual(asViewer(),[]); // rooms saved before event history was introduced
});
