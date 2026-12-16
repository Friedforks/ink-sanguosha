/**
 * Capture public factual metadata only. The updater never saves descriptions,
 * portraits, raw responses, cookies, or a guessed kingdom HP value.
 * Use a new scratch directory for each refresh. An interrupted run can be
 * resumed with the same directory. The immutable catalogue is the PC baseline.
 * node scripts/update-mobile-facts.mjs --refresh --cache <scratch-directory>
 * node scripts/update-mobile-facts.mjs --cache <scratch-directory> --write
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

const root = fileURLToPath(new URL('../', import.meta.url))
const cataloguePath = path.join(root, 'docs/expansions/mobile-official-catalogue.json')
const output = path.join(root, 'docs/expansions/mobile-official-facts.json')
const host = 'https://www.sanguosha.cn'
const listUrl = host + '/pc/hero-list.html'
const apiUrl = host + '/api/generals/'
const read = file => JSON.parse(readFileSync(file, 'utf8'))
function save(file, content) {
  const temp = file + '.tmp-' + process.pid
  writeFileSync(temp, content)
  renameSync(temp, file)
}

async function get(url, referer) {
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Accept: referer ? 'application/json' : 'text/html', 'User-Agent': 'Mozilla/5.0', ...(referer ? { Referer: referer } : {}) },
  })
  if (!response.ok) throw Error('HTTP_' + response.status)
  return response.text()
}

const fields = { sf: 'identity', gz: 'kingdoms' }
export function apiFacts(data, id) {
  if (Number(data?.id) !== id || !data.name?.trim() || !data.nation?.trim()) throw Error('identity_mismatch')
  /** @type {{id:number, name:string, faction:string, skills:Record<string,string[]>, issues:string[], hp?:number, gender?:string, multipleForms?:boolean}} */
  const row = { id, name: data.name.trim(), faction: data.nation.trim(), skills: {}, issues: [] }
  if (Number.isSafeInteger(data.life) && data.life > 0) row.hp = data.life
  else row.issues.push('unknown_life')
  if (data.sex === 1 || data.sex === 2) row.gender = data.sex === 1 ? '男' : '女'
  else row.issues.push('unknown_gender')
  if (data.is_multi_shape) row.multipleForms = true
  for (const [code, mode] of Object.entries(fields)) {
    const skills = data.skills?.[code]
    if (!Array.isArray(skills) || !skills.length) continue
    const names = skills.map(s => typeof s === 'string' && s.includes('|') ? s.split('|', 1)[0].trim() : '')
    if (names.some(name => !name || name.length > 30)) {
      row.issues.push('invalid_' + mode + '_skills')
      continue
    }
    row.skills[mode] = names
    if (new Set(names).size !== names.length) row.issues.push('duplicate_' + mode + '_skill')
  }
  if (!Object.keys(row.skills).length) throw Error('missing_skills')
  return row
}

async function capture(destination, id, fetchRow) {
  if (existsSync(destination) && read(destination).row) return true
  for (let attempt = 0; attempt < 2; ++attempt) {
    try {
      const row = await fetchRow(id)
      save(destination, JSON.stringify({ at: new Date().toISOString(), row }))
      return true
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'not_json' : error.message
      if (attempt === 0 && !/^HTTP_4(?!29)/.test(reason)) {
        await delay(reason === 'HTTP_429' ? 12_000 : 2000)
        continue
      }
      save(destination, JSON.stringify({ at: new Date().toISOString(), error: reason }))
      console.warn('未获取', id, reason)
      return false
    }
  }
}

