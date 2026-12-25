import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  auditOfficialCatalogue,
  buildProductUnits,
  classifyOfficialEntries,
  formatAuditReport,
  loadOfficialCatalogue,
  writeStatusDoc,
  type OfficialEntry,
  type RosterUnit,
} from '../scripts/audit-mobile-roster'

// Small local fixtures only. These tests never read the official snapshot,
// never fetch the network, and never touch the real status document.

const units: RosterUnit[] = [
  { mode: '身份', name: '甲', faction: '魏', skills: ['A', 'B'], officialId: 1 },
  { mode: '身份', name: '乙', faction: '蜀', skills: ['C'] },
  { mode: '国战', name: '丙', faction: '吴', skills: ['D'] },
  { mode: '国战', name: '丁', faction: '群', skills: ['E'] },
]

const entries: OfficialEntry[] = [
  { id: 1, name: '甲', faction: '魏', modes: ['身份'], skill_names: ['B', 'A'] },
  { id: 1, name: '甲', faction: '魏', modes: ['身份'], skill_names: ['A'] },
  { id: 2, name: '乙', faction: '蜀', modes: ['身份'], skill_names: ['C'] },
  { id: 3, name: '丙', faction: '吴', modes: ['国战'], skill_names: ['D'] },
  { id: 4, name: '戊', faction: '群', modes: ['身份'], skill_names: ['Z'] },
  { id: 5, name: '甲', faction: '群', modes: ['身份'], skill_names: ['A', 'B'] },
  { id: 6, name: '', faction: '魏', modes: ['身份'], skill_names: ['A'] },
  { id: 7, name: '未知将', faction: '未支持势力', modes: ['身份'], skill_names: ['X'] },
  { id: 8, name: '乙', faction: '蜀', modes: ['国战'], skill_names: ['C'] },
  { id: 9, name: '丙', faction: '吴', modes: ['身份', '国战'], skill_names: ['D'] },
  { id: 10, name: '甲', faction: '魏', modes: ['身份', '国战'], skill_names: ['A', 'B'] },
  { id: 1, name: '甲', faction: '魏', modes: ['国战'], skill_names: ['A', 'B'] },
  { id: 11, name: '丙', faction: '吴', modes: ['身份'], skill_names: ['D'] },
]

test('stable official ID plus exact skills is the only confirmed match', () => {
  const rows = classifyOfficialEntries(entries, units)
  assert.equal(rows[0].status, 'confirmed')
  assert.equal(rows[0].reason, 'official_id_and_skills')
  assert.equal(rows[0].matchedMode, '身份')
  assert.equal(rows[0].matchedOfficialId, 1)

  // Same ID but a shorter skill list is a version question, not a match.
  assert.equal(rows[1].status, 'version_pending')
  assert.equal(rows[1].reason, 'same_id_skills_differ')
})

test('same name without a stable ID stays version-pending or unverified', () => {
  const rows = classifyOfficialEntries(entries, units)
  assert.equal(rows[2].status, 'version_pending')
  assert.equal(rows[2].reason, 'name_and_skills_match_without_official_id')
  assert.equal(rows[2].matchedMode, '身份')

  assert.equal(rows[3].status, 'version_pending')
  assert.equal(rows[3].reason, 'guozhan_match_without_official_id')
  assert.equal(rows[3].matchedMode, '国战')

  assert.equal(rows[5].status, 'unverified')
  assert.equal(rows[5].reason, 'same_name_faction_differs')

  assert.equal(rows[10].status, 'version_pending')
  assert.equal(rows[10].reason, 'name_and_skills_match_without_official_id')
})

test('mode boundaries are explicit and non-adaptable rows are unverified', () => {
  const rows = classifyOfficialEntries(entries, units)
  // 乙 is playable in identity mode only; a 国战-only official row is unmatched.
  assert.equal(rows[8].status, 'unmatched')
  assert.equal(rows[8].reason, 'no_candidate')

  assert.equal(rows[6].status, 'unverified')
  assert.equal(rows[6].reason, 'missing_fields')
  assert.equal(rows[7].status, 'unverified')
  assert.equal(rows[7].reason, 'unsupported_faction')
  assert.equal(rows[11].status, 'unverified')
  assert.equal(rows[11].reason, 'mode_conflict_for_official_id')
})

