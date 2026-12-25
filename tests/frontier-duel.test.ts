import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createGame, getDecision, view, type Game } from '../game/engine'
import { give, pick, play, run } from '../game/card-test-support'
import { heroesForRuleset, mobileDuelHeroes, team3v3Heroes } from '../game/catalog'
import { duelHeroes } from '../game/ranked-pool'
import { makeRoom } from '../server/room'
import { modelTable } from '../server/model-context'
import { chooseInverse } from '../server/inverse'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { card, options, reload } from './mobile-identity-fixture'
const choose=(g:Game,...steps:string[])=>{for(const step of steps)pick(g,step)}
function deploy(hero:string,position=0){
  const first=['孙权','甘宁','赵云','关羽']
  first.splice(position,0,hero)
  const second=['张飞','黄盖','马超','吕蒙','陆逊']
  const heroes=duelHeroes('mobile').map(h=>h.name).filter(n=>!first.includes(n)&&!second.includes(n))
  const g=createGame(['甲','乙'],100,'standard','random','duel1v1',0,{season:1,heroes},'mobile')
  const c=g.competition!
  assert.equal(c.pool.length,10)
  // The fixture fixes both lineups by private slot index. Clients see only the six open slots.
  for(let i=0;i<10;i++){
    const d=getDecision(g)!,own=d.seat?second:first
    const idx=c.pool.findIndex(h=>h.owner==null&&own.includes(h.hero))
    const option=d.options.find(o=>o.id==='pick-general:'+idx)!
    assert.equal(option.heroId,idx<6?c.pool[idx].heroId:undefined)
    pick(g,option.id)
  }
  for(let position=0;position<3;position++)for(const s of [0,1]){
    const d=getDecision(g,s)!,name=(s?second:first)[position]
    assert.ok(d.options.find(o=>o.label===name)?.heroId)
    act(g,s,d.id,'hero:'+name)
  }
  checkCardOwnership(g)
  return g
}
function clear(g:Game,active=1){
  g.stack=[];g.resolutionStack=[];g.decision=null;g.phase='出牌阶段';g.active=active;g.turn={slashes:0}
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
}
test('移动单挑擂台 · 独立将池、公开选将信息、暗将保密、旧版本及 V16 合法动作',()=>{
  const ids=mobileDuelHeroes.map(h=>h.heroId)
  assert.deepEqual(ids,['mobile:identity:299','mobile:identity:300','mobile:identity:301'])
  for(const pool of [heroesForRuleset('all','mobile'),team3v3Heroes('all','mobile'),duelHeroes('classic'),duelHeroes('mobile',1)])
    assert.ok(!pool.some(h=>ids.includes(h.heroId??'')))
  assert.deepEqual(duelHeroes('mobile').filter(h=>ids.includes(h.heroId??'')).map(h=>h.heroId),ids)
  for(const edition of ['classic','mobile'] as const)assert.equal(makeRoom('DUEL99','p',{mode:'duel1v1',edition,size:2},0).edition,edition)
  const g=createGame(['甲','乙'],1,'standard','random','duel1v1',0,undefined,'mobile'),s=g.decision!.seat
  const publicPool=view(g,null).competition!.pool
  assert.equal(publicPool.filter(slot=>slot.heroId).length,6)
  assert.deepEqual(modelTable(g,s,false).draft!.map(h=>h.heroId),publicPool.slice(0,6).map(p=>p.heroId))
  const before=chooseInverse(g)
  assert.equal(before.state.version,16);assert.ok(options(g).some(o=>o.id===before.id))
  const changed=reload(g),pool=changed.competition!.pool
  ;[pool[7],pool[8]]=[pool[8],pool[7]]
  assert.deepEqual(chooseInverse(changed),before)
  pick(g,'pick-general:7')
  assert.equal(view(g,s).competition?.pool[7].heroId,g.competition?.pool[7].heroId)
  assert.equal(view(g,1-s).competition?.pool[7].heroId,undefined)
  assert.equal(view(g,null).competition?.pool[7].hero,null)
})
test('单挑#299 谋诛 · 获得手牌后仅在对手手牌更少时由对手反击',()=>{
  let g=deploy('何进');clear(g,0)
  const id=give(g,1,'闪')
  run(g,{k:'playPhase',seat:0});choose(g,'skill:谋诛',card(id))
  assert.equal(g.decision?.seat,1);assert.deepEqual(options(g).map(o=>o.id),['slash','duel'])
  assert.ok(g.players[0].hand.includes(id))
  g=reload(g);pick(g,'duel');assert.equal(g.players[0].hp,3)
  assert.ok(!options(g).some(o=>o.id==='skill:谋诛'))
  clear(g,0)
  const another=give(g,1,'桃');give(g,1,'杀')
  run(g,{k:'playPhase',seat:0});choose(g,'skill:谋诛',card(another))
  assert.equal(g.decision?.seat,0);assert.equal(g.players[0].hp,3);checkCardOwnership(g)
})
test('单挑#299 延祸 · 死亡时按原有手牌与装备数量依次弃置，然后更换武将',()=>{
  const g=deploy('何进');clear(g)
  give(g,0,'杀');give(g,0,'的卢','equip')
  const gear=give(g,1,'八卦阵','equip'),hand=give(g,1,'闪')
  run(g,{k:'forestDeath',from:1,to:0,direct:true})
  assert.equal(g.decision?.seat,0);choose(g,'invoke',card(gear),'hand')
  assert.ok(g.discard.includes(hand)&&g.discard.includes(gear))
  assert.equal(g.players[0].hero,'孙权');assert.equal(g.players[0].heroId,'mobile:identity:8')
  assert.equal(g.players[0].hand.length,4);checkCardOwnership(g)
})
test('单挑#300 挫锐 · 三个出场顺序分别四、三、两张，首次跳判，之后照常判定',()=>{
  for(const pos of [0,1,2]){
    const g=deploy('牛金',pos)
    for(let n=0;n<pos;n++){clear(g);run(g,{k:'forestDeath',from:1,to:0,direct:true})}
    const p=g.players[0];assert.equal(p.hero,'牛金')
    const dealt=g.events?.filter(e=>e.type==='skill'&&e.from===0&&e.label==='挫锐'&&e.amount)
    assert.equal(dealt?.[0].amount,4-pos)
    if(pos>0)assert.equal(p.hand.length,4-pos)
    if(pos===0&&g.active===0){assert.ok(!p.flags.duelFirstJudge);continue}
    clear(g,0);const delay=give(g,0,'乐不思蜀','judge')
    run(g,{k:'judgmentPhase',seat:0});assert.deepEqual(p.judge,[delay])
    run(g,{k:'judgmentPhase',seat:0});assert.equal(p.judge.length,0);checkCardOwnership(g)
  }
})
test('单挑#300 裂围 · 击杀对手摸三张，对手自伤阵亡时不摸',()=>{
  const g=deploy('牛金');clear(g,0)
  run(g,{k:'forestDeath',from:0,to:1,direct:true})
  assert.equal(g.players[0].hand.length,3)
  run(g,{k:'forestDeath',from:1,to:1,direct:true})
  assert.equal(g.players[0].hand.length,3);checkCardOwnership(g)
})
test('单挑#301 骁袭 · 首发、替补都可登场出杀，不占用当前行动者出杀次数',()=>{
  for(const pos of [0,1]){
    const g=deploy('韩遂',pos)
    if(pos){clear(g);run(g,{k:'forestDeath',from:1,to:0,direct:true})}
    assert.equal(g.decision?.skillContext?.skill,'骁袭')
    assert.equal(g.players[0].hero,'韩遂')
    g.pile.push(...g.players[1].hand.splice(0))
    pick(g,'invoke')
    assert.equal(g.players[1].hp,3);assert.ok(!g.turn.slashes);checkCardOwnership(g)
  }
})
test('单挑#301 逆乱 · 只在体力落后或被指定为杀目标时能用黑色手牌或装备反击',()=>{
  const g=deploy('韩遂');clear(g)
  const weapon=give(g,0,'青釭剑','equip'),red=give(g,0,'桃','hand','红桃')
  run(g,{k:'endPhase',seat:1});assert.equal(g.decision,null)
  g.players[0].hp=3;run(g,{k:'endPhase',seat:1})
  assert.ok(!options(g).some(o=>o.id===card(red)));pick(g,card(weapon))
  assert.equal(g.players[1].hp,3);assert.ok(g.discard.includes(weapon))
  clear(g);const dodge=give(g,0,'闪'),black=give(g,0,'杀','hand','梅花')
  play(g,give(g,1,'杀'),1);choose(g,'seat:0',card(dodge))
  run(g,{k:'endPhase',seat:1});pick(g,card(black))
  assert.equal(g.players[1].hp,2);checkCardOwnership(g)
})

