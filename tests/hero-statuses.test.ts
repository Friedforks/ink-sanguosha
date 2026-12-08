import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from '../game/card-test-support'
import { canSlash } from '../game/cards'
import { settle, view } from '../game/engine'
import { identityStartTurn } from '../game/expansions/identity-mobile'
import { describeCard } from '../game/match-memory'
import type { Game } from '../game/types'

function match(hero:string, seat=0) {
  const g=table()
  g.ruleset='all'
  g.players[seat].hero=hero
  return g
}
function status(g:Game, seat:number, id:string, viewer:number|null=null) {
  return view(g,viewer).players[seat].statuses?.find(row=>row.id===id)
}

test('笔伐扣牌立即标到受术席，只有私看窗口的该席能读牌面，结算后移去',()=>{
  const g=match('陈琳')
  const card=give(g,0,'决斗')
  give(g,1,'南蛮入侵')
  run(g,{k:'endPhase',seat:0})
  pick(g,'card:'+card)
  pick(g,'target:1')
  const face=describeCard(g,card)
  assert.equal(status(g,1,'bifa')?.sourceSeat,0)
  assert.equal(status(g,0,'bifa'),undefined)
  for (const viewer of [null,0,1,2]) assert.ok(!status(g,1,'bifa',viewer)?.detail.includes(face))
  g.active=1
  identityStartTurn(g,1)
  settle(g)
  assert.ok(g.decision?.skillContext?.revealed?.includes(card))
  assert.equal(g.decision?.seat,1)
  for (const wellKnown of [false,true]) assert.ok(!view(g,null,wellKnown).players[1].statuses?.find(s=>s.id==='bifa')?.detail.includes(face))
  assert.ok(!status(g,1,'bifa',1)?.detail.includes(face))
  delete g.decision!.privateToActor
  assert.ok(!status(g,1,'bifa',1)?.detail.includes(face))
  assert.ok(!status(g,1,'bifa',null)?.detail.includes(face))
  assert.ok(!status(g,1,'bifa',2)?.detail.includes(face))
  pick(g,'decline')
  assert.equal(g.players[1].hp,3)
  assert.equal(status(g,1,'bifa'),undefined)
})

test('雄乱准确标记施术者和受术者，回合重置后仅保留已消耗的限定技',()=>{
  const g=match('张绣')
  give(g,2,'闪')
  run(g,{k:'tPickXiong',seat:0})
  pick(g,'target:2')
  assert.match(status(g,0,'xiongluan-source')!.detail,/3号席/)
  assert.equal(status(g,2,'xiongluan-target')!.sourceSeat,0)
  assert.equal(status(g,2,'xiongluan-target')!.tone,'negative')
  assert.equal(status(g,1,'xiongluan-target'),undefined)
  play(g,give(g,0,'杀'))
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,3)
  run(g,{k:'startTurn',seat:1})
  assert.equal(status(g,0,'xiongluan-source'),undefined)
  assert.equal(status(g,2,'xiongluan-target'),undefined)
  assert.equal(status(g,0,'spent-雄乱')!.value,'已使用')
})

test('拒战标记区别不能对谁出牌及来自谁的保护，下一回合移除',()=>{
  const g=match('严颜',1)
  play(g,give(g,0,'杀'))
  pick(g,'seat:1')
  pick(g,'invoke')
  assert.equal(canSlash(g,0,1),false)
  assert.match(status(g,0,'juzhan-block')!.detail,/2号席/)
  assert.match(status(g,1,'juzhan-protect')!.detail,/1号席/)
  assert.equal(status(g,1,'juzhan-block'),undefined)
  assert.equal(status(g,2,'juzhan-protect'),undefined)
  g.decision=null
  run(g,{k:'startTurn',seat:2})
  assert.equal(status(g,0,'juzhan-block'),undefined)
  assert.equal(status(g,1,'juzhan-protect'),undefined)
})

