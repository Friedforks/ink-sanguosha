import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, run, table } from '../card-test-support'
import { cardOptions, playable } from '../cards'
import { getDecision, view } from '../engine'
import { fireHandLimit } from '../fire'
import { journal, describeCard } from '../match-memory'
import { discard, remove } from '../shared'
import type { Game, Task } from '../types'

function setup(hero:string,seat=0){
  const g=table(5,'identity')
  g.ruleset='all';g.players[seat].hero=hero
  return g
}
function go(g:Game,...tasks:Task[]){g.decision=null;g.stack=[];run(g,...tasks)}
function ids(g:Game){return getDecision(g)?.options.map(o=>o.id)??[]}
const card=(g:Game,id:number)=>pick(g,'card:'+id)
const target=(g:Game,seat:number)=>pick(g,'target:'+seat)

test('界徐盛借刀时发动破军，点选随机手牌和公开装备后一起扣置，并在当前回合结束后归还到手牌',()=>{
  const g=setup('界徐盛');g.active=4;g.phase='结束阶段'
  const slash=give(g,0,'杀'),secret=give(g,1,'闪'),armor=give(g,1,'仁王盾','equip')
  g.players[1].hp=3
  go(g,{k:'response',seat:0,name:'杀',useSlashTo:1,success:[{k:'cardFollowSlash',from:0,to:1}],failure:[]})
  card(g,slash)
  assert.deepEqual(ids(g),['hand','card:'+armor,'pass'])
  assert.ok(!JSON.stringify(getDecision(g)).includes(desc(g,secret)))
  pick(g,'hand');assert.deepEqual(g.players[1].hand,[secret]);card(g,armor)
  assert.deepEqual(new Set(g.players[1].flags.mobileArmy),new Set([secret,armor]))
  assert.equal(g.players[1].hp,1);assert.equal(view(g,0).players[1].hand,undefined)
  const visible=journal(g).rows.filter(row=>row[0]===0||row[0]===-1)
  assert.ok(!JSON.stringify(visible).includes(describeCard(g,secret)))
  const raid=view(g,null).events.find(e=>e.type==='skill'&&e.label==='破军')!
  assert.equal(raid.amount,2)
  assert.deepEqual(Object.keys(raid).sort(),['amount','from','label','publicOrder','seq','to','type'])
  assert.equal(typeof raid.publicOrder,'number')
  assert.ok(!g.reveals?.some(r=>r.cards.some(c=>c.id===secret)))
  go(g,{k:'nextTurn',seat:4})
  assert.deepEqual(new Set(g.players[1].hand),new Set([secret,armor]));assert.deepEqual(g.players[1].equip,[])
  assert.ok(g.log.some(line=>line.includes('收回破军扣置的2张')))
  function desc(g:Game,id:number){return g.cards[id].name+'（'+g.cards[id].suit}
})

test('破军按体力限制张数，允许主动少扣；标徐盛回合外不能扣牌或加伤',()=>{
  const g=setup('界徐盛'),victim=g.players[1];victim.hp=2
  give(g,1,'桃');give(g,1,'顺手牵羊');give(g,1,'过河拆桥')
  go(g,{k:'slash',from:0,to:1});pick(g,'hand');pick(g,'done')
  assert.equal(victim.flags.mobileArmy.length,1);assert.equal(victim.hand.length,2);assert.equal(victim.hp,1)
  victim.hp=2;const extra=give(g,1,'桃')
  go(g,{k:'slash',from:0,to:1});pick(g,'hand');pick(g,'hand')
  assert.equal(victim.flags.mobileArmy.length,3);assert.equal(victim.hand.length,1)
  assert.ok(victim.hand.includes(extra)||victim.flags.mobileArmy.includes(extra))
  const base=setup('徐盛');base.active=4
  give(base,1,'桃');go(base,{k:'slash',from:0,to:1})
  assert.equal(base.players[1].hp,3);assert.equal(base.players[1].flags.mobileArmy,undefined)
})

test('界徐盛分别比较双方手牌和装备；两项相等可加伤，任一超出即不加，弃发动仍可加伤',()=>{
  for(const [ownHands,otherHands,ownEquip,otherEquip,damage] of [[0,0,0,0,2],[2,1,0,1,1],[1,2,1,0,1],[1,1,1,1,2]]){
    const g=setup('界徐盛')
    for(let i=0;i<ownHands;i++)give(g,0,'杀')
    for(let i=0;i<otherHands;i++)give(g,1,'杀')
    if(ownEquip)give(g,0,'赤兔','equip')
    if(otherEquip)give(g,1,'的卢','equip')
    go(g,{k:'slash',from:0,to:1});if(ids(g).includes('pass'))pick(g,'pass')
    assert.equal(g.players[1].hp,4-damage)
    go(g,{k:'damage',name:'决斗',n:1,from:0,to:1});assert.equal(g.players[1].hp,3-damage)
  }
})

