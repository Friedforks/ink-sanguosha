import test from 'node:test'
import assert from 'node:assert/strict'
import {give,pick,play,run} from '../game/card-test-support'
import type {Game} from '../game/types'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {board,card,reload} from './mobile-identity-fixture'

function checkDeath(g:Game,seat:number,skill:string) {
  const p=g.players[seat]
  assert.deepEqual([p.hp,p.maxHp,p.alive],[0,0,false],skill)
  const history=g.events??[]
  assert.equal(history.filter(e=>e.type==='skill'&&e.label===skill&&e.from===seat).length,1,skill)
  const deaths=history.filter(e=>e.type==='death'&&e.to===seat)
  assert.equal(deaths.length,1,skill)
  assert.equal(deaths[0].from,undefined,'扣减上限不算上次伤害来源击杀')
  assert.equal(g.active,seat+1,skill)
  assert.equal(g.decision?.seat,seat+1,skill)
  assert.equal(g.phase,'出牌阶段')
  checkCardOwnership(g)
}

test('身份#343 破势 · 星马岱隐锋使上限降至一，陆抗觉醒后阵亡，由下家出牌',()=>{
  const g=board(692,1,{2:343})
  g.players[2].hp=g.players[2].maxHp=2
  const peach=give(g,0,'桃')
  const slash=give(g,1,'杀')
  play(g,slash,1)
  pick(g,'seat:2')
  const restored=reload(g)
  pick(restored,'take')
  const p=restored.players[2]
  assert.deepEqual([p.hp,p.maxHp,p.alive],[1,1,true])
  assert.deepEqual(p.hand,[slash])
  const count=restored.players[1].hand.length
  run(restored,{k:'nextTurn',seat:1})
  assert.equal(p.flags.poshi,true)
  assert.equal(restored.players[1].hand.length,count+1,'觉醒减上限只触发一次陇骁')
  assert.ok(restored.players[0].hand.includes(peach),'上限归零不进入求桃')
  assert.ok(restored.discard.includes(slash))
  checkDeath(restored,2,'破势')
})

test('身份#343 破势 · 上限尚有一点时不阵亡，正常摸牌出牌',()=>{
  const g=board(343,2)
  const p=g.players[2]
  p.hp=1
  p.maxHp=2
  run(g,{k:'startTurn',seat:2})
  assert.deepEqual([p.hp,p.maxHp,p.alive],[1,1,true])
  assert.equal(p.hand.length,3)
  assert.equal(g.decision?.seat,2)
  assert.equal(g.phase,'出牌阶段')
  checkCardOwnership(g)
})

test('魂姿、凿险、拜印、鸿举、志继 · 觉醒减至零时不再进入余下阶段或换牌',()=>{
  for(const [id,skill] of [[54,'魂姿'],[295,'魂姿'],[51,'凿险'],[290,'凿险'],[146,'拜印'],[339,'鸿举'],[52,'志继'],[291,'志继']] as const){
    const g=board(692,1,{2:id}),p=g.players[2]
    p.hp=p.maxHp=1
    if(skill==='凿险')p.flags.fields=g.pile.splice(-3)
    if(skill==='拜印')p.flags.endurance=4
    if(skill==='鸿举'){
      p.flags.rong=g.pile.splice(-3)
      g.players[4].alive=false
      give(g,2,'桃')
    }
    run(g,{k:'nextTurn',seat:1})
    if(skill==='志继')pick(g,'draw')
    checkDeath(g,2,skill)
  }
})

test('身份#348 魄袭 · 四张均为对方牌，最后一点上限消耗后不再回到出牌菜单',()=>{
  const g=board(348)
  g.players[1].hp=g.players[1].maxHp=1
  const ids=['红桃','方块','黑桃','梅花'].map(suit=>give(g,2,suit==='方块'?'闪':'杀','hand',suit))
  run(g,{k:'play',seat:1},{k:'discardPhase',seat:1},{k:'endPhase',seat:1},{k:'nextTurn',seat:1})
  pick(g,'skill:魄袭')
  pick(g,'target:2')
  for(const id of ids)pick(g,card(id))
  assert.ok(ids.every(id=>g.discard.includes(id)))
  checkDeath(g,1,'魄袭')
})

