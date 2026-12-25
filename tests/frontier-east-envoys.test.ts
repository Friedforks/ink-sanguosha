import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,top,reload} from './mobile-identity-fixture'
import {conserved,find,give,pick,run} from '../game/card-test-support'
import {fireHandLimit} from '../game/fire'
import {targets} from '../game/cards'
import {remove} from '../game/shared'
import {view} from '../game/engine'

test('身份#302 祈禳 · 实际装备后取得的锦囊才可无视距离，使用即摸一张',()=>{
  const g=board(302)
  const gear=give(g,1,'八卦阵'),normal=give(g,1,'顺手牵羊'),special=find(g,'顺手牵羊'),victim=give(g,3,'桃')
  remove(g,special)
  g.pile.unshift(special)
  run(g,{k:'play',seat:1})
  pick(g,card(gear))
  g.rng=0
  pick(g,'invoke')
  assert.ok(g.players[1].hand.includes(special))
  assert.ok(targets(g,1,'顺手牵羊',[special]).includes(3))
  assert.ok(!targets(g,1,'顺手牵羊',[normal]).includes(3))
  pick(g,card(special))
  pick(g,'seat:3')
  assert.equal(g.players[1].hand.length,2)
  pick(g,'hand')
  assert.ok(g.players[1].hand.includes(victim))
  assert.equal(g.players[1].hand.length,3)
  conserved(g)
})

test('身份#302 羽化 · 非基本牌免弃，按类别私看三张并分顶底，断线后保持先后顺序',()=>{
  let g=board(302)
  for(let i=0;i<4;i++)give(g,1,'杀')
  const trick=give(g,1,'无中生有'),equip=give(g,1,'青釭剑')
  const a=find(g,'桃'),b=find(g,'闪'),c=find(g,'酒')
  top(g,a,b,c)
  assert.equal(fireHandLimit(g,1),5)
  run(g,{k:'discardPhase',seat:1},{k:'endPhase',seat:1})
  assert.ok(!options(g).some(o=>[card(trick),card(equip)].includes(o.id)))
  pick(g,card(g.players[1].hand[0]))
  assert.deepEqual(g.decision?.skillContext?.revealed,[a,b,c])
  assert.equal(g.decision?.privateToActor,true)
  assert.doesNotMatch(JSON.stringify(view(g,2)),/排列牌堆顶/)
  pick(g,'bottom:'+c)
  g=reload(g)
  pick(g,'top:'+b)
  pick(g,'keep')
  assert.deepEqual(g.pile.slice(-2),[a,b])
  assert.equal(g.pile[0],c)
  conserved(g)
})

test('身份#305 揖让/招祸 · 仅非基本牌全部交付，体力上限同步，其他人濒死降上限并摸牌',()=>{
  const g=board(305),p=g.players[1]
  const a=give(g,1,'无中生有'),b=give(g,1,'青釭剑','equip'),base=give(g,1,'杀')
  p.hp=2
  run(g,{k:'play',seat:1})
  pick(g,'target:2')
  assert.deepEqual(p.hand,[base])
  assert.deepEqual(g.players[2].hand,[a,b])
  assert.equal(p.maxHp,4)
  assert.equal(p.hp,4)
  pick(g,'end')
  run(g,{k:'damage',from:2,to:3,n:g.players[3].hp,name:'决斗'})
  assert.equal(p.maxHp,1)
  assert.equal(p.hp,1)
  assert.equal(p.hand.length,4)
  conserved(g)
})

test('身份#305 义襄 · 只在体力更高者指定时给手牌中没有的基本牌，每回合一次',()=>{
  const g=board(305)
  g.active=2
  const existing=give(g,1,'桃')
  run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[]})
  pick(g,'invoke')
  const bonus=g.players[1].hand.find(i=>i!==existing)!
  assert.ok(['杀','火杀','雷杀','酒','闪'].includes(g.cards[bonus].name))
  if(g.decision)pick(g,'pass')
  run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[]})
  assert.notEqual(g.decision?.skillContext?.skill,'义襄')
  conserved(g)
})

