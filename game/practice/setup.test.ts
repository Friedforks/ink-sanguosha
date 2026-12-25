import test from 'node:test'
import assert from 'node:assert/strict'
import { act, getDecision } from '../engine'
import { tableModes, type TableMode } from '../room-rules'
import { startPractice } from './setup'

const labels = Array.from('甲乙丙丁戊己庚辛')
const sizes: Record<TableMode, [number, number]> = {
  identity: [5, 160], standard: [5, 108], military8: [8, 160], kingdoms: [6, 108],
  duel1v1: [2, 158], team2v2: [4, 160], team3v3: [6, 160],
}

test('七种本机练习 · 版本控制将池，玩法独立控制牌堆和人数，欢乐成双固定经典', () => {
  for (const mode of Object.keys(tableModes) as TableMode[]) {
    for (const edition of ['mobile', 'classic'] as const) {
      const g = startPractice(labels, mode, edition, 2416)
      const mobile = mode !== 'team2v2' && edition === 'mobile'
      assert.equal(g.edition, mobile ? 'mobile' : 'classic')
      assert.equal(g.poolRevision, mobile ? 2 : undefined)
      assert.equal(g.mode, mode)
      assert.deepEqual([g.players.length, g.cards.length], sizes[mode], mode)
      assert.equal(g.ruleset, mode === 'military8' || mobile && ['identity', 'standard', 'team3v3'].includes(mode) ? 'all' : 'standard')
      assert.equal(g.draftMode, 'random')
      const d = getDecision(g)!
      assert.ok(d.options.length > 0)
      const choices = mode === 'team3v3' ? g.competition!.pool : d.options
      if (mobile) assert.ok(choices.some(o => o.heroId?.startsWith('mobile:')), mode)
      else assert.ok(choices.every(o => !o.heroId?.startsWith('mobile:')), mode)
      for (let i = 0; g.phase === '选将' && i < 48; i++) {
        const menu = getDecision(g)!
        assert.ok(menu.options[0])
        act(g, menu.seat, menu.id, menu.options[0].id)
      }
      assert.notEqual(g.phase, '选将', mode)
      assert.ok(g.players.every(p => p.kingdom || p.hero))
    }
  }
})

test('演武场切换版本和单独重开不会影响已有房间', () => {
  const original = startPractice(labels, 'identity', 'mobile', 2416)
  const snapshot = JSON.stringify(original)
  const next = startPractice(labels, 'standard', 'classic', 2416)
  const d = getDecision(next)!
  act(next, d.seat, d.id, d.options[0].id)
  assert.equal(JSON.stringify(original), snapshot)
  assert.equal(JSON.stringify(startPractice(labels, 'identity', 'mobile', 2416)), snapshot)
})
