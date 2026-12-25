import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCardBatch } from '../game/engine'
import { cardBatch } from '../game/multi-cards'
import { conserved, give, pick, run } from '../game/card-test-support'
import { board, card, options, reload } from './mobile-identity-fixture'

test('身份#303 缮甲 · 批量弃置按重连后的剩余数量校验，重复、越界和错误席位不扣牌',()=>{
  const g=board(303)
  give(g,1,'杀');give(g,1,'闪')
  run(g,{k:'play',seat:1});pick(g,'skill:缮甲')
  const [a,b,c]=g.players[1].hand
  assert.equal(cardBatch(g)?.ui.min,3)
  pick(g,card(a))
  const restored=reload(g),d=restored.decision!.id,ui=cardBatch(restored)!.ui
  assert.equal(ui.min,2);assert.equal(ui.max,2)
  assert.ok(!ui.cards.some(x=>x.id===a));assert.equal(ui.cancelId,undefined)
  const frozen=JSON.stringify(restored)
  for(const ids of [[],[b],[a,b],[b,b],[b,c,10000],[b,10000]])assert.equal(applyCardBatch(restored,1,d,ids),null)
  assert.equal(applyCardBatch(restored,2,d,[b,c]),null)
  assert.equal(JSON.stringify(restored),frozen)
  const settled=applyCardBatch(restored,1,d,[b,c])!
  assert.ok([a,b,c].every(id=>settled.discard.includes(id)))
  assert.equal(settled.players[1].hand.length,2);conserved(settled)
})
test('身份#351 遣信 · 取消不耗牌，批量选择后再分配，旧操作不能重复提交',()=>{
  const g=board(351),a=give(g,1,'杀'),b=give(g,1,'桃')
  run(g,{k:'play',seat:1});pick(g,'skill:遣信')
  const ui=cardBatch(g)!.ui
  assert.equal(ui.min,1);assert.equal(ui.max,2);assert.equal(ui.cancelId,'pass')
  pick(g,card(a));const restored=reload(g)
  assert.equal(cardBatch(restored)?.ui.min,0)
  assert.equal(cardBatch(restored)?.ui.max,1)
  pick(restored,'pass')
  assert.deepEqual(restored.players[1].hand,[a,b])
  assert.ok(options(restored).some(o=>o.id==='skill:遣信'))
  pick(restored,'skill:遣信')
  const d=restored.decision!.id
  const settled=applyCardBatch(restored,1,d,[a,b])!
  assert.equal(applyCardBatch(settled,1,d,[a,b]),null)
  pick(settled,'target:2');pick(settled,'target:3')
  assert.deepEqual([settled.players[2].hand[0],settled.players[3].hand[0]].sort(),[a,b].sort())
  conserved(settled)
})
