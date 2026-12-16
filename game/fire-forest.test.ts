import assert from 'node:assert/strict'
import test from 'node:test'
import {heroes} from './catalog'
import {table,give,run,pick,conserved} from './card-test-support'
import {cardOptions,attackRange} from './cards'
import {getDecision,view} from './engine'
import {fireHandLimit} from './fire'
import {humanDecision} from './skill-ui'
import {remove} from './shared'
import type {Game} from './types'

function arena(...names:string[]){
  const g=table();g.ruleset='expansion'
  names.forEach((n,i)=>{const h=heroes.find(v=>v.name===n);if(h)Object.assign(g.players[i],{hero:h.name,faction:h.faction,gender:h.gender,hp:h.hp,maxHp:h.hp})})
  return g
}
const c=(id:number)=>'card:'+id
function choices(g:Game){return getDecision(g)?.options.map(o=>o.id)??[]}
function choose(g:Game,...ids:string[]){for(const id of ids)pick(g,id)}
function start(g:Game){run(g,{k:'play',seat:0})}
function rig(g:Game,suit:string){const id=g.pile.find(i=>g.cards[i].suit===suit)!;remove(g,id);g.pile.push(id);return id}
function rank(g:Game,seat:number,n:number){const id=g.pile.find(i=>g.cards[i].rank===n)!;remove(g,id);g.players[seat].hand.push(id);return id}
const damage=(from:number,to:number,n=1,name='杀')=>({k:'damage',from,to,n,name})
test('火 · 典韦强袭弃武器后重算距离，失体力代价与普通伤害分开',()=>{
  const g=arena('典韦'),w=give(g,0,'麒麟弓','equip');start(g)
  choose(g,'skill:强袭',c(w));assert.ok(!choices(g).includes('target:2'));choose(g,'cancel','skill:强袭','lose','target:2')
  assert.equal(g.players[0].hp,3);assert.equal(g.players[2].hp,3);assert.ok(!choices(g).includes('skill:强袭'));assert.ok(g.players[0].equip.includes(w))
})
test('火 · 荀彧驱虎同时亮点并归属伤害，节命逐点补牌最多五张',()=>{
  const g=arena('荀彧'),a=rank(g,0,12),b=rank(g,1,3);start(g);choose(g,'skill:驱虎','target:1',c(a))
  assert.equal(view(g,1).players[0].handCount,1)
  assert.equal(view(g,1).players[0].hand,undefined);assert.ok(!JSON.stringify(humanDecision(g,getDecision(g)!)).includes('"selected":['+a+']'))
  choose(g,c(b),'target:2');assert.equal(g.players[2].hp,3);assert.equal(g.events?.findLast(e=>e.type==='damage')?.from,1)
  const h=arena('荀彧');h.players[4].maxHp=8;run(h,damage(1,0,2))
  choose(h,'target:4','target:0');assert.equal(h.players[4].hand.length,5);assert.equal(h.players[0].hand.length,3)
})
test('火 · 太史慈天义拼点赢后增距、增目标和次数；平点禁使用杀而仍可打出',()=>{
  for(const won of [false,true]){
    const g=arena('太史慈'),a=rank(g,0,won?10:6),b=rank(g,1,6),s=give(g,0,'杀'),s2=give(g,0,'杀');start(g)
    choose(g,'skill:天义','target:1',c(a),c(b))
    if(won){assert.equal(attackRange(g,0),g.edition==='mobile'?1:Infinity);choose(g,c(s),'seat:2','seat:3',c(s2),'seat:2','confirm')
      assert.equal(g.players[2].hp,2);assert.equal(g.players[3].hp,3);assert.ok(g.turn.tianyiBonusUsed)}
    else {assert.ok(!choices(g).includes(c(s)));g.decision=null;g.stack=[];run(g,{k:'response',seat:0,name:'杀',success:[],failure:[]});assert.ok(choices(g).includes(c(s)))}
  }
})
test('火 · 袁绍乱击同花色两张、血裔限存活群将与主公',()=>{
  const g=arena('袁绍','华佗','吕布'),a=rank(g,0,1);const match=g.pile.find(i=>g.cards[i].suit===g.cards[a].suit)!
  remove(g,match);g.players[0].hand.push(match);const other=give(g,0,'桃','hand',g.cards[a].suit==='红桃'?'方块':'红桃')
  start(g);choose(g,'skill:乱击',c(a));assert.ok(!choices(g).includes(c(other)));choose(g,c(match));assert.equal(g.players[1].hp,2)
  assert.equal(fireHandLimit(g,0),g.players[0].hp+4);g.players[2].alive=false;assert.equal(fireHandLimit(g,0),g.players[0].hp+2)
  g.players[0].role='忠臣';assert.equal(fireHandLimit(g,0),g.players[0].hp);conserved(g)
})
test('火 · 颜良文丑双雄替代摸牌、获得最终判定牌并只转异色手牌',()=>{
  const g=arena('颜良文丑');const id=rig(g,'红桃'),black=give(g,0,'杀','hand','黑桃')
  run(g,{k:'drawPhase',seat:0});choose(g,'invoke');assert.ok(g.players[0].hand.includes(id));assert.equal(g.players[0].hand.length,2)
  start(g);assert.ok(!choices(g).includes('shuangxiong:'+id));choose(g,'shuangxiong:'+black,'seat:1');assert.equal(g.players[1].hp,3)
})
test('火 · 庞德马术提供距离；猛进只能弃手牌或装备，公开区与盲选分离',()=>{
  const g=arena('庞德'),s=give(g,0,'杀'),d=give(g,2,'闪'),h=give(g,2,'桃'),m=give(g,2,'的卢','equip')
  // Use an adjacent victim when the plus horse cancels 马术; the seat at distance two remains reachable without it.
  remove(g,m);g.players[2].equip=[];g.pile.push(m);give(g,2,'闪电','judge')
  start(g);choose(g,c(s),'seat:2',c(d));assert.deepEqual(choices(g),['hand','pass']);choose(g,'hand');assert.ok(g.discard.includes(h));assert.equal(g.players[2].hp,4)
})
test('火 · 卧龙诸葛亮八阵、看破及火计；火攻必须亮牌后弃同花色',()=>{
  const g=arena('卧龙诸葛亮');rig(g,'红桃');run(g,{k:'response',seat:0,name:'闪',success:[{k:'message',text:'挡住'}],failure:[]});choose(g,'skill:八阵');assert.equal(g.log.at(-1),'挡住')
  const b=give(g,0,'杀','hand','黑桃');run(g,{k:'response',seat:0,name:'无懈可击',success:[],failure:[]});choose(g,c(b));assert.ok(g.discard.includes(b))
  const cost=give(g,0,'桃','hand','红桃'),match=give(g,0,'闪','hand','方块'),shown=give(g,1,'杀','hand','方块');start(g)
  choose(g,'huoji:'+cost,'seat:1',c(shown),c(match));assert.equal(g.players[1].hp,3);assert.ok(g.players[1].hand.includes(shown))
})
test('火 · 庞统连环双目标与属性传导、重铸、涅槃限一次且复原牌区',()=>{
  const g=arena('庞统'),clubs=give(g,0,'杀','hand','梅花'),second=give(g,0,'杀','hand','梅花')
  start(g);choose(g,'lianhuan:'+clubs,'seat:2','seat:1');assert.ok(g.players[1].flags.chained&&g.players[2].flags.chained)
  choose(g,'recast:'+second,'end');run(g,{...damage(3,1),nature:'fire'});assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3)
  const h=arena('庞统');const item=give(h,0,'绝影','equip');h.players[0].flags.flipped=true;h.players[0].flags.chained=true
  run(h,damage(1,0,4));choose(h,'skill:涅槃');assert.equal(h.players[0].hp,3);assert.equal(h.players[0].hand.length,3)
  assert.ok(h.discard.includes(item));assert.equal(h.players[0].flags.chained,false);assert.equal(h.players[0].flags.flipped,false);assert.ok(h.players[0].flags.nirvanaUsed)
})
test('林 · 曹丕行殇先于奖惩、不获取判定牌；放逐与颂威按时机生效',()=>{
  const g=arena('曹丕');const h=give(g,1,'闪'),e=give(g,1,'的卢','equip'),j=give(g,1,'闪电','judge')
  run(g,damage(2,1,4));choose(g,'invoke');assert.deepEqual(g.players[0].hand,[h,e]);assert.ok(g.discard.includes(j));assert.equal(g.players[2].hand.length,3)
  run(g,damage(2,0));choose(g,'target:3');assert.equal(g.players[3].hand.length,1);assert.ok(g.players[3].flags.flipped)
  rig(g,'黑桃');run(g,{k:'judge',seat:2,then:{k:'message',text:'判定完成'}});choose(g,'invoke');assert.equal(g.players[0].hand.length,3)
})
test('林 · 徐晃断粮限制黑色基本与装备、距离两格，非梅花跳过摸牌',()=>{
  const g=arena('徐晃'),id=give(g,0,'杀','hand','黑桃'),bad=give(g,0,'决斗','hand','黑桃')
  start(g);assert.ok(!choices(g).includes('duanliang:'+bad));choose(g,'duanliang:'+id,'seat:2','end')
  assert.ok(g.players[2].judge.includes(id));rig(g,'红桃');run(g,{k:'delayed',seat:2,card:id},{k:'drawPhase',seat:2});assert.ok(g.turn.skipDraw);assert.equal(g.players[2].hand.length,0)
})
test('林 · 孟获与祝融免疫南蛮，孟获承担伤害来源，祝融获得完整结算的南蛮',()=>{
  const g=arena('','孟获','祝融');const nan=give(g,0,'南蛮入侵');start(g);choose(g,c(nan))
  assert.equal(g.players[1].hp,4);assert.equal(g.players[2].hp,4);assert.ok(g.players[2].hand.includes(nan))
  assert.deepEqual(g.events!.filter(e=>e.type==='damage').map(e=>e.from),[1,1]);conserved(g)
  const h=arena('孟获');h.players[0].hp=2;rig(h,'黑桃');rig(h,'红桃');run(h,{k:'drawPhase',seat:0});choose(h,'invoke')
  assert.equal(h.players[0].hp,3);assert.equal(h.players[0].hand.length,1);assert.equal(h.cards[h.players[0].hand[0]].suit,'黑桃')
})
test('林 · 祝融烈刃拼点获胜后获得对手剩余一张；未赢无法获得',()=>{
  for(const win of [true,false]){
    const g=arena('祝融'),a=rank(g,0,win?12:2),b=rank(g,1,6),equip=give(g,1,'的卢','equip')
    run(g,damage(0,1));choose(g,'invoke',c(a),c(b));if(win)choose(g,'equip:'+equip)
    assert.equal(g.players[0].hand.includes(equip),win)
  }
})
test('林 · 孙坚英魂任选摸弃分支，弃牌方不能弃判定牌',()=>{
  for(const kind of ['draw-many','discard-many']){
    const g=arena('孙坚');g.players[0].hp=2;const eq=give(g,1,'的卢','equip');const j=give(g,1,'闪电','judge')
    run(g,{k:'forestSoul',seat:0});choose(g,'target:1',kind);assert.ok(!choices(g).includes(c(j)));choose(g,c(eq))
    if(kind==='discard-many')choose(g,c(g.players[1].hand[0]));assert.equal(g.players[1].hand.length,kind==='draw-many'?2:0)
  }
})
test('林 · 鲁肃好施强制赠半手且仅可选最少者；缔盟等价交换两人手牌',()=>{
  const g=arena('鲁肃');rank(g,0,8);rank(g,0,9);const a=rank(g,2,4),b=rank(g,2,5)
  run(g,{k:'drawPhase',seat:0});choose(g,'invoke');assert.ok(!choices(g).includes('target:2'));choose(g,'target:1')
  for(const id of g.players[0].hand.slice(0,3))pick(g,c(id))
  assert.equal(g.players[0].hand.length,3);assert.equal(g.players[1].hand.length,3)
  const was=[...g.players[1].hand];start(g);choose(g,'skill:缔盟','target:1','target:2',c(g.players[0].hand[0]))
  assert.deepEqual(g.players[1].hand,[a,b]);assert.deepEqual(g.players[2].hand,was);assert.ok(g.turn.dimeng);conserved(g)
})
for (const breakthrough of [false,true]) test(breakthrough
  ? '身份#284 酒池/肉林/崩坏/暴虐 · 酒杀命中免崩坏，保留两闪、主公回血和自救'
  : '林 · 董卓酒池自救和增伤、肉林两闪、崩坏二择、同势力暴虐黑桃回血',()=>{
  const print=(g:Game)=>{
    if(breakthrough){
      g.edition='mobile'
      Object.assign(g.players[0], {hero:'界董卓',heroId:'mobile:identity:284'})
    }
  }
  const g=arena('董卓','大乔'),wine=give(g,0,'杀','hand','黑桃'),s=give(g,0,'杀'),d=give(g,1,'闪')
  print(g)
  start(g);choose(g,'jiuchi:'+wine,c(s),'seat:1')
  if(getDecision(g)?.prompt.includes('流离'))choose(g,'pass')
  assert.match(getDecision(g)!.prompt,/2张闪/);choose(g,c(d));assert.equal(g.players[1].hp,1)
  choose(g,'end');run(g,{k:'endPhase',seat:0})
  if(breakthrough){
    assert.equal(g.decision,null)
    assert.equal(g.players[0].maxHp,8)
    delete g.turn.jieJiuchiSafe
    run(g,{k:'forestDecay',seat:0});choose(g,'max')
  } else choose(g,'max')
  assert.equal(g.players[0].maxHp,7)
  g.players[0].hp=5;g.players[2].faction='群';rig(g,'黑桃');run(g,damage(2,3));choose(g,'invoke');assert.equal(g.players[0].hp,6)
  const h=arena('董卓');print(h);h.players[0].hp=1;const w=give(h,0,'决斗','hand','黑桃');run(h,damage(1,0));choose(h,'jiuchi:'+w);assert.equal(h.players[0].hp,1)
})
test('林 · 贾诩完杀隔离求桃、帷幕剔除黑锦囊目标、乱武限定且击杀归属正确',()=>{
  const g=arena('贾诩');const peach=give(g,2,'桃');g.players[1].hp=1;run(g,damage(0,1))
  assert.equal(g.players[1].alive,false);assert.ok(g.players[2].hand.includes(peach))
  const h=arena('','贾诩');give(h,1,'杀');const black=give(h,0,'过河拆桥','hand','黑桃'),nan=give(h,0,'南蛮入侵');start(h)
  assert.ok(!choices(h).includes(c(black)));choose(h,c(nan));assert.equal(h.players[1].hp,3)
  const t=arena('贾诩');start(t);choose(t,'skill:乱武')
  for(let i=1;i<5;i++)choose(t,'pass')
  assert.ok(t.players.slice(1).every(p=>p.hp===3));assert.ok(!choices(t).includes('skill:乱武'))
})
