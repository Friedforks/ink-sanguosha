import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { getDecision,view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { skill } from '../game/shared'
import { kingdomSkills } from '../game/kingdoms'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'

test('国战#9 奋威/奇袭 · 首次亮将赠己方阴阳鱼，黑牌拆装备，重亮不重复',()=>{
  for(const draw of [false,true]){
    const g=arena(9,true,true)
    const a=give(g,0,'杀','hand','黑桃'),b=give(g,1,'贯石斧','equip')
    run(g,{k:'play',seat:0})
    choose(g,'kg:deputy:qixi:'+a,'seat:1','visible:'+b)
    assert.deepEqual(g.players.map(p=>p.flags.kgFish??0),[1,0,0,1,0])
    assert.ok(g.discard.includes(b))
    pick(g,draw?'fish:draw':'fish:limit')
    assert.equal(g.players[0].hand.length,Number(draw))
    assert.equal(fireHandLimit(g,0),g.players[0].hp+(draw?0:2))
    assert.ok(!ids(g).includes('fish:draw'))
    pick(g,'end')
    g.players[0].kingdom!.deputyShown=false
    run(g,{k:'kgShow',seat:0,slots:['deputy']})
    assert.deepEqual(g.players.map(p=>p.flags.kgFish??0),[0,0,0,1,0])
    conserved(g)
  }
})
test('国战#9 奋威 · 亮将后南蛮与万箭只结算自身目标，身份奋威不应触发',()=>{
  for(const name of ['南蛮入侵','万箭齐发']){
    const g=arena(9,true,true)
    run(g,{k:'kgShow',seat:0,slots:['deputy']})
    assert.equal(g.players[0].flags.kgFish,1)
    const hp=g.players.map(p=>p.hp)
    g.active=1
    play(g,give(g,1,name),1)
    assert.equal(g.decision,null)
    assert.equal(g.players[0].flags.btFenwei,undefined)
    assert.equal(g.players[0].flags.kgFish,1)
    assert.deepEqual(g.players.map(p=>p.hp),hp.map((v,i)=>v-Number(i!==1)))
    conserved(g)
  }
})
test('国战#52 挑衅 · 明置副将选择能打到自己的角色，拒绝出杀时拆牌',()=>{
  const g=arena(52,true,true),equip=give(g,1,'贯石斧','equip')
  run(g,{k:'play',seat:0})
  pick(g,'kg:deputy:skill:挑衅')
  assert.ok(!ids(g).includes('target:2'))
  choose(g,'target:1','visible:'+equip)
  assert.ok(g.discard.includes(equip))
  assert.ok(!ids(g).includes('skill:挑衅'))
  assert.equal(skill(g,0,'天覆'),false)
  conserved(g)
})
test('国战#52 天覆 · 仅主将，单独时限本回合黑桃，队列内同伴回合可用梅花',()=>{
  for(const [deputy,ally,active,suit,ok] of [
    [false,false,0,'黑桃',true],[false,false,0,'梅花',false],[true,false,0,'黑桃',false],
    [false,true,1,'梅花',true],[false,true,4,'梅花',false]
  ] as const){
    const g=arena(52,false,deputy)
    if(ally)g.players[1].role='蜀'
    g.active=active
    const a=give(g,0,'杀','hand',suit)
    run(g,{k:'response',seat:0,name:'无懈可击',success:[{k:'draw',seat:0,n:2}],failure:[]})
    assert.equal(ids(g).includes('tianfu:'+a),ok)
    if(ok){
      pick(g,'tianfu:'+a)
      assert.ok(g.discard.includes(a))
      assert.equal(g.players[0].hand.length,2)
    }
    conserved(g)
  }
})
test('国战#321 横江 · 按实际传导记录受伤异势力，原目标与后续目标一起生效，逐席到期',()=>{
  const g=arena(321,true,true)
  for(const i of [0,1,2,4])g.players[i].flags.chained=true
  run(g,{k:'damage',name:'火攻',from:3,to:2,nature:'fire',n:1})
  assert.ok(g.decision?.privateToActor)
  pick(g,'invoke')
  assert.deepEqual(g.players.map((p,i)=>fireHandLimit(g,i)),g.players.map((p,i)=>i===2||i===4?0:p.hp))
  assert.ok(g.players.every(p=>!p.flags.chained))
  assert.equal(g.players[0].kingdom?.deputyShown,true)
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[2].flags.kg24Hengjiang,undefined)
  assert.equal(g.players[4].flags.kg24Hengjiang,0)
  conserved(g)
})
test('国战#321 横江 · 普通伤害和未连环属性伤害不会给出发动窗口',()=>{
  const g=arena(321)
  run(g,{k:'damage',from:2,to:0,n:1,nature:'thunder'})
  g.players[0].flags.chained=g.players[2].flags.chained=true
  run(g,{k:'damage',from:2,to:0,n:1})
  assert.equal(getDecision(g),null)
  assert.equal(g.players[0].flags.chained,true)
  assert.equal(g.players[2].hp,g.players[2].maxHp)
  conserved(g)
})
test('国战#322 闺秀/存嗣 · 明置摸牌，移除副将回血，可把勇决和两张牌留给自己',()=>{
  const g=arena(322,true,true)
  g.players[0].hp--
  run(g,{k:'play',seat:0})
  choose(g,'kg:deputy:skill:存嗣','invoke')
  assert.equal(g.players[0].hand.length,2)
  choose(g,'target:0','invoke')
  assert.equal(g.players[0].hp,g.players[0].maxHp)
  assert.equal(g.players[0].hand.length,4)
  assert.equal(skill(g,0,'存嗣'),false)
  assert.equal(skill(g,0,'勇决'),true)
  assert.equal(kingdomSkills(g.players[0]).length,0)
  assert.equal(g.players[0].kingdom!.deputy,'糜夫人')
  assert.equal(view(g,null).players[0].kingdom?.deputy,null)
  assert.ok(!ids(g).includes('skill:存嗣'))
  conserved(g)
})
test('国战#322 存嗣 · 受赠勇决允许盟友收回首次用牌的杀，第二张牌或外人不能收回',()=>{
  for(const [seat,first,ok] of [[0,true,true],[0,false,false],[1,true,false]] as const){
    const g=arena(322)
    run(g,{k:'play',seat:0})
    choose(g,'skill:存嗣','target:2','end')
    assert.equal(g.players[2].hand.length,2)
    assert.equal(skill(g,2,'勇决'),true)
    g.active=seat
    if(!first)play(g,give(g,seat,'青釭剑'))
    const a=give(g,seat,'杀')
    play(g,a,seat);pick(g,'seat:'+(seat?0:4))
    assert.equal(ids(g).includes('invoke'),ok)
    if(ok)pick(g,'invoke')
    assert.equal(g.players[seat].hand.includes(a),ok)
    conserved(g)
  }
})
