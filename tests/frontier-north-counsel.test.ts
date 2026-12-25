import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'

test('身份#506 离间/闭月 · 多人决斗以座次决定，撤回不支付，同人受伤仍只计一次',()=>{
  const g=arena(506)
  const a=give(g,0,'杀'),b=give(g,0,'青釭剑','equip')
  run(g,{k:'play',seat:0})
  choose(g,'skill:离间','target:2')
  assert.ok(!ids(g).includes('done'))
  choose(g,'target:1','done','cancel')
  assert.ok(g.players[0].hand.includes(a))
  choose(g,'skill:离间','target:4','target:3','target:1','done')
  batch(g,a,b)
  assert.ok(!ids(g).includes('skill:离间'))
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.deepEqual(g.events?.filter(e=>e.type==='damage').map(e=>[e.from,e.to]),[[1,4],[3,1],[4,3]])
  pick(g,'end')
  run(g,{k:'damage',from:null,to:1,n:1},{k:'endPhase',seat:0})
  assert.equal(g.players[0].hand.length,4)
  conserved(g)
})
test('身份#506 闭月 · 仅体力流失不算伤害，伤害点数不重复计入',()=>{
  const g=arena(506)
  run(g,{k:'loseHp',from:null,to:2,n:1},{k:'damage',from:1,to:3,n:2},{k:'damage',from:null,to:3,n:1},{k:'endPhase',seat:0})
  assert.equal(g.players[0].hand.length,2)
  conserved(g)
})
test('身份#507 乱击/血裔 · 两种花色合为万箭，闪摸三张封顶，指定群将至多摸两张',()=>{
  const g=arena(507)
  for(let i=1;i<=3;i++)g.players[i].faction='群'
  const a=give(g,0,'杀','hand','黑桃'),b=give(g,0,'闪','hand','红桃')
  const dodges=[1,2,3,4].map(i=>give(g,i,'闪'))
  assert.equal(fireHandLimit(g,0),10)
  run(g,{k:'play',seat:0})
  pick(g,'skill:乱击')
  batch(g,a,b)
  for(const id of dodges)pick(g,'card:'+id)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.equal(g.players[0].hand.length,5)
  assert.ok(!ids(g).includes('skill:乱击'))
  assert.ok(g.players.every(p=>p.hp===p.maxHp))
  conserved(g)
})
test('身份#507 血裔 · 非主公无手牌上限加成或收益',()=>{
  const g=arena(507,5,1)
  g.players[2].faction='群'
  const a=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  choose(g,'card:'+a,'seat:2')
  assert.equal(g.players[1].hand.length,0)
  assert.equal(fireHandLimit(g,1),4)
  conserved(g)
})
test('身份#512 明策 · 赠牌人选牌，接受方决定，积策后可延迟至下次出牌发动',()=>{
  for(const accept of ['draw','lose']){
    const g=arena(512)
    const gift=give(g,0,'青釭剑','equip')
    run(g,{k:'playPhase',seat:0})
    choose(g,'skill:明策','card:'+gift,'target:2')
    assert.equal(g.decision?.seat,2)
    assert.ok(g.players[2].hand.includes(gift))
    pick(g,accept)
    assert.equal(g.players[2].hand.length,accept==='draw'?2:1)
    assert.equal(g.players[0].hand.length,accept==='draw'?0:2)
    assert.equal(g.players[2].hp,accept==='draw'?4:3)
    assert.ok(!ids(g).includes('skill:明策'))
    pick(g,'end')
    if(accept==='lose'){
      run(g,{k:'playPhase',seat:0})
      choose(g,'pass','end')
      assert.equal(g.players[0].flags.northPlans,1)
      run(g,{k:'playPhase',seat:0})
      pick(g,'target:1')
      assert.equal(g.players[1].hp,3)
      assert.ok(!g.players[0].flags.northPlans)
    }
    conserved(g)
  }
})
test('身份#512 智迟 · 先受伤再防止伤害，体力流失不受影响，回合结束清空',()=>{
  const g=arena(512)
  run(g,{k:'damage',from:1,to:0,n:1},{k:'damage',from:2,to:0,n:2,nature:'fire'},{k:'loseHp',from:null,to:0,n:1})
  assert.equal(g.players[0].hp,1)
  g.turn={slashes:0}
  run(g,{k:'heal',from:1,to:0,n:2},{k:'damage',from:2,to:0,n:1})
  assert.equal(g.players[0].hp,2)
  conserved(g)
})
