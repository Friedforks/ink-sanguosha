import test from 'node:test'
import assert from 'node:assert/strict'
import { give, pick, play, run, table } from '../card-test-support'
import { cardOptions, canSlash, distance } from '../cards'
import { settle, view } from '../engine'
import { act,createGame,getDecision } from '../engine'
import { heroes } from '../catalog'
import { draw, remove, skill } from '../shared'
import { mountainOptions, mountainPrepare } from './mountain'
import { shadowOptions } from './shadow'
import type { Game } from '../types'

function arena(hero:string,seat=0) {
  const g=table();g.ruleset='expansion';g.players[seat].hero=hero;return g
}
function choose(g:Game,...ids:string[]){for(const id of ids)pick(g,id)}
function start(g:Game,name:string,s=0){
  const op=[...mountainOptions(g,s),...shadowOptions(g,s)].find(o=>o.id==='skill:'+name)
  assert.ok(op,name);run(g,...op.next)
}
function fix(g:Game,suit:string){
  const i=g.pile.findIndex(id=>g.cards[id].suit===suit);g.pile.push(g.pile.splice(i,1)[0])
}
const c=(n:number)=>'card:'+n
test('张郃巧变选择两家手牌；场上装备移往空栏',()=>{
  const g=arena('张郃'), paid=give(g,0,'闪'),a=give(g,1,'杀'),b=give(g,2,'桃')
  run(g,{k:'drawPhase',seat:0});choose(g,'qiaobian:'+paid,'target:1','target:2');assert.deepEqual(g.players[0].hand,[a,b])
  const mount=give(g,1,'赤兔','equip');run(g,{k:'playPhase',seat:0});choose(g,'qiaobian:'+b,'move:'+mount,'target:3')
  assert.deepEqual(g.players[3].equip,[mount])
})
test('邓艾回合外失牌实际判定、屯田减距、凿险觉醒、用田急袭',()=>{
  const g=arena('邓艾',1)
  for(let i=0;i<3;i++){
    const id=give(g,1,'闪');fix(g,'梅花');run(g,{k:'discard',card:id});choose(g,'invoke')
  }
  assert.equal(g.players[1].flags.fields.length,3);assert.equal(distance(g,1,3),1)
  mountainPrepare(g,1);assert.ok(skill(g,1,'急袭'));assert.equal(g.players[1].maxHp,3)
  give(g,2,'桃');const op=cardOptions(g,1).find(o=>o.id.startsWith('jixi:'));assert.ok(op)
  run(g,...op.next);choose(g,'seat:2','hand');assert.equal(g.players[1].flags.fields.length,2)
})
test('姜维挑衅未应杀弃一张牌，空手志继取得真正可用的观星',()=>{
  const g=arena('姜维'), card=give(g,1,'闪')
  start(g,'挑衅');choose(g,'target:1','hand');assert.ok(g.discard.includes(card))
  mountainPrepare(g,0);settle(g);choose(g,'draw')
  assert.equal(g.players[0].hand.length,2);assert.ok(skill(g,0,'观星'))
})
test('刘禅享乐拒绝额外基本牌后杀无效，放权安排额外回合，若愚限主公',()=>{
  const g=arena('刘禅',1);const id=give(g,0,'杀')
  play(g,id);choose(g,'seat:1');assert.equal(g.players[1].hp,4)
  const pay=give(g,1,'闪')
  run(g,{k:'playPhase',seat:1});choose(g,'fangquan');run(g,{k:'endPhase',seat:1});choose(g,c(pay),'target:3')
  assert.equal(g.turn.extraTo,3);mountainPrepare(g,1);assert.ok(!skill(g,1,'激将'))
  g.players[1].role='主公';mountainPrepare(g,1);settle(g);assert.equal(g.players[1].maxHp,5);assert.ok(skill(g,1,'激将'))
})
test('孙策激昂可摸牌、魂姿触发在一血、制霸的双方牌可由主公取得',()=>{
  const g=arena('孙策'),slash=give(g,0,'杀','hand','红桃')
  play(g,slash);choose(g,'seat:1','invoke');assert.equal(g.players[0].hand.length,1)
  g.players[0].hp=1;mountainPrepare(g,0);assert.ok(skill(g,0,'英魂'))
  g.players[1].faction='吴';const low=g.pile.find(i=>g.cards[i].rank===1)!, high=g.pile.find(i=>g.cards[i].rank===13)!
  for(const [i,id] of [[0,high],[1,low]]){remove(g,id);g.players[i].hand.push(id)}
  start(g,'制霸',1);choose(g,'accept',c(low),c(high),'invoke');assert.ok(g.players[0].hand.includes(low))
})
test('张昭张纮直谏置入装备并摸牌，固政归还他人手牌后获得其他弃牌',()=>{
  const g=arena('张昭张纮'),equip=give(g,0,'赤兔');start(g,'直谏');choose(g,c(equip),'target:2')
  assert.deepEqual(g.players[2].equip,[equip]);assert.equal(g.players[0].hand.length,1)
  g.active=1;g.players[1].hp=1;const a=give(g,1,'杀'),b=give(g,1,'闪');give(g,1,'桃')
  run(g,{k:'discardPhase',seat:1},{k:'endPhase',seat:1});choose(g,c(a),c(b),c(a),'take')
  assert.ok(g.players[1].hand.includes(a));assert.ok(g.players[0].hand.includes(b))
})
test('蔡文姬悲歌随真实判定翻面，断肠令杀死她的角色丧失技能',()=>{
  const g=arena('蔡文姬',2),cost=give(g,2,'闪');g.players[1].hero='张飞'
  fix(g,'黑桃');run(g,{k:'damage',from:1,to:3,name:'杀',n:1});choose(g,c(cost));assert.equal(g.players[1].flags.flipped,true)
  run(g,{k:'damage',from:1,to:2,n:5,name:'决斗'});assert.ok(!skill(g,1,'咆哮'))
})
test('左慈选择真实化身技能，同一候选不重发，未公开的化身不投影',()=>{
  const g=arena('左慈');run(g,{k:'mountFirstAvatar',seat:0})
  assert.equal(g.players[0].flags.avatars.length,2);choose(g,g.decision!.options[0].id)
  assert.ok(skill(g,0,g.players[0].flags.avatarSkill))
  run(g,{k:'damage',to:0,from:null,n:1});choose(g,'invoke')
  assert.equal(new Set(g.players[0].flags.avatars).size,3)
  assert.ok(!('avatars' in view(g,null).players[0]))
})
test('王基奇制仅选非目标，进趋按当回合实际发动次数弃牌',()=>{
  const g=arena('王基'),cost=give(g,0,'杀');give(g,2,'闪');play(g,cost);choose(g,'seat:1','target:2','hand')
  assert.equal(g.turn.odd,1);assert.equal(g.players[2].hand.length,1)
  run(g,{k:'endPhase',seat:0});choose(g,'invoke');choose(g,g.decision!.options[0].id);assert.equal(g.players[0].hand.length,1)
})
test('蒯良蒯越荐降只选最少者，审时阴面只向本人揭示手牌',()=>{
  const g=arena('蒯良蒯越',1),slash=give(g,0,'杀'),gift=give(g,1,'闪');give(g,0,'桃')
  g.players[1].flags.审时=true;play(g,slash);choose(g,'seat:1','target:2','pass','invoke')
  assert.equal(g.decision?.seat,1);assert.match(g.decision!.prompt,/桃/);choose(g,c(gift))
  assert.ok(g.players[0].hand.includes(gift));assert.equal(g.players[1].flags.审时,false)
})
test('严颜拒战可转阴；同一回合禁用牌有方向，已使用的杀仍然结算',()=>{
  const g=arena('严颜',1),a=give(g,0,'杀');play(g,a);choose(g,'seat:1','invoke')
  assert.equal(g.players[1].flags.拒战,true);assert.equal(canSlash(g,0,1),false)
  assert.equal(canSlash(g,1,0),true)
})
test('王平飞军由目标自己选牌，兵略对重复席位只摸一次',()=>{
  const g=arena('王平')
  for(let i=0;i<2;i++){
    const paid=give(g,0,'闪'),gift=give(g,1,'杀')
    while(g.players[1].hand.length<=g.players[0].hand.length)give(g,1,'闪')
    start(g,'飞军');choose(g,c(paid),'target:1',c(gift));assert.ok(g.players[0].hand.includes(gift))
    delete g.turn.飞军
  }
  assert.deepEqual(g.players[0].flags.armyTargets,[1]);assert.equal(g.stats!.seats[0].drawn,2)
})
test('陆绩怀橘防止整个伤害事件；遗礼移橘，整论跳摸牌获得新橘',()=>{
  const g=arena('陆绩');g.players[0].flags.oranges=1
  run(g,{k:'shadowGiftOrange',seat:0});choose(g,'give','target:1');assert.equal(g.players[1].flags.oranges,1)
  run(g,{k:'damage',from:2,to:1,n:3});assert.equal(g.players[1].hp,4);assert.equal(g.stats!.seats[2].dealt,0)
  run(g,{k:'drawPhase',seat:0});choose(g,'invoke');assert.equal(g.players[0].flags.oranges,1);assert.equal(g.players[0].hand.length,0)
})
test('孙亮掣政禁止距离外目标，溃诛按实际弃牌数任选摸牌角色',()=>{
  const g=arena('孙亮');assert.equal(canSlash(g,0,2),false)
  g.players[0].hp=1;const a=give(g,0,'杀'),b=give(g,0,'闪');give(g,0,'桃')
  run(g,{k:'discardPhase',seat:0},{k:'endPhase',seat:0});choose(g,c(a),c(b),'draw','target:2','target:3','done')
  assert.equal(g.players[2].hand.length,1);assert.equal(g.players[3].hand.length,1)
})
test('许攸寸目从牌底摸，成略按弃牌花色开放使用距离和次数',()=>{
  const g=arena('许攸'),bottom=g.pile[0];draw(g,0,1);assert.deepEqual(g.players[0].hand,[bottom])
  const a=give(g,0,'杀','hand','红桃'),b=give(g,0,'闪');start(g,'成略');choose(g,c(a),c(b))
  const follow=give(g,0,'杀','hand','红桃');g.turn.slashes=1
  assert.ok(cardOptions(g,0).some(o=>o.id===c(follow)));assert.equal(canSlash(g,0,2,[follow]),true)
})
test('卢植任可交换，贞良支付真实同色牌造成伤害并转换',()=>{
  const g=arena('卢植'),ren=give(g,0,'杀','hand','黑桃'),cost=give(g,0,'杀','hand','梅花')
  run(g,{k:'shadowRen',seat:0});choose(g,c(ren));assert.equal(g.players[0].flags.ren,ren)
  start(g,'贞良');choose(g,'target:1',c(cost));assert.equal(g.players[1].hp,3);assert.equal(g.players[0].flags.贞良,true)
})

