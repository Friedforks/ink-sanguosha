import assert from 'node:assert/strict'
import test from 'node:test'
import {seatDistances} from '../app/game-ui/hooks/use-seat-distances'
import type {Player} from '../app/game-ui/types'
import {give, play, run} from '../game/card-test-support'
import {attackRange, distance} from '../game/cards'
import {view} from '../game/engine'
import type {Game} from '../game/types'
import {choose} from './frontier-north-fixture'
import {board, reload} from './mobile-identity-fixture'

function compare(g:Game, from:number, to:number) {
  const projection = view(g,from)
  const shown = seatDistances(projection.players as Player[],from,'杀',projection.tableOrder)[to]
  assert.equal(shown.distance,distance(g,from,to),'桌面显示的席位距离')
  assert.equal(shown.range,attackRange(g,from),'桌面显示的攻击范围')
  assert.equal(shown.inRange,distance(g,from,to)<=attackRange(g,from),'能否直接攻击')
}

test('追击按双方当前体力判定距离一，目标的防御马不改变固定距离', () => {
  const g = board(69)
  give(g,3,'的卢','equip')
  assert.equal(distance(g,1,3),1)
  compare(g,1,3)
  g.players[1].hp = 1
  assert.ok(distance(g,1,3)>1)
  compare(g,1,3)
})

test('据辽按存活势力种数增加来袭距离，不增加自己到他人的距离', () => {
  const g = board(391)
  assert.equal(distance(g,3,1),2 + new Set(g.players.map(p => p.faction)).size - 1)
  compare(g,3,1)
  compare(g,1,3)
  for (const p of g.players) p.faction = '群'
  assert.equal(distance(g,3,1),2)
  compare(g,3,1)
})

test('势敌在准备阶段由阴变阳，来袭与出击距离分别立即更新', () => {
  const g = board(436)
  assert.equal(distance(g,3,1),3)
  compare(g,3,1)
  run(g,{k:'turnPreparation',seat:1})
  assert.equal(distance(g,1,3),1)
  compare(g,1,3)
  compare(g,3,1)
})

test('扬师受伤后永久加攻距，重连后与武器范围叠加', () => {
  const g = board(656)
  compare(g,1,3)
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  assert.equal(attackRange(g,1),2)
  const restored = reload(g)
  compare(restored,1,3)
  give(restored,1,'青釭剑','equip')
  assert.equal(attackRange(restored,1),3)
  compare(restored,1,3)
})

test('陷坚占用坐骑栏而不提供马的距离效果，正常坐骑仍生效', () => {
  for (const [slot,realMount,from,to] of [['-1马','赤兔',2,4],['+1马','的卢',4,2]] as const) {
    const g = board(649)
    play(g,give(g,1,'杀'),1)
    choose(g,'seat:2','place','slot:'+slot)
    assert.equal(distance(g,from,to),2)
    compare(g,from,to)
    const plain = board(649)
    give(plain,2,realMount,'equip')
    assert.notEqual(distance(plain,from,to),2)
    compare(plain,from,to)
  }
})
