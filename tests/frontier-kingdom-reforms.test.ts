import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { view } from '../game/engine'
import { makeRoom,project } from '../server/room'
import { fireHandLimit } from '../game/fire'
import { isKingdomPair,isPerfectPair } from '../game/kingdoms-catalog'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#152 仁德 · 暗副将每名目标只赠一次，第二张可选择桃，下一阶段清除记录',()=>{
  const g=arena(152,true,true)
  assert.ok(!isKingdomPair('界刘备','刘备'))
  const a=give(g,0,'杀'),b=give(g,0,'闪'),c=give(g,0,'桃')
  g.players[0].hp=1
  run(g,{k:'playPhase',seat:0})
  choose(g,'kg:deputy:skill:仁德','card:'+a,'target:1')
  assert.equal(view(g,2).players[0].kingdom?.deputy,'界刘备')
  assert.deepEqual(g.players[1].hand,[a])
  choose(g,'skill:仁德','card:'+b)
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2')
  assert.equal(g.players[0].hp,1)
  assert.ok(ids(g).includes('as:桃'))
  assert.ok(!ids(g).includes('as:闪'))
  pick(g,'as:桃')
  assert.equal(g.players[0].hp,2)
  choose(g,'skill:仁德','card:'+c,'target:3')
  assert.ok(!ids(g).includes('as:杀'))
  assert.deepEqual(g.players[2].hand,[b])
  assert.deepEqual(g.players[3].hand,[c])
  g.stack=[];g.decision=null
  const d=give(g,0,'闪')
  run(g,{k:'playPhase',seat:0})
  choose(g,'skill:仁德','card:'+d,'target:1')
  assert.ok(g.players[1].hand.includes(d))
  assert.ok(!ids(g).includes('as:桃'))
  conserved(g)
})
test('国战#152 仁德 · 一次给出多张也只触发一次，可以拒绝且不强制回血',()=>{
  const g=arena(152)
  const a=give(g,0,'杀'),b=give(g,0,'闪')
  g.players[0].hp=1
  run(g,{k:'play',seat:0})
  choose(g,'skill:仁德','card:'+a,'add:'+b,'target:1','pass')
  assert.equal(g.players[0].hp,1)
  assert.deepEqual(g.players[1].hand,[a,b])
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})
test('国战#161 英姿/反间 · 明置后锁定多摸，反间弃掉同花色手牌及装备，保留异色牌',()=>{
  const g=arena(161,true,true)
  assert.ok(isPerfectPair('孙策','界周瑜'))
  g.players[0].hp=1
  run(g,{k:'drawPhase',seat:0})
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'deputy')
  assert.equal(g.players[0].hand.length,3)
  assert.equal(fireHandLimit(g,0),g.players[0].maxHp)
  const weapon=give(g,1,'青釭剑','equip')
  const suit=g.cards[weapon].suit
  const same=give(g,1,'杀','hand',suit),gift=give(g,0,'杀','hand',suit),keep=give(g,1,'闪','hand','方块')
  run(g,{k:'play',seat:0})
  choose(g,'skill:反间','card:'+gift,'target:1')
  assert.equal(g.decision?.seat,1)
  assert.ok(g.players[1].hand.includes(gift))
  pick(g,'show')
  assert.ok([weapon,gift,same].every(id=>g.discard.includes(id)))
  assert.deepEqual(g.players[1].hand,[keep])
  assert.ok(!ids(g).includes('skill:反间'))
  conserved(g)
})
test('国战#161 英姿/反间 · 拒绝明置正常摸两张，选择体力流失时受赠者保留牌',()=>{
  const g=arena(161,true)
  run(g,{k:'drawPhase',seat:0})
  pick(g,'pass')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(g.players[0].kingdom!.headShown,false)
  const id=g.players[0].hand[0],hp=g.players[1].hp
  run(g,{k:'play',seat:0})
  choose(g,'kg:head:skill:反间','card:'+id,'target:1','loss')
  assert.deepEqual(g.players[1].hand,[id])
  assert.equal(g.players[1].hp,hp-1)
  conserved(g)
})

