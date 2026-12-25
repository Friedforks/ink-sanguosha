import test from 'node:test'
import assert from 'node:assert/strict'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { effectiveSuit,order } from '../game/shared'
import { canSlash,distance,targets } from '../game/cards'
import { ruleFor } from '../game/military'
import { view } from '../game/engine'
import { mercyCards } from '../game/expansions/frontier/east/mercy'

test('身份#568 五灵 · 自排顺序，虎只增伤单目标牌，熊每回合防止一点，鹤猿鹿依次生效后结束',()=>{
  const g=arena(568)
  run(g,{k:'play',seat:0})
  choose(g,'skill:五灵','target:1','spirit:虎','spirit:熊','spirit:鹤','spirit:猿','spirit:鹿','skill:五灵')
  assert.ok(!ids(g).includes('target:1'))
  choose(g,'pass','end')
  play(g,give(g,1,'杀'),1);pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  const prepare=(otherwise?:()=>void)=>{
    g.turn={slashes:0,skipDraw:true};g.active=1;g.phase='准备阶段'
    run(g,{k:'turnPreparation',seat:1})
    otherwise?.()
    g.stack=[];g.decision=null
  }
  prepare()
  run(g,{k:'damage',name:'杀',from:2,to:1,n:1},{k:'damage',name:'杀',from:2,to:1,n:1})
  assert.equal(g.players[1].hp,3)
  prepare()
  assert.equal(g.players[1].hand.length,3)
  const equip=give(g,2,'藤甲','equip')
  prepare(()=>choose(g,'target:2','card:'+equip))
  assert.ok(g.players[1].hand.includes(equip))
  const delay=give(g,1,'乐不思蜀','judge')
  prepare()
  assert.ok(g.discard.includes(delay))
  assert.equal(g.players[1].hp,4)
  assert.equal(targets(g,2,'乐不思蜀',[]).includes(1),false)
  prepare()
  assert.equal(targets(g,2,'乐不思蜀',[]).includes(1),true)
  conserved(g)
})
test('身份#568 游医 · 只收入弃牌阶段所弃，公共仁区全部弃置后各回复一点',()=>{
  const g=arena(568)
  g.players[0].hp=1;g.players[1].hp=2
  const a=give(g,0,'杀'),b=give(g,0,'闪'),c=give(g,0,'酒')
  give(g,0,'闪')
  run(g,{k:'discardPhase',seat:0})
  batch(g,a,b,c);pick(g,'invoke')
  assert.deepEqual(new Set(mercyCards(g)),new Set([a,b,c]))
  run(g,{k:'play',seat:0})
  pick(g,'skill:游医')
  assert.equal(g.players[0].hp,2);assert.equal(g.players[1].hp,3)
  assert.equal(mercyCards(g).length,0)
  assert.ok([a,b,c].every(id=>g.discard.includes(id)))
  assert.ok(!ids(g).includes('skill:游医'))
  conserved(g)
})
test('身份#574 诡谋 · 随机开局与重新记录后仅选最少者，私看手牌分给第三人',()=>{
  const g=arena(574)
  run(g,{k:'deal'})
  assert.ok([0,1,2].includes(g.players[0].flags.northGuimou.metric))
  run(g,{k:'nextTurn',seat:0})
  pick(g,'track:2')
  Object.assign(g,{decision:null,stack:[]})
  for(const i of [0,2,3,4])run(g,{k:'draw',seat:i,n:3})
  run(g,{k:'turnPreparation',seat:0})
  assert.deepEqual(ids(g),['target:1'])
  pick(g,'target:1')
  const a=g.players[1].hand[0]
  assert.equal(g.decision?.privateToActor,true)
  assert.equal(view(g,2).players[1].hand,undefined)
  choose(g,'card:'+a,'target:3')
  assert.ok(g.players[3].hand.includes(a))
  conserved(g)
})
test('身份#574 州贤 · 对方不弃同类别牌时取消杀，仍亮明牌堆顶三张，支付则正常受伤',()=>{
  for(const pay of [false,true]){
    const g=arena(574)
    const a=give(g,1,'杀'),b=give(g,1,'闪')
    const top=g.pile.find(id=>g.cards[id].name==='杀')!
    g.pile.splice(g.pile.indexOf(top),1);g.pile.push(top)
    play(g,a,1);choose(g,'seat:0',pay?'card:'+b:'pass')
    assert.equal(g.players[0].hp,pay?2:3)
    assert.equal(g.discard.includes(b),pay)
    assert.ok(g.reveals?.some(r=>r.title==='州贤'&&r.cards.length===3))
    conserved(g)
  }
})
test('身份#581 榻谟/定州 · 主公座次固定，玩家身份和手牌不随座次错位，换走装备和判定牌',()=>{
  const g=arena(581)
  run(g,{k:'deal'})
  assert.ok(!ids(g).includes('target:0'))
  choose(g,'target:3','target:4','target:1','target:2')
  assert.deepEqual(order(g,0),[0,3,4,1,2])
  const e=give(g,3,'藤甲','equip'),j=give(g,3,'闪电','judge')
  const [a,b]=g.players[0].hand
  run(g,{k:'play',seat:0})
  choose(g,'skill:定州','target:3')
  batch(g,a,b)
  assert.ok([a,b].every(i=>g.players[3].hand.includes(i)))
  assert.ok([e,j].every(i=>g.players[0].hand.includes(i)))
  assert.ok(!ids(g).includes('skill:定州'))
  conserved(g)
})
test('身份#581 智盟 · 奇数与发动者平分时多一张，团战排除手牌过多目标',()=>{
  for(const mode of ['identity','team2v2'] as const){
    const g=arena(581);g.mode=mode
    give(g,0,'杀')
    for(const name of ['闪','杀','桃','杀'])give(g,2,name)
    run(g,{k:'nextTurn',seat:0})
    if(mode==='team2v2'){assert.ok(!ids(g).includes('target:2'));continue}
    pick(g,'target:2')
    assert.equal(g.players[0].hand.length,3)
    assert.equal(g.players[2].hand.length,2)
    conserved(g)
  }
})
test('身份#587 义从/趫猛 · 轮初进取缩短距离，以扈杀人后补充蓄力，轮次变化时距离恢复',()=>{
  const g=arena(587,6)
  g.turn.skipDraw=true
  run(g,{k:'turnPreparation',seat:0})
  pick(g,'ride:杀:2')
  assert.equal(distance(g,0,2),1)
  const [a]=g.players[0].flags.westPiles.扈
  choose(g,'hu:'+a,'seat:2','charge')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[0].flags.shiCharge,3)
  assert.equal(g.players[0].flags.westPiles.扈.length,1)
  g.round++
  assert.equal(distance(g,0,2),2)
})
test('身份#587 义从 · 守备方向只增加他人至你的距离，扈可出闪',()=>{
  const g=arena(587)
  g.turn.skipDraw=true
  run(g,{k:'turnPreparation',seat:0})
  pick(g,'ride:闪:1')
  const [a]=g.players[0].flags.westPiles.扈
  assert.equal(distance(g,1,0),2);assert.equal(distance(g,0,1),1)
  Object.assign(g,{decision:null,stack:[]})
  run(g,{k:'slash',from:1,to:0})
  pick(g,'hu:'+a)
  assert.equal(g.players[0].hp,4)
  assert.ok(g.discard.includes(a))
  conserved(g)
})
test('身份#591 来寿 · 致命伤害防止且提升等量上限，达到九后准备阶段直接死亡',()=>{
  const g=arena(591)
  run(g,{k:'damage',from:1,to:0,n:6,name:'杀'})
  assert.equal(g.players[0].maxHp,9)
  assert.equal(g.players[0].hp,3)
  run(g,{k:'turnPreparation',seat:0})
  assert.equal(g.players[0].alive,false)
  assert.equal(g.winner,'反贼')
})
test('身份#591 来寿 · 非主公准备阶段死亡，处理行殇或正常弃牌后交接下一位',()=>{
  for(const heir of [false,true]){
    const g=arena(591,5,1)
    if(heir)g.players[3].hero='曹丕'
    const id=give(g,1,'闪')
    run(g,{k:'damage',from:0,to:1,n:6,name:'杀'},{k:'startTurn',seat:1})
    assert.equal(g.players[1].alive,false)
    if(heir){
      assert.equal(g.decision?.seat,3)
      pick(g,'invoke')
      assert.ok(g.players[3].hand.includes(id))
    }else assert.ok(g.discard.includes(id))
    assert.ok(!g.winner)
    assert.equal(g.active,2)
    assert.equal(g.decision?.seat,2)
    assert.ok(ids(g).includes('end'))
    conserved(g)
  }
})
test('身份#591 乱群 · 同时展示前仅本人可见，取得同色牌，异色者首杀限来敏且不能出闪',()=>{
  const g=arena(591)
  const a=give(g,0,'闪','hand','方块'),b=give(g,1,'杀','hand','黑桃'),c=give(g,2,'闪','hand','方块')
  run(g,{k:'play',seat:0})
  choose(g,'skill:乱群','card:'+a,'card:'+b)
  assert.ok(!g.reveals?.some(r=>r.title==='乱群'))
  assert.equal(g.decision?.privateToActor,true)
  choose(g,'card:'+c,'card:'+c,'end')
  assert.ok(g.players[0].hand.includes(c))
  assert.equal(g.players[1].flags.northChaos,0)
  g.active=1;g.turn={slashes:0}
  assert.equal(canSlash(g,1,2),false)
  play(g,b,1);pick(g,'seat:0')
  assert.equal(g.players[0].hp,2)
  assert.equal(canSlash(g,1,2),true)
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[1].flags.northChaos,undefined)
  conserved(g)
})
test('身份#594 孛明 · 发牌后根据初始花色数找到对应攻击范围的武器',()=>{
  const g=arena(594)
  run(g,{k:'deal'})
  const n=new Set(g.players[1].hand.map(id=>effectiveSuit(g,1,id))).size
  choose(g,'target:1','done')
  const w=ruleFor(g.cards[g.players[1].hand.at(-1)!].name)
  assert.equal(w.type,'武器');assert.equal(w.range,n)
  conserved(g)
})
test('身份#594 仇铓 · 主动单杀增加伤害，作为目标时可背水弃双方武器并闪后取牌',()=>{
  const g=arena(594)
  play(g,give(g,0,'杀'));choose(g,'seat:1','hurt')
  assert.equal(g.players[1].hp,2)
  const x=give(g,0,'青釭剑','equip'),y=give(g,1,'寒冰剑','equip')
  const a=give(g,0,'闪'),e=give(g,4,'藤甲','equip')
  g.active=1;g.turn={slashes:0}
  play(g,give(g,1,'杀'),1)
  choose(g,'seat:0','both','card:'+a,'target:4','visible:'+e)
  assert.ok(g.discard.includes(x)&&g.discard.includes(y))
  assert.ok(g.players[0].hand.includes(e))
  assert.equal(g.players[0].hp,4)
  conserved(g)
})
