/**
 * Combine independently observable evidence. A catalogue match, a skill event
 * in a random game, a deterministic assertion and a model decision are distinct.
 * node --import tsx scripts/mobile-coverage.ts [--write]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { engineFingerprint } from '../backend/rule-journal'
import { duelOnly,duelGuides } from '../game/expansions/frontier/duel-roster'
import { heroes, mobileHeroes, mobileDuelHeroes, type Hero } from '../game/catalog'
import { kingdomHeroes, kingdomHeroesForEdition, mobileKingdomHolds, type KingdomHero } from '../game/kingdoms-catalog'
import { classicPrint, mobileId, ruleVersion, type HeroMode } from '../game/editions'
import { relatedSkillTexts, catalogueSkills } from '../game/skill-references'
import { mobileSkillForms } from './mobile-skill-forms'

type General = Hero | KingdomHero
type Official = {
  id: number
  name: string
  faction?: string
  gender?: string
  hp?: number
  skills: Partial<Record<HeroMode, string[]>>
  issues: string[]
}
type Facts = {
  meta: { listCheckedAt: string; capturedThrough: string; api: string; pc: string; list: string }
  generals: Official[]
}
type Count = {
  games: number; head: number; deputy: number; roles: Record<string, number>
  seats: number[]; skillEvents: Record<string, number>
  heroId?: string; example?: number
}
type NoticeUpdate = {
  id: number; name: string; skills: string[]; hp?: number; conflict?: boolean
  scope?: string; change: string; addedSkills?:string[]
}
type Notices = {
  reviewDateToronto: string
  standard: { published: string; source: string; names: Record<string, string[]> }
  notices: Array<{ published: string; source: string; updates: NoticeUpdate[] }>
  guides: Array<NoticeUpdate & {source:string}>
  unlinked: Array<{ key?:string; name: string; skills: string[]; hp?: number; source: string; faction?:string;gender?:string;rules?:string }>
}
type Simulation = {
  engineFingerprint: string; completed: number; failed: number; byEdition: Record<string, number>
  byHero: Record<HeroMode, Record<string, Count>>
}
type Check = {
  id: number|string; mode: HeroMode; skill: string; passed: boolean; kind?: 'engine' | 'room' | 'model'
}
type Checks = { checks: Check[]; engineFingerprint?: string }
const modes: HeroMode[] = ['identity', 'kingdoms']
const reportModes = [...modes,'duel1v1' as const]
const modeTitle = { duel1v1:'单挑擂台专属',identity: '身份／军八', kingdoms: '国战', unknown: '待核玩法' }
const docs = fileURLToPath(new URL('../docs/expansions/', import.meta.url))
const playable: Record<HeroMode, General[]> = { identity: [...mobileHeroes,...mobileDuelHeroes], kingdoms: kingdomHeroesForEdition('mobile') }
const classic: Record<HeroMode, General[]> = { identity: heroes, kingdoms: kingdomHeroes }
const aliases: Record<number, [string, string]> = {
  37: ['卧龙诸葛', '卧龙诸葛亮'],
  253: ['蒯越蒯良', '蒯良蒯越'],
  262: ['界卧龙诸葛', '界卧龙诸葛亮'],
}
// 身份模式同名印次保留本名与旧版，国战仍按自己的官方印次独立对照。
const identityAliases: Record<number, [string,string]> = { 323: ['陈武董袭','陈武董袭旧'] }
const normalized = (name: string) => name.replace(/[·・\s]/g, '')

function read<T>(file: string): T | undefined {
  const filename = path.join(docs, file)
  if (existsSync(filename)) return JSON.parse(readFileSync(filename, 'utf8'))
}

const notices = read<Notices>('mobile-kingdom-notices.json')
if (!notices) throw Error('缺少官方国战更新对照。')
const changes = new Map(notices.notices.flatMap(({published, source, updates}) =>
  updates.map(update => [update.id, {...update, published, source}] as const)))
const standardRoster = notices.standard
const guideFacts=new Map(notices.guides.map(item=>[item.id,item]))
const noticePrints=notices.unlinked.filter(item=>item.key)
const noticeAudit = { reviewed: notices.reviewDateToronto, unlinked: notices.unlinked.length }

function equalSkills(a: string[], b: string[]) {
  const sorted = [...b].sort()
  return a.length === b.length && [...a].sort().every((name, i) => name === sorted[i])
}

/** National-war notices and mode-specific guides may explicitly add a skill absent from the older API.
 * Append only the named additions. Never substitute the entire skill list or deduplicate
 * a stale patch silently when the API is updated. */
