/**
 * Offline roster audit: compare the local official mobile catalogue snapshot
 * with the generals that are actually playable in this repository.
 *
 * This command only reads local files and local roster data. It never fetches
 * the network, never rewrites the official catalogue, and never treats an
 * official listing as proof that a general was implemented or released.
 *
 * Run:
 *   node --import tsx scripts/audit-mobile-roster.ts
 *   node --import tsx scripts/audit-mobile-roster.ts --json
 *   node --import tsx scripts/audit-mobile-roster.ts --write
 *   node --import tsx scripts/audit-mobile-roster.ts --official <path>
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { heroes } from '../game/catalog'
import { mobileSkillForms } from './mobile-skill-forms'
import { identityPackFor, mobileIdentityRoster, readyIdentityMobile } from '../game/expansions/identity-mobile.roster'
import { kingdomHeroes } from '../game/kingdoms-catalog'

export type OfficialEntry = {
  id: number
  name: string
  faction: string
  modes: string[]
  skill_names: string[]
}

export type RosterUnit = {
  mode: '身份' | '国战'
  name: string
  faction: string
  skills: string[]
  officialId?: number
}

export type AuditStatus = 'confirmed' | 'version_pending' | 'unverified' | 'unmatched'

export type AuditRow = {
  id: number
  name: string
  faction: string
  modes: string[]
  status: AuditStatus
  reason: string
  matchedMode?: '身份' | '国战'
  matchedOfficialId?: number
  matchedName?: string
  /** Per-mode proof. A dual-mode row must not inherit confirmation from the other mode. */
  modeStatus?: Partial<Record<'身份' | '国战', AuditStatus>>
}

export type AuditCounts = Record<AuditStatus, number>
export type AuditByMode = Record<'身份' | '国战', AuditCounts>
export type CatalogueGap = { id: number; name: string; missing: string[] }

export type AuditSummary = {
  source: string
  retrievedAt?: string
  listedTotal?: number
  missingRecords?: CatalogueGap[]
  officialEntries: number
  product: {
    identity: number
    identityWithOfficialId: number
    guozhan: number
  }
  counts: AuditCounts
  byMode: AuditByMode
  reasonCounts: Record<string, number>
  releaseProofThisRound: 0
  examples: Record<AuditStatus, AuditRow[]>
  rows: AuditRow[]
}

const STATUSES: AuditStatus[] = ['confirmed', 'version_pending', 'unverified', 'unmatched']
const STATUS_LABELS: Record<AuditStatus, string> = {
  confirmed: '可确证匹配',
  version_pending: '待核版',
  unverified: '未核实',
  unmatched: '未匹配',
}
const SUPPORTED_MODES = ['身份', '国战'] as const
const FACTIONS_BY_MODE: Record<'身份' | '国战', string[]> = {
  身份: ['魏', '蜀', '吴', '群', '神', '魔'],
  国战: ['魏', '蜀', '吴', '群'],
}
const EXAMPLE_LIMIT = 5
const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEFAULT_OFFICIAL = path.join(REPO_ROOT, 'docs', 'expansions', 'mobile-official-catalogue.json')
const DEFAULT_STATUS_DOC = path.join(REPO_ROOT, 'docs', 'expansions', 'mobile-roster-status.md')
const STATUS_MARKER = '<!-- generated: mobile-roster-status -->'

function normalizeSkills(skills: string[]): string[] {
  return skills.map(skill => skill.trim()).filter(Boolean).sort()
}

function skillsEqual(a: string[], b: string[]): boolean {
  const left = normalizeSkills(a)
  const right = normalizeSkills(b)
  return left.length === right.length && left.every((skill, index) => skill === right[index])
}

function isSupportedMode(mode: string): mode is '身份' | '国战' {
  return mode === '身份' || mode === '国战'
}

// The official pages sometimes print an interpunct ("界·关羽") while the roster
// uses the joined display name ("界关羽"). Separators are not version evidence.
function normalizeName(name: string): string {
  return name.replace(/[\s·・•]+/g, '')
}

