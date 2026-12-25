import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {distance,playable,attackRange} from '../game/cards'
import {fireHandLimit} from '../game/fire'
import {remove,skill} from '../game/shared'
import {addArmor} from '../game/expansions/frontier/armor'
import {relatedSkillTexts} from '../game/skill-references'

test('身份#436 势敌/骑射 · 阴拒红杀、阳锁黑杀，距离切换，装备转酒及手牌上限联动',()=>{
  const g=board(436),p=g.players[1],dodge=give(g,1,'闪')
  assert.equal(distance(g,0,1),2)
  g.turn.btSilenced={1:true}
  assert.equal(skill(g,1,'势敌'),true)
  assert.equal(skill(g,1,'义释'),false)
  assert.equal(distance(g,0,1),2)
  delete g.turn.btSilenced
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'火杀')],chosen:[1],nature:'fire'})
  assert.equal(p.hp,3)
  assert.ok(p.hand.includes(dodge))
  const gear=give(g,1,'青釭剑','equip'),slash=give(g,1,'杀','hand','黑桃'),other=give(g,3,'闪')
  run(g,{k:'startTurn',seat:1})
  assert.equal(fireHandLimit(g,1),p.hp+1)
  assert.equal(distance(g,1,3),1)
  pick(g,'qishe:'+gear)
  assert.equal(fireHandLimit(g,1),p.hp)
  pick(g,card(slash));pick(g,'seat:3')
  assert.equal(g.players[3].hp,2)
  assert.ok(g.players[3].hand.includes(other))
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:1})
  assert.equal(distance(g,0,1),2)
  conserved(g)
})

test('身份#436 义释/骑射 · 获得他人装备并精确减伤一点，濒死时可转酒自救',()=>{
  const g=board(436),gear=give(g,3,'青釭剑','equip')
  run(g,{k:'damage',from:1,to:3,n:2,name:'决斗'})
  pick(g,card(gear))
  assert.equal(g.players[3].hp,3)
  assert.ok(g.players[1].hand.includes(gear))
  run(g,{k:'loseHp',to:1,n:4})
  pick(g,'qishe:'+gear)
  assert.equal(g.players[1].hp,1)
  assert.ok(g.discard.includes(gear))
  conserved(g)
})

test('身份#438 异勇 · 获得来杀，跨距离以普通杀回击无武器者，伤害加一且不增加次数',()=>{
  const g=board(438),slash=give(g,3,'雷杀')
  give(g,1,'诸葛连弩','equip')
  g.active=3
  run(g,{k:'cardCommit',from:3,name:'杀',nature:'thunder',costs:[slash],chosen:[1]})
  assert.equal(g.players[1].hp,3)
  pick(g,'invoke')
  assert.equal(g.players[3].hp,2)
  assert.equal(g.events?.filter(e=>e.type==='damage').at(-1)?.nature,undefined)
  assert.equal(g.turn.slashes,1)
  assert.ok(g.discard.includes(slash))
  conserved(g)
})

test('身份#438 擅械 · 获得武器，响应必须高于两倍攻击范围，等于阈值不能响应',()=>{
  const g=board(438),p=g.players[1]
  run(g,{k:'play',seat:1})
  pick(g,'skill:擅械')
  assert.equal(p.hand.length,1)
  assert.ok(!options(g).some(o=>o.id==='skill:擅械'))
  g.stack=[];g.decision=null
  const low=g.pile.find(i=>g.cards[i].name==='闪'&&g.cards[i].rank===2)!
  const high=g.pile.find(i=>g.cards[i].name==='闪'&&g.cards[i].rank>2)!
  remove(g,low);remove(g,high);g.players[2].hand.push(low,high)
  assert.equal(attackRange(g,1),1)
  run(g,{k:'cardCommit',from:1,name:'杀',costs:[give(g,1,'杀')],chosen:[2]})
  assert.ok(!options(g).some(o=>o.id===card(low)))
  pick(g,card(high))
  assert.equal(g.players[2].hp,4)
  conserved(g)
})

