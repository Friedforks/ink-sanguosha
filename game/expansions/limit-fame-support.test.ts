import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, run, table } from '../card-test-support'
import { getDecision, view } from '../engine'
import { discard, remove } from '../shared'
import { ruleFor } from '../military'
import type { Game, Task } from '../types'

function setup(hero:string) {
  const g=table()
  g.ruleset='all'
  g.players[0].hero=hero
  return g
}
function go(g:Game,...tasks:Task[]) {g.stack=[];g.decision=null;run(g,...tasks)}
const options=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
const choose=(g:Game,card:number)=>pick(g,'card:'+card)
const target=(g:Game,to:number)=>pick(g,'target:'+to)
const damage=(from:number,to:number,n=1)=>({k:'damage',from,to,n,name:'杀'})
const trick=(g:Game,id:number)=>['锦囊','延时'].includes(ruleFor(g.cards[id].name).type)

test('界甘露选自己时无装备差限制；选其他两人继续比较体力差，原版保持原限制',()=>{
  for(const hero of ['界吴国太','吴国太']){
    const g=setup(hero),a=give(g,2,'八卦阵','equip'),b=give(g,2,'雌雄双股剑','equip')
    go(g,{k:'play',seat:0});pick(g,'skill:甘露');target(g,1)
    assert.ok(!options(g).includes('target:2'))
    go(g,{k:'play',seat:0});pick(g,'skill:甘露');target(g,0)
    assert.equal(options(g).includes('target:2'),hero==='界吴国太')
    if(hero==='界吴国太'){
      target(g,2)
      assert.deepEqual(g.players[0].equip,[a,b]);assert.deepEqual(g.players[2].equip,[])
      assert.ok(!options(g).includes('skill:甘露'))
    }
  }
})

test('界补益向他人展示随机手牌，自救指定手牌；基本牌保留，非基本牌弃置并救回',()=>{
  const g=setup('界吴国太'),basic=give(g,1,'杀'),savior=give(g,2,'桃')
  g.players[1].hp=0
  go(g,{k:'dying',to:1,savers:[2]});pick(g,'hand')
  assert.equal(g.players[1].hp,0);assert.deepEqual(g.players[1].hand,[basic]);choose(g,savior)
  const self=give(g,0,'无中生有')
  g.players[0].hp=0;go(g,{k:'dying',to:0,savers:[0]});choose(g,self)
  assert.equal(g.players[0].hp,1);assert.ok(g.discard.includes(self))
  assert.ok(g.reveals?.some(r=>r.title==='补益'&&r.cards.some(c=>c.id===self)))
})

test('界节钺可交装备；由受赠者保留手牌和一件装备，判定区不参与，两类都不得取消',()=>{
  const g=setup('界于禁'),gift=give(g,0,'雌雄双股剑','equip')
  const hand=give(g,2,'杀'),a=give(g,2,'的卢','equip'),b=give(g,2,'八卦阵','equip'),j=give(g,2,'乐不思蜀','judge')
  go(g,{k:'endPhase',seat:0});choose(g,gift);target(g,2)
  assert.deepEqual(g.players[0].equip,[]);assert.ok(g.players[2].hand.includes(gift))
  pick(g,'retain');assert.equal(g.decision?.seat,2);assert.ok(!options(g).includes('pass'));choose(g,gift)
  choose(g,b);assert.deepEqual(g.players[2].hand,[gift]);assert.deepEqual(g.players[2].equip,[b]);assert.deepEqual(g.players[2].judge,[j])
  assert.ok(g.discard.includes(hand)&&g.discard.includes(a));assert.equal(g.players[0].hand.length,0)
})

test('界节钺可令于禁摸三或在手牌只有获赠牌、装备为空时零弃牌；普通于禁不能以装备支付',()=>{
  for(const branch of ['draw','retain']){
    const g=setup('界于禁'),gift=give(g,0,'杀')
    go(g,{k:'endPhase',seat:0});choose(g,gift);target(g,1);pick(g,branch)
    assert.deepEqual(g.players[1].hand,[gift]);assert.equal(g.players[0].hand.length,branch==='draw'?3:0)
  }
  const g=setup('于禁');give(g,0,'八卦阵','equip')
  go(g,{k:'endPhase',seat:0});assert.equal(g.decision,null)
})

