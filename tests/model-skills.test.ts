import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, getDecision, view } from '../game/engine'
import { give, pick, play, table } from '../game/card-test-support'
import { showKingdom } from '../game/kingdoms'
import { handleKingdomCard } from '../game/kingdoms-cards'
import { handleKingdomGeneral } from '../game/kingdoms-generals'
import { journal } from '../game/match-memory'
import type { MemoryRow } from '../game/match-memory'
import { modelTable } from '../server/model-context'
import { modelSkillRoster } from '../server/model-skills'

const names=['甲','同名','同名','丁','戊']
test('旁席奋威保护目标后，全桌看见其已使用，下一张群体锦囊不再询问',()=>{
  const g=table(5)
  g.ruleset='all'
  g.players[2].hero='界甘宁'
  function fenweiStates() {
    const publicSkills=modelSkillRoster(g,view(g,null).players,null)[2]
    const actingSeat=modelTable(g,0,false).players[2].skills
    const interveningSeat=modelTable(g,2,false).players[2].skills
    return [publicSkills,actingSeat,interveningSeat].map(skills=>skills.find(s=>s.name==='奋威')!.status)
  }
  play(g,give(g,0,'南蛮入侵'))
  assert.match(getDecision(g)!.prompt,/奋威/)
  pick(g,'target:1')
  assert.deepEqual(fenweiStates(),[undefined,undefined,undefined])
  pick(g,'done')
  assert.equal(g.players[1].hp,4)
  assert.deepEqual(fenweiStates(),['已使用','已使用','已使用'])
  play(g,give(g,0,'南蛮入侵'))
  assert.equal(getDecision(g),null)
  assert.equal(g.players[1].hp,3)
  assert.deepEqual(fenweiStates(),['已使用','已使用','已使用'])
})

function identity() {
  const g=createGame(names,42,'all','random','identity')
  g.phase='出牌阶段';g.decision=null;g.stack=[];g.active=0
  for(const [i,name] of ['邓艾','界周瑜','周瑜','刘备','钟会'].entries()){
    Object.assign(g.players[i],{hero:name,role:i===0?'主公':'忠臣'})
  }
  return g
}

test('行动席读取整桌各自印刷技能、获得技、觉醒及生效限制',()=>{
  const g=identity()
  g.players[0].flags.凿险=true;g.players[0].flags.gainedSkills=['急袭','英姿']
  g.players[2].flags.stolenSilence=['反间']
  g.players[4].flags.gainedSkills=['排异']
  g.turn.granted=['无双']
  const roster=modelTable(g,1,false).players.map(p=>p.skills)
  assert.equal(roster[0].find(s=>s.name==='凿险')?.status,'已觉醒')
  assert.equal(roster[0].find(s=>s.name==='急袭')?.source,'获得')
  assert.equal(roster[0].find(s=>s.name==='无双')?.source,'本回合获得')
  const ordinary=roster[2].find(s=>s.name==='英姿')!.description
  assert.notEqual(roster[1].find(s=>s.name==='英姿')!.description,ordinary)
  assert.equal(roster[0].find(s=>s.name==='英姿')!.description,ordinary)
  assert.equal(roster[2].find(s=>s.name==='反间')?.status,'已失效')
  assert.equal(roster[3].find(s=>s.name==='激将')?.status,'非主公')
  assert.match(roster[4].find(s=>s.name==='排异')!.description,/其手牌比你多/)
  g.players[2].flags.silenced=true
  assert.ok(modelTable(g,1,false).players[2].skills.every(s=>s.status==='已失效'))
  g.phase='选将'
  assert.deepEqual(modelTable(g,1,false).players[2].skills,[])
})

test('国战技能按真实私看席位与主副将位置归属，旁观者只读到公开牌文',()=>{
  const g=createGame(names,42,'standard','random','kingdoms')
  g.phase='出牌阶段';g.active=0;g.stack=[];g.decision=null;journal(g).rows=[]
  for(const [i,[head,deputy]] of [['刘备','关羽'],['曹操','郭嘉'],['太史慈','周泰'],['贾诩','蔡文姬'],['貂蝉','吕布']].entries())
    g.players[i].kingdom={head,deputy,headShown:false,deputyShown:false}
  assert.equal(modelTable(g,0,true).players[0].skills.find(s=>s.name==='武圣')?.status,'需明置')
  handleKingdomCard(g,{k:'kingdomSurvey',from:0,to:1,zone:'deputy'})
  const archive=journal(g).rows.splice(0)
  const privateTable=modelTable(g,0,true,archive)
  const seen=privateTable.players[1].skills.find(s=>s.name==='遗计')!
  assert.deepEqual([seen.source,seen.status],['副将','私看·需明置'])
  assert.ok(!privateTable.players[1].skills.some(s=>s.name==='奸雄'))
  assert.deepEqual(privateTable.players[2].skills,[])
  assert.deepEqual(modelTable(g,2,true,archive).players[1].skills,[])
  assert.deepEqual(modelSkillRoster(g,view(g,null).players,null,archive)[1],[])
  const legacy: MemoryRow[]=[[0,'look',['郭嘉'],'知己知彼 · 同名']]
  assert.deepEqual(modelTable(g,0,false,legacy).players[1].skills,[])
  g.players[2].name='丙'
  assert.equal(modelTable(g,0,false,legacy).players[1].skills.find(s=>s.name==='遗计')?.source,'私看武将（部位未记录）')
  // After publicly revealing both and concealing one, the public retains the known text.
  showKingdom(g,1,['head','deputy'],true)
  g.decision=null
  handleKingdomGeneral(g,{k:'kgHide',seat:3,to:1,slot:'deputy',card:g.pile.pop()!})
  const publicSkills=modelSkillRoster(g,view(g,null).players,null,journal(g).rows)
  assert.equal(publicSkills[1].find(s=>s.name==='遗计')?.status,'需明置')
  assert.equal(publicSkills[1].find(s=>s.name==='奸雄')?.status,undefined)
  assert.equal(modelTable(g,0,false,legacy).players[1].skills.filter(s=>s.name==='遗计').length,1)
  g.players[1].flags.kgDisabledSlots=['head']
  assert.equal(modelTable(g,0,false,archive).players[1].skills.find(s=>s.name==='奸雄')?.status,'已失效')
})
