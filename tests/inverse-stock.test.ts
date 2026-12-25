import assert from 'node:assert/strict'
import test from 'node:test'
import { give, run, table } from '../game/card-test-support'
import { getDecision, view } from '../game/engine'
import type { V8Context } from '../server/inverse/v8-core'
import { stock } from '../server/inverse/v10-risk'

function discard() {
  const g = table(5, 'identity')
  g.round = 1
  g.players[0].hero = '鲁肃'
  g.players[0].hp = 3
  // The two equivalent dodges straddle other resources, so dropping one
  // or the other changes the order of additions in the inventory DP.
  const first = 'card:' + give(g, 0, '闪', 'hand', '方块')
  const peach = 'card:' + give(g, 0, '桃')
  give(g, 0, '桃')
  const last = 'card:' + give(g, 0, '闪', 'hand', '方块')
  run(g, { k: 'discardPhase', seat: 0 })
  const d = getDecision(g)!
  assert.match(d.prompt, /^手牌上限/)
  const c: V8Context = { b: view(g, 0, false), d, base: peach, rel: [1, -.25, -.25, -.25, -.25],
    used: new Set(), repeats: 1 }
  return { c, first, last, peach }
}

test('stock resolves roundoff ties in legal menu order, independent of hand order', () => {
  const { c, first, last, peach } = discard()
  assert.equal(stock(c, peach), first)
  c.d.options.reverse()
  assert.equal(stock(c, peach), last)
})

test('stock preserves its preference for the current choice over an equivalent earlier option', () => {
  const { c, first, last } = discard()
  assert.equal(stock(c, last), last)
  c.d.options.reverse()
  assert.equal(stock(c, first), first)
})
