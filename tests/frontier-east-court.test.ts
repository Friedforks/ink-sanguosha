import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,options,top} from './mobile-identity-fixture'
import {conserved,find,give,run,pick} from '../game/card-test-support'
import {playable,targets} from '../game/cards'

test('身份#383 灭计/绝策 · 展示黑锦囊置顶，目标交锦囊或弃非锦囊，有余牌仍符合绝策',()=>{
  for(const giveTrick of [true,false]){
    const g=board(383)
    const trap=give(g,1,'过河拆桥','hand','黑桃'),t=give(g,2,'无中生有')
    const a=give(g,2,'杀'),b=give(g,2,'青釭剑','equip')
    run(g,{k:'play',seat:1})
    pick(g,'skill:灭计')
    pick(g,card(trap))
    pick(g,'target:2')
    assert.equal(g.pile.at(-1),trap)
    if(giveTrick){
      pick(g,card(t))
      assert.ok(g.players[1].hand.includes(t))
    }else{
      pick(g,'discard')
      pick(g,card(a))
      pick(g,card(b))
      assert.ok(g.discard.includes(a)&&g.discard.includes(b))
    }
    assert.ok(!options(g).some(o=>o.id==='skill:灭计'))
    pick(g,'end')
    const hp=g.players[2].hp
    run(g,{k:'endPhase',seat:1})
    assert.ok(g.players[2].hand.length>0)
    assert.ok(!options(g).some(o=>o.id==='target:3'))
    pick(g,'target:2')
    assert.equal(g.players[2].hp,hp-1)
    conserved(g)
  }
})

test('身份#383 焚城 · 上家弃一后下一人只有一张必受火伤，受伤后重置要求',()=>{
  const g=board(383)
  const a=give(g,2,'杀'),b=give(g,3,'杀'),c=give(g,4,'闪')
  const hp=g.players[3].hp
  run(g,{k:'play',seat:1})
  pick(g,'skill:焚城')
  pick(g,'invoke')
  pick(g,card(a))
  assert.equal(g.players[3].hp,hp-2)
  assert.ok(g.players[3].hand.includes(b))
  pick(g,card(c))
  assert.ok(g.discard.includes(c))
  assert.ok(!options(g).some(o=>o.id==='skill:焚城'))
  conserved(g)
})

test('身份#384 峻刑 · 弃二后对方翻面摸二或弃二并失体力，取消不付款',()=>{
  for(const how of ['flip','discard']){
    const g=board(384),v=g.players[2],hp=v.hp
    const a=give(g,1,'桃'),b=give(g,1,'闪')
    give(g,2,'杀');give(g,2,'的卢','equip')
    run(g,{k:'play',seat:1})
    pick(g,'skill:峻刑')
    pick(g,card(a))
    pick(g,'pass')
    assert.deepEqual(g.players[1].hand,[a,b])
    pick(g,'skill:峻刑')
    pick(g,card(a))
    pick(g,card(b))
    pick(g,'target:2')
    pick(g,how)
    assert.equal(!!v.flags.flipped,how==='flip')
    assert.equal(v.hp,hp-Number(how==='discard'))
    assert.equal(v.hand.length,how==='flip'?3:0)
    conserved(g)
  }
})

test('身份#384 御策 · 仅可弃异类手牌，拒绝则满宠回复一点',()=>{
  for(const decline of [false,true]){
    const g=board(384),a=give(g,1,'桃'),same=give(g,2,'杀'),other=give(g,2,'青釭剑')
    run(g,{k:'damage',name:'决斗',from:2,to:1,n:1})
    pick(g,card(a))
    assert.ok(!options(g).some(o=>o.id===card(same)))
    pick(g,decline?'pass':card(other))
    assert.equal(g.players[1].hp,decline?3:2)
    assert.equal(g.discard.includes(other),!decline)
    conserved(g)
  }
})

