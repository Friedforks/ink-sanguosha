import test from 'node:test'
import assert from 'node:assert/strict'
import { kingdomArena,choose,ids } from './frontier-kingdom-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { isKingdomPair,kingdomPairHp } from '../game/kingdoms-catalog'
import { view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { seatHero } from '../game/seat-skills'
import { distance } from '../game/cards'
import { remove,skill } from '../game/shared'
import type { Game } from '../game/types'

function field(g:Game){
  g.active=1
  const lose=give(g,0,'闪')
  const id=g.pile.find(i=>g.cards[i].suit==='梅花')!
  remove(g,id);g.pile.push(id)
  run(g,{k:'discard',card:lose})
  pick(g,'invoke')
  assert.deepEqual(g.players[0].flags.fields,[id])
  return id
}
test('国战#51 屯田/急袭 · 主将暗置拒绝不亮牌，接受后减距，用田取牌再恢复距离',()=>{
  const g=kingdomArena(51,true)
  g.active=1
  run(g,{k:'discard',card:give(g,0,'杀')})
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'pass')
  assert.equal(view(g,null).players[0].kingdom?.head,null)
  const grain=field(g)
  assert.equal(distance(g,0,2),1)
  assert.equal(view(g,null).players[0].kingdom?.head,'邓艾')
  const prize=give(g,1,'桃')
  g.active=0
  run(g,{k:'play',seat:0})
  choose(g,'jixi:'+grain,'seat:1','hand')
  assert.ok(g.players[0].hand.includes(prize))
  assert.ok(g.discard.includes(grain))
  assert.deepEqual(g.players[0].flags.fields,[])
  assert.equal(distance(g,0,2),2)
  conserved(g)
})
test('国战#51 资粮 · 副将不能急袭，仅在同势力受伤后可交田，被救济者得到原牌',()=>{
  const g=kingdomArena(51,true,true)
  const grain=field(g)
  assert.equal(skill(g,0,'急袭'),false)
  run(g,{k:'damage',from:1,to:2,n:1,name:'决斗'})
  assert.equal(ids(g).length,0)
  run(g,{k:'damage',from:2,to:1,n:1,name:'决斗'})
  assert.equal(g.decision?.skillContext?.skill,'资粮')
  pick(g,'card:'+grain)
  assert.ok(g.players[1].hand.includes(grain))
  assert.deepEqual(g.players[0].flags.fields,[])
  conserved(g)
})
test('国战#54 激昂 · 暗副将成为决斗目标后先摸牌，明将用红杀仅触发一次',()=>{
  const g=kingdomArena(54,true,true)
  g.active=1
  play(g,give(g,1,'决斗'),1)
  pick(g,'seat:0')
  assert.equal(g.decision?.skillContext?.skill,'激昂')
  pick(g,'invoke')
  if(g.decision?.seat===0&&ids(g).includes('pass'))pick(g,'pass')
  assert.equal(g.players[0].hand.length,1)
  assert.equal(view(g,null).players[0].kingdom?.deputy,'孙策')
  g.active=0
  const h=kingdomArena(54)
  play(h,give(h,0,'杀','hand','红桃'))
  choose(h,'seat:1','invoke')
  assert.equal(h.players[0].hand.length,1)
  assert.equal(h.decision,null)
  conserved(g);conserved(h)
})
test('国战#54 鹰扬 · 双方拼点牌同时公开后可改点，增减效果仅作用于本次',()=>{
  for(const action of ['plus','minus','pass']){
    const g=kingdomArena(54,true)
    const rank=(seat:number,n:number)=>{
      const id=g.pile.find(i=>g.cards[i].rank===n)!
      remove(g,id);g.players[seat].hand.push(id)
      return id
    }
    const a=rank(1,action==='plus'?8:5),b=rank(0,7)
    run(g,{k:'fireContestStart',seat:1,to:0,name:'天义'})
    pick(g,'card:'+a)
    assert.ok(!g.reveals?.length)
    pick(g,'card:'+b)
    assert.deepEqual(g.reveals?.at(-1)?.cards.map(c=>c.id),[a,b])
    pick(g,action)
    assert.equal(g.turn.tianyi,action==='minus'?'won':'lost')
    assert.equal(g.players[0].kingdom?.headShown,action!=='pass')
    assert.equal(g.turn.kg24Eagle?.[b],undefined)
    conserved(g)
  }
})
test('国战#54 魂殇 · 副将濒危时亮将，英魂可拒绝，英姿强制摸三张并按体力上限留牌',()=>{
  const g=kingdomArena(54,true,true)
  g.players[0].hp=1
  run(g,{k:'turnPreparation',seat:0})
  pick(g,'deputy')
  assert.equal(g.decision?.skillContext?.skill,'英魂')
  const self=view(g,0).players[0]
  assert.match(seatHero(self)!.skills.find(s=>s.name==='英姿')!.description,/手牌上限按体力上限/)
  pick(g,'pass')
  assert.equal(g.players[0].hand.length,3)
  assert.equal(fireHandLimit(g,0),g.players[0].maxHp)
  assert.ok(skill(g,0,'英魂')&&skill(g,0,'英姿'))
  g.turn={slashes:0}
  assert.equal(skill(g,0,'英魂')||skill(g,0,'英姿'),false)
  assert.equal(fireHandLimit(g,0),1)
  conserved(g)
})
test('国战#165 反馈/鬼才 · 多点伤害只取一次，鬼才可以用装备，主将副将均不走身份版本',()=>{
  for(const deputy of [true,false]){
    const g=kingdomArena(165,false,deputy)
    const a=give(g,1,'杀')
    give(g,1,'桃')
    const armor=give(g,0,'八卦阵','equip')
    run(g,{k:'damage',from:1,to:0,n:2,name:'决斗'})
    pick(g,'hand')
    assert.equal(g.players[0].hand.length,1)
    assert.equal(g.decision,null)
    assert.equal(g.players[1].hand.includes(a),!g.players[0].hand.includes(a))
    run(g,{k:'judge',seat:1,then:{k:'message',text:'判定结束'}})
    pick(g,'card:'+armor)
    assert.ok(g.discard.includes(armor)&&!g.players[0].equip.length)
    assert.equal(g.reveals?.at(-1)?.cards[0].id,armor)
    conserved(g)
  }
  const g=kingdomArena(16)
  give(g,0,'八卦阵','equip')
  run(g,{k:'judge',seat:1,then:{k:'message',text:'判定结束'}})
  assert.equal(g.decision,null)
  assert.equal(isKingdomPair('司马懿','界司马懿'),false)
  conserved(g)
})
test('双将阴阳鱼和技能预览均以实际主副将为准，暗置的错误槽位没有触发窗口',()=>{
  for(const [id,deputy,active,blocked] of [
    [51,false,'急袭','资粮'],[51,true,'资粮','急袭'],[54,false,'激昂','魂殇'],[52,true,'挑衅','天覆']
  ] as const){
    const g=kingdomArena(id,true,deputy)
    const skills=seatHero(view(g,0).players[0])!.skills
    assert.ok(skills.some(s=>s.name===active)&&!skills.some(s=>s.name===blocked))
    assert.equal(seatHero(view(g,1).players[0]),undefined)
    run(g,{k:'kgTriggerWindow',seat:0,skills:[blocked]})
    assert.equal(g.decision,null)
  }
  assert.equal(kingdomPairHp('邓艾','曹操','mobile'),3.5)
  assert.equal(kingdomPairHp('曹操','邓艾','mobile'),4)
  assert.equal(kingdomPairHp('孙策','孙权','mobile'),4)
  assert.equal(kingdomPairHp('孙权','孙策','mobile'),3.5)
  const g=kingdomArena(51,true)
  delete g.players[0].flags.kgBothRewarded
  run(g,{k:'kgShow',seat:0,slots:['head','deputy']})
  assert.match(g.decision!.prompt,/半阴阳鱼/)
  pick(g,'draw')
  assert.equal(g.players[0].hand.length,1)
})
