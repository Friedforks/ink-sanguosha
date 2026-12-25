import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import trained from './trained-vocab.json'
import kingdoms from './vocab-v3-kingdoms.json'
import * as vocab from './vocab-v3'
import {createGame} from '../engine'
import {team3v3Heroes, mobileDuelHeroes} from '../catalog'
import {kingdomHeroesForEdition} from '../kingdoms-catalog'
import {frontierPrints} from '../expansions/frontier/roster'
import commandVocab from './team3v3-vocab.json'
import {encodePracticeV3} from './observation-v3'
import {practicePrintId,practiceSymbol} from './print-vocab'

const STD_HERO_OFFSET = 50
const STD_SKILL_OFFSET = 188
const KG_HERO_OFFSET = 50
const KG_SKILL_OFFSET = 110
const STD_MAX_SYMBOL = 405
const KG_MAX_SYMBOL = 201

test('统率三军沿用原有 233 将的编号，新印次在明将、座位、技能事件和操作候选中使用专属编号',()=>{
  const roster=team3v3Heroes('all','mobile')
  const ids=new Set<number>()
  const extra=new Set(frontierPrints.map(h=>h.id))
  assert.equal(roster.length,233+extra.size)
  const g=createGame(['甲','乙','丙','丁','戊','己'],20,'all','random','team3v3',0,undefined,'mobile')
  const actor=g.decision!.seat
  for(const h of roster){
    const fresh=extra.has(h.officialId!)
    const id=practicePrintId(g,h.name,h.heroId)
    assert.ok(id>0&&!ids.has(id),h.name)
    if(fresh)assert.ok(id>580,h.name)
    else assert.equal(id,vocab.commandHeroToId.get(h.name))
    ids.add(id)
    const symbol=id+STD_HERO_OFFSET-1
    if(!fresh)assert.equal(vocab.lookupCommandSymbolId(h.name),symbol)
    Object.assign(g.players[actor],{hero:h.name,heroId:h.heroId,faction:h.faction})
    for(const s of h.skills){
      const ability=practiceSymbol(g,s.name)
      assert.ok(ability>0,s.name)
      if(!fresh)assert.equal(ability,vocab.lookupCommandSymbolId(s.name))
      g.decision!.options=[
        {id:'pick-general:0',label:h.name,next:[]},
        {id:'hero:'+h.name,label:h.name,next:[]},
        {id:'skill:'+s.name,label:s.name,next:[]},
      ]
      g.events=[{seq:1,type:'skill',label:s.name,from:actor}]
      const enc=encodePracticeV3(g)
      assert.equal(enc.seatInts[0],id)
      assert.equal(enc.eventInts[3],ability)
      assert.deepEqual([enc.optInts[5],enc.optInts[12],enc.optInts[19]],[symbol,symbol,ability])
    }
  }
  assert.equal(ids.size,roster.length)
  for(const name of [...Object.keys(commandVocab.heroToId),...Object.keys(commandVocab.skillToId)]){
    assert.equal(vocab.lookupSymbolId(name),0,name)
    assert.ok(vocab.lookupCommandSymbolId(name)>=618,name)
  }
  for(const [name,id] of vocab.practiceHeroToId)assert.equal(vocab.commandHeroToId.get(name),id)
  assert.notEqual(vocab.commandHeroToId.get('国战关羽'),vocab.commandHeroToId.get('关羽'))
})

test('移动版袁术和同名国战印次独立，经典与旧池保留原编号',()=>{
  const mobile = {mode:'identity', edition:'mobile', poolRevision:2} as const
  const id = practicePrintId(mobile, '袁术','mobile:identity:151')
  const original = vocab.practiceHeroToId.get('袁术')
  assert.ok(id>0 && id!==original)
  assert.equal(practicePrintId({...mobile,edition:'classic'}, '袁术'),original)
  assert.equal(practicePrintId({...mobile,poolRevision:1}, '袁术'),original)
  assert.equal(practicePrintId(mobile,'','mobile:identity:151'),0)
  assert.equal(practiceSymbol(mobile,'constructor'),0)
  const kg = {...mobile,mode:'kingdoms'} as const
  const ids = new Set<number>()
  for(const h of kingdomHeroesForEdition('mobile')){
    const row=practicePrintId(kg,h.name,h.heroId)
    assert.ok(row>0&&!ids.has(row),h.name)
    ids.add(row)
    assert.equal(practiceSymbol(kg,h.name),row+KG_HERO_OFFSET-1)
    for(const skill of h.skills)assert.ok(practiceSymbol(kg,skill.name)>0,skill.name)
  }
  assert.notEqual(practicePrintId(kg,'夏侯渊'),vocab.kgHeroToId.get('夏侯渊'))
  assert.equal(practicePrintId({...kg,edition:'classic'},'夏侯渊'),vocab.kgHeroToId.get('夏侯渊'))
})