test('身份#440 掠影/莺舞 · 交替积椎，非伤害锦囊结算后追杀不占次数，杀后过河拆桥仍能再积椎',()=>{
  let g=board(440)
  const slash=give(g,1,'杀'),trick=give(g,1,'无中生有')
  run(g,{k:'play',seat:1})
  pick(g,card(slash));pick(g,'seat:2')
  assert.equal(g.players[1].flags.eastRod,1)
  g=reload(g)
  pick(g,card(trick))
  assert.equal(g.players[1].flags.eastRod,0)
  assert.equal(g.players[1].hand.length,3)
  pick(g,'target:2')
  assert.equal(g.turn.slashes,1)
  assert.equal(g.players[2].hp,2)
  assert.equal(g.players[1].flags.eastRod,1)
  g.stack=[];g.decision=null
  give(g,2,'桃')
  run(g,{k:'cardCommit',name:'杀',from:1,costs:[give(g,1,'杀')],chosen:[2]})
  assert.equal(g.players[1].flags.eastRod,1)
  g.turn={slashes:0}
  run(g,{k:'cardCommit',name:'杀',from:1,costs:[give(g,1,'杀')],chosen:[4]})
  pick(g,'target:2');pick(g,'hand')
  assert.equal(g.players[2].hand.length,0)
  assert.equal(g.players[1].flags.eastRod,1)
  conserved(g)
})

test('身份#442 克己/渡江 · 觉醒前两种代价各一次，禁桃，觉醒后单次并用夺荆破甲、取手牌、追加杀',()=>{
  let g=board(442)
  const cost=give(g,1,'闪'),peach=give(g,1,'桃')
  run(g,{k:'play',seat:1})
  pick(g,'skill:克己');pick(g,'discard');pick(g,card(cost))
  pick(g,'skill:克己');pick(g,'hp')
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[1].flags.frontierArmor,3)
  assert.equal(fireHandLimit(g,1),6)
  assert.equal(playable(g,1,'桃',[peach]),false)
  assert.ok(!options(g).some(o=>o.id==='skill:克己'))
  g.stack=[];g.decision=null
  const slash=give(g,1,'杀'),extra=give(g,1,'杀'),gift=give(g,2,'闪')
  give(g,2,'藤甲','equip')
  run(g,{k:'startTurn',seat:1})
  assert.ok(g.players[1].flags.gainedSkills.includes('夺荆'))
  assert.match(relatedSkillTexts('渡江')[0].description,/护甲/)
  pick(g,'skill:克己');pick(g,'discard');pick(g,card(peach))
  assert.ok(!options(g).some(o=>o.id==='skill:克己'))
  pick(g,card(slash));pick(g,'seat:2')
  g=reload(g)
  pick(g,'invoke')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].flags.frontierArmor,3)
  assert.ok(g.players[1].hand.includes(gift))
  assert.ok(options(g).some(o=>o.id===card(extra)))
  conserved(g)
})

test('身份#443 节钺/狭援 · 可回赠，伤害完全消耗护甲才允许补回，取消不扣牌且每轮一次',()=>{
  const g=board(443),p=g.players[1],v=g.players[2]
  const gift=give(g,2,'桃'),other=give(g,1,'闪')
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:2');pick(g,card(gift))
  assert.equal(v.flags.frontierArmor,1)
  assert.ok(p.hand.includes(gift))
  addArmor(g,2,1)
  run(g,{k:'damage',from:3,to:2,n:1,name:'决斗'})
  assert.equal(options(g).length,0)
  assert.equal(v.hp,4)
  run(g,{k:'damage',from:3,to:2,n:1,name:'决斗'})
  pick(g,card(gift));pick(g,'pass')
  assert.equal(v.flags.frontierArmor,0)
  assert.equal(p.hand.length,2)
  addArmor(g,2,2)
  run(g,{k:'damage',from:3,to:2,n:3,name:'决斗'})
  pick(g,card(gift));pick(g,card(other))
  assert.equal(v.hp,3);assert.equal(v.flags.frontierArmor,2)
  assert.equal(p.hand.length,0)
  give(g,1,'杀');give(g,1,'桃')
  run(g,{k:'damage',from:3,to:2,n:2,name:'决斗'})
  assert.equal(v.flags.frontierArmor,0)
  assert.equal(options(g).length,0)
  conserved(g)
})

test('身份#446 耀武/扬威 · 红杀令来源回血，黑杀自己摸，发动后一阶段可远程多杀破甲',()=>{
  const g=board(446),p=g.players[1],enemy=g.players[2]
  enemy.hp=2
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'火杀')],chosen:[1],nature:'fire'})
  pick(g,'heal')
  assert.equal(enemy.hp,3)
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀','hand','黑桃')],chosen:[1]})
  assert.equal(p.hand.length,1)
  g.turn={slashes:0}
  give(g,3,'藤甲','equip')
  const a=give(g,1,'杀'),b=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  pick(g,'skill:扬威')
  assert.equal(p.hand.length,5)
  for(const id of [a,b]){pick(g,card(id));pick(g,'seat:3')}
  assert.equal(g.players[3].hp,2)
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:1})
  assert.ok(!options(g).some(o=>o.id==='skill:扬威'))
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:1})
  assert.equal(p.flags.eastMightWait,undefined)
  conserved(g)
})