export function expectedMobileSkills(source:Official,mode:HeroMode){
  const raw=source.skills[mode]??[]
  const initial=mobileSkillForms(source,mode,raw)?.names??raw
  const change=mode==='kingdoms'?changes.get(source.id)??guideFacts.get(source.id):undefined
  if(!change?.addedSkills?.length)return [...initial]
  if(change.conflict||!change.source||normalized(change.name)!==normalized(source.name)||
     change.addedSkills.some(s=>!change.skills.includes(s)||initial.includes(s)))
    throw Error('请重新核对国战官方依据中的补充技能 #'+source.id)
  return [...initial,...change.addedSkills]
}

// #650 and #651 share the same API skill list. The official biography of #650
// explicitly names 跃渊. Its strategy notes independently match the other two
// effects. Keep the exception tied to that exact print, never to the list alone.
function confirmedFazheng(source:Official,mode:HeroMode){
  return mode==='identity'&&source.id===650&&source.name==='星·法正'&&source.hp===3&&
    source.faction==='群'&&source.gender==='男'&&source.skills.identity?.join('/')==='藏铗/堕洄/跃渊'
}
export function factualIssues(source: Official, mode: HeroMode, hero?: General) {
  const forms = mobileSkillForms(source,mode,source.skills[mode]??[])
  const issues = source.issues.filter(issue => !issue.includes(mode === 'identity' ? 'kingdoms' : 'identity') &&
    !(forms&&issue==='duplicate_identity_skill')&&
    !(issue==='shared_skill_list_pending_review'&&confirmedFazheng(source,mode)))
  const notice = mode === 'kingdoms' ? changes.get(source.id) : undefined
  if (notice && notice.name !== source.name) issues.push('notice_name_mismatch')
  if (notice?.conflict) issues.push('kingdoms_notice_conflict')
  if (mode === 'kingdoms' && mobileKingdomHolds.has(source.id)) issues.push('kingdoms_hold')
  if (!hero) return issues
  const name = normalized(source.name)
  const local = normalized(hero.name)
  const alias = mode === 'identity' ? identityAliases[source.id] ?? aliases[source.id] : aliases[source.id]
  if (name !== local && (alias?.[0] !== name || alias?.[1] !== local)) issues.push('name')
  if (hero.faction !== source.faction) issues.push('faction')
  if (hero.gender !== source.gender) issues.push('gender')
  if (mode === 'identity' && source.hp !== hero.hp) issues.push('hp')
  if (notice?.hp && notice.hp !== hero.hp) issues.push('kingdoms_notice_hp')
  const guide=mode==='kingdoms'?guideFacts.get(source.id):undefined
  if(guide&&(guide.hp!==hero.hp||guide.name!==hero.name||!equalSkills(guide.skills,catalogueSkills(hero).map(s=>s.name))))issues.push('kingdoms_guide_mismatch')
  if (!equalSkills(expectedMobileSkills(source,mode), catalogueSkills(hero).map(s => s.name))) issues.push('skills')
  if (hero.heroId !== mobileId(mode, source.id) || hero.edition !== 'mobile') issues.push('edition')
  if (catalogueSkills(hero).some(s => !s.description.trim() || s.skillId !== hero.heroId + ':' + s.name)) issues.push('skill_id_or_text')
  return issues
}

export function evidence(checks: Check[], id: number|string, mode: HeroMode, skill: string, kind: Check['kind']) {
  const exact = checks.filter(c => c.id === id && c.mode === mode && c.skill === skill && c.kind === kind)
  if (!exact.length) return 'unverified'
  return exact.every(c => c.passed === true) ? 'passed' : 'failed'
}

function classicReference(hero: General, mode: HeroMode) {
  const renamed: Record<number, string> = {284:'董卓', 346:'袁术', 370:'廖化', 372:'刘表'}
  const classicName = mode === 'identity' ? renamed[hero.officialId ?? -1] ?? hero.name : hero.name
  const earlier = classic[mode].find(h => h.name === classicName && h.faction === hero.faction)
  if (!earlier) return undefined
  return {
    heroId: classicPrint(earlier, mode).heroId,
    name: earlier.name, portrait: earlier.portrait, hp: earlier.hp,
    skills: earlier.skills.map(s => s.name),
    sameSkillNames: equalSkills(earlier.skills.map(s => s.name), catalogueSkills(hero).map(s => s.name)),
  }
}