function makeRow(
  entry: OfficialEntry,
  status: AuditStatus,
  reason: string,
  matchedMode?: '身份' | '国战',
  matchedOfficialId?: number,
  matchedName?: string,
): AuditRow {
  const row: AuditRow = {
    id: entry.id,
    name: entry.name,
    faction: entry.faction,
    modes: entry.modes,
    status,
    reason,
  }
  if (matchedMode !== undefined) row.matchedMode = matchedMode
  if (matchedOfficialId !== undefined) row.matchedOfficialId = matchedOfficialId
  if (matchedName !== undefined) row.matchedName = matchedName
  return row
}

type ModeResult = {
  status: AuditStatus
  reason: string
  matchedOfficialId?: number
  matchedName?: string
}

function classifyIdentityMode(
  entry: OfficialEntry,
  officialSkills: string[],
  units: RosterUnit[],
): ModeResult {
  // Stable official identity id. This is the only confirmed-match path.
  const idUnit = units.find(unit => unit.mode === '身份' && unit.officialId === entry.id)
  if (idUnit) {
    if (normalizeName(idUnit.name) !== normalizeName(entry.name) || idUnit.faction !== entry.faction) {
      return { status: 'unverified', reason: 'id_conflict' }
    }
    const exactName = idUnit.name === entry.name
    if (skillsEqual(idUnit.skills, officialSkills)) {
      return {
        status: 'confirmed',
        reason: exactName ? 'official_id_and_skills' : 'official_id_and_skills_name_variant',
        matchedOfficialId: entry.id,
        matchedName: idUnit.name,
      }
    }
    return {
      status: 'version_pending',
      reason: 'same_id_skills_differ',
      matchedOfficialId: entry.id,
      matchedName: idUnit.name,
    }
  }

  // Same-name identity candidate. Without a stable id this stays pending.
  const normalizedName = normalizeName(entry.name)
  const candidates = units.filter(unit => unit.mode === '身份' && normalizeName(unit.name) === normalizedName)
  if (candidates.length > 1) return { status: 'unverified', reason: 'ambiguous_name_candidates' }
  if (candidates.length === 1) {
    const candidate = candidates[0]
    if (candidate.faction !== entry.faction) {
      return { status: 'unverified', reason: 'same_name_faction_differs', matchedName: candidate.name }
    }
    return {
      status: 'version_pending',
      reason: skillsEqual(candidate.skills, officialSkills)
        ? 'name_and_skills_match_without_official_id'
        : 'same_name_skills_differ',
      matchedName: candidate.name,
    }
  }

  return { status: 'unmatched', reason: 'no_candidate' }
}

function classifyGuozhanMode(
  entry: OfficialEntry,
  officialSkills: string[],
  units: RosterUnit[],
): ModeResult {
  // National-war roster entries have no official mobile stable id, so even an
  // exact name/faction/skill match remains version-pending.
  const normalizedName = normalizeName(entry.name)
  const candidates = units.filter(
    unit =>
      unit.mode === '国战' &&
      normalizeName(unit.name) === normalizedName &&
      unit.faction === entry.faction,
  )
  if (candidates.length > 1) return { status: 'unverified', reason: 'ambiguous_name_candidates' }
  if (candidates.length === 1) {
    return {
      status: 'version_pending',
      reason: skillsEqual(candidates[0].skills, officialSkills)
        ? 'guozhan_match_without_official_id'
        : 'guozhan_same_name_skills_differ',
      matchedName: candidates[0].name,
    }
  }
  return { status: 'unmatched', reason: 'no_candidate' }
}

/**
 * Pure classifier. It never infers a match from a shared name alone: mode,
 * faction and the complete printed skill list must agree. A stable official ID
 * is the only path to `confirmed`, and each official mode is checked separately
 * so a dual-mode row cannot inherit proof from the other mode.
 */
