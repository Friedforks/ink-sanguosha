import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {skill,discard} from '../game/shared'
import {boardFixture} from './board-fixture'
import {sendTableEmote} from '../server/emotes'

test('身份#313 荐杰 · 首回合分印，凤印三次连环后关闭，转移合印后业炎耗尽双印',()=>{
  let g=board(313)
  run(g,{k:'startTurn',seat:1})
  pick(g,'target:2')
  assert.ok(!options(g).some(o=>o.id==='target:2'))
  pick(g,'target:3')
  assert.ok(skill(g,2,'火计')&&skill(g,3,'连环'))
  assert.ok(!options(g).some(o=>o.id==='skill:荐杰'))
  g.stack=[];g.decision=null;g.active=3;g.turn={slashes:0}
  const clubs=Array.from({length:4},()=>give(g,3,'杀','hand','梅花'))
  run(g,{k:'play',seat:3})
  for(const i of clubs.slice(0,3))pick(g,'recast:'+i)
  assert.ok(!options(g).some(o=>['recast:'+clubs[3],'lianhuan:'+clubs[3]].includes(o.id)))
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:1})
  pick(g,'skill:荐杰');pick(g,'book:龙印');pick(g,'target:3')
  g=reload(g)
  assert.ok(!skill(g,2,'火计')&&skill(g,3,'业炎'))
  g.stack=[];g.decision=null;g.active=3;g.turn={slashes:0}
  run(g,{k:'play',seat:3})
  pick(g,'skill:业炎');pick(g,'small');pick(g,'target:4');pick(g,'done')
  assert.equal(g.players[4].hp,3)
  assert.ok(!skill(g,3,'业炎')&&!skill(g,3,'火计')&&!skill(g,3,'连环'))
  conserved(g)
})
test('身份#313 称好/隐士 · 空身防属性与锦囊，起点只看一次三张，私下选牌分配给任意角色',()=>{
  const g=board(313)
  run(g,{k:'damage',from:2,to:1,n:1,nature:'fire'},{k:'damage',from:2,to:1,n:1,name:'决斗'})
  assert.equal(g.players[1].hp,3)
  g.players[2].flags.chained=true;g.players[3].flags.chained=true
  const ids=g.pile.slice(-3)
  run(g,{k:'damage',from:4,to:2,n:1,nature:'thunder'})
  pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  for(const i of ids){pick(g,card(i));pick(g,'target:4')}
  assert.deepEqual(g.players[4].hand,ids)
  assert.equal(g.players[3].hp,3)
  assert.equal(g.decision,null)
  conserved(g)
})
test('身份#387 败移/景略/擅立 · 身份手牌不交换，死士闪无效，另一次弃牌取回，三选一的主公技和专属表情只能给受授者',()=>{
  let g=board(387)
  const dodge=give(g,2,'闪'),gift=give(g,3,'桃')
  g.players[1].hp=3
  run(g,{k:'play',seat:1})
  pick(g,'skill:败移');pick(g,'target:2');pick(g,'target:4')
  assert.deepEqual(g.tableOrder,[0,1,4,3,2])
  assert.ok(g.players[2].hand.includes(dodge))
  pick(g,'skill:景略');pick(g,'target:2')
  assert.equal(g.decision?.privateToActor,true)
  g=reload(g);pick(g,card(dodge))
  g.stack=[];g.decision=null
  run(g,{k:'cardCommit',from:4,costs:[give(g,4,'杀')],chosen:[2],name:'杀'})
  pick(g,card(dodge))
  assert.equal(g.players[2].hp,3)
  assert.ok(g.discard.includes(dodge))
  g.turn={slashes:0}
  run(g,{k:'play',seat:1})
  pick(g,'skill:景略');pick(g,'target:3');pick(g,card(gift))
  g.stack=[];g.decision=null
  discard(g,gift);run(g)
  assert.deepEqual(g.players[1].hand,[gift])
  run(g,{k:'startTurn',seat:1})
  pick(g,'target:2')
  assert.equal(options(g).length,3)
  const chosen=options(g)[0].id
  pick(g,chosen)
  assert.equal(g.players[1].maxHp,3)
  assert.ok(skill(g,2,chosen.split(':')[1],true))
  const room=boardFixture().read()
  room.game=g
  const emote={kind:'seal',to:1,clientId:'crown-test',sentAt:6000}
  assert.throws(()=>sendTableEmote(room,'seat0',emote,6000),/擅立/)
  assert.equal(sendTableEmote(room,'seat2',emote,6000),true)
  assert.equal(room.emoteFeed?.recent.at(-1)?.kind,'seal')
  conserved(g)
})
test('身份#387 景略 · 标记的装备支付并入弃牌堆，未装备、未收回，不影响下次用牌',()=>{
  const g=board(387),gear=give(g,2,'青釭剑')
  run(g,{k:'play',seat:1})
  pick(g,'skill:景略');pick(g,'target:2');pick(g,card(gear))
  g.stack=[];g.decision=null;g.active=2;g.turn={slashes:0}
  const other=give(g,2,'藤甲')
  run(g,{k:'play',seat:2})
  pick(g,card(gear));pick(g,card(other))
  assert.deepEqual(g.players[2].equip,[other])
  assert.ok(g.discard.includes(gear))
  assert.deepEqual(g.players[1].hand,[])
  conserved(g)
})
test('身份#388 弘仪/劝封 · 受指定者判黑减伤判红补牌，阵亡后只承继非主公技',()=>{
  const g=board(388)
  run(g,{k:'play',seat:1})
  pick(g,'skill:弘仪');pick(g,'target:2')
  g.stack=[];g.decision=null
  top(g,find(g,'杀','黑桃'),find(g,'桃','红桃'))
  run(g,{k:'damage',from:2,to:3,n:1},{k:'damage',from:2,to:3,n:1})
  assert.equal(g.players[3].hp,3)
  assert.equal(g.players[3].hand.length,1)
  run(g,{k:'loseHp',to:4,n:4})
  pick(g,'invoke')
  assert.equal(g.players[1].maxHp,4)
  assert.equal(g.players[1].hp,4)
  assert.ok(skill(g,1,'仁德')&&!skill(g,1,'弘仪')&&!skill(g,1,'激将'))
  assert.ok(!g.players[1].flags.gainedSkills.includes('激将'))
  conserved(g)
})
test('身份#388 劝封 · 濒死改用另一条限定分支，增加两点上限并恢复四点',()=>{
  const g=board(388)
  run(g,{k:'loseHp',to:1,n:4})
  pick(g,'invoke')
  assert.equal(g.players[1].maxHp,5)
  assert.equal(g.players[1].hp,3)
  assert.ok(skill(g,1,'弘仪'))
  run(g,{k:'loseHp',to:1,n:3})
  assert.equal(g.players[1].alive,false)
  conserved(g)
})
