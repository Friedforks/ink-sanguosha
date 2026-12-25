import test from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,play,run,conserved} from '../game/card-test-support'
import {discard,skill,skillChanges} from '../game/shared'
import {heroesForRuleset,validRuleset} from '../game/catalog'
import {makeRoom,project} from '../server/room'

test('移动版五将 · 独立编号与扩展包准入，不进入经典将池',()=>{
  for(const id of [235,571,615,643,645]){
    const h=heroesForRuleset('all','mobile').find(h=>h.officialId===id)!
    assert.equal(h.heroId,'mobile:identity:'+id)
    assert.ok(heroesForRuleset(h.pack,'mobile').includes(h))
    assert.ok(!heroesForRuleset('all','classic').some(c=>c.name===h.name))
  }
  for(const pack of ['mou','shi']){
    assert.ok(validRuleset(pack,'mobile'));assert.ok(!validRuleset(pack,'classic'))
  }
})
test('身份#643 屯田 · 首次零上限可满蓄，伤害牌不蓄，普通失牌不进入旧屯田判定',()=>{
  const g=board(643),p=g.players[1]
  assert.equal(p.flags.shiCap,1)
  discard(g,give(g,1,'杀'));run(g)
  assert.equal(p.flags.shiCharge??0,0)
  discard(g,give(g,1,'闪'));run(g)
  assert.equal(p.flags.shiCharge,1)
  run(g,{k:'startTurn',seat:2})
  assert.equal(p.flags.shiCap,2);assert.equal(p.hand.length,1)
  assert.equal(p.flags.fields,undefined);conserved(g)
})
test('身份#643 屯田/凿险 · 七点消耗达到三档，少选、取消、复原与阶段限次',()=>{
  const g=board(643),p=g.players[1]
  p.flags.shiCap=p.flags.shiCharge=7
  const ids=['无中生有','无懈可击','五谷丰登'].map(n=>give(g,0,n))
  ids.forEach(id=>discard(g,id));run(g,{k:'play',seat:1})
  pick(g,'skill:屯田');pick(g,'charge:3');pick(g,'pass')
  assert.equal(p.flags.shiCharge,7)
  pick(g,'skill:屯田');pick(g,'charge:7');pick(g,'target:2')
  const saved=reload(g)
  for(const game of [g,saved]){pick(game,'target:3');pick(game,'confirm');conserved(game)}
  assert.deepEqual(saved.players,g.players)
  assert.equal(p.flags.shiCharge,0);assert.deepEqual(p.hand,ids)
  for(const i of [2,3])assert.equal(g.cards[g.players[i].hand[0]].suit,'红桃')
  assert.ok(!options(g).some(o=>o.id==='skill:屯田'))
})
test('身份#643 急袭 · 仅本回合成为目标者可选，跨距离多目标顺手牵羊只付一次',()=>{
  const g=board(643),pay=give(g,1,'闪'),a=give(g,2,'桃'),b=give(g,3,'闪')
  give(g,4,'杀')
  play(g,give(g,1,'铁索连环'),1);pick(g,'seat:2');pick(g,'seat:3')
  run(g,{k:'nextTurn',seat:1})
  assert.ok(!options(g).some(o=>o.id==='target:4'))
  pick(g,'target:2');pick(g,'target:3');pick(g,'confirm');pick(g,card(pay))
  pick(g,'hand');pick(g,'hand')
  assert.ok(g.discard.includes(pay));assert.deepEqual(g.players[1].hand.slice(0,2),[a,b]);assert.equal(g.players[1].hand.length,3) // 满蓄力在下回合开始补一张
  conserved(g)
})
test('身份#645 星魂 · 私有换牌重排，受选者决定展示来源，连续使用两张杀',()=>{
  const g=board(645),p=g.players[1]
  const id=give(g,1,'桃'),ids=['杀','雷杀','闪','酒','桃'].map(n=>give(g,0,n))
  top(g,...ids);run(g,{k:'play',seat:1});pick(g,'skill:星魂')
  assert.ok(g.decision?.privateToActor)
  const room=makeRoom('STARRY','usr0',{size:5,ruleset:'all',edition:'mobile'},0)
  room.game=g;room.phase='playing'
  room.seats=g.players.map((p,i)=>({kind:'human',owner:'usr'+i,name:p.name}))
  assert.equal(project(room,'usr2','all').decision,null)
  assert.ok(project(room,'usr1','all').decision?.options.some(o=>o.id===card(ids[0])))
  assert.ok(!g.reveals?.some(r=>r.title==='星魂'))
  for(const i of [ids[1],id,ids[0],ids[3],ids[4]])pick(g,card(i))
  assert.deepEqual(p.hand,[ids[2]])
  pick(g,'target:2');assert.equal(g.decision?.seat,2);pick(g,'hand:0')
  assert.equal(g.players[2].hp,2)
  assert.equal(g.pile.at(-1),id);assert.ok(g.discard.includes(ids[0])&&g.discard.includes(ids[1]))
  assert.ok(!options(g).some(o=>o.id==='skill:星魂'));conserved(g)
})
test('身份#645 天涛 · 同区多目标，未弃杀者失去体力，其他区域不受影响',()=>{
  const g=board(645)
  give(g,1,'闪');give(g,1,'桃');give(g,2,'火杀');give(g,3,'闪')
  const armor=give(g,3,'藤甲','equip')
  run(g,{k:'endPhase',seat:1})
  pick(g,'zone:hand');pick(g,'target:2');pick(g,'target:3');pick(g,'confirm')
  pick(g,'hand');pick(g,'hand')
  assert.equal(g.players[1].hp,4);assert.equal(g.players[2].hp,4)
  assert.equal(g.players[3].hp,3);assert.deepEqual(g.players[3].equip,[armor])
  assert.ok(g.players.every(p=>!p.hand.length));conserved(g)
})
test('身份#645 天涛 · 只弃自己装备时体力不变',()=>{
  const g=board(645)
  const armor=give(g,1,'藤甲','equip')
  run(g,{k:'endPhase',seat:1})
  pick(g,'zone:equip');pick(g,'confirm')
  assert.equal(g.players[1].hp,4)
  assert.ok(g.discard.includes(armor))
  conserved(g)
})
test('身份#645 神霈/回天 · 濒死授技，雷电伤害，额外回合及新轮直接死亡',()=>{
  const g=board(645),p=g.players[1]
  assert.ok(!skill(g,1,'回天'));assert.ok(skillChanges(g,1).disabledSkills?.includes('回天'))
  p.hp=1;run(g,{k:'loseHp',to:1,n:1})
  pick(g,'target:2')
  assert.equal(p.hp,1);assert.equal(g.players[2].hp,3);assert.ok(skill(g,1,'回天'))
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.nature==='thunder'&&e.to===2))
  g.active=2;run(g,{k:'nextTurn',seat:2});pick(g,'invoke')
  assert.equal(g.active,1);assert.equal(g.turn.returnTo,3);assert.equal(p.hand.length,3)
  g.stack=[];g.decision=null;run(g,{k:'startTurn',seat:0})
  assert.ok(!p.alive);conserved(g)
})