export function classifyOfficialEntries(entries: OfficialEntry[], units: RosterUnit[]): AuditRow[] {
  return entries.map(entry => {
    const officialSkills = normalizeSkills(entry.skill_names)
    const supportedModes = entry.modes.filter(isSupportedMode)
    const unverifiedModes: Partial<Record<'身份' | '国战', AuditStatus>> = {}
    for (const mode of supportedModes) unverifiedModes[mode] = 'unverified'

    if (
      entry.name.trim() === '' ||
      entry.faction.trim() === '' ||
      entry.modes.length === 0 ||
      officialSkills.length === 0
    ) {
      const row = makeRow(entry, 'unverified', 'missing_fields')
      row.modeStatus = unverifiedModes
      return row
    }

    if (supportedModes.length === 0) {
      return makeRow(entry, 'unverified', 'unsupported_mode')
    }

    if (!supportedModes.some(mode => FACTIONS_BY_MODE[mode].includes(entry.faction))) {
      const row = makeRow(entry, 'unverified', 'unsupported_faction')
      row.modeStatus = unverifiedModes
      return row
    }

    // A national-war-only label cannot reuse an official identity stable id.
    if (!supportedModes.includes('身份') && units.some(unit => unit.officialId === entry.id)) {
      const row = makeRow(entry, 'unverified', 'mode_conflict_for_official_id')
      row.modeStatus = unverifiedModes
      return row
    }

    const modeResults: Partial<Record<'身份' | '国战', ModeResult>> = {}
    if (supportedModes.includes('身份')) {
      const forms = mobileSkillForms(entry,'identity',entry.skill_names)
      modeResults['身份'] = classifyIdentityMode(entry, forms?.names ?? officialSkills, units)
    }
    if (supportedModes.includes('国战')) {
      modeResults['国战'] = classifyGuozhanMode(entry, officialSkills, units)
    }

    const modeStatus: Partial<Record<'身份' | '国战', AuditStatus>> = {}
    for (const mode of SUPPORTED_MODES) {
      const result = modeResults[mode]
      if (result) modeStatus[mode] = result.status
    }

    // Row status is the strongest proof across the official modes; the per-mode
    // map above is what the by-mode table counts.
    for (const status of ['confirmed', 'version_pending', 'unverified'] as const) {
      const match = SUPPORTED_MODES.map(mode => ({ mode, result: modeResults[mode] })).find(
        item => item.result?.status === status,
      )
      if (match?.result) {
        const row = makeRow(
          entry,
          status,
          match.result.reason,
          match.mode,
          match.result.matchedOfficialId,
          match.result.matchedName,
        )
        row.modeStatus = modeStatus
        return row
      }
    }

    const row = makeRow(entry, 'unmatched', 'no_candidate')
    row.modeStatus = modeStatus
    return row
  })
}

/** Build the audit units from the actual playable identity and national-war rosters. */
export function buildProductUnits(): RosterUnit[] {
  const officialIdentity = new Map<string, { id: number; pack: string }>()
  for (const row of mobileIdentityRoster) {
    if (readyIdentityMobile.has(row.id)) {
      officialIdentity.set(row.entry[1], { id: row.id, pack: identityPackFor(row.id) })
    }
  }

  const identity: RosterUnit[] = heroes.map(hero => {
    const stable = officialIdentity.get(hero.name)
    const unit: RosterUnit = {
      mode: '身份',
      name: hero.name,
      faction: hero.faction,
      skills: hero.skills.map(skill => skill.name),
    }
    if (stable && stable.pack === hero.pack) unit.officialId = stable.id
    return unit
  })

  const guozhan: RosterUnit[] = kingdomHeroes.map(hero => ({
    mode: '国战',
    name: hero.name,
    faction: hero.faction,
    skills: hero.skills.map(skill => skill.name),
  }))

  return [...identity, ...guozhan]
}

function emptyCounts(): AuditCounts {
  return { confirmed: 0, version_pending: 0, unverified: 0, unmatched: 0 }
}

