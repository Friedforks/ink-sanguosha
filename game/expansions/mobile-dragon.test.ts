import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from '../card-test-support'
import { applyCardBatch, getDecision } from '../engine'
import { cardBatch } from '../multi-cards'
import type { Game } from '../types'

function dragon(seat=0){
  const g=table(5,'identity')
  g.ruleset='all'
  Object.assign(g.players[seat],{hero:'神赵云',maxHp:2,hp:2})
  return g
}
function pay(g:Game,ids:number[]){
  const d=getDecision(g)!
  const next=applyCardBatch(g,d.seat,d.id,ids)
  assert.ok(next,'expected legal payment in '+d.prompt)
  return next
}
function sha(g:Game,from:number,to:number){
  play(g,give(g,from,'杀'),from);pick(g,'seat:'+to)
}

test('两体力、仅一张梅花杀：从真实杀的闪响应中选龙魂，一张完成，免受伤害',()=>{
  const g=dragon(1),club=give(g,1,'杀','hand','梅花')
  sha(g,0,1);assert.equal(getDecision(g)?.seat,1);pick(g,'longhun:闪')
  assert.deepEqual(cardBatch(g)?.ui.cards.map(c=>c.id),[club])
  assert.deepEqual([cardBatch(g)?.ui.min,cardBatch(g)?.ui.max],[1,1])
  pick(g,'card:'+club)
  assert.equal(g.players[1].hp,2);assert.ok(g.discard.includes(club))
  assert.ok(g.reveals?.some(r=>r.step==='respond'&&r.cards.length===1&&r.cards[0].id===club))
})

test('双梅花可选一张完成，双牌使用闪时必须弃当前回合者一张；被无双杀仍再需一闪',()=>{
  for(const double of [false,true]){
    let g=dragon(1);g.players[0].hero='吕布'
    const a=give(g,1,'杀','hand','梅花'),b=give(g,1,'杀','hand','梅花'),keep=give(g,0,'桃')
    sha(g,0,1);pick(g,'longhun:闪')
    const d=getDecision(g)!;assert.deepEqual([cardBatch(g)?.ui.min,cardBatch(g)?.ui.max],[1,2])
    assert.equal(applyCardBatch(g,1,d.id,[]),null);assert.equal(applyCardBatch(g,1,d.id,[a,a]),null)
    g=pay(g,double?[a,b]:[a])
    if(double){assert.equal(getDecision(g)?.seat,1);pick(g,'hand');assert.ok(g.discard.includes(keep))}
    else{assert.ok(g.players[0].hand.includes(keep));assert.ok(g.players[1].hand.includes(b));pick(g,'pass')}
    assert.equal(g.players[1].hp,1)
  }
})

test('双红桃自用桃／救援每张虚拟桃回复二；单红桃救援仍回复一',()=>{
  for(const count of [1,2]){
    let g=dragon(1)
    const hs=[give(g,1,'杀','hand','红桃'),give(g,1,'桃','hand','红桃')]
    g.players[2].hp=1;run(g,{k:'damage',from:0,to:2,n:1})
    pick(g,'longhun:桃');g=pay(g,hs.slice(0,count))
    assert.equal(g.players[2].hp,count)
  }
  let g=dragon();g.players[0].maxHp=3;g.players[0].hp=1
  const hs=[give(g,0,'桃','hand','红桃'),give(g,0,'杀','hand','红桃')]
  run(g,{k:'play',seat:0});pick(g,'longhun:桃');g=pay(g,hs);assert.equal(g.players[0].hp,3)
})

test('双方块使用火杀可加伤及传导，借刀使用火杀也加伤；响应决斗打出杀只算一次',()=>{
  let g=dragon();g.players[1].flags.chained=g.players[2].flags.chained=true
  const diamonds=[give(g,0,'闪','hand','方块'),give(g,0,'闪','hand','方块')]
  run(g,{k:'play',seat:0});pick(g,'longhun:杀');g=pay(g,diamonds);pick(g,'seat:1')
  assert.equal(g.players[1].hp,2);assert.equal(g.players[2].hp,2)
  for(const name of ['借刀杀人','决斗']){
    let h=dragon(1)
    const cost=[give(h,1,'闪','hand','方块'),give(h,1,'闪','hand','方块')]
    give(h,1,'青龙偃月刀','equip');play(h,give(h,0,name));pick(h,'seat:1')
    if(name==='借刀杀人')pick(h,'seat:2')
    if(getDecision(h)?.options.some(o=>o.id==='longhun:无懈可击'))pick(h,'pass')
    pick(h,'longhun:杀');h=pay(h,cost)
    assert.equal(h.players[name==='借刀杀人'?2:0].hp,name==='借刀杀人'?2:3)
  }
})