test('魔 uses normal identity matching and is rejected in national war', () => {
  const entry: OfficialEntry = { id: 698, name: '魔甲', faction: '魔', modes: ['身份'], skill_names: ['X'] }
  const [missing] = classifyOfficialEntries([entry], units)
  assert.equal(missing.status, 'unmatched')
  assert.equal(missing.reason, 'no_candidate')
  assert.deepEqual(missing.modeStatus, { 身份: 'unmatched' })

  const identity: RosterUnit = { mode: '身份', name: '魔甲', faction: '魔', skills: ['X'], officialId: 698 }
  const [matched, rejected] = classifyOfficialEntries(
    [entry, { ...entry, modes: ['国战'] }],
    [...units, identity],
  )
  assert.equal(matched.status, 'confirmed')
  assert.equal(matched.reason, 'official_id_and_skills')
  assert.equal(matched.matchedOfficialId, 698)
  assert.equal(matched.matchedMode, '身份')
  assert.deepEqual(matched.modeStatus, { 身份: 'confirmed' })
  assert.equal(rejected.status, 'unverified')
  assert.equal(rejected.reason, 'unsupported_faction')
  assert.deepEqual(rejected.modeStatus, { 国战: 'unverified' })
})

test('display separators do not break a stable-ID match, but other names do', () => {
  const variantUnits: RosterUnit[] = [
    { mode: '身份', name: '界甲', faction: '魏', skills: ['A', 'B'], officialId: 1 },
  ]
  const rows = classifyOfficialEntries(
    [
      { id: 1, name: '界·甲', faction: '魏', modes: ['身份'], skill_names: ['A', 'B'] },
      { id: 1, name: '界·乙', faction: '魏', modes: ['身份'], skill_names: ['A', 'B'] },
    ],
    variantUnits,
  )
  assert.equal(rows[0].status, 'confirmed')
  assert.equal(rows[0].reason, 'official_id_and_skills_name_variant')
  assert.equal(rows[0].matchedName, '界甲')
  assert.equal(rows[1].status, 'unverified')
  assert.equal(rows[1].reason, 'id_conflict')
})

test('ambiguous same-name candidates are unverified instead of guessed', () => {
  const duplicated: RosterUnit[] = [
    ...units,
    { mode: '身份', name: '甲', faction: '魏', skills: ['A', 'B'] },
  ]
  const rows = classifyOfficialEntries(
    [{ id: 99, name: '甲', faction: '魏', modes: ['身份'], skill_names: ['A', 'B'] }],
    duplicated,
  )
  assert.equal(rows[0].status, 'unverified')
  assert.equal(rows[0].reason, 'ambiguous_name_candidates')
})

test('a dual-mode row cannot inherit confirmation from the other mode', () => {
  const dual = [{ id: 1, name: '甲', faction: '魏', modes: ['身份', '国战'], skill_names: ['A', 'B'] }]
  const rows = classifyOfficialEntries(dual, units)
  assert.equal(rows[0].status, 'confirmed')
  assert.equal(rows[0].matchedMode, '身份')
  assert.equal(rows[0].modeStatus?.['身份'], 'confirmed')
  assert.equal(rows[0].modeStatus?.['国战'], 'unmatched')

  const summary = auditOfficialCatalogue(dual, 'fixture.json', {}, units)
  assert.deepEqual(summary.byMode['国战'], {
    confirmed: 0,
    version_pending: 0,
    unverified: 0,
    unmatched: 1,
  })
})

