import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../game/engine'
import { handleKingdomCard } from '../game/kingdoms-cards'
import { showKingdom } from '../game/kingdoms'
import { journal } from '../game/match-memory'
import { modelTable } from '../server/model-context'

function match() {
  const g=createGame(['甲','乙','丙','丁','戊'],42,'standard','random','kingdoms')
  const pairs=[['曹操','郭嘉'],['甄姬','张辽'],['司马懿','许褚'],['周瑜','大乔'],['夏侯惇','典韦']]
  for (const [seat,[head,deputy]] of pairs.entries()) {
    g.players[seat].kingdom={head,deputy,headShown:false,deputyShown:false}
    delete g.players[seat].flags.kingdomDraft
  }
  g.active=0;g.stack=[];g.decision=null;g.phase='出牌阶段';g.kingdomFirstReveal=true
  journal(g).rows=[]
  return g
}

test('国战暗将知道自己武将的国家与当下明置归属，但不能辨认其他未亮角色',()=>{
  const g=match()
  showKingdom(g,1,['head']);showKingdom(g,3,['deputy'])
  const model=modelTable(g,0,true)
  const k=model.kingdomPerspective!
  assert.deepEqual([k.generalFaction,k.publicSide,k.sideIfRevealedNow],['魏',null,'魏'])
  assert.deepEqual(k.players.map(p=>p.relation),['自己','若现在明置则同势力','未确定','异势力','未确定'])
  assert.equal(model.players[1].kingdom?.deputy,null)
  assert.equal(k.players[2].publicSide,null)
  // Replacing the entirety of an unknown enemy seat changes nothing in the model request.
  g.players[2].kingdom={head:'刘备',deputy:'关羽',headShown:false,deputyShown:false}
  assert.deepEqual(modelTable(g,0,true),model)
  showKingdom(g,0,['deputy'])
  assert.equal(modelTable(g,0,false).kingdomPerspective!.players[1].relation,'同势力')
})

test('已明置座位含阵亡者决定野心家门槛，每个野心家独立求胜',()=>{
  const g=match()
  showKingdom(g,1,['head']);showKingdom(g,2,['deputy'])
  g.players[2].alive=false
  const mine=modelTable(g,0,false).kingdomPerspective!
  assert.deepEqual([mine.generalFaction,mine.publicSide,mine.sideIfRevealedNow],['魏',null,'野心家·1号'])
  assert.equal(mine.players[4].publicSide,null)
  assert.equal(mine.players[1].relation,'异势力')
  showKingdom(g,0,['head']);showKingdom(g,4,['deputy'])
  const actual=modelTable(g,4,true).kingdomPerspective!
  assert.equal(actual.publicSide,'野心家·5号')
  assert.deepEqual(actual.players[0],{seat:0,publicSide:'野心家·1号',relation:'异势力'})
  assert.deepEqual(actual.players[3],{seat:3,publicSide:null,relation:'异势力'})
})

test('私看暗将只给发起席作为线索，保留旧对局记录且不错误归给同名座位',()=>{
  const g=match()
  g.players[3].name=g.players[2].name
  handleKingdomCard(g,{k:'kingdomSurvey',from:0,to:2,zone:'deputy'})
  const archive=journal(g).rows.splice(0)
  const seen=modelTable(g,0,true,archive).kingdomPerspective!
  assert.deepEqual(seen.players[2],{seat:2,publicSide:null,relation:'未确定',scoutedFaction:'魏'})
  assert.equal(seen.players[3].scoutedFaction,undefined)
  assert.equal(modelTable(g,4,true,archive).kingdomPerspective!.players[2].scoutedFaction,undefined)
  const old=modelTable(g,0,false,[[0,'look',['许褚'],'知己知彼 · 丙']]).kingdomPerspective!
  assert.equal(old.players[2].scoutedFaction,undefined)
  g.players[3].name='丁'
  const legacy=modelTable(g,0,false,[[0,'look',['许褚'],'知己知彼 · 丙']]).kingdomPerspective!
  assert.equal(legacy.players[2].scoutedFaction,'魏')
})

test('选主将前没有虚构归属，身份模式继续使用原有的角色身份',()=>{
  const names=['甲','乙','丙','丁','戊']
  const draft=createGame(names,42,'standard','random','kingdoms')
  const k=modelTable(draft,draft.active,false).kingdomPerspective!
  assert.deepEqual([k.generalFaction,k.publicSide,k.sideIfRevealedNow],[null,null,null])
  const identity=createGame(names,42,'standard','random','identity')
  assert.ok(!('kingdomPerspective' in modelTable(identity,0,false)))
})
