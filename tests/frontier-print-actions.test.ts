import assert from 'node:assert/strict'
import test from 'node:test'
import {seatDistances} from '../app/game-ui/hooks/use-seat-distances'
import type {Player} from '../app/game-ui/types'
import {canSlash,distance,inAttackRange,targets} from '../game/cards'
import {give,pick,run} from '../game/card-test-support'
import {getDecision,view} from '../game/engine'
import {frontierPrints} from '../game/expansions/frontier/roster'
import {offeredSkillText,relatedSkillTexts} from '../game/skill-references'
import {humanDecision,printedSkillClass} from '../game/skill-ui'
import {seatHero} from '../game/seat-skills'
import type {Game} from '../game/types'
import {board,card,reload} from './mobile-identity-fixture'

const players=(g:Game,seat:number|null=1)=>view(g,seat).players as Player[]
const menu=(g:Game)=>humanDecision(g,getDecision(g)!)
function enter(g:Game,name:string) {
  const action=menu(g).options.find(o=>o.id==='skill:'+name)
  assert.equal(action?.skillName,name)
  assert.equal(action?.cardId,undefined)
  pick(g,action!.id)
}
function target(g:Game,seat:number) {
  const choice=menu(g).options.filter(o=>o.targetSeat===seat)
  assert.equal(choice.length,1,'每个可选座位一个可点击的目标')
  assert.match(choice[0].id,/^(seat|target):\d+$/)
  pick(g,choice[0].id)
}
test('新增印次 660–698 的投影、说明和技能分类保持对应，势贺齐不显示旧绮胄的授予技能',()=>{
  const roster=frontierPrints.filter(r=>r.id>=660&&r.id<=698)
  for(const {id,entry} of roster){
    const p=players(board(id))[1],hero=seatHero(p)
    assert.equal(hero?.name,entry[1])
    for(const row of entry.slice(4)){
      if(!Array.isArray(row))continue
      const [name,description]=row
      assert.equal(hero?.skills.find(s=>s.name===name)?.description,description)
      assert.ok(printedSkillClass(p.hero,name,p.heroId),id+' '+name)
    }
  }
  assert.deepEqual(relatedSkillTexts('绮胄',{heroName:'势贺齐'}),[])
  assert.deepEqual(relatedSkillTexts('绮胄',{heroName:'势小乔',heroId:'mobile:identity:670'}),[])
  assert.deepEqual(relatedSkillTexts('绮胄',{heroName:'贺齐'}).map(s=>s.name),['马术','英姿','短兵','奋威'])
  assert.equal(relatedSkillTexts('筑殿')[0].name,'罗材')
})
test('势小乔可以查看将获及将失技能的原印次说明，未展示或失效的技能无提示',()=>{
  const g=board(666,1,{2:441})
  g.round++;run(g,{k:'turnPreparation',seat:1})
  const id='learn:2:断粮',seats=players(g)
  assert.ok(menu(g).options.some(o=>o.id===id))
  const ref=offeredSkillText(id,undefined,seats[1],seats)
  assert.equal(ref?.sourceId,'mobile:identity:441')
  assert.equal(ref?.description,seatHero(seats[2])?.skills.find(s=>s.name==='断粮')?.description)
  assert.equal(offeredSkillText(id,undefined,seats[1],[]),undefined)
  assert.equal(offeredSkillText(id,undefined,seats[1],[{...seats[2],disabledSkills:['断粮']}]),undefined)
  pick(g,id);g.stack=[];g.decision=null;g.active=1;g.phase='出牌阶段';g.turn={slashes:0}
  run(g,{k:'play',seat:1});enter(g,'合韵');target(g,2)
  assert.ok(menu(g).options.some(o=>o.id==='drop:断粮'))
  assert.equal(offeredSkillText('drop:断粮',undefined,players(g)[1])?.description,ref?.description)
})
test('主动菜单与点选目标覆盖手牌、技能、装备标记、私看与远近座位',()=>{
  for(const [id,name] of [[661,'凶图'],[668,'奉迎'],[671,'奇制'],[674,'裨阙']] as const){
    const g=board(id)
    give(g,1,'杀');give(g,3,'桃');run(g,{k:'play',seat:1})
    enter(g,name);target(g,3)
  }
  const q=board(670),x=give(q,1,'杀'),a=give(q,1,'诸葛连弩')
  run(q,{k:'playPhase',seat:1});pick(q,card(a));target(q,1);pick(q,card(x))
  enter(q,'闪袭');pick(q,card(x));target(q,2)
  assert.equal(q.players[2].hp,3)
  const b=board(675),cost=give(b,1,'桃')
  run(b,{k:'play',seat:1});enter(b,'秉德')
  assert.ok(menu(b).options.some(o=>o.cardId===cost))
  const s=board(691),part=give(s,1,'桃')
  run(s,{k:'play',seat:1});enter(s,'筑殿');pick(s,card(part));target(s,3)
  assert.ok(players(s)[3].extraSkills?.includes('罗材'))
})
test('武翊和维清仅解除指定牌的距离限制，旁观不根据隐藏手牌花色高亮',()=>{
  const g=board(672)
  g.players[1].flags.farWuyi=['闪','酒']
  assert.ok(!seatDistances(players(g),1)[3].inRange)
  g.players[1].flags.farWuyi.push('杀')
  assert.ok(canSlash(g,1,3))
  assert.ok(seatDistances(players(g),1)[3].inRange)
  assert.ok(!seatDistances(players(g),1,'兵粮寸断')[3].inRange)
  const h=board(698),club=give(h,1,'杀','hand','梅花'),other=give(h,1,'杀','hand','黑桃')
  h.turn.farVerse=1
  for(const id of [club,other]){
    const ui=seatDistances(players(h),1,'杀',undefined,id)[3]
    assert.equal(ui.inRange,id===club)
    assert.equal(ui.inRange,targets(h,1,'杀',[id]).includes(3))
  }
  assert.ok(!seatDistances(players(h,null),1,'杀',undefined,club)[3].inRange)
  assert.ok(!seatDistances(players(h,2),1,'杀',undefined,club)[3].inRange)
  assert.ok(!seatDistances(players(h),1,'兵粮寸断',undefined,club)[3].inRange)
  delete h.turn.farVerse
  assert.ok(!seatDistances(players(h),1,'杀',undefined,club)[3].inRange)
})
test('御象、魅步、惴恐、避祸、讨灭与破围的距离变化能在活动结束及重连后正确显示',()=>{
  const h=board(579)
  h.players[1].flags.frontierArmor=1
  for(const [a,b] of [[1,3],[3,1]])assert.equal(seatDistances(players(h),a)[b].distance,distance(h,a,b))
  for(const key of ['westDanceTo','westFear']){
    const g=board(8);g.turn[key]=[3]
    assert.equal(seatDistances(players(g),1)[3].distance,1)
    assert.equal(seatDistances(players(g),3)[1].distance,2)
  }
  const g=board(391)
  Object.assign(g.players[3].flags,{eastYanpuShelterRound:g.round,eastYanpuShelterBonus:2})
  assert.equal(seatDistances(players(g),1)[3].distance,4)
  g.round++
  g.players[1].flags.eastGrudge=3
  for(const [a,b] of [[1,3],[3,1]]){
    const shown=seatDistances(players(reload(g)),a)[b]
    assert.equal(shown.inRange,inAttackRange(g,a,b))
    assert.ok(shown.inRange)
  }
  delete g.players[1].flags.eastGrudge
  g.turn.eastBesieged={1:3}
  assert.ok(seatDistances(players(g),1)[3].inRange)
  assert.ok(!seatDistances(players(g),3)[1].inRange)
  assert.ok(!seatDistances(players(g),1,'兵粮寸断')[3].inRange)
})