test('summary counts are explicit per row, never total minus matched', () => {
  const summary = auditOfficialCatalogue(entries, 'fixture.json', { retrievedAt: '2026-01-01', listedTotal: 99 }, units)

  assert.equal(summary.officialEntries, entries.length)
  assert.deepEqual(summary.counts, {
    confirmed: 1,
    version_pending: 5,
    unverified: 4,
    unmatched: 3,
  })
  assert.equal(
    Object.values(summary.counts).reduce((sum, count) => sum + count, 0),
    summary.officialEntries,
  )
  assert.deepEqual(summary.byMode['身份'], {
    confirmed: 1,
    version_pending: 3,
    unverified: 3,
    unmatched: 3,
  })
  assert.deepEqual(summary.byMode['国战'], {
    confirmed: 0,
    version_pending: 2,
    unverified: 1,
    unmatched: 2,
  })
  assert.equal(summary.releaseProofThisRound, 0)
  assert.equal(summary.examples.version_pending.length, 5)
  assert.equal(summary.reasonCounts.official_id_and_skills, 1)
  assert.equal(summary.reasonCounts.name_and_skills_match_without_official_id, 2)
  assert.equal(summary.reasonCounts.no_candidate, 3)

  const report = formatAuditReport(summary)
  assert.match(report, /本轮发布证明: 0/)
  assert.match(report, /可确证匹配 \(confirmed\): 1/)
  assert.match(report, /未匹配不是“官方总数减已匹配”/)
})

test('the product units come from the actual playable rosters', () => {
  const productUnits = buildProductUnits()
  const identity = productUnits.filter(unit => unit.mode === '身份')
  const guozhan = productUnits.filter(unit => unit.mode === '国战')

  assert.equal(identity.length, 138)
  assert.equal(identity.filter(unit => unit.officialId !== undefined).length, 53)
  assert.equal(guozhan.length, 60)

  const caozhi = identity.find(unit => unit.name === '曹植')
  assert.ok(caozhi)
  assert.equal(caozhi.faction, '魏')
  assert.equal(caozhi.officialId, 101)
  assert.deepEqual(caozhi.skills, ['落英', '酒诗'])

  const caocao = guozhan.find(unit => unit.name === '曹操')
  assert.ok(caocao)
  assert.equal(caocao.faction, '魏')
  assert.deepEqual(caocao.skills, ['奸雄'])
  assert.equal(caocao.officialId, undefined)
})

test('missing snapshot is reported without inventing totals', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'roster-audit-'))
  try {
    assert.equal(loadOfficialCatalogue(path.join(dir, 'missing.json')), null)

    const file = path.join(dir, 'snapshot.json')
    writeFileSync(
      file,
      JSON.stringify({
        meta: {
          retrieved_at: '2026-01-01T00:00:00+08:00',
          counts: { unique_detail_ids_on_list_page: 2 },
          gaps: [{ id: 2, name: '乙', missing: ['detail_page'] }],
        },
        generals: [{ id: 1, name: '甲', faction: '魏', modes: ['身份'], skill_names: ['A', 'B'] }],
      }),
      'utf8',
    )
    const loaded = loadOfficialCatalogue(file)
    assert.ok(loaded)
    assert.equal(loaded.entries.length, 1)
    assert.equal(loaded.retrievedAt, '2026-01-01T00:00:00+08:00')
    assert.equal(loaded.listedTotal, 2)
    assert.deepEqual(loaded.missingRecords, [{ id: 2, name: '乙', missing: ['detail_page'] }])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status document appends once and replaces only the generated section', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'roster-status-'))
  try {
    const doc = path.join(dir, 'mobile-roster-status.md')
    writeFileSync(doc, '# Hand-written note\n', 'utf8')
    const summary = auditOfficialCatalogue(entries, 'fixture.json', {}, units)

    writeStatusDoc(summary, doc)
    const first = readFileSync(doc, 'utf8')
    assert.match(first, /^# Hand-written note/)
    assert.equal(first.split('generated: mobile-roster-status').length - 1, 1)

    writeStatusDoc(summary, doc)
    const second = readFileSync(doc, 'utf8')
    assert.match(second, /^# Hand-written note/)
    assert.equal(second.split('generated: mobile-roster-status').length - 1, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