test('山阴选将至终局，逐步核对含田、任在内的实体牌守恒与断点恢复',()=>{
  for(const pack of ['mountain','shadow'] as const){
    const preferred=new Set(heroes.filter(h=>h.pack===pack).map(h=>h.name))
    for(let seed=1;seed<=6;seed++){
      let rng=seed*9109, steps=0
      let g=createGame(Array.from({length:8},(_,i)=>'席'+i),seed,pack)
      while(!g.winner&&steps++<10000){
        if(steps%23===0)g=JSON.parse(JSON.stringify(g)) as Game
        const d=getDecision(g)!
        assert.ok(d,pack+' '+seed)
        rng=(Math.imul(rng,1664525)+1013904223)>>>0
        const candidates=d.options.filter(o=>o.id.startsWith('hero:')&&preferred.has(o.label))
        const options=candidates.length?candidates:d.options
        act(g,d.seat,d.id,options[Math.floor(rng/4294967296*options.length)].id)
        const zones=[...g.pile,...g.table,...g.discard,...g.players.flatMap(p=>[...p.hand,...p.equip,...p.judge,...(p.flags.fields??[]),...(p.flags.ren!=null?[p.flags.ren]:[])])]
        assert.equal(zones.length,g.cards.length,pack+' '+seed+' '+steps)
        assert.equal(new Set(zones).size,g.cards.length)
      }
      assert.ok(g.winner,pack+' '+seed);assert.ok(view(g,null).report)
    }
  }
})
test('巧变禁入废判定/废装备栏和谦节，制霸不能让谦节的主公成为拼点对象',()=>{
  const g=arena('张郃'),cost=give(g,0,'杀'),delay=give(g,1,'乐不思蜀','judge')
  g.players[2].flags.noJudge=true;g.players[3].hero='陆抗'
  run(g,{k:'playPhase',seat:0});choose(g,'qiaobian:'+cost,'move:'+delay)
  assert.ok(!g.decision?.options.some(o=>o.id==='target:2'||o.id==='target:3'))
  const h=arena('张昭张纮'),weapon=give(h,0,'青釭剑');h.players[1].flags.closedSlots=['武器']
  start(h,'直谏');choose(h,c(weapon));assert.ok(!h.decision?.options.some(o=>o.id==='target:1'))
  h.players[1].faction='吴';h.players[0].hero='孙策';h.players[0].flags.gainedSkills=['谦节'];give(h,1,'杀')
  assert.ok(!mountainOptions(h,1).some(o=>o.id==='skill:制霸'))
})