test('界徐盛的元素杀传导保留原伤害，非目标不重新破军；方天每个直接目标可以独立扣牌和加伤',()=>{
  const g=setup('界徐盛');g.players[1].flags.chained=g.players[2].flags.chained=true
  go(g,{k:'slash',from:0,to:1,nature:'fire'})
  assert.deepEqual(g.players.slice(1,3).map(p=>p.hp),[2,2])
  assert.equal(g.events?.filter(e=>e.type==='skill'&&e.label==='破军').length,1)
  const h=setup('界徐盛'),c=give(h,0,'杀');give(h,0,'方天画戟','equip')
  give(h,1,'闪');give(h,2,'闪')
  go(h,{k:'play',seat:0});card(h,c);pick(h,'seat:1');pick(h,'seat:2');pick(h,'confirm')
  pick(h,'hand');pick(h,'hand')
  assert.deepEqual(h.players.slice(1,3).map(p=>p.hp),[2,2])
  assert.deepEqual(h.players.slice(1,3).map(p=>p.flags.mobileArmy.length),[1,1])
})

test('界徐盛扣装备会触发失装效果；扣牌人在回合结束前死亡时，扣牌随其余牌一起进入弃牌堆',()=>{
  const g=setup('界徐盛');g.players[1].hero='孙尚香';g.players[1].hp=1
  const armor=give(g,1,'仁王盾','equip')
  go(g,{k:'slash',from:0,to:1});card(g,armor)
  assert.equal(g.decision?.skillContext?.skill,'枭姬');pick(g,'pass')
  assert.ok(!g.players[1].alive);assert.ok(g.discard.includes(armor));assert.ok(!g.players[1].flags.mobileArmy)
})

test('界高顺陷阵，自己的酒和属性杀拼点也令杀整回合不计上限；赢、平都按自己的牌判定',()=>{
  for(const [name,rank,exempt] of [['酒',13,true],['雷杀',7,true],['桃',13,false]] as const){
    const g=setup('界高顺'),a=give(g,0,name),b=give(g,2,'杀')
    g.cards[a].rank=rank;g.cards[b].rank=7
    const slash=give(g,0,'火杀'),wine=give(g,0,'酒'),heal=give(g,0,'桃'),dodge=give(g,0,'闪')
    g.players[0].hp=1
    go(g,{k:'play',seat:0});pick(g,'skill:陷阵');target(g,2);card(g,a);card(g,b)
    assert.equal(!!g.turn.mobileUseNoSlash,rank===7);assert.equal(!ids(g).includes('skill:陷阵'),true)
    assert.equal(fireHandLimit(g,0),exempt?3:1)
    pick(g,'end');assert.equal(g.turn.mobileDuelTarget,undefined);assert.equal(g.turn.mobileUseNoSlash,undefined)
    go(g,{k:'discardPhase',seat:0})
    assert.deepEqual(new Set(ids(g)),new Set((exempt?[heal,dodge]:[slash,wine,heal,dodge]).map(id=>'card:'+id)))
  }
})

test('陷阵胜只对目标免距离、次数和防具；失败仍能为南蛮打出杀，但不能因借刀而使用杀',()=>{
  const g=setup('界高顺'),a=give(g,0,'桃'),b=give(g,2,'闪'),c=give(g,0,'杀')
  g.cards[a].rank=13;g.cards[b].rank=1;give(g,2,'藤甲','equip');give(g,1,'仁王盾','equip')
  go(g,{k:'play',seat:0});pick(g,'skill:陷阵');target(g,2);card(g,a);card(g,b)
  g.turn.slashes=1;go(g,{k:'play',seat:0});card(g,c);assert.deepEqual(ids(g),['seat:2','cancel'])
  pick(g,'seat:2');assert.equal(g.players[2].hp,3)
  go(g,{k:'cardEffect',from:0,to:2,name:'南蛮入侵'});assert.equal(g.players[2].hp,2)
  go(g,{k:'damage',from:0,to:2,name:'火攻',nature:'fire'});assert.equal(g.players[2].hp,1)
  const h=setup('界高顺');give(h,0,'酒');h.turn.mobileUseNoSlash=true
  go(h,{k:'response',seat:0,name:'杀',respondOnly:true,success:[],failure:[]});assert.ok(ids(h).some(o=>o.startsWith('card:')))
  go(h,{k:'response',seat:0,name:'杀',useSlashTo:1,success:[{k:'cardFollowSlash',from:0,to:1}],failure:[]})
  assert.deepEqual(ids(h),[])
})

