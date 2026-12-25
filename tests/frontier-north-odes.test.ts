import test from 'node:test'
import assert from 'node:assert/strict'
import { arena,assign,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { view } from '../game/engine'
import { cardOptions } from '../game/cards'
import { skill } from '../game/shared'
import { owns } from '../game/expansions/frontier/helpers'

test('身份#576 行殇/颂威 · 主公按魏将数加颂，取消不耗标记，限两次并恢复一个装备栏',()=>{
  const g=arena(576)
  g.players[1].hp=2
  g.players[1].flags.closedSlots=['武器','防具']
  run(g,{k:'playPhase',seat:0})
  assert.equal(g.players[0].flags.northOdes,8)
  choose(g,'skill:行殇','target:1','cancel')
  assert.equal(g.players[0].flags.northOdes,8)
  choose(g,'skill:行殇','target:2','draw','skill:行殇','target:1','increase')
  assert.equal(g.players[2].hand.length,3)
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[1].maxHp,5)
  assert.equal(g.players[1].flags.closedSlots.length,1)
  assert.equal(g.players[0].flags.northOdes,3)
  assert.ok(!ids(g).includes('skill:行殇')&&ids(g).includes('skill:放逐'))
  const h=arena(576,5,1)
  run(h,{k:'playPhase',seat:1})
  assert.ok(!h.players[1].flags.northOdes)
  conserved(g)
})
test('身份#576 行殇 · 伤害每回合计一次，死亡独立计数，复原翻面和横置且不触发旧行殇',()=>{
  const g=arena(576)
  give(g,3,'杀')
  run(g,{k:'damage',from:0,to:1,n:2,name:'杀'},{k:'damage',from:1,to:2,n:1,name:'决斗'})
  assert.equal(g.players[0].flags.northOdes,2)
  run(g,{k:'forestDeath',from:null,to:3,direct:true})
  assert.equal(g.players[0].flags.northOdes,4)
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hand.length,0)
  g.players[2].flags.flipped=true
  g.players[2].flags.chained=true
  run(g,{k:'play',seat:0})
  choose(g,'skill:行殇','target:2','restore')
  assert.equal(g.players[2].flags.flipped,false)
  assert.equal(g.players[2].flags.chained,false)
  assert.equal(g.players[0].flags.northOdes,2)
  conserved(g)
})
test('身份#576 行殇 · 追思阵亡者后失去三技，继承武将印次并能实际发动，不带主公技',()=>{
  const g=arena(576)
  assign(g,507,4)
  run(g,{k:'forestDeath',from:null,to:4,direct:true})
  g.players[0].flags.northOdes=4
  give(g,0,'桃','hand','红桃')
  give(g,0,'闪','hand','红桃')
  run(g,{k:'play',seat:0})
  choose(g,'skill:行殇','target:0','inherit','revere:4')
  assert.ok(owns(g,0,507,'乱击'))
  assert.equal(skill(g,0,'血裔',true),false)
  assert.ok(['行殇','放逐','颂威'].every(name=>!skill(g,0,name,true)))
  assert.equal(view(g,1).players[0].extraSkillSources?.乱击,'mobile:identity:507')
  assert.ok(ids(g).includes('skill:乱击'))
  pick(g,'skill:乱击')
  assert.ok(ids(g).some(id=>id.startsWith('card:')))
  conserved(g)
})
test('身份#576 放逐 · 手牌类别限制覆盖主动使用与被动出闪，响应杀仍可打出，到目标回合结束复原',()=>{
  const g=arena(576)
  const dodge=give(g,1,'闪'),strike=give(g,1,'杀'),trick=give(g,1,'无中生有')
  run(g,{k:'playPhase',seat:0})
  choose(g,'skill:放逐','target:1','ban:锦囊')
  assert.equal(g.players[0].flags.northOdes,2)
  assert.ok(!ids(g).includes('skill:放逐'))
  g.stack=[];g.decision=null
  play(g,give(g,0,'杀'))
  pick(g,'seat:1')
  assert.equal(g.players[1].hp,3)
  assert.ok(g.players[1].hand.includes(dodge))
  run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[]})
  pick(g,'card:'+strike)
  g.active=1;g.turn={slashes:0}
  const slash=give(g,1,'杀')
  const actions=cardOptions(g,1).map(o=>o.id)
  assert.ok(actions.includes('card:'+trick)&&!actions.includes('card:'+slash))
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[1].flags.northBans,undefined)
  conserved(g)
})
test('身份#576 放逐 · 禁技与永久失技分离，禁响应仅限其他角色用牌，不能拦截求桃',()=>{
  const g=arena(576)
  assign(g,597,1)
  g.players[0].flags.northOdes=9
  run(g,{k:'play',seat:0})
  choose(g,'skill:放逐','target:1','ban:失效')
  assert.equal(skill(g,1,'帷幕'),false)
  assert.ok(view(g,3).players[1].disabledSkills?.includes('完杀'))
  g.stack=[];g.decision=null
  run(g,{k:'nextTurn',seat:1})
  assert.equal(skill(g,1,'帷幕'),true)

  const h=arena(576)
  const save=give(h,1,'桃')
  give(h,1,'闪')
  run(h,{k:'playPhase',seat:0})
  choose(h,'skill:放逐','target:1','ban:响应')
  h.stack=[];h.decision=null
  play(h,give(h,0,'杀'))
  pick(h,'seat:1')
  assert.equal(h.players[1].hp,3)
  h.players[2].hp=1
  run(h,{k:'damage',from:0,to:2,n:1,name:'决斗'})
  pick(h,'card:'+save)
  assert.equal(h.players[2].hp,1)
  conserved(g);conserved(h)
})
