import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { applyCardBatch,getDecision,view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { cardOptions } from '../game/cards'

test('身份#500 英姿 · 三个条件独立判断，本回合固定并在新回合清空',()=>{
  for(let mask=0;mask<8;mask++){
    const g=arena(500),me=g.players[0]
    if(mask&1){give(g,0,'杀');give(g,0,'闪')}
    if(!(mask&2))me.hp=1
    if(mask&4)give(g,0,'青釭剑','equip')
    const n=mask.toString(2).split('1').length-1,prior=me.hand.length
    run(g,{k:'drawPhase',seat:0})
    assert.equal(me.hand.length,prior+2+n)
    assert.equal(fireHandLimit(g,0),me.hp+n)
    g.turn={slashes:0}
    assert.equal(fireHandLimit(g,0),me.hp)
    conserved(g)
  }
})
test('身份#500 反间 · 扣牌期间保密，猜错失去体力且不能再用相同花色，猜对或翻面封止',()=>{
  for(const second of ['true','flip']){
    const g=arena(500)
    const a=give(g,0,'杀','hand','黑桃'),b=give(g,0,'杀','hand','黑桃'),c=give(g,0,'闪','hand','红桃')
    run(g,{k:'play',seat:0})
    choose(g,'skill:反间','target:1','card:'+a,'cancel')
    assert.equal(g.players[0].hand.length,3)
    choose(g,'skill:反间','target:1','card:'+a,'suit:梅花')
    assert.deepEqual(ids(g),['true','false','flip'])
    assert.ok(!view(g,1).reveals?.some(r=>r.cards.some(card=>card.id===a)))
    assert.ok(!JSON.stringify(getDecision(g)).includes('黑桃'))
    assert.ok(g.table.includes(a))
    const h=JSON.parse(JSON.stringify(g))
    pick(h,'true')
    assert.equal(h.players[1].hp,3)
    assert.ok(h.players[1].hand.includes(a))
    choose(h,'skill:反间','target:2')
    assert.ok(!ids(h).includes('card:'+b))
    choose(h,'card:'+c,'suit:红桃',second)
    assert.equal(h.players[2].hp,4)
    assert.equal(!!h.players[2].flags.flipped,second==='flip')
    assert.ok(!ids(h).includes('skill:反间'))
    assert.ok(h.players[2].hand.includes(c))
    conserved(h)
  }
})
test('身份#501 洛神 · 五人局按座次从指定角色开始并跳过自己，黑牌不占上限，红牌弃置',()=>{
  const g=arena(501)
  const a=give(g,4,'杀','hand','黑桃'),b=give(g,1,'闪','hand','红桃'),c=give(g,2,'杀','hand','梅花'),d=give(g,3,'杀')
  run(g,{k:'turnPreparation',seat:0})
  choose(g,'target:4','card:'+a,'card:'+b,'card:'+c)
  assert.ok(g.players[0].hand.includes(a)&&g.players[0].hand.includes(c))
  assert.ok(g.discard.includes(b))
  assert.ok(g.players[3].hand.includes(d))
  assert.equal(fireHandLimit(g,0),5)
  assert.equal(g.reveals?.filter(r=>r.title==='洛神').length,3)
  conserved(g)
})
test('身份#501 倾国 · 可用黑手牌闪避，装备区黑牌不能选',()=>{
  const g=arena(501)
  const a=give(g,0,'杀','hand','黑桃'),b=give(g,0,'青釭剑','equip')
  run(g,{k:'slash',from:1,to:0,name:'杀',physicals:[]})
  assert.ok(!ids(g).includes('card:'+b))
  pick(g,'card:'+a)
  assert.ok(g.discard.includes(a))
  assert.equal(g.players[0].hp,3)
  conserved(g)
})
test('身份#504 行图 · 约数摸牌，倍数可越过杀的次数，非倍数仍受限',()=>{
  const g=arena(504)
  const [a,b,c,d]=Array.from({length:4},()=>give(g,0,'杀'))
  ;[a,b,c,d].forEach((id,i)=>g.cards[id].rank=[3,6,8,2][i])
  play(g,a);pick(g,'seat:1')
  assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+c))
  play(g,b);pick(g,'seat:1')
  assert.equal(g.turn.slashes,1)
  assert.equal(g.players[0].hand.length,2)
  g.turn={slashes:0}
  play(g,d);pick(g,'seat:1')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(g.players[1].hp,1)
  conserved(g)
})
test('身份#504 爵制 · 批选拒绝单张和重复，点数取模为零获得 K，重放相同',()=>{
  const g=arena(504)
  const a=give(g,0,'杀'),b=give(g,0,'青釭剑','equip'),c=give(g,0,'闪')
  g.cards[a].rank=10;g.cards[b].rank=3
  run(g,{k:'play',seat:0})
  pick(g,'skill:爵制')
  const d=getDecision(g)!
  assert.equal(applyCardBatch(g,0,d.id,[a]),null)
  assert.equal(applyCardBatch(g,0,d.id,[a,a]),null)
  const h=JSON.parse(JSON.stringify(g))
  batch(g,a,b)
  choose(h,'card:'+a,'card:'+b,'done')
  assert.deepEqual(g.players[0].hand,h.players[0].hand)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b)&&g.players[0].hand.includes(c))
  assert.equal(g.cards[g.players[0].hand[1]].rank,13)
  conserved(g)
})