async function refresh(cache, priority) {
  let html
  try {
    html = await get(listUrl)
  } catch {
    await delay(3000)
    html = await get(listUrl)
  }
  const ids = [...new Set([...html.matchAll(/hero-detail-(\d+)\.html/g)].map(m => Number(m[1])))]
  if (!ids.length) throw Error('官方图鉴总表格式发生变化。')
  save(path.join(cache, 'index.json'), JSON.stringify({ at: new Date().toISOString(), ids }))
  const queue = [...new Set([...priority.filter(id => ids.includes(id)), ...ids])]
  const baseline = read(cataloguePath)
  const dual = new Set(baseline.generals.filter(g => g.modes.includes('国战')).map(g => g.id))
  const knownMissing = new Set(baseline.meta.gaps.map(g => g.id))
  let completed = 0
  let failures = 0
  async function worker() {
    while (queue.length && failures < 6) {
      const id = queue.shift()
      const file = path.join(cache, id + '.json')
      const ok = await capture(file, id, async id => {
        const text = await get(apiUrl + id, host + '/hero-info.html?id=' + id)
        return apiFacts(JSON.parse(text).data, id)
      })
      // Some official PC entries have a second navigation while the API
      // returns only "sf". Retrieve that page, without deriving missing skills.
      if (knownMissing.has(id) || (dual.has(id) && !read(file).row?.skills.kingdoms)) {
        await delay(380)
        await capture(path.join(cache, id + '.pc.json'), id, async id => {
          return readSkills(await get(host + '/pc/hero-detail-' + id + '.html'))
        })
      }
      failures = ok ? 0 : failures + 1
      if (++completed % 50 === 0) console.log(completed, '/', ids.length)
      await delay(380)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (queue.length) throw Error('连续请求失败，已保存进度。可稍后重试。')
  console.log('官方图鉴已核对', completed)
}

const labels = { 身份: 'identity', 国战: 'kingdoms' }

/** A cached official page must have one skill navigation per labelled mode.
 * Never fill the kingdom version from the first (identity) list. */
export function readSkills(html) {
  const modeList = /<ul class="hero-from">([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? ''
  const modes = [...modeList.matchAll(/<li[^>]*>([^<]*)<\/li>/g)].map(m => labels[m[1].trim()])
  const menus = [...html.matchAll(/<ul class="skill-nav">([\s\S]*?)<\/ul>/g)]
  if (!modes.length || modes.some(mode => !mode) || menus.length !== modes.length) {
    throw Error('unmatched_mode_navigation')
  }
  return Object.fromEntries(modes.map((mode, index) => {
    const names = [...menus[index][1].matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map(m => m[1].trim())
    if (!names.length) throw Error('empty_skill_navigation')
    return [mode, names]
  }))
}

function comparePc(row, baseline, page) {
  if (!baseline) return
  if (baseline.name !== row.name) row.issues.push('name_conflict')
  if (baseline.faction !== row.faction) row.issues.push('faction_conflict')
  const expected = {identity: baseline.skill_names, ...page}
  for (const [label, mode] of Object.entries(labels)) {
    if (baseline.modes.includes(label) !== !!row.skills[mode]) row.issues.push(mode + '_label_conflict')
    if (expected[mode] && !row.skills[mode]) {
      row.skills[mode] = expected[mode]
      row[mode + 'Source'] = 'pc'
    } else if (expected[mode] && JSON.stringify(row.skills[mode]) !== JSON.stringify(expected[mode])) {
      row.issues.push(mode + '_skill_conflict')
      row[mode + 'PcSkills'] = expected[mode]
    }
  }
}

function compile(catalogue, cache, pages) {
  const index = read(path.join(cache, 'index.json'))
  const ids = new Set(index.ids)
  const reference = new Map(catalogue.generals.map(r => [r.id, r]))
  const gaps = new Map(catalogue.meta.gaps.map(r => [r.id, r.name]))
  const previous = existsSync(output) ? read(output) : null
  const saved = new Map(previous?.generals.map(row => [row.id, row]))
  const missing = [...reference.keys(), ...gaps.keys()].filter(id => !ids.has(id))
  if (missing.length) throw Error('总表缺少旧 ID，先人工核对版本差异 ' + missing.join(', '))
  const generals = []
  const failures = []
  const timestamps = []
  let comparedPages = 0
  for (const id of ids) {
    const base = reference.get(id)
    const file = path.join(cache, id + '.json')
    if (!existsSync(file)) throw Error('未完成采集，缺少 ID ' + id)
    const {at, row, error} = read(file)
    timestamps.push(at)
    const htmlFile = pages && path.join(pages, id + '.html')
    const liveFile = path.join(cache, id + '.pc.json')
    const latest = existsSync(liveFile) ? read(liveFile) : undefined
    if (latest) timestamps.push(latest.at)
    const page = latest?.row ?? (htmlFile && existsSync(htmlFile) ? readSkills(readFileSync(htmlFile, 'utf8')) : undefined)
    if (row) {
      if (id !== row.id) throw Error('缓存 ID 不符 ' + id)
      comparePc(row, base, page)
      const anomaly = catalogue.meta.official_page_anomalies.different_names_with_identical_skill_name_sets
        .find(group => group.entries.some(entry => entry.id === id))
      if (anomaly && JSON.stringify(row.skills.identity) === JSON.stringify(anomaly.skill_names)) {
        row.issues.push('shared_skill_list_pending_review')
      }
      if (page) ++comparedPages
      generals.push(row)
      continue
    }
    // Keep successful earlier evidence if a new official request fails. It
    // remains explicitly stale until the same ID is fetched successfully.
    const prior = saved.get(id)
    const name = prior?.name ?? base?.name ?? gaps.get(id)
    if (!name) throw Error('未取得新增条目的名称 ' + id)
    const fallback = prior ?? (base
      ? {id, name, faction: base.faction, skills: {identity: base.skill_names, ...page}, issues: []}
      : {id, name, skills: {}, issues: ['missing_detail']})
    const reason = prior?.hp ? 'stale_api' : 'missing_api'
    const issues = [...new Set([...fallback.issues, reason])]
    generals.push({...fallback, issues})
    failures.push({id, error, pcError: latest?.error, ...(prior?.hp ? {previous: previous.meta.capturedThrough} : {})})
  }
  const withIdentity = generals.filter(r => r.skills.identity)
  const withKingdoms = generals.filter(r => r.skills.kingdoms)
  const stats = {
    listed: ids.size, apiSuccess: ids.size - failures.length,
    hp: generals.filter(r => r.hp).length, gender: generals.filter(r => r.gender).length,
    identity: withIdentity.length, kingdoms: withKingdoms.length,
    kingdomSkillDifferences: withKingdoms.filter(r => JSON.stringify(r.skills.identity) !== JSON.stringify(r.skills.kingdoms)).length,
    kingdomPcOnly: withKingdoms.filter(r => r.kingdomsSource === 'pc').length,
    identitySkillEntries: withIdentity.reduce((n, r) => n + r.skills.identity.length, 0),
    kingdomSkillEntries: withKingdoms.reduce((n, r) => n + r.skills.kingdoms.length, 0),
  }
  return {
    meta: {
      list: listUrl, api: apiUrl + '{id}', pc: catalogue.meta.detail_url_pattern,
      pcSnapshot: catalogue.meta.retrieved_at, listCheckedAt: index.at,
      capturedThrough: timestamps.sort().at(-1), comparedPages, stats, failures,
    },
    generals,
  }
}

function render({meta, generals}) {
  const rows = generals.map(row => '    ' + JSON.stringify(row)).join(',\n')
  return '{\n  "meta": ' + JSON.stringify(meta, null, 2).replaceAll('\n', '\n  ') + ',\n  "generals": [\n' + rows + '\n  ]\n}\n'
}

async function main() {
  const { values } = parseArgs({ options: {
    cache: { type: 'string' }, refresh: { type: 'boolean' }, write: { type: 'boolean' },
    priority: { type: 'string' }, pages: { type: 'string' },
  } })
  if (!values.cache) throw Error('请用 --cache 指定独立采集目录。')
  const cache = path.resolve(values.cache)
  if (values.refresh) {
    mkdirSync(cache, {recursive:true})
    await refresh(cache, (values.priority || '').split(',').map(Number))
  }
  if (values.write || !values.refresh) {
    const result = compile(read(cataloguePath), cache, values.pages)
    if (values.write) save(output, render(result))
    console.log(result.meta)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
