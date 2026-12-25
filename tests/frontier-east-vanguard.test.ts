import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,reload,top} from './mobile-identity-fixture'
import {give,pick,run,conserved,find} from '../game/card-test-support'
import {targets,playable} from '../game/cards'
import {getDecision,view} from '../game/engine'
import {fireHandLimit} from '../game/fire'

test('身份#390 盗戟 · 取消无代价，换武器后对原主造成伤害，防具不造成伤害',()=>{
  for(const equip of ['青釭剑','八卦阵']){
    const g=board(390),recipient=g.players[1],victim=g.players[2]
    const cost=give(g,1,'无中生有'),basic=give(g,1,'桃'),gear=give(g,2,equip,'equip')
    const before=victim.hp
    run(g,{k:'play',seat:1})
    pick(g,'skill:盗戟')
    assert.ok(!options(g).some(o=>o.id===card(basic)))
    pick(g,card(cost))
    pick(g,'pass')
    assert.ok(recipient.hand.includes(cost))
    pick(g,'skill:盗戟')
    pick(g,card(cost))
    pick(g,'target:2')
    pick(g,card(gear))
    assert.equal(victim.hp,before-Number(equip==='青釭剑'))
    assert.ok(recipient.equip.includes(gear))
    assert.ok(g.discard.includes(cost))
    assert.ok(!options(g).some(o=>o.id==='skill:盗戟'))
    conserved(g)
  }
})

test('身份#353 浮海 · 暗选独立保密，揭晓按下家连续相同结果结算',()=>{
  for(const [votes,n] of [[[0,0,1,0],2],[[1,0,0,0],0],[[1,1,1,1],4]] as const){
    let g=board(353)
    run(g,{k:'play',seat:1})
    pick(g,'skill:浮海')
    for(const [i,v] of votes.entries()){
      assert.equal(getDecision(g)!.seat,(i+2)%5)
      assert.equal(g.decision?.privateToActor,true)
      assert.doesNotMatch(JSON.stringify(view(g,1)),/潮起|潮落/)
      g=reload(g)
      pick(g,'tide:'+v)
    }
    assert.equal(g.players[1].hand.length,n)
    assert.ok(g.log.some(row=>/潮起|潮落/.test(row)))
    assert.ok(!options(g).some(o=>o.id==='skill:浮海'))
    conserved(g)
  }
})

test('身份#369 将驰 · 出牌阶段开始二选一，禁杀与额外远程出杀分离',()=>{
  for(const choice of ['draw','ride']){
    const g=board(369)
    const cost=give(g,1,'桃'),slash=give(g,1,'杀')
    run(g,{k:'playPhase',seat:1})
    pick(g,choice)
    if(choice==='ride'){
      pick(g,card(cost))
      assert.ok(g.discard.includes(cost))
      assert.ok(targets(g,1,'杀',[slash]).includes(3))
      g.turn.slashes=1
      assert.ok(playable(g,1,'杀',[slash]))
      g.turn.slashes=2
      assert.ok(!playable(g,1,'杀',[slash]))
    }else{
      assert.equal(g.players[1].hand.length,3)
      assert.ok(!playable(g,1,'杀',[slash]))
      pick(g,'end')
      run(g,{k:'discardPhase',seat:1})
      assert.ok(playable(g,1,'杀',[slash]))
    }
    conserved(g)
  }
})

test('身份#377 治严 · 补牌禁指定他人，超额手牌可成组转交且不会重复发动',()=>{
  const g=board(377)
  const slash=give(g,1,'杀'),aoe=give(g,1,'南蛮入侵')
  g.players[1].hp=2
  run(g,{k:'play',seat:1})
  pick(g,'skill:治严')
  assert.equal(g.players[1].hand.length,4)
  assert.ok(!playable(g,1,'杀',[slash])&&!playable(g,1,'南蛮入侵',[aoe]))
  pick(g,'skill:治严:give')
  pick(g,'target:2')
  pick(g,card(slash))
  assert.ok(g.players[1].hand.includes(slash))
  pick(g,card(aoe))
  assert.deepEqual(g.players[2].hand,[slash,aoe])
  assert.ok(!options(g).some(o=>o.id.startsWith('skill:治严')))
  conserved(g)
})

test('身份#378 知略 · 失去体力，移动场上牌或摸牌远程出杀，不占用杀次数',()=>{
  for(const choice of ['move','draw']){
    const g=board(378)
    const gear=give(g,3,'八卦阵','equip')
    run(g,{k:'play',seat:1})
    pick(g,'skill:知略')
    pick(g,choice)
    if(choice==='move'){
      pick(g,'move:'+gear)
      pick(g,'target:1')
      assert.ok(g.players[1].equip.includes(gear))
    }else{
      const hp=g.players[4].hp
      pick(g,'target:4')
      assert.equal(g.players[1].hand.length,1)
      assert.equal(g.players[4].hp,hp-1)
      assert.equal(g.turn.slashes,0)
    }
    assert.equal(g.players[1].hp,3)
    assert.equal(fireHandLimit(g,1),4)
    conserved(g)
  }
})

test('身份#307 烈弓 · 点数扩大射程，手牌判定禁闪与体力判定增伤分别生效',()=>{
  for(const hp of [3,4]){
    const g=board(307)
    g.players[1].hp=hp
    g.players[3].hp=3
    const slash=give(g,1,'杀')
    give(g,1,'桃')
    give(g,3,'闪')
    assert.ok(targets(g,1,'杀',[slash]).includes(3))
    run(g,{k:'play',seat:1})
    pick(g,card(slash))
    pick(g,'seat:3')
    pick(g,'invoke')
    assert.equal(g.players[3].hp,hp===3?1:2)
    assert.equal(g.players[3].hand.length,1)
    conserved(g)
  }
})

test('身份#309 神速 · 第三项翻面跳过弃牌，不损失手牌且杀无距离限制',()=>{
  const g=board(309)
  for(let i=0;i<5;i++)give(g,1,'杀')
  const hp=g.players[3].hp
  run(g,{k:'discardPhase',seat:1})
  pick(g,'target:3')
  assert.equal(g.players[1].flags.flipped,true)
  assert.equal(g.players[1].hand.length,5)
  assert.equal(g.players[3].hp,hp-1)
  conserved(g)
})

test('身份#303 缮甲 · 失去装备抵扣弃牌费用，不弃基本和锦囊后远程出杀',()=>{
  const g=board(303)
  const gear=[give(g,1,'八卦阵','equip'),give(g,1,'青釭剑','equip')]
  const weapon=find(g,'丈八蛇矛')
  top(g,weapon)
  run(g,{k:'discard',cards:gear},{k:'play',seat:1})
  pick(g,'skill:缮甲')
  pick(g,card(weapon))
  const hp=g.players[3].hp
  pick(g,'target:3')
  assert.equal(g.players[1].hand.length,2)
  assert.equal(g.players[3].hp,hp-1)
  assert.equal(g.turn.slashes,0)
  assert.ok(!options(g).some(o=>o.id==='skill:缮甲'))
  conserved(g)
})