function buildRow(source: Official, mode: HeroMode | 'unknown', facts: Facts, checks: Check[], simulation?: Simulation, duels?: (Count & {name:string})[]) {
  const id = source.id
  const hero = mode === 'unknown' ? undefined : playable[mode].find(h => h.officialId === id)
  const names = mode === 'unknown' ? [] : expectedMobileSkills(source,mode)
  const forms = mode === 'unknown' ? undefined : mobileSkillForms(source,mode,source.skills[mode]??[])
  const issues = mode === 'unknown' ? source.issues : factualIssues(source, mode, hero)
  const heroId = mode === 'unknown' ? undefined : mobileId(mode, id)
  const notice = mode === 'kingdoms' ? changes.get(id) : undefined
  const guide=mode==='kingdoms'?guideFacts.get(id):undefined
  const officialHp = mode === 'identity' ? source.hp : notice?.hp??guide?.hp
  const standard = mode === 'kingdoms' && source.faction
    ? !!standardRoster.names[source.faction]?.includes(source.name) : undefined
  const kingdomEvidence=mode!=='kingdoms'?undefined:notice?'notice':guide?'mobile_guide':standard?'standard_list':
    source.issues.includes('kingdoms_label_conflict')?'conflicting_label':'catalogue_only'
  // Historical simulation exports used display names. An ambiguous name or a
  // mismatching version ID must not grant appearances to the wrong edition.
  const unique = mode !== 'unknown' && hero && playable[mode].filter(h => h.name === hero.name).length === 1
  const effectiveMode = mode==='identity'&&duelOnly(id)?'duel1v1' as const:mode
  const logged = effectiveMode==='duel1v1'?duels?.find(r=>r.heroId===heroId):mode !== 'unknown' && hero ? simulation?.byHero[mode][hero.name] : undefined
  const counts = (logged?.heroId ? logged.heroId === heroId : unique) ? logged : undefined
  const skills = names.map((name, i) => {
    const duplicate = names.indexOf(name) !== i
    const printed = duplicate || !hero ? undefined : catalogueSkills(hero).find(s => s.name === name)
    const links = hero && printed && relatedSkillTexts(name, {heroName: hero.name, kingdoms: mode === 'kingdoms'})
    const result = (kind: Check['kind']) => mode === 'unknown' || !printed ? 'unverified'
      : evidence(checks, id, mode, name, kind)
    return {
      name, skillId: printed?.skillId, printedIndex: forms?.slots[i][0] ?? i, printedSlots: forms?.slots[i], registered: !!printed,
      related: links?.length ? links.map(s => s.name) : undefined,
      events: counts && printed ? counts.skillEvents[name] ?? 0 : undefined,
      engine: result('engine'), room: result('room'), model: result('model'),
    }
  })
  const status: 'playable' | 'playable_conflict' | 'pending_source' | 'unmatched' =
    hero ? (issues.length ? 'playable_conflict' : 'playable') : issues.length ? 'pending_source' : 'unmatched'
  return {
    id, mode, effectiveMode, heroId, name: source.name, localName: hero?.name, faction: source.faction, gender: source.gender,
    officialHp,
    hpSource: officialHp ? (mode === 'identity' ? 'api' : notice?.hp?'notice':'mobile_guide') : hero ? 'local_only' : 'unknown',
    guide,
    standardNameListed20250919: standard, notice, kingdomEvidence,
    held: mode === 'kingdoms' && mobileKingdomHolds.has(id),
    gameHp: hero?.hp, pack: hero && ('pack' in hero ? hero.pack : 'kingdoms'), portrait: hero?.portrait,
    source: {...(effectiveMode==='duel1v1'?{guides:duelGuides[id].map(n=>'https://www.sanguosha.cn/pc/guide-info-'+n+'.html')}:{}),api: facts.meta.api.replace('{id}', String(id)), page: facts.meta.pc.replace('{id}', String(id))},
    status, playable: !!hero, issues, skills, skillFormNote: forms?.note??(mode==='identity'&&confirmedFazheng(source,mode)?'官网 #650 传记明确提及跃渊，特点与藏铗、堕洄相符。#651 同组技能存在冲突，另行待核。':undefined),
    classic: hero && mode !== 'unknown' ? classicReference(hero, mode) : undefined,
    simulation: counts && {
      games: counts.games, seats: counts.seats.filter(n => n > 0).length, exampleCase: counts.example,
      ...(mode === 'identity' ? {roles: counts.roles} : {head: counts.head, deputy: counts.deputy}),
    },
  }
}

