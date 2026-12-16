import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCoverage, evidence, factualIssues } from '../scripts/mobile-coverage'
import { apiFacts, readSkills } from '../scripts/update-mobile-facts.mjs'
import { printHero } from '../game/editions'
import { mobileKingdomHolds } from '../game/kingdoms-catalog'

test('官方导航分模式解析，国战技能不会从身份栏补齐', () => {
  const header = '<ul class="hero-from"><li>身份</li><li>国战</li></ul>'
  const identity = '<ul class="skill-nav"><li><a>普通</a></li><li><a>主公</a></li></ul>'
  const kingdoms = '<ul class="skill-nav"><li><a>普通</a></li></ul>'
  assert.deepEqual(readSkills(header + identity + kingdoms), {identity:['普通','主公'], kingdoms:['普通']})
  assert.throws(() => readSkills(header + identity), /unmatched_mode_navigation/)
  const data = {id:1, name:'甲', nation:'蜀', sex:1, life:4,
    skills:{sf:['普通|仅有身份信息', '主公|描述'], gz:['普通|另一版本']}}
  const row = apiFacts(data, 1)
  assert.equal(row.hp, 4)
  assert.ok(!('kingdomHp' in row))
  assert.ok(!JSON.stringify(row).includes('描述'))
  assert.throws(() => apiFacts(data, 2), /identity_mismatch/)
})

test('同名异版、不同技能和失败样本不共享通过记录', () => {
  const rows = [
    {id:316, mode:'kingdoms', skill:'礼让', kind:'model', passed:true},
    {id:316, mode:'kingdoms', skill:'礼让', kind:'model', passed:false},
  ] as const
  assert.equal(evidence([...rows], 316, 'kingdoms', '礼让', 'model'), 'failed')
  assert.equal(evidence([...rows], 316, 'identity', '礼让', 'model'), 'unverified')
  assert.equal(evidence([...rows], 335, 'kingdoms', '礼让', 'model'), 'unverified')
  assert.equal(evidence([...rows], 316, 'kingdoms', '名士', 'model'), 'unverified')
  assert.equal(evidence([...rows], 316, 'kingdoms', '礼让', 'engine'), 'unverified')
})

test('国战来源冲突只阻塞国战，不以身份体力代替阴阳鱼', () => {
  const source = {id:9907,name:'甲',hp:3,gender:'女',faction:'蜀',skills:{identity:['甲技'],kingdoms:['乙技']},issues:['kingdoms_label_conflict']}
  const base = {name:'甲',hp:3,gender:'女',faction:'蜀',portrait:1,pack:'standard'} as const
  const idHero = printHero({...base,skills:[{name:'甲技',description:'示例'}]}, 'identity', source.id)
  const kgHero = printHero({...base,hp:1.5,skills:[{name:'乙技',description:'示例'}]}, 'kingdoms', source.id)
  assert.deepEqual(factualIssues(source, 'identity', idHero), [])
  assert.deepEqual(factualIssues(source, 'kingdoms', kgHero), ['kingdoms_label_conflict'])
  assert.ok(factualIssues(source, 'identity', {...idHero,hp:4}).includes('hp'))
})

test('可选身份与国战版本均能唯一映射到对应官方模式和完整技能列表', () => {
  const {rows, summary} = buildCoverage()
  const active = rows.filter(row=>row.playable)
  assert.equal(new Set(rows.map(row=>row.id)).size, summary.listed)
  assert.equal(new Set(active.map(row=>row.heroId)).size, active.length)
  assert.deepEqual(active.filter(row=>row.issues.length).map(r=>[r.id,r.mode,r.issues]), [])
  assert.ok(active.every(row=>row.skills.length && row.skills.every(skill=>skill.registered && skill.skillId)))
  assert.ok(rows.filter(row=>row.mode==='unknown').every(row=>!row.playable && row.skills.length===0))
})

test('国战公告冲突只冻结对应国战版本，公告体力独立于身份版', () => {
  const {rows} = buildCoverage()
  const kg = rows.filter(row => row.mode === 'kingdoms')
  const held = kg.filter(row => row.held)
  assert.deepEqual(new Set(held.map(row => row.id)), mobileKingdomHolds)
  assert.ok(held.every(row => !row.playable && row.status === 'pending_source'))
  assert.ok(kg.filter(row => row.notice?.conflict).every(row => row.held && row.notice?.source))
  assert.ok(rows.filter(row => row.mode === 'identity').every(row => !row.held && !row.notice))
  assert.ok(held.every(row => row.skills.every(s => s.model === 'unverified')))
  const dun = kg.find(row => row.id === 17)!
  assert.equal(dun.officialHp, 2.5)
  assert.equal(dun.hpSource, 'notice')
  assert.equal(dun.gameHp, dun.officialHp)
  assert.notEqual(dun.officialHp, rows.find(row => row.mode === 'identity' && row.id === 17)!.officialHp! / 2)
  for (const [id,skill] of [[138,'马术'], [215,'天妒']] as const) {
    const row = kg.find(row => row.id === id)!
    assert.equal(row.officialHp, undefined)
    assert.deepEqual(row.skills.map(s => s.name), [skill])
    assert.equal(row.standardNameListed20250919, false)
  }
})
