import assert from 'node:assert/strict'
import test from 'node:test'
import {board} from './mobile-identity-fixture'
import {give,pick,run} from '../game/card-test-support'
import {attackRange,distance,targets} from '../game/cards'
import {getDecision,view} from '../game/engine'
import {humanDecision,printedSkillClass} from '../game/skill-ui'
import {frontierPrints} from '../game/expansions/frontier/roster'
import {seatDistances} from '../app/game-ui/hooks/use-seat-distances'
import type {Player} from '../app/game-ui/types'
import type {Game} from '../game/types'

const project=(g:Game)=>view(g,1).players as Player[]
function supply(g:Game,card:number,inRange:boolean) {
  const row=seatDistances(project(g),1,'兵粮寸断')[3]
  assert.equal(row.distance,distance(g,1,3))
  assert.equal(row.inRange,inRange)
  assert.equal(row.inRange,targets(g,1,'兵粮寸断',[card]).includes(3))
}
test('断粮 · 谋徐晃为主动暗选，实体兵粮仍需距离，选择计策却能跨座',()=>{
  const g=board(441),id=give(g,1,'兵粮寸断')
  const p=project(g)[1]
  assert.equal(printedSkillClass(p.hero,'断粮',p.heroId),'主动')
  assert.equal(printedSkillClass(p.hero,'断粮'),'主动')
  assert.equal(printedSkillClass('曹操','断粮',p.heroId),'主动')
  supply(g,id,false)
  run(g,{k:'play',seat:1})
  const menu=humanDecision(g,getDecision(g)!)
  const option=menu.options.find(o=>o.id==='skill:断粮')
  assert.equal(option?.skillName,'断粮')
  assert.equal(option?.cardId,undefined)
  assert.ok(!menu.options.some(o=>o.id.startsWith('duanliang:')))
  const top=g.pile.at(-1)
  for(const action of ['skill:断粮','target:3','grain','drums'])pick(g,action)
  assert.deepEqual(g.players[3].judge,[top])
  assert.deepEqual(g.players[1].hand,[id])
})
test('断粮 · 标徐晃保留距离二与黑牌转化，界徐晃仅对手牌不少于自己者不限距离',()=>{
  for(const print of [42,275]){
    const g=board(print),id=give(g,1,'杀','hand','黑桃')
    const p=project(g)[1]
    assert.equal(printedSkillClass(p.hero,'断粮',p.heroId),'转化')
    supply(g,id,print===42)
    give(g,3,'闪');supply(g,id,true)
    run(g,{k:'play',seat:1})
    const menu=humanDecision(g,getDecision(g)!)
    const option=menu.options.find(o=>o.id==='duanliang:'+id)
    assert.equal(option?.skillName,'断粮')
    assert.equal(option?.cardId,id)
    pick(g,option!.id);pick(g,'seat:3')
    assert.deepEqual(g.players[3].judge,[id])
  }
})
test('印次 · 获得与失效同名技能按真实来源判距离，替换印次保留各自分类',()=>{
  const g=board(8),players=project(g),p=players[1]
  p.extraSkills=['断粮']
  p.extraSkillSources={断粮:'mobile:identity:441'}
  assert.equal(seatDistances(players,1,'兵粮寸断')[3].range,1)
  p.extraSkillSources.断粮='mobile:identity:42'
  assert.equal(seatDistances(players,1,'兵粮寸断')[3].range,2)
  p.disabledSkills=['断粮']
  assert.equal(seatDistances(players,1,'兵粮寸断')[3].range,1)
  for(const {id,entry,replaces} of frontierPrints){
    for(const name of replaces??[]){
      assert.ok(printedSkillClass(entry[1],name,'mobile:identity:'+id),id+' '+name)
    }
  }
  assert.equal(printedSkillClass('谋孙尚香','结姻'),'使命')
  assert.equal(printedSkillClass('谋公孙瓒','义从'),'蓄力')
  assert.equal(printedSkillClass('谋甘宁','奇袭'),'主动')
  assert.equal(printedSkillClass('甘宁','奇袭'),'转化')
  assert.equal(printedSkillClass('界魏延','狂骨'),'触发')
  assert.equal(printedSkillClass('魏延','狂骨'),'锁定')
})
test('牌桌距离 · 义从按印次、轮次与方向变化，奔袭、奇谋与弓骑保持服务端口径',()=>{
  function compare(g:Game) {
    const players=project(g)
    for(const [from,to] of [[1,3],[3,1]]){
      const row=seatDistances(players,from)[to]
      assert.equal(row.distance,distance(g,from,to),g.players[1].hero+' 距离 '+from+' → '+to)
      assert.equal(row.range,attackRange(g,from),g.players[1].hero+' 范围 '+from)
    }
  }
  const horse=board(381)
  for(const hp of [4,3,2,1]){horse.players[1].hp=hp;compare(horse)}
  const rider=board(587)
  for(const mode of ['杀','闪']){
    Object.assign(rider.players[1].flags,{northCavalryRound:rider.round,northCavalry:mode})
    compare(rider)
    rider.turn.btSilenced={1:true}
    compare(rider)
    delete rider.turn.btSilenced
    rider.round++
    compare(rider)
  }
  const rush=board(503)
  rush.turn.northBenxi={n:1,next:true};compare(rush)
  rush.phase='弃牌阶段';compare(rush)
  const plot=board(308)
  plot.turn.eastPlot=1;compare(plot)
  const bow=board(366)
  compare(bow);give(bow,1,'的卢','equip');compare(bow)
  give(bow,3,'杀');run(bow,{k:'play',seat:1})
  assert.equal(humanDecision(bow,getDecision(bow)!).options.find(o=>o.id==='skill:弓骑')?.skillName,'弓骑')
  assert.equal(printedSkillClass('界韩当','弓骑'),'主动')
  assert.equal(printedSkillClass('谋韩当','弓骑'),'触发')
  compare(board(589))
})