type Row = ReturnType<typeof buildRow>
const sum = (rows: Row[]) => {
  const skills = rows.flatMap(r => r.skills)
  const active = rows.filter(r => r.playable)
  return {
    versions: rows.length,
    playable: active.length,
    minimumGames: active.length && active.every(row => row.simulation)
      ? Math.min(...active.map(row => row.simulation!.games)) : undefined,
    conflicts: rows.filter(r => r.status === 'playable_conflict').length,
    pending: rows.filter(r => r.status === 'pending_source').length,
    unmatched: rows.filter(r => r.status === 'unmatched').length,
    linkedNotice: rows.filter(r => !!r.notice).length,
    noticeConflicts: rows.filter(r => r.notice?.conflict).length,
    localHpOnly: rows.filter(r => r.hpSource === 'local_only').length,
    skillEntries: skills.length,
    registered: skills.filter(s => s.registered).length,
    observedEvents: skills.filter(s => (s.events ?? 0) > 0).length,
    engineChecked: skills.filter(s => s.engine === 'passed').length,
    roomChecked: skills.filter(s => s.room === 'passed').length,
    flashChecked: skills.filter(s => s.model === 'passed').length,
    flashFailed: skills.filter(s => s.model === 'failed').length,
    ruleFailed: skills.filter(s => [s.engine, s.room].includes('failed')).length,
    failedChecks: skills.filter(s => [s.engine,s.room,s.model].includes('failed')).length,
    tenGames: rows.filter(r => (r.simulation?.games ?? 0) >= 10).length,
  }
}

export function verifyNoticeHero(h:KingdomHero){
  const matches=noticePrints.filter(d=>d.key===h.noticeKey)
  const fact=matches[0]
  if(matches.length!==1||!fact.key||h.officialId!=null||h.edition!=='mobile'||h.heroId!=='mobile:kingdoms:'+fact.key||
    !fact.source.endsWith('/news-detail-'+fact.key.split('-')[1]+'.html')||fact.name!==h.name||
    fact.hp!==h.hp||fact.gender!==h.gender||fact.faction!==h.faction||
    !equalSkills(fact.skills,h.skills.map(s=>s.name))||h.skills.some(s=>s.skillId!==h.heroId+':'+s.name||!s.description.trim()))
    throw Error('公告独立印次与官方记录不符 '+h.name)
  return fact
}

