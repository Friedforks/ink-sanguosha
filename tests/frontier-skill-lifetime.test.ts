import assert from 'node:assert/strict'
import test from 'node:test'
import {board,options,reload} from './mobile-identity-fixture'
import {find,give,pick,run} from '../game/card-test-support'
import {addToEquip,remove,skill,skillChanges} from '../game/shared'
import {identityHeroStatuses} from '../game/hero-statuses'
import {clearSteal,stealAfterDamage} from '../game/expansions/thunder-gods'
import {off} from '../game/expansions/frontier/west/core'
import type {Game} from '../game/types'

function lostAfterTurn(g:Game,name:string){
  const before=identityHeroStatuses(g,1,true)
  assert.ok(!before.some(s=>s.id==='duorui'))
  assert.ok(before.some(s=>s.id==='lost-skills'&&s.detail.includes(name)))
  assert.ok(skillChanges(g,1).disabledSkills?.includes(name))
  assert.equal(skill(g,1,name,true),false)
  const copy=reload(g)
  copy.turns++
  clearSteal(copy,1)
  assert.equal(skill(copy,1,name,true),false)
  assert.ok(skillChanges(copy,1).disabledSkills?.includes(name))
  assert.deepEqual(copy.players[1].flags.lostSkills,[name])
}
test('永久失技 · 羊徽瑜劝封夺取阵亡者的技能，弘仪不能被夺锐选中、迟到提交或复活',()=>{
  const g=board(388,1,{2:347})
  run(g,{k:'loseHp',to:3,n:4});pick(g,'invoke')
  assert.ok(skill(g,1,'奇袭'))
  lostAfterTurn(g,'弘仪')
  g.active=2
  stealAfterDamage(g,2,1);run(g)
  assert.equal(g.decision,null)
  run(g,{k:'tgOffer',seat:2,to:1,names:['弘仪']},{k:'tgSlot',seat:2,to:1,name:'弘仪'},
    {k:'tgSteal',seat:2,to:1,name:'弘仪',slot:'武器'})
  assert.equal(g.decision,null)
  assert.equal(g.players[2].flags.closedSlots,undefined)
  assert.ok(!skill(g,2,'弘仪'))
  lostAfterTurn(g,'弘仪')
})
test('夺锐暂时失效与永久失去独立结算，移除时只恢复仍拥有的技能',()=>{
  const g=board(388,1,{2:347})
  g.active=2
  stealAfterDamage(g,2,1);run(g)
  assert.ok(options(g).some(o=>o.id==='steal:弘仪'))
  pick(g,'steal:弘仪');pick(g,'slot:武器')
  assert.ok(skill(g,2,'弘仪')&&!skill(g,1,'弘仪'))
  assert.ok(identityHeroStatuses(g,1,false).some(s=>s.id==='duorui'&&s.detail.includes('弘仪')))
  const p=reload(g)
  off(p,1,'劝封')
  p.turns++;clearSteal(p,1)
  assert.ok(skill(p,1,'弘仪')&&!skill(p,1,'劝封'))
  lostAfterTurn(p,'劝封')
  off(g,1,'弘仪')
  lostAfterTurn(g,'弘仪')
})
test('永久失技 · 王允谋逞、卑弥呼拜假、周处除害、谋刘备章武均无夺锐状态',()=>{
  const wang=board(213)
  wang.players[1].flags.westPlans=2
  wang.turn.westPlotPlays={7:1}
  run(wang,{k:'afterDamage',from:2,to:3,n:1,hpLost:1,playId:7})
  assert.ok(skill(wang,1,'矜功'))
  lostAfterTurn(wang,'连计')
  const queen=board(281)
  queen.players[1].flags.westWound=7
  run(queen,{k:'westFalseKing',seat:1})
  assert.ok(skill(queen,1,'蚕食'))
  lostAfterTurn(queen,'骨疽')
  const zhou=board(408)
  give(zhou,1,'青釭剑','equip');give(zhou,1,'的卢','equip')
  const armor=find(zhou,'藤甲')
  remove(zhou,armor);addToEquip(zhou,1,armor);run(zhou)
  assert.ok(skill(zhou,1,'彰名'))
  lostAfterTurn(zhou,'乡害')
  const liu=board(509)
  liu.players[1].flags.northReceived=[2]
  run(liu,{k:'play',seat:1});pick(liu,'skill:章武')
  assert.equal(liu.players[1].flags.northKind,undefined)
  lostAfterTurn(liu,'仁德')
})
test('铁骑封锁检查绮胄、谦冲所授技能的类型，牌桌与引擎同时失效、恢复',()=>{
  const g=board(210)
  give(g,1,'青釭剑','equip');give(g,1,'的卢','equip')
  assert.ok(skill(g,1,'英姿')&&skill(g,1,'马术'))
  g.turn.btSilenced={1:true}
  assert.ok(skill(g,1,'绮胄')&&skill(g,1,'马术'))
  assert.equal(skill(g,1,'英姿'),false)
  assert.ok(skillChanges(g,1).disabledSkills?.includes('英姿'))
  assert.ok(!skillChanges(g,1).disabledSkills?.includes('马术'))
  delete g.turn.btSilenced
  assert.ok(skill(g,1,'英姿'))
  const red=board(266)
  give(red,1,'赤兔','equip')
  assert.ok(skill(red,1,'明哲'))
  red.turn.btSilenced={1:true}
  assert.ok(skill(red,1,'谦冲')&&!skill(red,1,'明哲'))
  assert.ok(skillChanges(red,1).disabledSkills?.includes('明哲'))
  const black=board(266)
  give(black,1,'青釭剑','equip')
  black.turn.btSilenced={1:true}
  assert.ok(skill(black,1,'帷幕'))
  assert.ok(!skillChanges(black,1).disabledSkills?.includes('帷幕'))
})
