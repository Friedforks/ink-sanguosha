import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { getDecision,view } from '../game/engine'
import { discard,skill } from '../game/shared'
import { distance } from '../game/cards'
import { kingdomHero } from '../game/kingdoms-catalog'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#320 生息/守成 · 暗将拒绝时不泄露，明置后可令同势力的空手角色补牌',()=>{
  const g=arena(320,true,true)
  run(g,{k:'discardPhase',seat:0})
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'pass')
  assert.equal(view(g,1).players[0].kingdom?.deputy,null)
  run(g,{k:'discardPhase',seat:0})
  pick(g,'invoke')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(view(g,1).players[0].kingdom?.deputy,'蒋琬费祎')
  discard(g,give(g,2,'闪'))
  run(g)
  pick(g,'invoke')
  assert.equal(g.players[2].hand.length,1)
  discard(g,give(g,1,'杀'))
  run(g)
  assert.equal(g.decision,null)
  conserved(g)
})
test('国战#320 生息 · 准备阶段造成伤害也会阻止摸牌',()=>{
  const g=arena(320)
  g.phase='准备阶段'
  run(g,{k:'damage',from:0,to:1,n:1,name:'测试'},{k:'discardPhase',seat:0})
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})
test('国战#323 断绁/奋命 · 暗置副将主动连环，自己与目标各弃一张，判定区不计入',()=>{
  const g=arena(323,true,true)
  const a=give(g,0,'杀'),b=give(g,1,'青釭剑','equip'),c=give(g,1,'乐不思蜀','judge')
  run(g,{k:'play',seat:0})
  choose(g,'kg:deputy:skill:断绁','target:1')
  assert.ok(g.players[0].flags.chained&&g.players[1].flags.chained)
  assert.ok(!ids(g).includes('skill:断绁'))
  pick(g,'end')
  run(g,{k:'endPhase',seat:0})
  choose(g,'invoke','card:'+a)
  assert.ok(!ids(g).includes('visible:'+c))
  pick(g,'visible:'+b)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  assert.ok(g.players[1].judge.includes(c))
  conserved(g)
})
test('国战#327 调度 · 同势力装备可额外摸牌，出牌阶段开始可转送取下的装备',()=>{
  const g=arena(327,true)
  const a=give(g,3,'青釭剑')
  g.active=3
  play(g,a,3)
  choose(g,'head','invoke')
  assert.equal(g.players[3].hand.length,1)
  g.active=0
  run(g,{k:'playPhase',seat:0})
  choose(g,'target:3','card:'+a,'target:2')
  assert.ok(g.players[2].hand.includes(a))
  assert.ok(!g.players[3].equip.length)
  conserved(g)
})
test('国战#327 典财 · 失牌达到阈值才可补牌，变更仅换副将，私选后同步新编号且体力上限不变',()=>{
  const g=arena(327)
  g.active=1
  const p=g.players[0],old=p.kingdom!.deputy,max=p.maxHp
  p.hp=1
  give(g,0,'闪')
  play(g,give(g,1,'过河拆桥'),1)
  choose(g,'seat:0','hand')
  run(g,{k:'play',seat:1})
  choose(g,'end','invoke')
  assert.equal(p.hand.length,p.maxHp)
  assert.equal(g.decision?.privateToActor,true)
  assert.equal(ids(g).filter(s=>s.startsWith('deputy:')).length,3)
  const action=ids(g).find(s=>s.startsWith('deputy:')&&!s.endsWith('甘宁'))!
  pick(g,action)
  assert.equal(p.flags.kgOriginalDeputy,old)
  assert.equal(p.kingdom!.head,'吕范')
  assert.equal(p.maxHp,max)
  assert.equal(p.kingdom!.deputy,action.slice(7))
  assert.equal(view(g,3).players[0].kingdom?.deputyId,kingdomHero(action.slice(7),'mobile')?.heroId)
  conserved(g)
})
test('国战#notice-2368-gongsunzan 义从/衡轭 · 相邻队友共享修正上限二，第三次获得杀闪，跨轮清零',()=>{
  const g=arena('notice-2368-gongsunzan')
  assert.equal(distance(g,0,2),2)
  g.players[0].maxHp=g.players[0].hp=5
  for(let i=0;i<3;i++)run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
  assert.equal(distance(g,1,0),4)
  assert.equal(distance(g,3,4),3)
  assert.equal(g.players[0].hand.length,1)
  assert.ok(['杀','雷杀','火杀','闪'].includes(g.cards[g.players[0].hand[0]].name))
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(distance(g,0,2),1)
  g.round++
  assert.equal(distance(g,0,2),2)
  assert.equal(distance(g,1,0),1)
  assert.equal(distance(g,3,4),1)
  conserved(g)
})
test('国战#notice-2368-caohong 鹤翼 · 无队列自己享受飞影，入队后仅队友享受，少于四人失效',()=>{
  const g=arena('notice-2368-caohong')
  assert.equal(distance(g,4,0),1)
  assert.equal(distance(g,2,1),2)
  g.players[1].kingdom!.headShown=false
  g.players[1].kingdom!.deputyShown=false
  assert.equal(distance(g,4,0),2)
  assert.equal(distance(g,2,1),1)
  g.turn.kgAbsent=[1,2]
  assert.equal(distance(g,4,0),1)
  assert.equal(kingdomHero('曹洪','mobile')?.officialId,undefined)
  assert.equal(kingdomHero('曹洪','mobile')?.heroId,'mobile:kingdoms:notice-2368-caohong')
  conserved(g)
})
