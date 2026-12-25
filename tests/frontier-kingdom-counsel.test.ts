import test from 'node:test'
import assert from 'node:assert/strict'
import { kingdomArena,choose,ids } from './frontier-kingdom-fixture'
import { conserved,give,pick,run } from '../game/card-test-support'
import { isPerfectPair } from '../game/kingdoms-catalog'
import { view } from '../game/engine'
import { skill } from '../game/shared'

test('国战#106 散谣/制蛮 · 不能指定低体力者，取消不亮将不弃牌，弃牌命中时可放弃制蛮',()=>{
  const g=kingdomArena(106,true,true)
  const id=give(g,0,'杀')
  g.players[4].hp=1
  run(g,{k:'play',seat:0})
  choose(g,'skill:散谣','card:'+id)
  assert.ok(!ids(g).includes('target:4'))
  pick(g,'pass')
  assert.equal(view(g,null).players[0].kingdom?.deputy,null)
  assert.ok(g.players[0].hand.includes(id))
  choose(g,'skill:散谣','card:'+id)
  const target=ids(g).find(id=>id.startsWith('target:')&&id!=='target:0')!
  const victim=g.players[Number(target.split(':')[1])]
  choose(g,target,'pass')
  assert.equal(victim.hp,victim.maxHp-1)
  assert.equal(view(g,null).players[0].kingdom?.deputy,'马谡')
  assert.ok(g.discard.includes(id)&&!ids(g).includes('skill:散谣'))
  conserved(g)
})
test('国战#106 制蛮 · 防止伤害取得判定牌，同势力受益者选择副将，异势力没有选择权',()=>{
  for(const to of [1,2]){
    const g=kingdomArena(106)
    const id=give(g,to,'乐不思蜀','judge')
    const hp=g.players[to].hp
    run(g,{k:'damage',from:0,to,n:2,name:'杀'})
    choose(g,'invoke','card:'+id)
    if(to===2){
      assert.equal(g.decision?.seat,to)
      const old=g.players[to].kingdom!.deputy
      pick(g,ids(g).find(id=>id.startsWith('deputy:'))!)
      assert.notEqual(g.players[to].kingdom!.deputy,old)
    }else assert.equal(g.decision,null)
    assert.equal(g.players[to].hp,hp)
    assert.ok(g.players[0].hand.includes(id))
    conserved(g)
  }
})
test('国战#308 狂骨 · 近距离两点伤害只触发一次，暗将可拒绝，明置后不重复旧版回血',()=>{
  const g=kingdomArena(308,true,true)
  g.players[0].hp=1
  run(g,{k:'damage',from:0,to:2,n:1,name:'杀'})
  assert.equal(g.decision,null)
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  pick(g,'pass')
  assert.equal(view(g,null).players[0].kingdom?.deputy,null)
  run(g,{k:'damage',from:0,to:4,n:2,name:'杀'})
  pick(g,'heal')
  assert.equal(g.players[0].hp,2)
  assert.equal(g.decision,null)
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  pick(g,'draw')
  assert.equal(g.players[0].hp,2)
  assert.equal(g.players[0].hand.length,1)
  assert.ok(isPerfectPair('黄忠','界魏延'))
  conserved(g)
})

test('国战#113 奇策 · 暗副将明置、单张手牌不能出群体锦囊或多目标铁索，结算后更换副将',()=>{
  assert.ok(isPerfectPair('荀攸','荀彧'))
  const g=kingdomArena(113,true,true)
  const a=give(g,0,'杀')
  run(g,{k:'play',seat:0})
  pick(g,'kg:deputy:skill:奇策')
  assert.ok(!ids(g).includes('trick:南蛮入侵'))
  assert.ok(!ids(g).includes('trick:五谷丰登'))
  assert.ok(ids(g).includes('trick:远交近攻'))
  assert.ok(!ids(g).includes('trick:以逸待劳'))
  choose(g,'trick:铁索连环','seat:1')
  assert.ok(g.players[1].flags.chained)
  assert.ok(g.discard.includes(a))
  assert.equal(g.decision?.privateToActor,true)
  const next=ids(g).find(k=>k.startsWith('deputy:'))
  assert.ok(next)
  const hp=g.players[0].maxHp
  pick(g,next)
  assert.equal(g.players[0].maxHp,hp)
  assert.equal(g.players[0].flags.kgOriginalDeputy,'荀攸')
  assert.equal(skill(g,0,'奇策'),false)
  conserved(g)
})
test('国战#113 奇策 · 目标数等于手牌数可群攻，取消不计次数，明将后可保留原副将',()=>{
  const g=kingdomArena(113)
  for(const name of ['杀','杀','杀','杀'])give(g,0,name)
  run(g,{k:'play',seat:0})
  choose(g,'skill:奇策','trick:决斗','cancel','skill:奇策')
  assert.ok(ids(g).includes('trick:南蛮入侵')&&!ids(g).includes('trick:桃园结义'))
  choose(g,'trick:南蛮入侵','pass')
  assert.equal(g.players[0].hand.length,0)
  assert.ok(g.players.slice(1).every(p=>p.hp===p.maxHp-1))
  assert.equal(g.turn.kg24Qice,true)
  assert.equal(skill(g,0,'奇策'),true)
  conserved(g)
})
test('国战#113 智愚 · 放弃不暴露暗将，同色时弃来源手牌且不能弃装备',()=>{
  const g=kingdomArena(113,true)
  const a=give(g,1,'杀'),b=give(g,1,'藤甲','equip')
  run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'pass')
  assert.equal(view(g,null).players[0].kingdom?.head,null)
  run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
  pick(g,'invoke')
  assert.equal(view(g,null).players[0].kingdom?.head,'荀攸')
  assert.deepEqual(ids(g),['card:'+a])
  pick(g,'card:'+a)
  assert.ok(g.discard.includes(a)&&g.players[1].equip.includes(b))
  assert.ok(g.reveals?.some(r=>r.title==='智愚'&&r.cards.length===1))
  conserved(g)
})