test('镇骨标在被调整手牌的人身上，两次结算分别移除相应的回合',()=>{
  const g=match('郝昭')
  give(g,0,'杀')
  run(g,{k:'tZheng',seat:0})
  pick(g,'target:1')
  assert.equal(status(g,1,'zhengu-0')!.sourceSeat,0)
  assert.match(status(g,1,'zhengu-0')!.detail,/1号席、2号席的回合结束时/)
  run(g,{k:'tBalancePending',seat:0,turnSeat:0})
  assert.equal(g.players[1].hand.length,1)
  assert.match(status(g,1,'zhengu-0')!.detail,/^2号席的回合结束时/)
  run(g,{k:'tBalancePending',seat:0,turnSeat:1})
  assert.equal(status(g,1,'zhengu-0'),undefined)
})

test('权只向持有人显示牌面，公开数量随排异消耗减少',()=>{
  const g=match('钟会')
  run(g,{k:'damage',from:1,to:0,n:1})
  pick(g,'invoke')
  const card=g.players[0].hand[0]
  pick(g,'card:'+card)
  const face=describeCard(g,card)
  assert.equal(status(g,0,'mobilePower')?.value,1)
  assert.ok(!status(g,0,'mobilePower',1)?.detail.includes(face))
  assert.ok(!status(g,0,'mobilePower')?.detail.includes(face))
  assert.ok(status(g,0,'mobilePower',0)?.detail.includes(face))
  g.players[0].flags.gainedSkills=['排异']
  run(g,{k:'play',seat:0})
  pick(g,'skill:排异')
  pick(g,'card:'+card)
  pick(g,'target:1')
  assert.equal(status(g,0,'mobilePower'),undefined)
})

test('智迟生效前不提示，真实伤害触发免伤；同时观察奋威只保护当前一张锦囊',()=>{
  const g=match('陈宫',1)
  assert.equal(status(g,1,'zhichi'),undefined)
  run(g,{k:'damage',from:0,to:1,n:1})
  assert.equal(status(g,1,'zhichi')?.tone,'positive')
  play(g,give(g,0,'杀'))
  pick(g,'seat:1')
  assert.equal(g.players[1].hp,3)
  run(g,{k:'startTurn',seat:2})
  assert.equal(status(g,1,'zhichi'),undefined)

  const h=match('界甘宁',2)
  const slash=give(h,1,'杀')
  play(h,give(h,0,'南蛮入侵'))
  pick(h,'target:3')
  pick(h,'done')
  const shield=()=>view(h,null).players[3].statuses?.find(row=>row.id.startsWith('fenwei-'))
  assert.match(shield()!.detail,/南蛮入侵/)
  pick(h,'card:'+slash)
  assert.equal(shield(),undefined)
  assert.equal(h.players[3].hp,4)
  play(h,give(h,0,'南蛮入侵'))
  assert.equal(h.players[3].hp,3)
})

test('决堰的栏位代价持续，武器与防具的回合收益独立到期',()=>{
  for (const [slot,id] of [['武器','extra-slashes'],['防具','jueyan-hand']]) {
    const g=match('陆抗')
    run(g,{k:'tRemoveSlot',seat:0})
    pick(g,'slot:'+slot)
    assert.equal(status(g,0,id)?.value,'+3')
    assert.equal(status(g,1,id),undefined)
    run(g,{k:'startTurn',seat:1})
    assert.equal(status(g,0,id),undefined)
    assert.ok(status(g,0,'closed-slots')?.detail.includes(slot))
  }
})

test('止啼随受伤、技能有效性与距离计算，结营随横置和技能来源存活刷新',()=>{
  const g=match('神张辽')
  g.players[1].hp=3
  g.players[2].hp=3
  assert.equal(status(g,1,'zhiti-0')?.sourceSeat,0)
  assert.equal(status(g,2,'zhiti-0'),undefined)
  run(g,{k:'heal',from:0,to:1,n:1})
  assert.equal(status(g,1,'zhiti-0'),undefined)
  g.players[0].flags.avatarSkill='结营'
  g.players[2].flags.chained=true
  assert.equal(status(g,2,'jieying-chain')?.tone,'positive')
  g.players[0].alive=false
  assert.equal(status(g,2,'jieying-chain'),undefined)
})

