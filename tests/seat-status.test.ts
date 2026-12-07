import assert from 'node:assert/strict'
import { test } from 'node:test'
import { table, give } from '../game/card-test-support'
import { view } from '../game/engine'
import { describeCard } from '../game/match-memory'

test('头像与模型看到相同的状态，暗置牌面与候选化身只按席位公开', () => {
  const g = table()
  const secret = give(g, 1, '桃')
  const face = describeCard(g, secret)
  Object.assign(g.players[1].flags, { stars: [secret], campOwner: 0, avatars: ['荀彧','典韦'], closedSlots: ['武器'], flipped: true })
  for (const board of [view(g, 1), view(g, null, true)]) {
    const detail = board.players[1].skillState ?? []
    assert.ok(detail.some(s => s.includes(face)))
    assert.ok(detail.some(s => s.includes('荀彧')))
  }
  for (const board of [view(g, 0), view(g, null)]) {
    const detail = board.players[1].skillState ?? []
    assert.ok(detail.includes('星 · 1 张'))
    assert.ok(detail.includes('持有营标记'))
    assert.ok(detail.includes('武将牌背面朝上'))
    assert.ok(detail.includes('已废除装备栏 · 武器'))
    assert.ok(!detail.some(s => s.includes('荀彧') || s.includes(face)))
  }
})