test('界眩惑替代通常摸牌，受赠者可接受法正指定的合法目标并消耗真实杀；可指定法正',()=>{
  const g=setup('界法正'),slash=give(g,1,'杀')
  go(g,{k:'drawPhase',seat:0});target(g,1)
  assert.deepEqual(options(g).sort(),['target:0','target:2'])
  target(g,2);assert.equal(g.decision?.seat,1);choose(g,slash)
  assert.equal(g.players[2].hp,3);assert.equal(g.players[1].hand.length,2);assert.equal(g.players[0].hand.length,0)
  assert.ok(g.discard.includes(slash))
  go(g,{k:'drawPhase',seat:0});pick(g,'pass');assert.equal(g.players[0].hand.length,2)
  g.turn.skipDraw=true;go(g,{k:'drawPhase',seat:0});assert.equal(g.decision,null);assert.equal(g.players[0].hand.length,2)
})

test('界眩惑被拒后从手牌与装备中一并获得两张；隐蔽手牌匿名，恩怨可选择让来源摸一',()=>{
  const g=setup('界法正'),a=give(g,1,'八卦阵','equip'),b=give(g,1,'的卢','equip')
  give(g,1,'杀')
  go(g,{k:'drawPhase',seat:0});target(g,1);target(g,0);pick(g,'pass')
  assert.deepEqual(options(g),['hand','card:'+a,'card:'+b])
  pick(g,'hand');assert.equal(g.players[0].hand.length,0);choose(g,b)
  assert.equal(g.players[0].hand.length,2);assert.ok(g.players[0].hand.includes(b))
  assert.equal(g.decision?.seat,0);assert.equal(g.decision?.skillContext?.skill,'恩怨')
  const size=g.players[1].hand.length;pick(g,'invoke');assert.equal(g.players[1].hand.length,size+1);assert.equal(g.decision,null)
})

test('恩怨按同来源单批次判断，独立单张给牌不累计；三张仁德、交换手牌分别只询问一次',()=>{
  const g=setup('界法正'),a=give(g,1,'杀'),b=give(g,1,'闪')
  go(g,{k:'moveHand',to:0,card:a},{k:'moveHand',to:0,card:b});assert.equal(g.decision,null)
  const gifts=['桃','闪','杀'].map(n=>give(g,1,n))
  go(g,{k:'genBuild',seat:1,s:'仁德',ids:gifts,chosen:[0],paid:true});assert.equal(getDecision(g)?.seat,0);pick(g,'pass');assert.equal(g.decision,null)
  give(g,2,'杀');give(g,2,'闪');go(g,{k:'forestExchange',seat:1,first:0,other:2,ids:[]})
  assert.equal(getDecision(g)?.seat,0);pick(g,'invoke');assert.equal(g.decision,null)
})

test('界恩怨每点实伤独立可选，黑手牌可交；体力流失、无来源伤害、他人回复均不触发',()=>{
  const g=setup('界法正'),black=give(g,1,'杀','hand','黑桃')
  go(g,damage(1,0,2));pick(g,'pass');pick(g,'invoke')
  assert.equal(g.decision?.seat,1);choose(g,black);assert.deepEqual(g.players[0].hand,[black])
  go(g,{k:'heal',from:1,to:0,n:2});assert.equal(g.players[1].hand.length,0)
  go(g,{k:'loseHp',from:1,to:0,n:1},{k:'damage',to:0,n:1});assert.equal(g.decision,null)
  go(g,damage(1,0));pick(g,'invoke');pick(g,'lose');assert.equal(g.players[1].hp,3)
})

test('一级界酒诗只有受伤翻回才取牌，普通曹植不取；不能重复翻回获牌',()=>{
  for(const hero of ['界曹植','曹植']){
    const g=setup(hero)
    go(g,{k:'play',seat:0});pick(g,'skill:酒诗')
    assert.equal(g.players[0].flags.flipped,true);assert.equal(g.players[0].hand.length,0)
    go(g,damage(1,0));pick(g,'invoke')
    assert.equal(g.players[0].flags.flipped,false);assert.equal(g.players[0].hand.length,hero==='界曹植'?1:0)
    if(hero==='界曹植')assert.ok(trick(g,g.players[0].hand[0]))
    go(g,{k:'fameFlipUp',seat:0});assert.equal(g.players[0].hand.length,hero==='界曹植'?1:0)
  }
})