test('身份#385 巧说/纵适 · 赢可远程增加目标，未赢禁锦囊，拼点后可取较小牌或顶牌',()=>{
  for(const won of [false,true]){
    const g=board(385)
    const a=contestCard(g,1,won?12:1),b=contestCard(g,2,4),slash=give(g,1,'杀'),trick=give(g,1,'无中生有')
    const peek=find(g,'闪')
    top(g,peek)
    run(g,{k:'play',seat:1})
    pick(g,'skill:巧说')
    pick(g,'target:2')
    pick(g,card(a))
    pick(g,card(b))
    assert.equal(g.decision?.privateToActor,true)
    pick(g,won?card(b):'top')
    assert.ok(g.players[1].hand.includes(won?b:peek))
    if(won){
      const hp=g.players[3].hp
      assert.ok(!targets(g,1,'杀',[slash]).includes(3))
      pick(g,card(slash))
      pick(g,'seat:2')
      pick(g,'target:3')
      assert.equal(g.players[3].hp,hp-1)
    }else{
      assert.equal(playable(g,1,'无中生有',[trick]),false)
      pick(g,'end')
      assert.equal(playable(g,1,'无中生有',[trick]),true)
    }
    conserved(g)
  }
})

test('身份#386 纵玄/直言 · 主动摸一置顶、弃置后任意置顶、展示装备后使用并回复',()=>{
  const g=board(386)
  const a=give(g,1,'八卦阵'),b=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  pick(g,'skill:纵玄')
  pick(g,card(b))
  assert.equal(g.pile.at(-1),b)
  assert.ok(!options(g).some(o=>o.id==='skill:纵玄'))
  pick(g,'end')
  run(g,{k:'discard',card:a})
  pick(g,card(a))
  assert.equal(g.pile.at(-1),a)
  g.players[2].hp--
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:2')
  assert.equal(g.players[2].hp,g.players[2].maxHp)
  assert.ok(g.players[2].equip.includes(a))
  conserved(g)
})

test('身份#394 惴恐 · 胜则本回合只能对自己用牌，败则获得拼点牌并承受普通杀',()=>{
  for(const won of [false,true]){
    const g=board(394)
    const a=contestCard(g,1,won?12:1),b=contestCard(g,2,5),slash=give(g,2,'杀')
    run(g,{k:'startTurn',seat:2})
    pick(g,'invoke')
    pick(g,card(a))
    pick(g,card(b))
    if(won){
      assert.equal(playable(g,2,'杀',[slash]),false)
      assert.equal(g.players[1].hp,3)
    }else{
      if(g.decision?.skillContext?.skill==='求援')pick(g,'pass')
      if(g.decision?.seat===1&&options(g).some(o=>o.id==='pass'))pick(g,'pass')
      assert.ok(g.players[1].hand.includes(b))
      assert.equal(g.players[1].hp,2)
    }
    conserved(g)
  }
})

test('身份#394 求援 · 允许赠桃，不能赠任意杀，拒绝则一同受杀',()=>{
  for(const accepts of [false,true]){
    const g=board(394)
    const peach=give(g,3,'桃'),slash=give(g,3,'火杀'),hp=g.players[3].hp
    run(g,{k:'slash',name:'杀',from:2,to:1,physicals:[]})
    pick(g,'target:3')
    assert.ok(!options(g).some(o=>o.id===card(slash)))
    pick(g,accepts?card(peach):'pass')
    assert.equal(g.players[1].hand.includes(peach),accepts)
    assert.equal(g.players[3].hp,hp-Number(!accepts))
    conserved(g)
  }
})

test('身份#410 忠勇 · 无闪收杀禁用，有闪可收闪赠杀，或赠闪令下一杀增伤且多出一张',()=>{
  for(const action of ['recover','take','give']){
    const g=board(410),p=g.players[1]
    const slash=give(g,1,'杀'),other=give(g,1,'杀'),dodge=action==='recover'?null:give(g,2,'闪')
    run(g,{k:'play',seat:1})
    pick(g,card(slash))
    pick(g,'seat:2')
    if(dodge==null){
      pick(g,'invoke')
      assert.ok(p.hand.includes(slash))
      g.turn.slashes=0
      assert.equal(playable(g,1,'杀',[slash]),false)
      assert.equal(playable(g,1,'杀',[other]),true)
    }else{
      pick(g,card(dodge))
      pick(g,action)
      pick(g,'target:3')
      assert.ok(g.players[3].hand.includes(action==='give'?dodge:slash))
      if(action==='take')assert.ok(p.hand.includes(dodge))
      else{
        const hp=g.players[2].hp
        pick(g,card(other))
        pick(g,'seat:2')
        pick(g,'pass')
        assert.equal(g.players[2].hp,hp-2)
      }
    }
    conserved(g)
  }
})