export function auditOfficialCatalogue(
  entries: OfficialEntry[],
  source: string,
  meta: { retrievedAt?: string; listedTotal?: number; missingRecords?: CatalogueGap[] } = {},
  units: RosterUnit[] = buildProductUnits(),
): AuditSummary {
  const rows = classifyOfficialEntries(entries, units)
  const counts = emptyCounts()
  const byMode: AuditByMode = { 身份: emptyCounts(), 国战: emptyCounts() }
  const reasonCounts: Record<string, number> = {}
  const examples: Record<AuditStatus, AuditRow[]> = {
    confirmed: [],
    version_pending: [],
    unverified: [],
    unmatched: [],
  }

  for (const row of rows) {
    counts[row.status]++
    reasonCounts[row.reason] = (reasonCounts[row.reason] ?? 0) + 1
    for (const mode of SUPPORTED_MODES) {
      const status = row.modeStatus?.[mode]
      if (status) byMode[mode][status]++
    }
  }

  // Prefer at least one example per reason so display-name variants and skill
  // differences do not get hidden behind a run of identical reasons.
  for (const status of STATUSES) {
    const pool = rows.filter(row => row.status === status)
    const selected: AuditRow[] = []
    const seenReasons = new Set<string>()
    for (const row of pool) {
      if (selected.length >= EXAMPLE_LIMIT) break
      if (!seenReasons.has(row.reason)) {
        selected.push(row)
        seenReasons.add(row.reason)
      }
    }
    for (const row of pool) {
      if (selected.length >= EXAMPLE_LIMIT) break
      if (!selected.includes(row)) selected.push(row)
    }
    examples[status] = selected
  }

  return {
    source,
    ...(meta.retrievedAt ? { retrievedAt: meta.retrievedAt } : {}),
    ...(meta.listedTotal !== undefined ? { listedTotal: meta.listedTotal } : {}),
    ...(meta.missingRecords && meta.missingRecords.length ? { missingRecords: meta.missingRecords } : {}),
    officialEntries: rows.length,
    product: {
      identity: units.filter(unit => unit.mode === '身份').length,
      identityWithOfficialId: units.filter(unit => unit.mode === '身份' && unit.officialId !== undefined).length,
      guozhan: units.filter(unit => unit.mode === '国战').length,
    },
    counts,
    byMode,
    reasonCounts,
    releaseProofThisRound: 0,
    examples,
    rows,
  }
}

function normalizeOfficialEntry(raw: unknown): OfficialEntry {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: Number(record.id),
    name: typeof record.name === 'string' ? record.name : '',
    faction: typeof record.faction === 'string' ? record.faction : '',
    modes: Array.isArray(record.modes) ? record.modes.filter((mode): mode is string => typeof mode === 'string') : [],
    skill_names: Array.isArray(record.skill_names)
      ? record.skill_names.filter((skill): skill is string => typeof skill === 'string')
      : [],
  }
}

export type LoadedCatalogue = {
  entries: OfficialEntry[]
  retrievedAt?: string
  listedTotal?: number
  missingRecords?: CatalogueGap[]
}

/** Load the already-built local snapshot. Returns null when it has not been generated yet. */
export function loadOfficialCatalogue(filePath: string): LoadedCatalogue | null {
  if (!existsSync(filePath)) return null
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown>
  if (!Array.isArray(raw.generals)) {
    throw new Error('official catalogue must contain a "generals" array')
  }
  const meta = (raw.meta && typeof raw.meta === 'object' ? raw.meta : {}) as Record<string, unknown>
  const metaCounts = (meta.counts && typeof meta.counts === 'object' ? meta.counts : {}) as Record<string, unknown>
  const missingRecords = Array.isArray(meta.gaps)
    ? meta.gaps
        .map(gap => {
          const record = (gap && typeof gap === 'object' ? gap : {}) as Record<string, unknown>
          return {
            id: Number(record.id),
            name: typeof record.name === 'string' ? record.name : '',
            missing: Array.isArray(record.missing)
              ? record.missing.filter((item): item is string => typeof item === 'string')
              : [],
          }
        })
        .filter(gap => Number.isFinite(gap.id))
    : []
  return {
    entries: raw.generals.map(normalizeOfficialEntry),
    ...(typeof meta.retrieved_at === 'string' ? { retrievedAt: meta.retrieved_at } : {}),
    ...(typeof metaCounts.unique_detail_ids_on_list_page === 'number'
      ? { listedTotal: metaCounts.unique_detail_ids_on_list_page }
      : {}),
    ...(missingRecords.length ? { missingRecords } : {}),
  }
}

function formatRowExample(row: AuditRow): string {
  const modes = row.modes.length ? row.modes.join('+') : '无模式'
  const target = row.matchedMode
    ? `${row.matchedMode}${row.matchedOfficialId !== undefined ? `:${row.matchedOfficialId}` : ''}${
        row.matchedName && row.matchedName !== row.name ? ` (名册:${row.matchedName})` : ''
      }`
    : ''
  const matched = target ? `，matched=${target}` : ''
  return `- ID ${row.id} ${row.name || '(无名)'}（${row.faction || '无势力'}，${modes}）reason=${row.reason}${matched}`
}