test('单挑移动专属武将入表，未翻开的公共暗将与对手私有布阵不进张量',()=>{
  const game=createGame(['A','B'],183,'all','random','duel1v1',0,undefined,'mobile')
  for(const h of mobileDuelHeroes){
    assert.ok(practicePrintId(game,h.name,h.heroId)>0)
    for(const skill of h.skills)assert.ok(practiceSymbol(game,skill.name)>0,skill.name)
  }
  const before=encodePracticeV3(game)
  const other=1-game.decision!.seat
  game.competition!.lineup[other]=['何进','牛金']
  for(const entry of game.competition!.pool)if(!entry.open)Object.assign(entry,{hero:'韩遂',heroId:'mobile:identity:301'})
  assert.deepEqual(encodePracticeV3(game),before)
  const hidden=game.decision!.options.flatMap((o,i)=>o.label.startsWith('暗将')?[i]:[])
  assert.ok(hidden.length)
  for(const i of hidden)assert.equal(before.optInts[i*vocab.OPT_INT_DIM+5],0)
})

function entries(map: Map<string, number>): [string, number][] {
  return [...map.entries()]
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return '{' + Object.keys(obj).sort().map((key) => JSON.stringify(key) + ':' + canonical(obj[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

function hash(value: unknown): string {
  return createHash('sha256').update(canonical(value)).digest('hex')
}

test('frozen standard and kingdom maps keep every old symbol id stable', () => {
  assert.equal(vocab.heroToId.size, 138)
  assert.equal(vocab.cardNameToId.size, 49)
  assert.equal(vocab.skillToId.size, 218)
  assert.equal(vocab.kgHeroToId.size, 60)
  assert.equal(vocab.kgSkillToId.size, 92)

  const standardIds = new Set<number>()
  for (const [name, id] of vocab.cardNameToId) {
    assert.equal(vocab.lookupSymbolId(name), id, name)
    standardIds.add(id)
  }
  for (const [name, id] of vocab.heroToId) {
    const expected = STD_HERO_OFFSET + id - 1
    assert.equal(vocab.lookupSymbolId(name), expected, name)
    standardIds.add(expected)
  }
  for (const [name, id] of vocab.skillToId) {
    const expected = STD_SKILL_OFFSET + id - 1
    assert.equal(vocab.lookupSymbolId(name), expected, name)
    standardIds.add(expected)
  }
  assert.equal(standardIds.size, 405)
  assert.equal(Math.min(...standardIds), 1)
  assert.equal(Math.max(...standardIds), STD_MAX_SYMBOL)

  const kingdomIds = new Set<number>()
  for (const [name, id] of vocab.cardNameToId) {
    assert.equal(vocab.lookupKgSymbolId(name), id, name)
    kingdomIds.add(id)
  }
  for (const [name, id] of vocab.kgHeroToId) {
    const expected = KG_HERO_OFFSET + id - 1
    assert.equal(vocab.lookupKgSymbolId(name), expected, name)
    kingdomIds.add(expected)
  }
  for (const [name, id] of vocab.kgSkillToId) {
    const expected = KG_SKILL_OFFSET + id - 1
    assert.equal(vocab.lookupKgSymbolId(name), expected, name)
    kingdomIds.add(expected)
  }
  assert.equal(kingdomIds.size, 201)
  assert.equal(Math.min(...kingdomIds), 1)
  assert.equal(Math.max(...kingdomIds), KG_MAX_SYMBOL)

  assert.equal(vocab.lookupSymbolId('SP徐庶'), 50)
  assert.equal(vocab.lookupSymbolId('黄盖'), 187)
  assert.equal(vocab.lookupSymbolId('七星'), 188)
  assert.equal(vocab.lookupSymbolId('龙魂'), 405)
  assert.equal(vocab.lookupSymbolId('万箭齐发'), 1)
  assert.equal(vocab.lookupSymbolId('麒麟弓'), 49)
  assert.equal(vocab.lookupKgSymbolId('丁奉'), 50)
  assert.equal(vocab.lookupKgSymbolId('黄盖'), 109)
  assert.equal(vocab.lookupKgSymbolId('不屈'), 110)
  assert.equal(vocab.lookupKgSymbolId('龙胆'), 201)
})

test('v3 maps still equal the frozen training vocabularies', () => {
  assert.deepEqual(Object.fromEntries(vocab.heroToId), trained.heroToId)
  assert.deepEqual(Object.fromEntries(vocab.cardNameToId), trained.cardNameToId)
  assert.deepEqual(Object.fromEntries(vocab.skillToId), trained.skillToId)
  assert.deepEqual(Object.fromEntries(vocab.kgHeroToId), kingdoms.heroToId)
  assert.deepEqual(Object.fromEntries(vocab.kgSkillToId), kingdoms.skillToId)

  assert.equal(
    hash({
      heroToId: trained.heroToId,
      cardNameToId: trained.cardNameToId,
      skillToId: trained.skillToId,
      heroOffset: trained.heroOffset,
      skillOffset: trained.skillOffset,
    }),
    '358f778650936e50a392f44cc4a581b3520c43eba2f163011faec5c5b45ca7aa',
  )
  assert.equal(
    hash({
      heroToId: kingdoms.heroToId,
      skillToId: kingdoms.skillToId,
      heroOffset: kingdoms.heroOffset,
      skillOffset: kingdoms.skillOffset,
    }),
    '23ca2bebac778c40648608cab845703a170bec87bf85fb0b2d381ee0b64a90a2',
  )
})

test('new or unknown names fall back to the pad symbol 0', () => {
  for (const name of ['新武将甲', '新技能乙', '新卡牌丙', 'sp徐庶', '', '   ', '__proto__', 'constructor']) {
    assert.equal(vocab.lookupSymbolId(name), 0, name)
  }
  for (const name of ['新国战将丁', '新国战技戊', '新国战牌己', 'dan', '', '   ', '__proto__', 'constructor']) {
    assert.equal(vocab.lookupKgSymbolId(name), 0, name)
  }
  assert.equal(vocab.lookupSymbolId(undefined), 0)
  assert.equal(vocab.lookupKgSymbolId(undefined), 0)
  assert.equal(vocab.lookupSymbolId('新武将甲'), 0)
  assert.equal(vocab.lookupKgSymbolId('新国战将丁'), 0)
})

test('adding roster entries would shift the old sorted scheme but not the frozen lookups', () => {
  const heroNames = Object.keys(trained.heroToId).sort()
  const skillNames = Object.keys(trained.skillToId).sort()
  const cardNames = Object.keys(trained.cardNameToId).sort()

  const oldHeroIndex = heroNames.indexOf('SP徐庶')
  const shiftedHeroes = ['AA新将', ...heroNames].sort()
  assert.equal(shiftedHeroes.indexOf('SP徐庶'), oldHeroIndex + 1)

  const oldSkillIndex = skillNames.indexOf('七星')
  const shiftedSkills = ['AA新技', ...skillNames].sort()
  assert.equal(shiftedSkills.indexOf('七星'), oldSkillIndex + 1)
  const shiftedSkillOffset = 1 + (cardNames.length + 1) + (heroNames.length + 1)
  assert.notEqual(shiftedSkillOffset + shiftedSkills.indexOf('七星'), STD_SKILL_OFFSET + oldSkillIndex)

  const oldCardIndex = cardNames.indexOf('万箭齐发')
  const shiftedCards = ['AA新牌', ...cardNames].sort()
  assert.equal(shiftedCards.indexOf('万箭齐发'), oldCardIndex + 1)
  assert.notEqual(1 + shiftedCards.indexOf('万箭齐发'), 1 + oldCardIndex)

  assert.equal(vocab.lookupSymbolId('SP徐庶'), 50)
  assert.equal(vocab.lookupSymbolId('七星'), 188)
  assert.equal(vocab.lookupSymbolId('万箭齐发'), 1)
  assert.equal(vocab.lookupSymbolId('AA新将'), 0)
  assert.equal(vocab.lookupSymbolId('AA新技'), 0)
  assert.equal(vocab.lookupSymbolId('AA新牌'), 0)
})

test('tensor dimensions, offsets, and prefix channels stay unchanged', () => {
  assert.equal(vocab.GLOBAL_DIM, 40)
  assert.equal(vocab.SEAT_INT_DIM, 9)
  assert.equal(vocab.SEAT_FLOAT_DIM, 16)
  assert.equal(vocab.COMP_SEAT_FLOAT_DIM, 24)
  assert.equal(vocab.HAND_INT_DIM, 4)
  assert.equal(vocab.EVENT_INT_DIM, 6)
  assert.equal(vocab.OPT_INT_DIM, 7)
  assert.equal(vocab.OPT_FLOAT_DIM, 8)
  assert.equal(vocab.KINGDOM_SEAT_INT_DIM, 10)
  assert.equal(vocab.KINGDOM_SEAT_FLOAT_DIM, 20)
  assert.equal(vocab.ACTION_PREFIXES.length, 32)
  assert.equal(vocab.KINGDOM_ACTION_PREFIXES.length, 40)
  assert.equal(trained.heroOffset, STD_HERO_OFFSET)
  assert.equal(trained.skillOffset, STD_SKILL_OFFSET)
  assert.equal(kingdoms.heroOffset, KG_HERO_OFFSET)
  assert.equal(kingdoms.skillOffset, KG_SKILL_OFFSET)
  assert.equal(Math.min(...entries(vocab.heroToId).map(([, id]) => id)), 1)
  assert.equal(Math.max(...entries(vocab.skillToId).map(([, id]) => id)), 218)
  assert.ok(STD_MAX_SYMBOL < trained.vocab.numSymbols)
  assert.ok(KG_MAX_SYMBOL < 203)
})

test('encodePracticeV3 stays inside frozen symbol ranges for standard and kingdoms', () => {
  const standard = createGame(['甲', '乙', '丙', '丁', '戊'], 77, 'standard', 'random', 'identity')
  assert.ok(standard.decision)
  const std = encodePracticeV3(standard)
  assert.equal(std.seatIntDim, 9)
  assert.equal(std.seatFloatDim, 16)
  assert.equal(std.seatInts.length, 8 * 9)
  assert.equal(std.seatFloats.length, 8 * 16)
  assert.equal(std.handInts.length, 16 * 4)
  assert.equal(std.eventInts.length, 48 * 6)
  assert.equal(std.optInts.length, 32 * 7)
  assert.equal(std.optFloats.length, 32 * 8)
  assert.ok(std.optionIds.length >= 1)
  for (const value of [...std.seatInts, ...std.handInts, ...std.eventInts, ...std.optInts]) {
    assert.ok(Number.isInteger(value) && value >= 0 && value <= STD_MAX_SYMBOL, String(value))
  }

  const kingdom = createGame(['甲', '乙', '丙', '丁', '戊', '己'], 77, 'standard', 'random', 'kingdoms')
  assert.ok(kingdom.decision)
  const kg = encodePracticeV3(kingdom)
  assert.equal(kg.seatIntDim, 10)
  assert.equal(kg.seatFloatDim, 20)
  assert.equal(kg.seatInts.length, 8 * 10)
  assert.equal(kg.seatFloats.length, 8 * 20)
  assert.equal(kg.handInts.length, 16 * 4)
  assert.equal(kg.eventInts.length, 48 * 6)
  assert.equal(kg.optInts.length, 32 * 7)
  assert.equal(kg.optFloats.length, 32 * 8)
  assert.ok(kg.optionIds.length >= 1)
  for (const value of [...kg.seatInts, ...kg.handInts, ...kg.eventInts, ...kg.optInts]) {
    assert.ok(Number.isInteger(value) && value >= 0 && value <= KG_MAX_SYMBOL, String(value))
  }
})