test('成章累计实际造成及受到的伤害，七点在准备阶段觉醒一次；体力流失不计',()=>{
  const g=setup('界曹植')
  go(g,damage(0,1,2),damage(2,0,2),damage(0,2,2),{k:'loseHp',to:3,n:1})
  go(g,{k:'jieAwaken',seat:0});assert.equal(g.players[0].flags.jieChengzhang,undefined)
  assert.ok(view(g,null).players[0].skillState?.some(s=>s.includes('6 / 7')))
  go(g,damage(0,3));assert.equal(g.players[0].flags.jieChengzhang,undefined)
  go(g,{k:'turnPreparation',seat:0})
  assert.equal(g.players[0].flags.jieChengzhang,true);assert.equal(g.players[0].hp,3);assert.equal(g.players[0].hand.length,3)
  assert.ok(view(g,null).players[0].skillState?.some(s=>s.includes('酒诗已升级')))
  go(g,{k:'jieAwaken',seat:0});assert.equal(g.players[0].hp,3);assert.equal(g.players[0].hand.length,3)
})

test('成章后二级酒诗每次翻面获得随机锦囊、可取延时锦囊；伤后翻正不重复，牌堆无锦囊不洗弃牌堆',()=>{
  const g=setup('界曹植'),p=g.players[0];p.flags.jieChengzhang=true
  const delayed=find(g,'闪电')
  for(const id of [...g.pile])if(id!==delayed&&trick(g,id)){remove(g,id);g.discard.push(id)}
  go(g,{k:'play',seat:0});pick(g,'skill:酒诗');assert.deepEqual(p.hand,[delayed])
  const n=g.discard.length
  go(g,damage(1,0));pick(g,'invoke')
  assert.equal(p.flags.flipped,false);assert.deepEqual(p.hand,[delayed]);assert.equal(g.discard.length,n)
  const h=setup('界曹植');h.players[0].flags.jieChengzhang=true
  go(h,{k:'forestFlip',seat:2,to:0,n:0})
  assert.equal(h.players[0].hand.length,1);assert.ok(trick(h,h.players[0].hand[0]))
  go(h,damage(1,0));pick(h,'invoke');assert.equal(h.players[0].hand.length,2)
})

test('落英只从弃置和已进入弃牌堆的判定收梅花，其他角色替换旧装备不触发',()=>{
  const g=setup('界曹植'),id=give(g,1,'八卦阵','equip','梅花')
  discard(g,id,'move');run(g);assert.equal(g.decision,null)
  const club=give(g,1,'杀','hand','梅花');discard(g,club);run(g);pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(club))
  const judge=find(g,'杀','梅花');remove(g,judge);g.pile.push(judge)
  go(g,{k:'judge',seat:1,then:{k:'message',text:'判定结束'}});pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(judge))
})

test('曹植正面受伤至濒死以酒诗自救，不会为同一击再翻正；手牌被雄乱封锁仍可无牌用酒',()=>{
  for(const hero of ['界曹植','曹植']){
    const g=setup(hero),p=g.players[0]
    g.active=1;g.turn.xiongluanTo=0;p.hp=1;give(g,0,'桃')
    go(g,damage(1,0));assert.deepEqual(options(g),['skill:酒诗','pass'])
    pick(g,'skill:酒诗');assert.equal(p.hp,1);assert.equal(p.flags.flipped,true);assert.equal(g.decision,null)
    assert.equal(p.hand.length,1)
  }
})

test('界曹植二级酒诗在回合开始翻回正面、跳过该回合时仍取得一张锦囊',()=>{
  const g=setup('界曹植'),p=g.players[0]
  p.flags.jieChengzhang=true;p.flags.flipped=true
  go(g,{k:'startTurn',seat:0})
  assert.equal(g.active,1);assert.equal(p.flags.flipped,false)
  assert.equal(p.hand.length,1);assert.ok(trick(g,p.hand[0]))
})