test('身份#334 挽危/约俭 · 过量伤害仍救到一点，自己濒死可弃二回血，同轮封锁',()=>{
  const g=board(334),p=g.players[1]
  const a=give(g,1,'杀'),b=give(g,1,'青釭剑','equip')
  p.hp=1
  assert.equal(fireHandLimit(g,1),3)
  run(g,{k:'damage',from:3,to:2,name:'决斗',n:9})
  pick(g,'invoke')
  assert.equal(g.players[2].hp,1)
  assert.equal(p.hp,0)
  pick(g,card(a))
  pick(g,card(b))
  assert.equal(p.hp,1)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  run(g,{k:'play',seat:1})
  assert.ok(!options(g).some(o=>o.id==='skill:挽危'))
  pick(g,'end')
  g.round++
  run(g,{k:'play',seat:1})
  assert.ok(options(g).some(o=>o.id==='skill:挽危'))
  conserved(g)
})

test('身份#335 礼让/名仕 · 额外摸二、黑牌归己红牌回血，弃牌取两张且跳过下次摸牌',()=>{
  const g=board(335),p=g.players[1]
  g.active=2
  const a=give(g,2,'杀','hand','黑桃'),b=give(g,2,'桃')
  run(g,{k:'drawPhase',seat:2})
  pick(g,'invoke')
  assert.equal(g.players[2].hand.length,6)
  run(g,{k:'damage',from:2,to:1,n:1,name:'决斗'})
  pick(g,card(a))
  assert.deepEqual(p.hand,[a])
  run(g,{k:'damage',from:2,to:1,n:1,name:'决斗'})
  pick(g,card(b))
  assert.equal(p.hp,2)
  g.players[2].hp=2
  const [x,y]=g.players[2].hand
  run(g,{k:'discardPhase',seat:2})
  pick(g,card(x))
  pick(g,card(y))
  pick(g,card(x))
  pick(g,card(y))
  assert.ok(p.hand.includes(x)&&p.hand.includes(y))
  g.active=1
  g.turn={slashes:0}
  run(g,{k:'drawPhase',seat:1})
  assert.equal(p.hand.length,3)
  assert.equal(p.flags.eastModesty,undefined)
  run(g,{k:'drawPhase',seat:1})
  assert.equal(p.hand.length,5)
  conserved(g)
})

test('身份#373 急盟/率言 · 先取牌后按体力回赠，弃牌阶段公示手牌并由对方给牌',()=>{
  const g=board(373),p=g.players[1]
  const a=give(g,1,'杀'),b=give(g,1,'桃'),c=give(g,1,'闪'),gear=give(g,2,'青釭剑','equip')
  p.hp=2
  run(g,{k:'play',seat:1})
  pick(g,'target:2')
  pick(g,card(gear))
  pick(g,card(a))
  pick(g,card(b))
  assert.deepEqual(p.hand,[c,gear])
  assert.deepEqual(g.players[2].hand,[a,b])
  pick(g,'end')
  run(g,{k:'discardPhase',seat:1})
  pick(g,'target:2')
  assert.equal(g.decision?.seat,2)
  pick(g,card(a))
  assert.ok(p.hand.includes(a))
  assert.ok(g.reveals?.some(r=>r.title==='率言'))
  pick(g,card(c))
  conserved(g)
})

test('身份#395 善檄/七哀 · 交非基本牌让对方选择，持檄回复后可给两张或失去体力',()=>{
  for(const how of ['give','lose']){
    const g=board(395),p=g.players[1],v=g.players[2]
    p.hp--;v.hp--
    const a=give(g,1,'八卦阵','equip'),b=give(g,2,'杀')
    run(g,{k:'play',seat:1})
    pick(g,'target:2')
    pick(g,'skill:七哀')
    pick(g,card(a))
    pick(g,'target:2')
    assert.equal(g.decision?.seat,2)
    pick(g,'heal')
    assert.equal(p.hp,3)
    assert.ok(!options(g).some(o=>o.id==='skill:七哀'))
    pick(g,'end')
    run(g,{k:'heal',from:2,to:2,n:1})
    pick(g,how)
    if(how==='give'){
      pick(g,card(a))
      pick(g,card(b))
      assert.deepEqual(p.hand,[a,b])
    }
    assert.equal(v.hp,v.maxHp-Number(how==='lose'))
    conserved(g)
  }
})
