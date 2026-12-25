import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick } from '../game/card-test-support'
import { view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { remove } from '../game/shared'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { removeSlot } from '../game/expansions/frontier/kingdom/reinforcements'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#147 不屈 · 先询问前置救援，接受桃就不发动，暗副将选择明置后一次翻一张并回复到一点',()=>{
  for(const rescue of [true,false]){
    const g=arena(147,true,true)
    g.active=1
    const peach=give(g,1,'桃'),top=g.pile.at(-1)!
    g.players[0].hp=1
    run(g,{k:'damage',from:2,to:0,n:rescue?1:3,name:'杀'})
    assert.equal(g.decision?.seat,1)
    assert.ok(ids(g).includes('card:'+peach))
    pick(g,rescue?'card:'+peach:'pass')
    if(rescue){
      assert.equal(g.players[0].kingdom!.deputyShown,false)
      assert.equal(g.pile.at(-1),top)
      assert.equal(g.players[0].flags.westPiles,undefined)
    }else{
      assert.ok(g.decision?.privateToActor)
      pick(g,'deputy')
      assert.deepEqual(g.players[0].flags.westPiles['创'],[top])
      assert.equal(view(g,2).players[0].statuses?.find(s=>s.id==='kg24-scars')?.value,1)
      assert.equal(fireHandLimit(g,0),1)
    }
    assert.equal(g.players[0].hp,1)
    checkCardOwnership(g)
  }
})
test('国战#147 不屈 · 重复点数仅弃新牌，继续向本人求救，移除武将一并清理创',()=>{
  const g=arena(147)
  g.players[0].hp=1
  const peach=give(g,0,'桃')
  const top=g.pile.at(-1)!
  run(g,{k:'loseHp',to:0,n:1})
  assert.equal(g.players[0].hp,1)
  const repeat=g.pile.find(id=>g.cards[id].rank===g.cards[top].rank)!
  remove(g,repeat);g.pile.push(repeat)
  run(g,{k:'loseHp',to:0,n:1})
  assert.ok(g.discard.includes(repeat))
  assert.deepEqual(g.players[0].flags.westPiles['创'],[top])
  assert.equal(g.decision?.seat,0)
  pick(g,'card:'+peach)
  assert.equal(g.players[0].hp,1)
  removeSlot(g,0,'head')
  assert.ok(g.discard.includes(top))
  assert.ok(!view(g,1).players[0].statuses?.some(s=>s.id==='kg24-scars'))
  checkCardOwnership(g)
})
test('国战#147 奋激 · 回合结束无人手牌时选择受益并支付体力，有手牌则不提问',()=>{
  for(const empty of [true,false]){
    const g=arena(147,true)
    g.active=2
    if(!empty)give(g,2,'闪')
    const hp=g.players[0].hp
    run(g,{k:'nextTurn',seat:2})
    if(empty)pick(g,'invoke')
    assert.equal(g.players[2].hand.length,empty?2:1)
    assert.equal(g.players[0].hp,hp-Number(empty))
    assert.equal(g.players[0].kingdom!.headShown,empty)
    conserved(g)
  }
})
test('国战#311 天香/红颜 · 暗副将的黑桃手牌可用，取消不亮将，防止多点伤害保留来源并按损失补牌',()=>{
  for(const action of ['pass','damage:3','loss:3']){
    const g=arena(311,true,true)
    const id=give(g,0,'杀','hand','黑桃')
    g.players[3].hp=2
    const hp=g.players[0].hp
    run(g,{k:'damage',from:1,to:0,n:2,name:'决斗'})
    assert.equal(g.decision?.privateToActor,true)
    pick(g,'card:'+id)
    assert.equal(g.players[0].kingdom!.deputyShown,false)
    pick(g,action)
    assert.equal(g.players[0].kingdom!.deputyShown,action!=='pass')
    assert.equal(g.players[0].hp,action==='pass'?hp-2:hp)
    assert.equal(g.players[3].hp,action==='pass'?2:1)
    if(action==='pass')assert.deepEqual(g.players[0].hand,[id])
    if(action==='loss:3')assert.deepEqual(g.players[3].hand,[id])
    if(action==='damage:3'){
      assert.equal(g.players[3].hand.length,g.players[3].maxHp-1)
      assert.equal(g.events?.find(e=>e.type==='damage'&&e.to===3)?.from,1)
    }
    conserved(g)
  }
})
test('国战#311 红颜 · 他人的红桃和自己的黑桃判定可选花色，不污染实体牌或下一次判定',()=>{
  for(const [seat,suit] of [[2,'红桃'],[0,'黑桃'],[2,'方块']] as const){
    const g=arena(311,false,true)
    const delay=give(g,seat,'乐不思蜀','judge')
    const judge=g.pile.find(i=>g.cards[i].suit===suit)!
    remove(g,judge);g.pile.push(judge)
    run(g,{k:'delayed',seat,card:delay})
    if(suit!=='方块'){
      assert.equal(g.decision?.seat,0)
      assert.ok(!ids(g).includes('pass'))
      pick(g,'suit:梅花')
    }
    assert.equal(g.turn.skipPlay,true)
    assert.equal(g.turn.judgeAs?.[judge],undefined)
    assert.equal(g.cards[judge].suit,suit)
    conserved(g)
  }
})
test('国战#311 天香 · 没有合适手牌时直接受伤，另一人死亡后不能从弃牌区取牌',()=>{
  const g=arena(311)
  const hp=g.players[0].hp
  give(g,0,'闪','hand','方块')
  run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hp,hp-1)
  const id=give(g,0,'桃','hand','红桃')
  g.players[1].hp=1
  run(g,{k:'damage',from:2,to:0,n:1,name:'杀'})
  choose(g,'card:'+id,'loss:1')
  assert.equal(g.players[1].alive,false)
  assert.ok(g.discard.includes(id))
  conserved(g)
})