test('国战#92 鸩毒 · 拒绝暗副将技能不亮将，发动时先令对方用酒，再造成伤害',()=>{
  for(const invoke of [false,true]){
    const g=arena(92,true,true),cost=give(g,0,'闪'),hp=g.players[1].hp
    g.active=1
    run(g,{k:'playPhase',seat:1})
    assert.ok(g.decision?.privateToActor)
    pick(g,invoke?'card:'+cost:'pass')
    assert.equal(g.players[0].kingdom!.deputyShown,invoke)
    assert.equal(g.players[1].hp,hp-Number(invoke))
    assert.equal(g.discard.includes(cost),invoke)
    assert.equal(g.turn.wine??0,Number(invoke))
    if(invoke){
      g.stack=[];g.decision=null
      const hp=g.players[2].hp
      play(g,give(g,1,'杀'),1)
      pick(g,'seat:2')
      assert.equal(g.players[2].hp,hp-2)
    }
    conserved(g)
  }
})
test('国战#92 戚乱 · 自己回合外杀死两人按人头摸六张，不含他人击杀',()=>{
  const g=arena(92)
  g.active=2
  for(const i of [1,3]){
    g.players[i].hp=1
    run(g,{k:'damage',from:0,to:i,n:1,name:'测试'})
    assert.equal(g.players[i].alive,false)
  }
  const held=g.players[0].hand.length
  assert.equal(g.turn.kg24Kills[0],2)
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[0].hand.length,held+6)
  conserved(g)
})

test('国战#170 恂恂 · 仅本人可见四张，重连后按所选次序摸牌，剩余两张置底',()=>{
  const g=arena(170,true,true)
  const [a,b,c,d]=g.pile.slice(-4).reverse()
  run(g,{k:'drawPhase',seat:0})
  pick(g,'invoke')
  assert.ok(g.decision?.privateToActor)
  const room=makeRoom('STUDYX','p0',{size:5,ruleset:'all',edition:'mobile',mode:'kingdoms',draftMode:'free'},0)
  room.game=g;room.phase='playing'
  room.seats=g.players.map((p,i)=>({kind:'human',owner:'p'+i,name:p.name}))
  assert.ok(project(room,'p0',null,0).decision?.options.some(o=>o.id==='card:'+a))
  for(const uid of ['p1','spectator']){
    const other=project(room,uid,null,0)
    assert.equal(other.decision,null)
    assert.equal(other.pendingSeat,null)
  }
  assert.ok(!view(g,1).players[0].hand?.length)
  choose(g,'card:'+d,'card:'+b,'undo')
  const saved=JSON.parse(JSON.stringify(g))
  choose(saved,'card:'+c,'card:'+a)
  assert.deepEqual(saved.players[0].hand,[d,c])
  assert.deepEqual(saved.pile.slice(0,2),[a,b])
  assert.deepEqual(saved.table,[])
  conserved(saved)
})
test('国战#170 恂恂 · 跳过摸牌阶段不询问，拒绝后原状摸牌且不亮将',()=>{
  const g=arena(170,true)
  const expected=g.pile.slice(-2).reverse()
  g.turn.skipDraw=true
  run(g,{k:'drawPhase',seat:0})
  assert.equal(g.decision,null)
  g.turn.skipDraw=false
  run(g,{k:'drawPhase',seat:0})
  pick(g,'pass')
  assert.deepEqual(g.players[0].hand,expected)
  assert.equal(g.players[0].kingdom!.headShown,false)
  conserved(g)
})
test('国战#170 忘隙 · 双向按点逐一决定，自己造成的自伤及无来源伤害不触发',()=>{
  for(const incoming of [false,true]){
    const g=arena(170,true)
    run(g,{k:'damage',from:incoming?1:0,to:incoming?0:1,n:2,name:'测试'})
    choose(g,'pass','invoke')
    assert.equal(g.players[0].hand.length,1)
    assert.equal(g.players[1].hand.length,1)
    assert.equal(g.players[0].kingdom!.headShown,true)
    conserved(g)
  }
  const g=arena(170)
  run(g,{k:'damage',from:0,to:0,n:1,name:'自伤'},{k:'damage',from:null,to:0,n:1,name:'无来源'})
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})