export function formatAuditReport(summary: AuditSummary): string {
  const lines: string[] = []
  lines.push('移动版名册离线对照')
  lines.push(`官方快照: ${summary.source}`)
  if (summary.retrievedAt) lines.push(`快照采集时间: ${summary.retrievedAt}`)
  if (summary.listedTotal !== undefined) lines.push(`官方总表去重 ID: ${summary.listedTotal}`)
  lines.push(`官方条目: ${summary.officialEntries}`)
  if (summary.missingRecords?.length) {
    lines.push(
      `快照缺口: ${summary.missingRecords.length}（${summary.missingRecords
        .map(gap => `ID ${gap.id} ${gap.name || '(无名)'}`)
        .join('、')}；未计入对照）`,
    )
  }
  lines.push(
    `产品单位: 身份 ${summary.product.identity}（含官方稳定 ID ${summary.product.identityWithOfficialId}）、国战 ${summary.product.guozhan}`,
  )
  lines.push('本轮发布证明: 0（快照只证明官网收录，不证明本产品已实现或已上线）')
  lines.push('')
  lines.push('状态计数:')
  for (const status of STATUSES) {
    lines.push(`- ${STATUS_LABELS[status]} (${status}): ${summary.counts[status]}`)
  }
  lines.push('')
  lines.push('按模式:')
  for (const mode of SUPPORTED_MODES) {
    const row = summary.byMode[mode]
    lines.push(
      `- ${mode}: confirmed ${row.confirmed} / version_pending ${row.version_pending} / unverified ${row.unverified} / unmatched ${row.unmatched}`,
    )
  }
  lines.push('')
  lines.push('原因分布:')
  for (const [reason, count] of Object.entries(summary.reasonCounts).sort(
    (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
  )) {
    lines.push(`- ${reason}: ${count}`)
  }
  lines.push('')
  lines.push('例子:')
  for (const status of STATUSES) {
    lines.push(`[${STATUS_LABELS[status]} ${status}]`)
    if (summary.examples[status].length === 0) lines.push('- （无）')
    else for (const row of summary.examples[status]) lines.push(formatRowExample(row))
  }
  lines.push('')
  lines.push('说明: 未匹配不是“官方总数减已匹配”的结果；每一行均由分类器独立判定。')
  return lines.join('\n')
}

export function renderStatusMarkdown(summary: AuditSummary): string {
  const generatedAt = new Date().toISOString()
  const lines: string[] = []
  lines.push(STATUS_MARKER)
  lines.push('')
  lines.push(`## 自动对照结果（${generatedAt}）`)
  lines.push('')
  lines.push(`- 官方快照：\`${summary.source}\``)
  if (summary.retrievedAt) lines.push(`- 快照采集时间：${summary.retrievedAt}`)
  if (summary.listedTotal !== undefined) lines.push(`- 官方总表去重 ID：${summary.listedTotal}`)
  lines.push(`- 官方条目：${summary.officialEntries}`)
  if (summary.missingRecords?.length) {
    lines.push(
      `- 快照缺口：${summary.missingRecords.length}（${summary.missingRecords
        .map(gap => `ID ${gap.id} ${gap.name || '(无名)'}`)
        .join('、')}；未计入对照）`,
    )
  }
  lines.push(
    `- 产品单位：身份 ${summary.product.identity}（含官方稳定 ID ${summary.product.identityWithOfficialId}）、国战 ${summary.product.guozhan}`,
  )
  lines.push('- **本轮发布证明：0**。官网收录不等于本产品已实现或已上线。')
  lines.push('')
  lines.push('| 状态 | 数量 |')
  lines.push('| --- | ---: |')
  for (const status of STATUSES) {
    lines.push(`| ${STATUS_LABELS[status]} \`${status}\` | ${summary.counts[status]} |`)
  }
  lines.push('')
  lines.push('| 模式 | 可确证匹配 | 待核版 | 未核实 | 未匹配 |')
  lines.push('| --- | ---: | ---: | ---: | ---: |')
  for (const mode of SUPPORTED_MODES) {
    const row = summary.byMode[mode]
    lines.push(`| ${mode} | ${row.confirmed} | ${row.version_pending} | ${row.unverified} | ${row.unmatched} |`)
  }
  lines.push('')
  lines.push('### 原因分布')
  lines.push('')
  lines.push('| 原因 | 数量 |')
  lines.push('| --- | ---: |')
  for (const [reason, count] of Object.entries(summary.reasonCounts).sort(
    (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
  )) {
    lines.push(`| \`${reason}\` | ${count} |`)
  }
  lines.push('')
  lines.push('### 例子')
  lines.push('')
  for (const status of STATUSES) {
    lines.push(`**${STATUS_LABELS[status]} \`${status}\`**`)
    lines.push('')
    if (summary.examples[status].length === 0) lines.push('- （无）')
    else for (const row of summary.examples[status]) lines.push(formatRowExample(row))
    lines.push('')
  }
  lines.push('未匹配数量不是“官方总数减已匹配”的绝对值；每一行由分类器独立判定。')
  lines.push('')
  lines.push('复现：`node --import tsx scripts/audit-mobile-roster.ts`。只读本地快照，不联网、不重抓、不改官方图鉴。')
  return lines.join('\n')
}

/** Append or replace the generated section while preserving hand-written notes above it. */
export function writeStatusDoc(summary: AuditSummary, docPath: string): void {
  const generated = renderStatusMarkdown(summary)
  let output = generated
  if (existsSync(docPath)) {
    const existing = readFileSync(docPath, 'utf8')
    const markerAt = existing.indexOf(STATUS_MARKER)
    output = markerAt >= 0 ? `${existing.slice(0, markerAt).trimEnd()}\n\n${generated}` : `${existing.trimEnd()}\n\n${generated}`
  }
  writeFileSync(docPath, `${output}\n`, 'utf8')
}

function displayPath(filePath: string): string {
  const relative = path.relative(REPO_ROOT, filePath)
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? relative.split(path.sep).join('/')
    : filePath
}

function parseArgs(argv: string[]): { json: boolean; write: boolean; officialPath: string } {
  let json = false
  let write = false
  let officialPath = DEFAULT_OFFICIAL
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--json') json = true
    else if (arg === '--write') write = true
    else if (arg === '--official') {
      const value = argv[++index]
      if (!value) throw new Error('--official requires a path')
      officialPath = path.resolve(value)
    } else if (arg.startsWith('--official=')) {
      officialPath = path.resolve(arg.slice('--official='.length))
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node --import tsx scripts/audit-mobile-roster.ts [--json] [--write] [--official <path>]')
      process.exit(0)
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  return { json, write, officialPath }
}

function main(): void {
  let args: ReturnType<typeof parseArgs>
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
    return
  }

  if (!existsSync(args.officialPath)) {
    console.error(`未找到官方快照: ${args.officialPath}`)
    console.error('未生成任何总数，也没有重新抓取。')
    console.error('等本地图鉴生成完成后运行:')
    console.error('  node --import tsx scripts/audit-mobile-roster.ts')
    console.error('也可以指定已有快照:')
    console.error('  node --import tsx scripts/audit-mobile-roster.ts --official <path-to-snapshot.json>')
    process.exitCode = 2
    return
  }

  let loaded: LoadedCatalogue | null
  try {
    loaded = loadOfficialCatalogue(args.officialPath)
  } catch (error) {
    console.error(`官方快照无法解析: ${(error as Error).message}`)
    process.exitCode = 1
    return
  }
  if (!loaded) {
    console.error(`未找到官方快照: ${args.officialPath}`)
    process.exitCode = 2
    return
  }

  const summary = auditOfficialCatalogue(loaded.entries, displayPath(args.officialPath), {
    retrievedAt: loaded.retrievedAt,
    listedTotal: loaded.listedTotal,
    missingRecords: loaded.missingRecords,
  })

  if (args.write) {
    writeStatusDoc(summary, DEFAULT_STATUS_DOC)
    console.error(`已写入 ${DEFAULT_STATUS_DOC}`)
  }
  console.log(args.json ? JSON.stringify(summary, null, 2) : formatAuditReport(summary))
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (invokedDirectly) main()