test('双黑桃无懈保护原目标并拆当前回合者装备；单黑桃无附加效果',()=>{
  for(const double of [true,false]){
    let g=dragon(1)
    const equipment=give(g,0,'赤兔','equip'),spades=[give(g,1,'杀','hand','黑桃'),give(g,1,'杀','hand','黑桃')]
    play(g,give(g,0,'决斗'));pick(g,'seat:2')
    pick(g,'longhun:无懈可击');g=pay(g,double?spades:[spades[0]])
    if(double)pick(g,'card:'+equipment)
    while(getDecision(g)?.options.some(o=>o.id==='pass'))pick(g,'pass')
    assert.equal(g.players[2].hp,4);assert.equal(g.players[0].equip.includes(equipment),!double)
  }
})

test('响应万箭齐发与护驾时是打出闪，付两张梅花也不拆牌',()=>{
  for(const assist of [false,true]){
    let g=dragon(1);const kept=give(g,0,'桃')
    const cost=[give(g,1,'杀','hand','梅花'),give(g,1,'杀','hand','梅花')]
    if(assist){
      g.players[0].hero='曹操';g.players[0].role='主公';g.players[1].faction='魏'
      sha(g,4,0);pick(g,'lord')
    }else play(g,give(g,0,'万箭齐发'))
    pick(g,'longhun:闪');g=pay(g,cost)
    assert.equal(g.players[assist?0:1].hp,assist?4:2)
    assert.ok(g.players[0].hand.includes(kept))
    assert.ok(!getDecision(g)?.prompt.includes('龙魂'))
  }
})

test('禁用手牌仍可用梅花装备；自己回合用双黑无懈可选择弃自己的牌',()=>{
  let g=dragon(1);g.turn.xiongluanTo=1
  const ignored=give(g,1,'杀','hand','梅花'),armor=give(g,1,'八卦阵','equip','梅花')
  sha(g,0,1);pick(g,'longhun:闪');assert.deepEqual(cardBatch(g)?.ui.cards.map(c=>c.id),[armor]);g=pay(g,[armor])
  assert.ok(g.players[1].hand.includes(ignored));assert.ok(g.discard.includes(armor));assert.equal(g.players[1].hp,2)
  let h=dragon()
  const own=give(h,0,'桃')
  const costs=[give(h,0,'杀','hand','黑桃'),give(h,0,'杀','hand','黑桃')]
  play(h,give(h,0,'决斗'));pick(h,'seat:1');pick(h,'longhun:无懈可击');h=pay(h,costs)
  pick(h,'card:'+own);assert.ok(h.discard.includes(own));assert.equal(h.players[1].hp,4)
})

test('2011旧存档恢复在龙魂付款中途，仍须按两体力付足两张，不产生双黑弃牌',()=>{
  const g=dragon(1);delete g.godZhaoyunVersion
  const first=give(g,1,'杀','hand','梅花'),last=give(g,1,'杀','hand','梅花'),kept=give(g,0,'桃')
  sha(g,0,1);pick(g,'longhun:闪');pick(g,'card:'+first)
  const restored=JSON.parse(JSON.stringify(g)) as Game
  assert.deepEqual(getDecision(restored),getDecision(g));assert.equal(cardBatch(restored)?.ui.min,1)
  pick(restored,'card:'+last);assert.equal(restored.players[1].hp,2);assert.ok(restored.players[0].hand.includes(kept))
})

test('无双杀可用两次单梅花依次出两张闪，整张杀被抵消',()=>{
  let g=dragon(1);g.players[0].hero='吕布'
  const a=give(g,1,'杀','hand','梅花'),b=give(g,1,'杀','hand','梅花'),keep=give(g,0,'桃')
  sha(g,0,1);pick(g,'longhun:闪');g=pay(g,[a])
  assert.equal(getDecision(g)?.seat,1);pick(g,'longhun:闪');g=pay(g,[b])
  assert.equal(g.players[1].hp,2);assert.ok(g.players[0].hand.includes(keep))
})

test('双方块火杀、酒与古锭刀独立叠加，铁索传递实际伤害并独立计算白银狮子',()=>{
  let g=dragon();g.players[1].hp=g.players[1].maxHp=6
  g.players[1].flags.chained=g.players[2].flags.chained=g.players[3].flags.chained=true
  g.players[3].hp=g.players[3].maxHp=6
  give(g,0,'古锭刀','equip');give(g,2,'白银狮子','equip')
  const cost=[give(g,0,'闪','hand','方块'),give(g,0,'闪','hand','方块')]
  play(g,give(g,0,'酒'));run(g,{k:'play',seat:0});pick(g,'longhun:杀');g=pay(g,cost);pick(g,'seat:1')
  assert.deepEqual([1,2,3].map(i=>g.players[i].hp),[2,3,2])
})
