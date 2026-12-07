import assert from 'node:assert/strict'
import test from 'node:test'
import {give,pick,run,table} from './card-test-support'
import {distance} from './cards'
import {getDecision,view} from './engine'
import {heroes} from './catalog'
import {humanDecision} from './skill-ui'
import {makeRoom,project} from '../server/room'
import type {Game} from './types'

function arena(hero:string) {
  const g=table();g.ruleset='expansion';const h=heroes.find(v=>v.name===hero)!
  assert.ok(h);Object.assign(g.players[0],{hero,gender:h.gender,faction:'魏',hp:h.hp,maxHp:h.hp});return g
}
const c=(id:number)=>'card:'+id
const choices=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
const choose=(g:Game,...ids:string[])=>{for(const id of ids)pick(g,id)}
const hurt=(from:number,to:number,n=1,nature?:string)=>({k:'damage',from,to,n,name:'技能伤害',nature})
test('火神 · 七星开局十一张中选择手牌，服务器限制星牌私有视角、等量交换，不重复/泄漏牌面',()=>{
  const g=arena('神诸葛亮');run(g,{k:'deal'});const p=g.players[0],offered=[...p.hand],seven=[...p.flags.stars]
  assert.equal(offered.length,4);assert.equal(seven.length,7);assert.equal(view(g,null).players[0].starCount,7)
  const r=makeRoom('GODSAA','u0',{size:5,ruleset:'expansion'},0);r.game=g;r.phase='playing';r.seats=g.players.map((p,i)=>({kind:'human',owner:'u'+i,name:p.name}))
  choose(g,c(offered[0]));assert.equal(project(r,'u1',null).decision,null)
  const d=project(r,'u0',null).decision!
  assert.equal(d.skillUI?.cards.filter(k=>k.zone==='星').length,7)
  r.seats.forEach(s=>s.kind='model');assert.equal(project(r,'watch','all').decision,null);assert.equal(project(r,'watch',0).decision,null)
  choose(g,c(seven[2]),'done');assert.ok(p.hand.includes(seven[2]));assert.ok(p.flags.stars.includes(offered[0]))
  run(g,{k:'drawPhase',seat:0});assert.equal(p.hand.length,6);assert.equal(humanDecision(g,getDecision(g)!).skillUI?.name,'七星');choose(g,'pass')
  g.turn.skipDraw=true;run(g,{k:'drawPhase',seat:0});assert.equal(g.decision,null)
})
test('火神 · 狂风与大雾消耗不同的星，火加伤、非雷防止、失体力穿透，下一回合解除',()=>{
  const g=arena('神诸葛亮');run(g,{k:'deal'});choose(g,'pass');const p=g.players[0],stars=[...p.flags.stars]
  run(g,{k:'endPhase',seat:0});choose(g,c(stars[0]),'target:1',c(stars[1]),'target:2','more',c(stars[2]),'target:3','done')
  assert.equal(p.flags.stars.length,4);assert.deepEqual(g.players[2].flags.fogFrom,[0]);assert.deepEqual(g.players[1].flags.galeFrom,[0])
  run(g,hurt(0,1,1,'fire'),hurt(0,2,1,'fire'),hurt(0,3,1,'thunder'),{k:'loseHp',to:2,n:1})
  assert.equal(g.players[1].hp,2);assert.equal(g.players[2].hp,3);assert.equal(g.players[3].hp,3)
  run(g,{k:'startTurn',seat:0});assert.deepEqual(g.players[1].flags.galeFrom,[]);assert.deepEqual(g.players[2].flags.fogFrom,[])
})
test('火神 · 琴音在实际弃两张后可令所有人失体力并重新检查上限；业炎小/大伤害与限定',()=>{
  const g=arena('神周瑜');for(let n=0;n<3;n++)give(g,0,'杀');for(let n=0;n<3;n++)give(g,0,'闪')
  run(g,{k:'discardPhase',seat:0});choose(g,c(g.players[0].hand[0]),c(g.players[0].hand[1]),'lose')
  assert.equal(g.players[0].hp,3);assert.equal(g.players[1].hp,3);choose(g,c(g.players[0].hand[0]));assert.equal(g.decision,null)
  for(const big of [false,true]){
    const f=arena('神周瑜');const ids=['黑桃','红桃','梅花','方块'].map(s=>give(f,0,'杀','hand',s))
    run(f,{k:'play',seat:0});choose(f,'skill:业炎',big?'big':'small')
    if(big)choose(f,...ids.map(c),'target:1','target:1','target:2')
    else choose(f,'target:1','target:2','done')
    assert.equal(f.players[0].hp,big?1:4);assert.equal(f.players[1].hp,big?2:3);assert.equal(f.players[2].hp,3)
    assert.equal(f.players[0].hand.length,big?0:4);assert.ok(!choices(f).includes('skill:业炎'))
  }
})
test('林神 · 飞影只增加距离计入射程，归心逐点抽取他人区域并翻面',()=>{
  const g=arena('神曹操'),hidden=give(g,1,'桃'),j=give(g,2,'闪电','judge'),e=give(g,3,'的卢','equip')
  assert.equal(distance(g,1,0),2);assert.equal(distance(g,0,1),1)
  run(g,hurt(1,0,2));choose(g,'invoke','hand','visible:'+j,'visible:'+e)
  assert.deepEqual(g.players[0].hand,[hidden,j,e]);assert.ok(g.players[0].flags.flipped)
  assert.equal(g.decision,null);assert.equal(g.events?.filter(e=>e.label==='归心').length,1)
})
test('林神 · 狂暴按承受或造成的点数累计；无谋在锦囊结算前支付，能选失去体力',()=>{
  const g=arena('神吕布');run(g,{k:'deal'});assert.equal(g.players[0].flags.rage,2)
  run(g,hurt(0,0,1));assert.equal(g.players[0].flags.rage,4);assert.equal(g.players[0].hp,4)
  const trick=give(g,0,'无中生有');run(g,{k:'play',seat:0});choose(g,c(trick))
  assert.equal(g.decision?.skillContext?.skill,'无谋');const before=g.players[0].hand.length
  choose(g,'rage');assert.equal(g.players[0].flags.rage,3);assert.equal(g.players[0].hand.length,before+2)
})
test('林神 · 无前令指定人物防具失效并获得无双；神愤耗六怒，伤害后弃装备手牌再翻面',()=>{
  const g=arena('神吕布');g.players[0].flags.rage=2
  give(g,1,'仁王盾','equip');const s=give(g,0,'杀','hand','黑桃'),d=give(g,1,'闪')
  run(g,{k:'play',seat:0});choose(g,'skill:无前','target:1',c(s),'seat:1')
  assert.match(getDecision(g)!.prompt,/2张闪/);choose(g,c(d));assert.equal(g.players[1].hp,3);assert.equal(g.players[0].flags.rage,1)
  const h=arena('神吕布');h.players[0].flags.rage=6;const e=give(h,1,'绝影','equip')
  for(let i=0;i<5;i++)give(h,1,'杀');run(h,{k:'play',seat:0});choose(h,'skill:神愤')
  assert.equal(h.players[1].hp,3);assert.ok(h.discard.includes(e));assert.equal(h.players[1].hand.length,5)
  choose(h,...h.players[1].hand.slice(0,4).map(c));assert.equal(h.players[1].hand.length,1)
  assert.ok(h.players[0].flags.flipped);assert.equal(h.players[0].flags.rage,4);assert.ok(!choices(h).includes('skill:神愤'))
})
