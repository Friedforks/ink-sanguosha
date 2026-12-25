import assert from 'node:assert/strict'
import test from 'node:test'
import { canSlash, distance } from '../game/cards'
import { find, give, pick, play, run } from '../game/card-test-support'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, options, reload, top } from './mobile-identity-fixture'
import { jileiLocked } from '../game/expansions/mobile-council'
import { pile } from '../game/expansions/frontier/west/core'
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const start=(g:Game,seat=1)=>{g.active=seat;run(g,{k:'playPhase',seat})}
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
const reset=(g:Game,seat=1)=>{g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0}}


for(const id of [127,385])test('身份#'+id+' 巧说 · 借刀只可移除持刀人，移除后被杀者的武器不会被夺',()=>{
  for(const remove of [true,false]){
    const g=board(id)
    const trick=give(g,1,'借刀杀人'),first=give(g,2,'诸葛连弩','equip'),second=give(g,3,'寒冰剑','equip')
    g.turn[id===127?'westTalk':'eastTalk']=true
    play(g,trick,1);choose(g,'seat:2','seat:3')
    assert.ok(has(g,'remove:2'));assert.equal(has(g,'remove:3'),false)
    pick(g,remove?'remove:2':'pass')
    assert.deepEqual(g.players[3].equip,[second])
    assert.equal(g.players[1].hand.includes(first),!remove)
    assert.deepEqual(g.lastResolution?.targets.map(t=>t.originalSeat),remove?[]:[2,3])
    assert.equal(g.lastResolution?.secondary,3)
    checkCardOwnership(g)
  }
})

test('身份#208 黠慧 · 不能用受限牌凑够丈八或父魂的出杀、响应代价',()=>{
  const g=board(208,1,{2:137}),gift=give(g,1,'借刀杀人')
  const first=give(g,2,'闪')
  give(g,2,'丈八蛇矛','equip')
  start(g);choose(g,'skill:连诛',card(gift),'target:2','draw')
  assert.ok(jileiLocked(g,2,gift))
  const response={k:'response',seat:2,from:3,name:'杀',prompt:'打出杀',success:[],failure:[],respondOnly:true}
  reset(g,2);run(g,{k:'play',seat:2})
  assert.ok(!has(g,'spear')&&!has(g,'skill:父魂'))
  reset(g,3);run(g,response);assert.equal(g.decision,null)
  give(g,2,'闪')
  reset(g,2);run(g,{k:'play',seat:2});assert.ok(has(g,'spear')&&has(g,'skill:父魂'))
  reset(g,3);run(g,response);assert.ok(has(g,'spear')&&has(g,'fuhun'))
  pick(g,'spear');assert.ok(!has(g,card(gift))&&has(g,card(first)))
  checkCardOwnership(g)
})

test('身份#362 共损 · 受限的火杀与一张可用闪不能提供丈八或父魂入口',()=>{
  const g=board(362,1,{2:137})
  const a=give(g,1,'桃'),b=give(g,1,'闪'),locked=give(g,2,'火杀')
  give(g,2,'闪');give(g,2,'丈八蛇矛','equip')
  run(g,{k:'play',seat:1});choose(g,card(a),card(b),'target:2','name:杀')
  assert.ok(jileiLocked(g,2,locked))
  reset(g,2);run(g,{k:'play',seat:2})
  assert.ok(!has(g,'spear')&&!has(g,'skill:父魂'))
  reset(g,3);run(g,{k:'response',seat:2,from:3,name:'杀',prompt:'打出杀',success:[],failure:[],respondOnly:true})
  assert.equal(g.decision,null)
  checkCardOwnership(g)
})


test('身份#296 固政 · 同一实体牌弃置、捡回后再次弃置，保留弃牌次数但只可退还一次',()=>{
  const g=board(296),a=give(g,2,'杀'),b=give(g,2,'闪')
  reset(g,2);g.phase='弃牌阶段'
  run(g,{k:'discardOne',seat:2,card:a},{k:'moveHand',to:2,card:a},{k:'discardOne',seat:2,card:a},
    {k:'discardOne',seat:2,card:b},{k:'moveHand',to:2,card:b},{k:'discardOne',seat:2,card:b},{k:'packAfterDiscard',seat:2})
  assert.deepEqual(g.turn.phaseDiscards,[a,a,b,b])
  assert.deepEqual(options(g).map(o=>o.id),[card(a),card(b),'pass'])
  const restored=reload(g)
  choose(restored,card(a),'take')
  assert.deepEqual(restored.players[2].hand,[a])
  assert.deepEqual(restored.players[1].hand,[b])
  assert.equal(restored.decision,null)
  checkCardOwnership(restored)
})

