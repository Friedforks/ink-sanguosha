import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { heroesForRuleset, team3v3Heroes } from '../game/catalog'
import { createGame } from '../game/engine'
import { pick, run } from '../game/card-test-support'
import { board, options, reload } from './mobile-identity-fixture'

const ids='15,16,17,18,19,20,21,1,2,3,4,5,6,7,8,9,10,11,12,13,14,25,22,23,24,34,35,38,41,40,39,37,36,28,29,26,27,30,31,32,33,43,42,47,46,44,49,45,48,50,51,52,53,54,55,57,56,204,253,249,250,251,252,254,255,345,339,340,341,342,343,344,139,140,141,142,144,143,146,145,271,272,347,348,346,101,109,110,104,106,135,105,107,108,103,102,111,122,113,112,115,114,138,118,119,117,121,150,153,154,155,156,157,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,83,75,363,364,134,365,357,356,358,189,185,186,192,193,194,190,195,191,187,188,120,234,237,238,262,263,264,290,64,82,87,88,314,643,645,235,571,615,65,215,258,288,336,80,81,91,133,230,206,219,232,259,286,90,92,129,177,239,66,84,89,176,183,94,123,125,182,207,60,178,214,247,317,76,71,100,211,354,287,126,321,70,99,68,137,396,274,401,293,78,59,93,124,560,284,370,372'
const original=ids.split(',').map(id=>'mobile:identity:'+id).concat(['lvbu','diaochan','simayi','sunquan'].map(id=>'ink:identity:mo-'+id))
test('旧版身份及统帅武将池保留原先随机抽取顺序，新增印次不进入旧池',()=>{
  assert.deepEqual(heroesForRuleset('all','mobile',1).map(h=>h.heroId),original)
  assert.deepEqual(team3v3Heroes('all','mobile',1).map(h=>h.heroId),original.concat([2,7,19].map(id=>'mobile:kingdoms:'+id)))
  assert.ok(heroesForRuleset('all','mobile').some(h=>h.heroId==='mobile:identity:58'))
  assert.equal(heroesForRuleset('all','classic',1),heroesForRuleset('all','classic'))
})
test('旧房进行中选将恢复使用原池，新建房间保留新版选择范围',()=>{
  const g=createGame(['甲','乙','丙','丁','戊'],10000,'all','free','identity',0,undefined,'mobile')
  assert.equal(g.poolRevision,2)
  const old=reload(g)
  delete old.poolRevision
  for(const game of [g,old])pick(game,options(game).find(o=>o.heroId==='mobile:identity:11')!.id)
  assert.deepEqual(options(old).map(o=>o.heroId),original.filter(id=>id!=='mobile:identity:11'))
  assert.ok(options(g).some(o=>o.heroId==='mobile:identity:58'))
  assert.equal(g.ruleVersion,old.ruleVersion)
})
test('旧版化身仅从旧将池抽取，存档重放一致',()=>{
  const g=board(56),names=heroesForRuleset('all','mobile',1).map(h=>h.name)
  delete g.poolRevision
  delete g.players[1].flags.avatars
  const h=reload(g)
  for(const game of [g,h]){
    run(game,...Array.from({length:36},()=>({k:'mountGainAvatar',seat:1})))
    const namesDrawn:string[]=game.players[1].flags.avatars
    assert.equal(namesDrawn.length,36)
    assert.ok(namesDrawn.every(name=>names.includes(name)))
  }
  assert.deepEqual(g.players[1].flags.avatars,h.players[1].flags.avatars)
  assert.equal(g.rng,h.rng)
})
test('各扩展的持久化结算任务标识不可跨模块重复分派',()=>{
  const root=join(process.cwd(),'game','expansions','frontier')
  const owners=new Map<string,string>()
  for(const path of readdirSync(root,{recursive:true,encoding:'utf8'})){
    if(!path.endsWith('.ts')||path.endsWith('.test.ts'))continue
    const source=readFileSync(join(root,path),'utf8')
    for(const [,name] of source.matchAll(/case\s+['"]((?:west|east|north|far|duel|frontier)[A-Z]\w*)['"]/g)){
      const existing=owners.get(name)
      assert.ok(!existing||existing===path,name+' 同时在 '+existing+' 与 '+path+' 分派')
      owners.set(name,path)
    }
  }
  assert.ok(owners.size>=100)
})
