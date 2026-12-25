import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick } from '../game/card-test-support'
import { kingdomPhaseSkills } from '../game/kingdoms-generals'
import { cardOptions } from '../game/cards'
import { getDecision } from '../game/engine'
import { buildCoverage } from '../scripts/mobile-coverage'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#43 放逐 · 按公告补充国战技能，暗将受伤可放弃，翻面后依已损体力摸牌',()=>{
  const row=buildCoverage().rows.find(r=>r.id===43&&r.mode==='kingdoms')!
  assert.deepEqual(row.skills.map(s=>s.name),['行殇','放逐'])
  assert.deepEqual(row.notice?.addedSkills,['放逐'])
  assert.ok(row.notice?.source.endsWith('news-detail-2152.html'))
  for(const yes of [true,false]){
    const g=arena(43,true,true)
    g.players[0].hp--
    run(g,{k:'damage',from:2,to:0,n:1,name:'杀'})
    assert.equal(g.decision?.privateToActor,true)
    assert.ok(!ids(g).includes('target:0'))
    pick(g,yes?'target:2':'pass')
    assert.equal(g.players[0].kingdom?.deputyShown,yes)
    assert.equal(!!g.players[2].flags.flipped,yes)
    assert.equal(g.players[2].hand.length,yes?2:0)
    conserved(g)
  }
})
test('国战#43 行殇 · 承接阵亡者装备和手牌，判定区的牌仍进入弃牌堆',()=>{
  const g=arena(43)
  const a=give(g,4,'杀'),b=give(g,4,'贯石斧','equip'),c=give(g,4,'闪电','judge')
  g.players[4].hp=1
  run(g,{k:'loseHp',from:null,to:4,n:1})
  pick(g,'invoke')
  assert.deepEqual(new Set(g.players[0].hand),new Set([a,b]))
  assert.ok(g.discard.includes(c))
  conserved(g)
})
test('国战#314 淑慎/神智 · 一次弃牌严格大于体力另触发一次，回复只令己方摸牌',()=>{
  for(const n of [1,2,3,4]){
    const g=arena(314,true)
    g.players[0].hp=2
    for(let i=0;i<n;i++)give(g,0,'杀')
    kingdomPhaseSkills(g,0,'prepare');run(g)
    pick(g,'invoke')
    const count=Number(n>=2)+Number(n>2)
    for(let i=0;i<count;i++){
      assert.deepEqual(ids(g),['target:2','pass'])
      pick(g,'target:2')
    }
    assert.equal(g.players[2].hand.length,count)
    assert.equal(g.players[0].hp,n>=2?3:2)
    assert.equal(g.players[0].hand.length,0)
    assert.equal(getDecision(g),null)
    conserved(g)
  }
})
test('国战#314 淑慎 · 分次损失不相加，弃牌阶段的多选与断线恢复只算同一批',()=>{
  const g=arena(314)
  g.players[0].hp=1
  const [a,b,c,d]=Array.from({length:5},()=>give(g,0,'杀'))
  run(g,{k:'discard',card:a},{k:'discard',card:b})
  assert.equal(getDecision(g),null)
  run(g,{k:'discardPhase',seat:0})
  pick(g,'card:'+c)
  const h=JSON.parse(JSON.stringify(g))
  choose(h,'card:'+d,'target:2')
  assert.equal(h.players[2].hand.length,1)
  assert.equal(h.players[0].hand.length,1)
  assert.equal(getDecision(h),null)
  conserved(h)
})
test('国战#317 双刃 · 平点仅限制对他人用牌，仍能吃桃和装备，离开阶段解除',()=>{
  const g=arena(317,true,true)
  const a=give(g,0,'杀'),b=give(g,2,'杀'),slash=give(g,0,'杀'),aoe=give(g,0,'南蛮入侵')
  const heal=give(g,0,'桃'),weapon=give(g,0,'青釭剑'),mass=give(g,0,'以逸待劳')
  g.players[0].hp--
  g.cards[a].rank=g.cards[b].rank=7
  run(g,{k:'playPhase',seat:0})
  choose(g,'target:2','card:'+a,'card:'+b)
  for(const id of [slash,aoe,mass])assert.ok(!ids(g).includes('card:'+id))
  choose(g,'card:'+heal,'card:'+weapon,'end')
  assert.equal(g.players[0].maxHp,g.players[0].hp)
  assert.ok(g.players[0].equip.includes(weapon))
  run(g,{k:'discardPhase',seat:0})
  assert.ok(cardOptions(g,0).some(o=>o.id==='card:'+slash))
  conserved(g)
})
test('国战#317 双刃 · 胜出后可选择拼点对手的盟友，跨越距离并保留用杀次数',()=>{
  const g=arena(317)
  const a=give(g,0,'杀'),b=give(g,2,'杀')
  g.players[3].role=g.players[2].role
  g.cards[a].rank=13;g.cards[b].rank=1
  const hp=g.players[3].hp
  run(g,{k:'playPhase',seat:0})
  choose(g,'target:2','card:'+a,'card:'+b)
  assert.deepEqual(ids(g),['target:2','target:3'])
  pick(g,'target:3')
  assert.equal(g.players[3].hp,hp-1)
  assert.equal(g.turn.slashes,0)
  conserved(g)
})