test('界禁酒仅减去实际酒增伤，保留破军、古锭刀；本人可用酒当杀且不能用酒自救',()=>{
  const g=setup('界高顺',1);g.players[0].hero='界徐盛'
  g.players[1].hp=g.players[1].maxHp=7;give(g,0,'古锭刀','equip');g.turn.wine=2
  go(g,{k:'slash',from:0,to:1});assert.equal(g.players[1].hp,4)
  const wine=give(g,1,'酒');go(g,{k:'response',seat:1,name:'桃',dyingSeat:1,success:[],failure:[]})
  assert.ok(!ids(g).includes('card:'+wine))
  go(g,{k:'response',seat:1,name:'杀',success:[],failure:[]});card(g,wine);assert.ok(g.discard.includes(wine))
})

test('界高顺回合禁止其他角色使用实体酒、酒池、酒诗和醇醪；仍可自救用桃，别人的回合恢复用酒',()=>{
  const g=setup('界高顺');g.players[1].hero='曹植';g.players[2].hero='董卓';g.players[3].hero='程普'
  const wine=give(g,1,'酒'),peach=give(g,1,'桃'),spade=give(g,2,'杀','hand','黑桃'),brew=give(g,3,'杀')
  remove(g,brew);g.players[3].flags.mobileBrews=[brew]
  assert.ok(!playable(g,1,'酒',[wine]))
  go(g,{k:'response',seat:2,name:'桃',dyingSeat:2,success:[],failure:[]});assert.ok(!ids(g).includes('jiuchi:'+spade))
  g.players[1].hp=0;go(g,{k:'dying',to:1,savers:[1]});assert.deepEqual(ids(g),['card:'+peach,'pass'])
  card(g,peach);assert.deepEqual(g.players[3].flags.mobileBrews,[brew]);assert.equal(g.players[1].hp,1)
  g.active=2;go(g,{k:'response',seat:1,name:'桃',dyingSeat:1,success:[],failure:[]})
  assert.ok(ids(g).includes('skill:酒诗'));assert.ok(ids(g).includes('card:'+wine))
  assert.ok(cardOptions(g,0).every(o=>!o.label.includes('酒自救')))
})

test('界凌统旋风可以移动第三人的装备，排除自己、原持有者、已占或废除的装备栏，并触发真正的失装',()=>{
  const g=setup('界凌统');g.players[1].hero='孙尚香'
  const self=give(g,0,'赤兔','equip'),armor=give(g,1,'八卦阵','equip')
  give(g,2,'仁王盾','equip');g.players[3].flags.closedSlots=['防具']
  discard(g,self);run(g);assert.deepEqual(ids(g),['strip','move','pass']);pick(g,'move')
  assert.ok(!ids(g).includes('target:0'));target(g,1);card(g,armor);assert.deepEqual(ids(g),['target:4']);target(g,4)
  assert.equal(g.decision?.skillContext?.skill,'枭姬');pick(g,'invoke')
  assert.deepEqual(g.players[1].equip,[]);assert.equal(g.players[1].hand.length,2);assert.deepEqual(g.players[4].equip,[armor])
})

test('界凌统在弃牌阶段弃两张触发一次，可从同一人或两人各弃一；只有一张时不触发',()=>{
  for(const same of [true,false]){
    const g=setup('界凌统');g.players[0].hp=1
    const [a,b]=[give(g,0,'闪'),give(g,0,'桃')];give(g,0,'桃')
    const x=give(g,1,'无中生有'),y=give(g,same?1:2,'借刀杀人')
    go(g,{k:'discardPhase',seat:0});card(g,a);card(g,b);pick(g,'strip');target(g,1);pick(g,'hand');target(g,same?1:2);pick(g,'hand')
    assert.ok(g.discard.includes(x)&&g.discard.includes(y));assert.deepEqual(ids(g),[])
  }
  const h=setup('界凌统');h.players[0].hp=1;const d=give(h,0,'桃');give(h,0,'闪');give(h,1,'杀')
  go(h,{k:'discardPhase',seat:0});card(h,d);assert.deepEqual(ids(h),[])
})
