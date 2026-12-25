import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,find,conserved} from '../game/card-test-support'
import {playable,targets} from '../game/cards'
import {pile} from '../game/expansions/frontier/west/core'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import type {Game} from '../game/types'

function dust(g:Game,name:string){
  pick(g,'skill:评才');pick(g,'relic:'+name)
  for(const region of ['上','中','下'])pick(g,'wipe:'+region)
}
test('身份#312 评才/隐世 · 仅有三个阶段，延时锦囊不能指定，擦净卧龙后伤一人，放弃依然计次',()=>{
  let g=board(312)
  assert.ok(!targets(g,2,'乐不思蜀',[]).includes(1))
  assert.equal(playable(g,1,'闪电',[]),false)
  run(g,{k:'startTurn',seat:1})
  assert.ok(!g.stack.some(t=>['judgmentPhase','endPhase'].includes(t.k)))
  assert.equal(g.players[1].hand.length,2)
  dust(g,'卧龙');pick(g,'target:2')
  assert.equal(g.players[2].hp,3)
  assert.ok(!options(g).some(o=>o.id==='skill:评才'))
  g=board(312)
  run(g,{k:'play',seat:1});pick(g,'skill:评才');pick(g,'relic:卧龙');pick(g,'pass')
  assert.ok(!options(g).some(o=>o.id==='skill:评才'))
  assert.equal(g.players[2].hp,4)
  conserved(g)
})
test('身份#312 评才 · 水镜有司马徽时可移动武器，凤雏能多目标横置，玄剑摸牌并回血',()=>{
  let g=board(312,1,{3:313})
  const sword=give(g,2,'青釭剑','equip')
  run(g,{k:'play',seat:1})
  dust(g,'水镜');pick(g,card(sword));pick(g,'target:4')
  assert.deepEqual(g.players[4].equip,[sword])
  g=board(312)
  run(g,{k:'play',seat:1})
  dust(g,'凤雏')
  for(const i of [1,2,3])pick(g,'target:'+i)
  assert.equal(g.players.filter(p=>p.flags.chained).length,3)
  g=board(312)
  g.players[4].hp=2
  run(g,{k:'play',seat:1});dust(g,'玄剑');pick(g,'target:4')
  assert.equal(g.players[4].hp,3)
  assert.equal(g.players[4].hand.length,1)
  conserved(g)
})
test('身份#374 整经 · 同名停止、不同名一张存经一张自取，保存恢复后经主跳过判定和摸牌',()=>{
  let g=board(374)
  const a=find(g,'杀','黑桃'),b=find(g,'闪'),duplicate=find(g,'杀','梅花')
  top(g,a,b,duplicate)
  run(g,{k:'play',seat:1});pick(g,'skill:整经');pick(g,'read')
  assert.equal(g.decision?.privateToActor,true)
  g=reload(g)
  pick(g,'read');pick(g,card(a));pick(g,'done');pick(g,'target:2')
  assert.equal(g.pile.at(-1),duplicate)
  assert.deepEqual(g.players[1].hand,[b])
  assert.deepEqual(pile(g,2,'经'),[a])
  checkCardOwnership(g)
  g.decision=null;g.stack=[]
  const delay=give(g,2,'乐不思蜀','judge')
  run(g,{k:'startTurn',seat:2})
  assert.deepEqual(g.players[2].hand,[a])
  assert.deepEqual(g.players[2].judge,[delay])
  assert.deepEqual(pile(g,2,'经'),[])
  conserved(g)
})
test('身份#441 断粮 · 双方暗选，同项拦截，异项隔座兵粮或决斗，已有兵粮可改取一张牌',()=>{
  for(const [plan,guess] of [['grain','grain'],['grain','drums'],['drums','grain']]){
    let g=board(441)
    const a=g.pile.at(-1)
    run(g,{k:'play',seat:1});pick(g,'skill:断粮');pick(g,'target:3');pick(g,plan)
    assert.equal(g.decision?.seat,3)
    assert.equal(g.decision?.privateToActor,true)
    g=reload(g);pick(g,guess)
    assert.equal(g.players[3].hp,plan==='drums'?3:4)
    assert.deepEqual(g.players[3].judge,plan==='grain'&&guess!==plan?[a]:[])
    assert.ok(!options(g).some(o=>o.id==='skill:断粮'))
    conserved(g)
  }
  const g=board(441),a=give(g,3,'兵粮寸断','judge')
  run(g,{k:'play',seat:1})
  for(const id of ['skill:断粮','target:3','grain','drums',card(a)])pick(g,id)
  assert.deepEqual(g.players[1].hand,[a])
  conserved(g)
})
test('身份#441 势迫 · 两人断粮，一人交手牌一人受伤，所交牌可以转赠',()=>{
  const g=board(441),a=give(g,2,'桃')
  give(g,2,'兵粮寸断','judge');give(g,4,'兵粮寸断','judge')
  run(g,{k:'endPhase',seat:1})
  pick(g,'all');pick(g,card(a));pick(g,card(a));pick(g,'target:3')
  assert.deepEqual(g.players[3].hand,[a])
  assert.equal(g.players[4].hp,3)
  conserved(g)
})
test('身份#452 暝眩/陷仇 · 随机赠牌后无杀须还牌补摸，第三人自愿弃一张追杀，命中后恢复',()=>{
  const g=board(452),a=give(g,1,'桃')
  run(g,{k:'playPhase',seat:1});pick(g,card(a));pick(g,card(a))
  assert.equal(g.players[1].hand.length,2)
  assert.ok(g.players[1].hand.includes(a))
  g.decision=null;g.stack=[]
  const cost=give(g,3,'桃')
  run(g,{k:'damage',from:2,to:1,n:1})
  pick(g,'target:3');pick(g,card(cost))
  assert.ok(g.discard.includes(cost))
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[1].hp,3)
  conserved(g)
})