export function buildCoverage() {
  const facts = read<Facts>('mobile-official-facts.json')
  if (!facts) throw Error('缺少官方事实快照。')
  const seen = new Set(facts.generals.map(r => r.id))
  if (seen.size !== facts.generals.length) throw Error('官方快照存在重复 ID。')
  const standalone=new Map<string,KingdomHero>()
  for (const mode of modes) {
    const ids = new Set<number>()
    for (const h of playable[mode]) {
      if (mode==='kingdoms'&&'noticeKey' in h&&h.noticeKey){
        const fact=verifyNoticeHero(h)
        if(standalone.has(h.noticeKey)||facts.generals.some(r=>r.skills.kingdoms&&normalized(r.name)===normalized(fact.name)))
          throw Error('公告印次已有图鉴号或键重复，请重新核对 '+h.name)
        standalone.set(h.noticeKey,h)
        continue
      }
      if (!h.officialId || !facts.generals.find(r => r.id === h.officialId)?.skills[mode] || ids.has(h.officialId)) {
        throw Error('开放武将缺少唯一官方模式条目 ' + mode + '/' + h.name)
      }
      ids.add(h.officialId)
    }
  }
  const duelLog=read<{engineFingerprint:string;completed:number;rows:(Count & {name:string})[]}>('mobile-duel-simulation.json')
  const duelSimulation=duelLog?.engineFingerprint===engineFingerprint?duelLog:undefined
  const logs = read<Simulation>('mobile-simulation.json')
  const simulation = logs?.engineFingerprint === engineFingerprint ? logs : undefined
  const samples = read<Checks>('mobile-samples.json')
  const tests = read<Checks>('mobile-checks.json')
  const current = (file?: Checks) => file && (!file.engineFingerprint || file.engineFingerprint === engineFingerprint)
  const checks = [
    ...(samples && current(samples) ? samples.checks.map(c => ({...c, kind: 'model' as const})) : []),
    ...(tests && current(tests) ? tests.checks : []),
  ]
  const rows = [...facts.generals].sort((a,b) => a.id - b.id).flatMap(fact => {
    const versions = modes.filter(key => fact.skills[key])
    if (!versions.length) return [buildRow(fact, 'unknown', facts, checks)]
    return versions.map(mode => buildRow(fact, mode, facts, checks, simulation,duelSimulation?.rows))
  })
  const announcementRows=noticePrints.map(fact=>{
    const key=fact.key!,h=standalone.get(key)
    const stats=h?simulation?.byHero.kingdoms[h.name]:undefined
    return {...fact,mode:'kingdoms' as const,heroId:h?.heroId,playable:!!h,
      simulation:stats&&(!stats.heroId||stats.heroId===h?.heroId)?stats:undefined,
      checks:fact.skills.map(skill=>({name:skill,skillId:h?.skills.find(s=>s.name===skill)?.skillId,engine:evidence(checks,key,'kingdoms',skill,'engine'),
        room:evidence(checks,key,'kingdoms',skill,'room'),model:evidence(checks,key,'kingdoms',skill,'model')}))}
  })
  const excludedSamples = checks.filter(c => c.kind === 'model' &&
    !announcementRows.some(r=>r.playable&&r.key===c.id&&c.mode==='kingdoms'&&r.skills.includes(c.skill))&&
    !rows.some(r => r.id === c.id && r.mode === c.mode && r.playable &&
      r.skills.some(s => s.name === c.skill && s.registered)))
    .map(({id, mode, skill, passed}) => ({id, mode, skill, passed}))
  const summary = {
    source: facts.meta.list, listed: seen.size, listCheckedAt: facts.meta.listCheckedAt,
    kingdomNotices: {...noticeAudit, standard: standardRoster.source,standalone:standalone.size,
      combinedPlayable:standalone.size+rows.filter(r=>r.mode==='kingdoms'&&r.playable).length},
    capturedThrough: facts.meta.capturedThrough, engineFingerprint, ruleVersion: ruleVersion('mobile'),
    duelSimulation:duelSimulation?.completed??(duelLog?'outdated':'unavailable'),
    simulation: simulation ? {matches: simulation.completed, failed: simulation.failed, byEdition: simulation.byEdition}
      : logs ? 'outdated' : 'unavailable',
    samples: !samples ? 'unavailable' : current(samples) ? 'available' : 'outdated',
    excludedSamples,
    deterministic: !tests ? 'unavailable' : current(tests) ? 'available' : 'outdated',
    identity: sum(rows.filter(row => row.effectiveMode === 'identity')),
    duel1v1: sum(rows.filter(row => row.effectiveMode === 'duel1v1')),
    kingdoms: sum(rows.filter(row => row.mode === 'kingdoms')),
    unknown: rows.filter(row => row.mode === 'unknown').length,
  }
  return {summary, rows,announcementRows}
}

