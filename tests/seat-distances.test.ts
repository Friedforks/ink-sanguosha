import assert from 'node:assert/strict'
import test from 'node:test'
import { rangeCard, seatDistances } from '../app/game-ui/hooks/use-seat-distances'
import type { Card, Player } from '../app/game-ui/types'

function seating(): Player[] {
  return Array.from({length:8}, (_,seat) => ({
    seat, name:'玩家' + seat, hero:'张飞', faction:'蜀', gender:'男',
    hp:4, maxHp:4, alive:true, equip:[], judge:[], handCount:0,
  }))
}
const card = (name:string, id = 0): Card => ({name, id, suit:'梅花', rank:2})

test('alive ring wraps and removes eliminated seats in both directions', () => {
  const players = seating()
  players[1].alive = false
  const rows = seatDistances(players,0)
  assert.deepEqual(Object.values(rows).map(r=>r.distance),[0,1,2,3,3,2,1])
  assert.equal(rows[1], undefined)
  assert.deepEqual(seatDistances(players,1),{})
  assert.deepEqual(seatDistances(players,undefined),{})
})

test('weapons, asymmetric horses and distinct trick ranges match normal play', () => {
  const players = seating()
  players[0].equip = [card('青龙偃月刀'), card('赤兔',1)]
  players[1].equip = [card('的卢',2)]
  const slash = seatDistances(players,0)
  assert.equal(slash[1].distance,1)
  assert.deepEqual(slash[4],{distance:3,range:3,inRange:true})
  assert.equal(seatDistances(players,1)[0].distance,1)
  assert.equal(seatDistances(players,0,'顺手牵羊')[4].inRange,false)
  players[0].hero = '徐晃'
  assert.equal(seatDistances(players,0,'兵粮寸断')[3].inRange,true)
  assert.equal(seatDistances(players,0,'顺手牵羊')[3].inRange,false)
  assert.equal(rangeCard('火杀'),'杀')
  assert.equal(rangeCard('雷杀'),'杀')
  assert.equal(rangeCard('决斗'),null)
})

test('public skills, field count, and explicitly fixed distances', () => {
  const p = seating()
  p[0].hero = '邓艾'
  p[0].statuses = [{id:'fields',label:'田',detail:'',value:2}]
  p[4].extraSkills = ['飞影']
  assert.equal(seatDistances(p,0)[4].distance,3)
  p[4].disabledSkills = ['飞影']
  assert.equal(seatDistances(p,0)[4].distance,2)
  p[4].statuses = [{id:'fenxun',label:'奋迅目标',sourceSeat:0,detail:''}]
  assert.equal(seatDistances(p,0)[4].distance,1)
  p[0].silenced = true
  assert.equal(seatDistances(p,0)[3].distance,3)
})

test('only shown kingdom generals contribute skills, public Wu sword and temporary unlimited range', () => {
  const p = seating()
  p[0].kingdom = {head:'马超',deputy:null,headShown:false,deputyShown:false}
  assert.equal(seatDistances(p,0)[3].distance,3)
  p[0].kingdom.headShown = true
  assert.equal(seatDistances(p,0)[3].distance,2)
  p[0].statuses = [{id:'wu-sword',label:'吴六剑',value:'+1',detail:''}]
  assert.equal(seatDistances(p,0)[3].range,2)
  p[0].statuses.push({id:'gongqi',label:'弓骑',detail:''})
  assert.equal(seatDistances(p,0)[4].range,Infinity)
})

