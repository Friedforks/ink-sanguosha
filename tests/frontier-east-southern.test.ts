import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,draft,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {targets} from '../game/cards'
import {fireHandLimit} from '../game/fire'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {pile} from '../game/expansions/frontier/west/core'

test('身份#415 固营 · 回合外出闪，当前行动者选择交牌或令其收回。装备收回后使用，准备阶段偿还',()=>{
  const g=board(415),dodge=give(g,1,'闪')
  g.active=2
  give(g,2,'桃')
  run(g,{k:'cardCommit',from:2,name:'杀',costs:[give(g,2,'杀')],chosen:[1]})
  pick(g,card(dodge))
  assert.equal(g.decision?.seat,2)
  pick(g,'return')
  assert.deepEqual(g.players[1].hand,[dodge])
  assert.equal(g.players[1].flags.eastCampCount,1)
  g.turn={}
  const weapon=give(g,1,'青釭剑','equip')
  run(g,{k:'discard',card:weapon})
  pick(g,'return')
  assert.deepEqual(g.players[1].equip,[weapon])
  assert.equal(g.players[1].flags.eastCampCount,2)
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].flags.eastCampCount,undefined)
  assert.equal(g.players[1].hand.length,2)
  assert.ok([dodge,weapon].every(id=>g.discard.includes(id)))
  conserved(g)
})

test('身份#415 睦阵 · 两条路线各限一次，换来的装备可以移给另一人并拿手牌',()=>{
  const g=board(415),a=give(g,1,'杀'),b=give(g,1,'闪'),gear=give(g,2,'藤甲','equip'),gift=give(g,4,'桃')
  run(g,{k:'play',seat:1})
  pick(g,'skill:睦阵:give');pick(g,'target:2');pick(g,card(a));pick(g,card(b));pick(g,card(gear))
  assert.deepEqual(g.players[2].hand,[a,b])
  assert.deepEqual(g.players[1].hand,[gear])
  pick(g,'skill:睦阵:equip');pick(g,card(gear));pick(g,'target:4')
  assert.deepEqual(g.players[1].hand,[gift])
  assert.deepEqual(g.players[4].equip,[gear])
  assert.ok(!options(g).some(o=>o.id.startsWith('skill:睦阵')))
  conserved(g)
})

test('身份#416 据土/邀虎/怀璧 · 按势力人数藏生和增加主公上限，交生后未出杀，指定刘璋时须交二牌',()=>{
  let g=board(416,0)
  g.players[2].faction='魏'
  g.players[3].faction='魏'
  const n=g.players.filter(p=>p.faction==='魏').length
  run(g,{k:'startTurn',seat:0})
  pick(g,'side:魏')
  assert.equal(g.players[0].hand.length,n+1)
  for(const id of g.players[0].hand.slice(0,n))pick(g,card(id))
  assert.equal(pile(g,0,'生').length,n)
  assert.equal(fireHandLimit(g,0),g.players[0].hp+n)
  g=reload(g)
  g.stack=[];g.decision=null;g.turn={slashes:0};g.active=2;g.phase='出牌阶段'
  const a=give(g,2,'闪'),b=give(g,2,'桃'),hit=give(g,2,'决斗')
  run(g,{k:'play',seat:2})
  assert.equal(g.players[2].hand.length,4)
  pick(g,'target:3')
  if(options(g).some(o=>o.id==='pass'))pick(g,'pass')
  pick(g,card(hit));pick(g,'seat:0')
  pick(g,card(a));pick(g,card(b))
  assert.ok([a,b].every(i=>g.players[0].hand.includes(i)))
  assert.equal(pile(g,0,'生').length,n-1)
  checkCardOwnership(g)
})

function wen(side:'魏'|'吴'){
  const g=draft({1:420})
  pick(g,'side:'+side)
  assert.equal(g.players[1].faction,side)
  g.stack=[];g.decision=null;g.active=1;g.phase='出牌阶段';g.turn={slashes:0}
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
  return g
}
test('身份#420 椎锋 · 魏势力决斗遭反击可防止该伤害，此阶段关闭技能',()=>{
  const g=wen('魏'),slash=give(g,2,'杀')
  run(g,{k:'play',seat:1})
  pick(g,'skill:椎锋');pick(g,'target:2')
  pick(g,'pass');pick(g,card(slash))
  assert.equal(g.players[1].hp,3)
  assert.equal(g.turn.eastChiselOff,true)
  assert.ok(!options(g).some(o=>o.id==='skill:椎锋'))
  conserved(g)
})

