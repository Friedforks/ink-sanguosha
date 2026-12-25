import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload} from './mobile-identity-fixture'
import {give,pick,run,conserved} from '../game/card-test-support'
import {identityHero} from '../game/catalog'
import {discard} from '../game/shared'
import {factualIssues} from '../scripts/mobile-coverage'
import {readFileSync} from 'node:fs'

test('身份#318 死谏/随势 · 失去末手弃他人装备，同势力来源将别人打入濒死摸一张，同势力阵亡失血',()=>{
  const g=board(318),gear=give(g,2,'藤甲','equip')
  discard(g,give(g,1,'闪'))
  run(g)
  pick(g,'target:2');pick(g,'visible:'+gear)
  assert.ok(g.discard.includes(gear))
  g.players[3].faction=g.players[1].faction
  run(g,{k:'damage',from:3,to:2,n:4})
  if(g.decision?.seat===1)pick(g,'pass')
  assert.equal(g.players[1].hand.length,1)
  const death=board(318)
  death.players[3].faction=death.players[1].faction
  run(death,{k:'loseHp',to:3,n:4})
  assert.equal(death.players[3].alive,false)
  assert.equal(death.players[1].hp,2)
  conserved(death)
  conserved(g)
})
test('身份#320 生息/守成 · 同势力回合外失去末手可补，弃牌前须本回合未造成过伤害',()=>{
  const g=board(320),defense=give(g,2,'闪')
  discard(g,defense)
  run(g);pick(g,'invoke')
  assert.equal(g.players[2].hand.length,1)
  run(g,{k:'discardPhase',seat:1});pick(g,'invoke')
  assert.equal(g.players[1].hand.length,2)
  g.turn={slashes:0}
  run(g,{k:'damage',from:1,to:3,n:1},{k:'discardPhase',seat:1})
  assert.equal(g.decision,null)
  assert.equal(g.players[1].hand.length,2)
  conserved(g)
})
test('身份#323 断绁/奋命 · 双方横置，结束逐人各弃一张。旧版同名印次不混入新版和国战',()=>{
  let g=board(323,1,{3:423})
  const a=give(g,1,'闪'),b=give(g,2,'桃')
  run(g,{k:'play',seat:1})
  assert.ok(!options(g).some(o=>o.id==='skill:奋命'))
  pick(g,'skill:断绁');pick(g,'target:2')
  assert.deepEqual(g.players.slice(1,3).map(p=>p.flags.chained),[true,true])
  assert.ok(!options(g).some(o=>o.id==='skill:断绁'))
  g.decision=null;g.stack=[]
  run(g,{k:'endPhase',seat:1});pick(g,'invoke');pick(g,card(a));pick(g,'hand')
  assert.ok([a,b].every(i=>g.discard.includes(i)))
  g=reload(g)
  const old=identityHero(g.players[1].hero,g.edition,g.players[1].heroId)!
  const modern=identityHero(g.players[3].hero,g.edition,g.players[3].heroId)!
  assert.notEqual(old.name,modern.name)
  const source=JSON.parse(readFileSync('docs/expansions/mobile-official-facts.json','utf8')).generals.find((r:{id:number})=>r.id===323)
  assert.deepEqual(factualIssues(source,'identity',old),[])
  assert.ok(factualIssues(source,'kingdoms',old).includes('name'))
  assert.ok(factualIssues(source,'identity',modern).includes('edition'))
  conserved(g)
})