export function markdown({summary, rows,announcementRows}: ReturnType<typeof buildCoverage>) {
  const overview = reportModes.map(mode => {
    const s = summary[mode]
    return '| ' + [modeTitle[mode], s.versions, s.playable, s.unmatched, s.pending, s.conflicts,
      s.tenGames, s.registered + ' / ' + s.skillEntries, s.observedEvents,
      s.engineChecked, s.roomChecked, s.flashChecked].join(' | ') + ' |'
  })
  const lines = [
    '# 移动版逐将与逐技能验收', '',
    '以[官网总表](' + summary.source + ')的 ' + summary.listed + ' 个 ID 为基准。身份、国战和单挑专属分开核对。单挑专属按[上篇](https://www.sanguosha.cn/pc/guide-info-37.html)、[下篇](https://www.sanguosha.cn/pc/guide-info-38.html)与[韩遂攻略](https://www.sanguosha.cn/pc/guide-info-50.html)区分，保留图鉴原始身份编号。另有 ' + summary.unknown + ' 个 ID 缺少玩法证据。数据采集截至 ' + summary.capturedThrough + '。', '',
    '| 模式 | 版本 | 可选 | 未接入 | 待核来源 | 可选但有差异 | 满 10 局 | 已登记技能 / 总条目 | 观察到技能事件 | 定向引擎通过 | 房间定向通过 | Flash 抽检通过 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...overview, '',
    '可选指本地手杀池。逐技能记录、经典版映射、来源及冲突原因见[完整 JSON](mobile-coverage.json)。', '',
    '整局列统计实际登场的已结束牌局。技能后的数字统计能唯一归属的公开技能事件，0 表示未观察到，— 表示缺少可用统计。被动技能可能没有公开事件。定向栏只采纳能精确关联模式、官方 ID 和技能名的测试结果。未核指缺少这种证据。', '',
    '运行 `node --import tsx scripts/mobile-coverage.ts --write` 重新生成。引擎指纹变化后需重跑整局统计。用 `node --import tsx scripts/simulate-mobile.ts --case <样局编号>` 可复现该武将登场的一局。', '',
  ]
  if(typeof summary.duelSimulation==='number')lines.push('[单挑专属整局回归](mobile-duel-simulation.json)独立记录 '+summary.duelSimulation+' 局。样局编号为种子，运行 `node --import tsx scripts/simulate-mobile-duel.ts --seed <编号> --games 1` 复现。偶数种子优先在已知候选中选新将，对局决策使用墨阵 V16。','')
  if (typeof summary.simulation === 'string') lines.push('整局统计' + (summary.simulation === 'outdated' ? '指纹已过期。' : '尚未取得。'), '')
  else lines.push('[整局回归](mobile-simulation.json)共完成 ' + summary.simulation.matches +
    ' 局，其中手杀 ' + summary.simulation.byEdition.mobile + ' 局、经典 ' + summary.simulation.byEdition.classic +
    ' 局。失败 ' + summary.simulation.failed + ' 局。下表只关联手杀对局。', '')
  if (summary.deterministic === 'available') lines.push('[定向测试记录](mobile-checks.json)按技能分别列出引擎和房间结果。', '')
  else lines.push('定向测试结果' + (summary.deterministic === 'outdated' ? '指纹已过期。' : '尚未登记。'), '')
  if (summary.samples === 'available') lines.push('[Flash 抽检](mobile-samples.json)计入可选池的样本中，通过 ' +
    (summary.identity.flashChecked + summary.kingdoms.flashChecked + summary.duel1v1.flashChecked) + ' 个技能，未通过 ' +
    (summary.identity.flashFailed + summary.kingdoms.flashFailed + summary.duel1v1.flashFailed) + ' 个技能。抽检只衡量模型的选项判断。', '')
  for(const row of rows)if(row.skillFormNote)lines.push('['+row.name+']('+row.source.page+') 的相关形态仅按一项技能计算。'+row.skillFormNote,'')
  if (summary.excludedSamples.length) {
    const excluded = summary.excludedSamples.map(({id, mode, skill, passed}) =>
      modeTitle[mode] + ' ' + id + ' ' + (rows.find(r => r.id === id)?.name ?? '') + '「' + skill + '」' + (passed ? '通过' : '未通过'))
    lines.push('未计入当前可选池的样本为' + excluded.join('，') + '。', '')
  }
  if (typeof summary.simulation !== 'string') {
    lines.push('## 整局日志中没有观察到公开事件的技能', '',
      '部分锁定技直接改变合法选项，不产生单独的发动记录。以下清单便于补充场景测试。', '')
    for (const mode of reportModes) {
      const missing = rows.filter(r => r.effectiveMode === mode && r.playable).flatMap(row =>
        row.skills.filter(s => s.events === 0).map(s => row.name + '「' + s.name + '」'))
      lines.push('### ' + modeTitle[mode] + '（' + missing.length + ' 项）', '')
      const min = summary[mode].minimumGames
      if (min !== undefined) lines.push('每个可选版本至少出场 ' + min + ' 局。', '')
      if (missing.length) lines.push(missing.join('、') + '。', '')
    }
  }
  const national=rows.filter(row=>row.mode==='kingdoms')
  const officialFish=national.filter(row=>row.playable&&row.hpSource==='notice')
  const guideFish=national.filter(row=>row.playable&&row.hpSource==='mobile_guide')
  const labelOnly=national.filter(row=>row.kingdomEvidence==='catalogue_only'||row.kingdomEvidence==='conflicting_label')
  lines.push('## 国战版本依据', '',
    '另有 '+summary.kingdomNotices.standalone+' 个独立公告印次可玩，不计入官方图鉴 ID 的分母。合并后国战池共 '+summary.kingdomNotices.combinedPlayable+' 个版本。', '',
    '| 公告键 | 武将 | 可选 | 整局 | 定向技能 |','| --- | --- | --- | ---: | --- |',
    ...announcementRows.map(r=>'| ['+r.key+']('+r.source+') | '+r.name+' | '+(r.playable?'是':'待核')+' | '+(r.simulation?.games??'待测')+' | '+r.checks.map(s=>s.name+' '+(s.engine==='passed'?'通过':'待测')).join('、')+' |'),'',
    '官网攻略另提供国战单将阴阳鱼数。'+guideFish.map(r=>'['+r.name+']('+r.guide?.source+') '+r.officialHp+' 鱼').join('、')+'。','',
    '[标准场公布名单](' + standardRoster.source + ')记录 2025 年 9 月的 60 将。图鉴的国战标签用于分栏，不能据此认定标准场现役资格。',
    noticeAudit.reviewed + ' 复查后仍有 ' + summary.kingdoms.noticeConflicts + ' 项公告差异待处理。另有 ' + noticeAudit.unlinked + ' 个公告条目无法绑定图鉴中的国战 ID，见[公告对照](mobile-kingdom-notices.json)。', '',
    '官方国战公告明示的阴阳鱼数用于 ' + officialFish.length + ' 名可选武将。' +
      officialFish.map(r=>r.name+' '+r.officialHp+' 鱼').join('、')+'。', '',
    '缺少独立名单或公告支持的标签记录共 '+labelOnly.length+' 项，其中 '+labelOnly.filter(r=>r.playable).length+' 项已有本地国战版本。完整记录的 kingdomEvidence 字段分列公告、标准场名单、仅图鉴及标签冲突。', '',
    '官方接口的 life 只用于身份体力。[夏侯惇公告](' + standardRoster.source + ')明确除旧国战外为 2.5 鱼。当前可选池另有 ' + summary.kingdoms.localHpOnly +
      ' 将沿用本地国战体力，尚缺移动版体力依据。马岱（138）与戏志才（215）在官网国战栏分别只列马术与天妒，两人的国战体力均保留待核。', '',
    '| ID | 武将 | 公告 | 改动 |', '| ---: | --- | --- | --- |')
  for (const {id, name, notice} of rows) {
    if (!notice) continue
    lines.push('| ' + [id, name, '[' + notice.published + '](' + notice.source + ')', notice.change].join(' | ') + ' |')
  }
  lines.push('')
  const labels = {playable:'可选', playable_conflict:'可选，待复核', pending_source:'待核来源', unmatched:'未接入'}
  for (const mode of [...reportModes, 'unknown' as const]) {
    lines.push('## ' + modeTitle[mode], '', '| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |',
      '| ---: | --- | --- | ---: | ---: | --- | --- |')
    for (const row of rows.filter(r => r.effectiveMode === mode)) {
      const skills = row.skills.map(s => s.name + (s.registered ? ' ' + (s.events ?? '—') : '')).join('、')
      const check = (key:'engine'|'room'|'model') => {
        if (row.skills.some(s => s[key] === 'failed')) return '有失败'
        return row.skills.some(s => s[key] === 'passed') ? row.skills.filter(s => s[key] === 'passed').length : '未核'
      }
      const counts = row.playable ? [check('engine'), check('room'), check('model')].join(' / ') : '—'
      lines.push('| ' + [row.id, '[' + row.name + '](' + row.source.page + ')', labels[row.status],
        row.simulation?.games ?? '—', row.simulation?.exampleCase ?? '—', skills || '—', counts].join(' | ') + ' |')
    }
    lines.push('')
  }
  return lines.join('\n')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({options:{write:{type:'boolean'}}})
  const report = buildCoverage()
  if (values.write) {
    const entries = report.rows.map(row => '    ' + JSON.stringify(row)).join(',\n')
    writeFileSync(path.join(docs, 'mobile-coverage.json'), '{\n  "summary": ' + JSON.stringify(report.summary) + ',\n  "rows": [\n' + entries + '\n  ]\n}\n')
    writeFileSync(path.join(docs, 'mobile-coverage.md'), markdown(report))
  }
  console.log(JSON.stringify(report.summary, null, 2))
  // A model can choose incorrectly in a valid position. Treat only actual
  // roster or deterministic test issues as errors for this report command.
  if (reportModes.some(mode => report.summary[mode].conflicts || report.summary[mode].ruleFailed)) process.exitCode = 1
}
