import assert from 'node:assert/strict'
import test from 'node:test'
import { give,conserved,run,pick,play } from '../game/card-test-support'
import { getDecision,view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { skill,addToEquip,remove,canSwapEquipment } from '../game/shared'
import { closeSlot } from '../game/expansions/thunder'
import { kingdomArena as arena,choose,ids } from './frontier-kingdom-fixture'
import { arena as identity } from './frontier-north-fixture'

test('国战#notice-2424-wuguotai 甘露 · 由暗置副将交换等量装备，体力未损失不能交换数量不同的组合',()=>{
  const g=arena('notice-2424-wuguotai',true,true)
  const a=give(g,1,'青釭剑','equip'),b=give(g,2,'八卦阵','equip')
  run(g,{k:'play',seat:0})
  choose(g,'kg:deputy:skill:甘露','target:1')
  assert.ok(!ids(g).includes('target:3'))
  pick(g,'target:2')
  assert.deepEqual(g.players[1].equip,[b])
  assert.deepEqual(g.players[2].equip,[a])
  assert.ok(!ids(g).includes('skill:甘露'))
  assert.equal(view(g,3).players[0].kingdom?.deputy,'吴国太')
  conserved(g)
})
test('国战#notice-2424-wuguotai 甘露 · 国战、身份及界版均排除废弃的武器栏，延迟到达的交换不撤下原装备',()=>{
  for(const g of [arena('notice-2424-wuguotai'),identity(107),identity(357)]){
    const fan=give(g,1,'朱雀羽扇','equip')
    const shield=give(g,2,'八卦阵','equip')
    give(g,3,'仁王盾','equip')
    closeSlot(g,2,'武器')
    run(g,{k:'play',seat:0})
    choose(g,'skill:甘露','target:1')
    assert.ok(!ids(g).includes('target:2'))
    assert.ok(ids(g).includes('target:3'))
    assert.ok(!canSwapEquipment(g,2,1))
    g.stack=[];g.decision=null
    run(g,{k:g.mode==='kingdoms'?'kg24SweetExchange':'mobileSwap',seat:0,first:1,to:2})
    assert.deepEqual(g.players[1].equip,[fan])
    assert.deepEqual(g.players[2].equip,[shield])
    const late=give(g,1,'青釭剑')
    remove(g,late)
    assert.deepEqual(addToEquip(g,2,late),[])
    assert.ok(g.discard.includes(late))
    assert.deepEqual(g.players[2].equip,[shield])
    conserved(g)
  }
})
test('国战#notice-2424-wuguotai 补益 · 同势力获救后可命令来源，拒绝时再回复一次且不重复发动',()=>{
  const g=arena('notice-2424-wuguotai')
  const peach=give(g,3,'桃')
  g.players[3].hp=1
  run(g,{k:'damage',from:1,to:3,n:1,name:'杀'})
  choose(g,'card:'+peach,'invoke')
  assert.equal(g.players[3].hp,1)
  assert.equal(ids(g).length,2)
  assert.equal(new Set(ids(g)).size,2)
  assert.equal(g.decision?.privateToActor,true)
  pick(g,ids(g).find(i=>i!=='order:1')!)
  assert.equal(g.decision?.seat,1)
  pick(g,'refuse')
  assert.equal(g.players[3].hp,2)
  const second=give(g,3,'桃')
  run(g,{k:'damage',from:1,to:3,n:2,name:'杀'})
  pick(g,'card:'+second)
  assert.equal(g.decision,null)
  conserved(g)
})
test('国战#notice-2446-bianfuren 挽危 · 对方顺手牵羊选择装备后可改给手牌，拒绝时不明置',()=>{
  for(const yes of [true,false]){
    const g=arena('notice-2446-bianfuren',true,true)
    const armor=give(g,0,'八卦阵','equip'),hand=give(g,0,'闪')
    g.active=1
    play(g,give(g,1,'顺手牵羊'),1)
    choose(g,'seat:0','visible:'+armor)
    assert.equal(g.decision?.privateToActor,true)
    if(yes)choose(g,'invoke','card:'+hand)
    else pick(g,'pass')
    assert.equal(g.players[0].kingdom!.deputyShown,yes)
    assert.ok(g.players[1].hand.includes(yes?hand:armor))
    assert.ok(g.players[0].equip.includes(armor)===yes)
    conserved(g)
  }
})
test('国战#notice-2446-bianfuren 约俭 · 友方手牌上限按体力上限，非敌对用牌回合末回复',()=>{
  const g=arena('notice-2446-bianfuren')
  g.players[1].hp=1
  g.players[2].hp=1
  g.players[0].hp=1
  assert.equal(fireHandLimit(g,1),g.players[1].maxHp)
  assert.equal(fireHandLimit(g,2),1)
  run(g,{k:'nextTurn',seat:0})
  assert.equal(g.players[0].hp,2)
  conserved(g)
})
test('国战#notice-2446-bianfuren 约俭 · 指定过异势力则不能额外回复',()=>{
  const g=arena('notice-2446-bianfuren')
  g.players[0].hp=1
  play(g,give(g,0,'杀'))
  pick(g,'seat:4')
  run(g,{k:'nextTurn',seat:0})
  assert.equal(g.players[0].hp,1)
  conserved(g)
})
test('身份#655 节钺 · 准备阶段非魏对象可拒绝，额外摸三张或执行后摸一张',()=>{
  for(const refuse of [false,true]){
    const g=identity(655)
    g.players[1].faction='蜀'
    const gift=give(g,0,'杀')
    run(g,{k:'turnPreparation',seat:0})
    pick(g,'card:'+gift)
    assert.ok(!ids(g).includes('target:2'))
    pick(g,'target:1')
    const options=ids(g)
    assert.equal(options.length,2)
    assert.equal(new Set(options).size,2)
    assert.ok(g.players[1].hand.includes(gift))
    const choice=options.find(id=>id!=='order:1')!
    choose(g,choice,refuse?'refuse':'accept')
    assert.equal(g.players[0].hand.length,refuse?5:3+(choice==='order:2'?2:0))
    assert.ok(!ids(g).includes('skill:节钺'))
    conserved(g)
  }
})
test('身份#655 节钺 · 六种军令均能从随机二选一进入并完成，各自只执行一次',()=>{
  const seen=new Set<string>()
  for(let i=1;i<=200&&seen.size<6;i++){
    const g=identity(655)
    g.rng=i*10000019
    g.players[1].faction='吴'
    const gift=give(g,0,'杀')
    give(g,1,'杀')
    give(g,1,'青釭剑','equip')
    give(g,1,'八卦阵','equip')
    run(g,{k:'turnPreparation',seat:0})
    choose(g,'card:'+gift,'target:1')
    const order=ids(g).find(s=>!seen.has(s))
    if(!order)continue
    seen.add(order)
    pick(g,order)
    if(order==='order:1')pick(g,'target:2')
    pick(g,'accept')
    const actor=g.players[1]
    switch(order){
      case 'order:1':assert.equal(g.players[2].hp,3);break
      case 'order:2':
        pick(g,'card:'+gift)
        pick(g,'card:'+actor.hand[0])
        assert.equal(g.players[0].hand.length,5)
        break
      case 'order:3':assert.equal(actor.hp,3);break
      case 'order:4':
        assert.ok(g.turn.orderSilent[1])
        g.decision=null;g.stack=[]
        run(g,{k:'response',seat:1,name:'杀',success:[],failure:[]})
        assert.equal(g.decision,null)
        break
      case 'order:5':
        assert.equal(actor.flags.flipped,true)
        assert.ok(g.turn.orderWounded[1])
        g.decision=null;g.stack=[];actor.hp=2
        run(g,{k:'heal',from:0,to:1,n:1})
        assert.equal(actor.hp,2)
        break
      case 'order:6':
        choose(g,'card:'+gift,'card:'+actor.equip[0])
        assert.equal(actor.hand.length,1)
        assert.equal(actor.equip.length,1)
        break
    }
    conserved(g)
  }
  assert.equal(seen.size,6)
})