test('身份#420 冲坚/却敌 · 吴势力装备转杀，无视距离和防具，背水夺手牌增伤后按伤害取装备',()=>{
  const g=wen('吴'),cost=give(g,1,'藤甲'),basic=give(g,1,'桃')
  const dodge=give(g,3,'闪'),gear=give(g,3,'藤甲','equip'),weapon=give(g,3,'青釭剑','equip')
  run(g,{k:'play',seat:1})
  assert.ok(!options(g).some(o=>o.id==='skill:椎锋'))
  pick(g,'chargeSlash:'+cost);pick(g,'seat:3')
  pick(g,'both');pick(g,card(basic))
  pick(g,card(weapon));pick(g,card(gear))
  assert.equal(g.players[3].hp,2)
  assert.equal(g.players[1].maxHp,3)
  assert.ok([dodge,gear,weapon].every(id=>g.players[1].hand.includes(id)))
  conserved(g)
})

test('身份#420 仇决/却敌 · 击杀后加体力上限、摸二并再获一次发动机会',()=>{
  const g=wen('魏'),gift=give(g,2,'闪')
  g.players[2].hp=1;g.players[2].role='忠臣'
  run(g,{k:'cardCommit',from:1,name:'杀',chosen:[2],costs:[give(g,1,'杀')]})
  pick(g,'take')
  assert.equal(g.players[2].alive,false)
  assert.equal(g.players[1].maxHp,5)
  assert.equal(g.players[1].hand.length,3)
  assert.ok(g.players[1].hand.includes(gift))
  give(g,3,'闪')
  run(g,{k:'cardCommit',from:1,name:'杀',chosen:[3],costs:[give(g,1,'杀')]})
  pick(g,'take')
  assert.equal(g.turn.eastRepel[1],2)
  conserved(g)
})

test('身份#424 芳踪/象阵 · 范围内双方伤害牌受限，南蛮免疫，有人受伤后双方摸牌，结束时补足',()=>{
  const g=board(424)
  assert.ok(!targets(g,1,'决斗',[]).includes(2))
  assert.ok(!targets(g,2,'决斗',[]).includes(1))
  assert.ok(targets(g,1,'决斗',[]).includes(3))
  run(g,{k:'cardCommit',from:3,name:'南蛮入侵',chosen:[],costs:[give(g,3,'南蛮入侵')]})
  assert.equal(g.players[1].hp,4)
  assert.equal(g.players[1].hand.length,1)
  assert.equal(g.players[3].hand.length,1)
  run(g,{k:'endPhase',seat:1})
  assert.equal(g.players[1].hand.length,5)
  conserved(g)
})

test('身份#424 嬉战 · 四花色分别触发酒、无中、铁索或火杀，弃牌后芳踪临时失效',()=>{
  for(const suit of ['黑桃','红桃','梅花','方块']){
    const g=board(424),id=g.pile.find(i=>g.cards[i].suit===suit)!
    const cost=give(g,1,g.cards[id].name,'hand',suit)
    run(g,{k:'startTurn',seat:2})
    pick(g,card(cost))
    assert.ok(targets(g,2,'决斗',[]).includes(1))
    if(suit==='黑桃')assert.equal(g.turn.wine,1)
    if(suit==='红桃')assert.equal(g.players[1].hand.length,2)
    if(suit==='梅花')assert.equal(g.players[2].flags.chained,true)
    if(suit==='方块')assert.equal(g.players[2].hp,3)
    conserved(g)
  }
})

test('身份#448 抵诽/严教 · 弃掉同花色回复，同回合第二次不发动。同花色全部送出且下回合按张数补摸',()=>{
  const g=board(448),cost=give(g,1,'杀','hand','黑桃')
  const red=[give(g,1,'桃','hand','红桃'),give(g,1,'闪','hand','红桃')]
  run(g,{k:'damage',from:3,to:1,name:'杀',card:find(g,'杀','黑桃'),n:1})
  pick(g,card(cost))
  assert.equal(g.players[1].hp,3)
  run(g,{k:'damage',from:3,to:1,name:'杀',n:1})
  assert.equal(g.players[1].hp,2)
  run(g,{k:'play',seat:1})
  pick(g,'skill:严教');pick(g,'suit:红桃');pick(g,'target:3')
  assert.deepEqual(g.players[3].hand,red)
  assert.equal(g.players[3].hp,3)
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].hand.length,4)
  conserved(g)
})
