import assert from 'node:assert/strict'
import test from 'node:test'
import { table, give, run, pick, play } from './card-test-support'
import { cardOptions } from './cards'
import { view } from './engine'
import { effectiveSuit, remove } from './shared'
import { windOptions, wounds } from './expansions/wind'
import type { Game, Task } from './types'

function setup(hero:string,seat=0){
  const g=table();g.ruleset='wind';g.players[seat].hero=hero
  return g
}
function top(g:Game,name:string,suit?:string){
  const id=g.pile.find(i=>g.cards[i].name===name&&(!suit||g.cards[i].suit===suit))!
  assert.ok(Number.isInteger(id));remove(g,id);g.pile.push(id);return id
}
function active(g:Game,s:string){run(g,...windOptions(g,0).find(o=>o.id==='skill:'+s)!.next)}
function passAll(g:Game,expected='pass'){while(g.decision){assert.equal(g.decision.options.some(o=>o.id===expected),true,g.decision.prompt);pick(g,expected)}}
const response=(name:string,seat:number):Task=>({k:'response',name,seat,success:[{k:'message',text:'响应成功'}],failure:[{k:'message',text:'响应失败'}]})

test('夏侯渊 神速两次分别付阶段与装备，判定留原地且可杀远座',()=>{
  const g=setup('夏侯渊');give(g,0,'乐不思蜀','judge');const armor=give(g,0,'八卦阵')
  run(g,{k:'judgmentPhase',seat:0},{k:'drawPhase',seat:0},{k:'playPhase',seat:0})
  pick(g,'target:2');pick(g,'card:'+armor);pick(g,'target:3')
  assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,3);assert.equal(g.players[0].hand.length,0)
  assert.equal(g.players[0].judge.length,1);assert.ok(g.discard.includes(armor));assert.equal(g.turn.slashes,0)
})
test('曹仁 据守摸三翻面，下一次回合跳过并翻回正面',()=>{
  const g=setup('曹仁');run(g,{k:'endPhase',seat:0});pick(g,'invoke');assert.equal(g.players[0].hand.length,3)
  assert.equal(g.players[0].flags.flipped,true);run(g,{k:'startTurn',seat:0});assert.equal(g.players[0].flags.flipped,false);assert.equal(g.active,1)
})
test('黄忠 烈弓短手牌命中，超过距离且低于体力的目标可闪',()=>{
  const g=setup('黄忠');give(g,1,'闪');play(g,give(g,0,'杀'));pick(g,'seat:1');pick(g,'invoke')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[1].hand.length,1)
  g.turn.slashes=0;give(g,1,'桃');play(g,give(g,0,'杀'));pick(g,'seat:1');assert.equal(g.decision?.seat,1)
})
test('魏延 狂骨按距离计每一点实际伤害，远座不回复',()=>{
  const g=setup('魏延');g.players[0].hp=1
  run(g,{k:'damage',from:0,to:2,n:1});assert.equal(g.players[0].hp,1)
  run(g,{k:'damage',from:0,to:1,n:2});assert.equal(g.players[0].hp,3)
})
test('小乔 天香用红颜黑桃转移整次伤害，原受伤者不扣血，裸衣只加一次',()=>{
  const g=setup('小乔',1);const id=give(g,1,'杀','hand','黑桃');g.turn.luoyi=true;g.players[2].hp=4
  assert.equal(effectiveSuit(g,1,id),'红桃')
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'});pick(g,'card:'+id);pick(g,'target:2')
  assert.equal(g.players[1].hp,4);assert.equal(g.players[2].hp,2);assert.equal(g.players[2].hand.length,2)
  assert.equal(g.events?.filter(e=>e.type==='damage').at(-1)?.from,0)
})
test('小乔 红颜按判定角色计算，黑桃判闪电通过',()=>{
  const g=setup('小乔',1), lightning=give(g,1,'闪电','judge')
  top(g,'杀','黑桃');run(g,{k:'delayed',card:lightning,seat:1});assert.equal(g.players[1].hp,4)
  assert.ok(g.players[2].judge.includes(lightning))
})
test('周泰 不屈创点数互异免濒死，重复时以桃自行选除创',()=>{
  const g=setup('周泰',1);g.players[1].hp=1
  const a=top(g,'决斗','黑桃');run(g,{k:'loseHp',to:1,n:1});pick(g,'invoke')
  assert.ok(g.players[1].alive);assert.deepEqual(wounds(g,1),[a]);assert.ok(view(g,null).players[1].wounds)
  const peach=give(g,0,'桃');top(g,'决斗','方块')
  run(g,{k:'loseHp',to:1,n:1});pick(g,'invoke');pick(g,'card:'+peach);pick(g,'card:'+a)
  assert.equal(g.players[1].hp,0);assert.equal(wounds(g,1).length,1);assert.ok(g.players[1].alive)
})
test('张角 雷击可自选目标，鬼道取旧判定并可用黑色装备替换',()=>{
  const g=setup('张角');const dodge=give(g,0,'闪'), dark=give(g,0,'青釭剑','equip'),raw=top(g,'桃')
  run(g,response('闪',0));pick(g,'card:'+dodge);pick(g,'target:1');pick(g,'card:'+dark)
  assert.equal(g.players[1].hp,2);assert.ok(g.players[0].hand.includes(raw));assert.ok(g.discard.includes(dark))
})
test('张角 黄天须主公且限一次赠闪或闪电',()=>{
  const g=setup('张角',1);g.players[0].faction='群';const id=give(g,0,'闪电')
  assert.equal(windOptions(g,0).length,0)
  g.players[1].role='主公';active(g,'黄天');pick(g,'card:'+id)
  assert.ok(g.players[1].hand.includes(id));give(g,0,'闪');assert.equal(windOptions(g,0).length,0)
})
test('于吉 蛊惑在选择目标后逐席质疑，假牌无效且质疑者摸牌',()=>{
  const g=setup('于吉');const fake=give(g,0,'闪')
  active(g,'蛊惑');pick(g,'card:'+fake);pick(g,'declare:杀');pick(g,'seat:1')
  assert.ok(!JSON.stringify(g.decision?.prompt).includes('闪'));assert.equal(view(g,null).lastCard,null)
  pick(g,'challenge');passAll(g)
  assert.equal(g.players[1].hand.length,1);assert.equal(g.players[1].hp,4);assert.ok(g.discard.includes(fake));assert.equal(g.turn.slashes,0)
})
test('于吉 蛊惑真红桃被质疑照常响应，无人质疑的假牌也可响应；非红桃真牌作废',()=>{
  for(const [suit,real,challenge,success] of [['红桃',true,true,true],['方块',true,true,false],['黑桃',false,false,true]] as const){
    const g=setup('于吉');const id=give(g,0,real?'闪':'杀','hand',suit)
    run(g,response('闪',0));pick(g,'guhuo');pick(g,'card:'+id);pick(g,challenge?'challenge':'pass');passAll(g)
    assert.equal(g.log.includes('响应成功'),success);assert.equal(g.players[1].hp,challenge?3:4)
  }
})
test('神关羽 武神红桃手牌只能作杀，无距离限制；武魂同标可择人，非桃判直接死亡',()=>{
  const g=setup('神关羽',1);g.players[1].hp=3
  const heart=give(g,1,'桃','hand','红桃');const choice=cardOptions(g,1).find(o=>o.id==='card:'+heart)!
  assert.equal(choice.next[0].name,'杀');run(g,...choice.next);pick(g,'seat:3');assert.equal(g.players[3].hp,3)
  run(g,{k:'damage',from:2,to:1,n:1},{k:'damage',from:3,to:1,n:1});assert.equal(g.players[2].flags.nightmare,1)
  top(g,'杀');run(g,{k:'loseHp',to:1,n:1});pick(g,'target:3');assert.ok(!g.players[3].alive);assert.ok(g.players[2].alive)
})
test('神吕蒙 涉猎按花色选牌；攻心私看全部手牌，可把红桃置顶',()=>{
  const g=setup('神吕蒙');run(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  function finishHunt(){while(g.decision)pick(g,g.decision.options[0].id)}finishHunt()
  assert.equal(g.players[0].hand.length,new Set(g.players[0].hand.map(id=>g.cards[id].suit)).size)
  const h=give(g,1,'桃','hand','红桃');give(g,1,'杀','hand','黑桃')
  active(g,'攻心');pick(g,'target:1');assert.equal(g.decision?.seat,0)
  assert.equal(g.decision?.skillContext?.revealed?.length,2);assert.equal(view(g,2).players[1].hand,undefined)
  pick(g,'card:'+h);pick(g,'top');assert.equal(g.pile.at(-1),h);assert.ok(!windOptions(g,0).some(o=>o.id==='skill:攻心'))
})
