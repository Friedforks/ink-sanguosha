import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,options,top} from './mobile-identity-fixture'
import {conserved,find,give,run,pick} from '../game/card-test-support'
import {playable} from '../game/cards'
import {moveToHand} from '../game/shared'
import {ruleFor} from '../game/military'

test('身份#413 博名/恶荐 · 同类触发一次，选择受伤或展示弃光，每阶段两次后结束摸一',()=>{
  for(const action of ['hurt','discard']){
    const g=board(413),hp=g.players[2].hp
    const a=give(g,1,'杀'),b=give(g,1,'桃'),old=give(g,2,'闪')
    run(g,{k:'play',seat:1})
    for(const id of [a,b]){
      pick(g,'skill:博名')
      pick(g,card(id))
      pick(g,'target:2')
      if(id===a)pick(g,action)
    }
    assert.equal(g.players[2].hp,hp-Number(action==='hurt'))
    assert.equal(g.discard.includes(old)&&g.discard.includes(a),action==='discard')
    assert.ok(!options(g).some(o=>o.id==='skill:博名'))
    pick(g,'end')
    run(g,{k:'endPhase',seat:1})
    assert.equal(g.players[1].hand.length,1)
    conserved(g)
  }
})

test('身份#414 舍裔/天音 · 仅保护体力更少者，按本人当前体力给牌，结束只补未用牌类',()=>{
  const g=board(414),p=g.players[1]
  const blade=give(g,1,'青釭剑'),a=give(g,1,'桃'),b=give(g,1,'闪')
  run(g,{k:'cardCommit',from:1,name:'青釭剑',costs:[blade],chosen:[]})
  g.players[2].hp=2
  run(g,{k:'damage',from:3,to:2,n:3,name:'杀'})
  pick(g,'invoke')
  pick(g,card(a))
  pick(g,card(b))
  pick(g,card(blade))
  assert.deepEqual(g.players[2].hand,[a,b,blade])
  assert.equal(g.players[2].hp,2)
  run(g,{k:'damage',from:3,to:2,n:1,name:'杀'},{k:'endPhase',seat:1})
  assert.equal(g.players[2].hp,1)
  assert.equal(p.hand.length,2)
  assert.ok(p.hand.some(i=>ruleFor(g.cards[i].name).type==='基本'))
  assert.ok(p.hand.some(i=>['延时','锦囊'].includes(ruleFor(g.cards[i].name).type)))
  conserved(g)
})

test('身份#419 知命 · 准备与弃牌末分别摸一，允许置顶与放弃，私有牌序正确',()=>{
  const g=board(419)
  const a=find(g,'青釭剑')
  top(g,a)
  run(g,{k:'packAfterDiscard',seat:1})
  pick(g,card(a))
  assert.equal(g.pile.at(-1),a)
  run(g,{k:'startTurn',seat:1})
  pick(g,'pass')
  assert.ok(g.players[1].hand.includes(a))
  assert.equal(g.players[1].hand.length,3)
  conserved(g)
})

test('身份#419 星卜 · 三红额外摸二和加杀，两红减杀跳弃牌，无红准备弃手牌',()=>{
  for(const reds of [0,2,3]){
    const g=board(419)
    const ids=g.pile.filter(i=>['红桃','方块'].includes(g.cards[i].suit)).slice(0,reds)
    ids.push(...g.pile.filter(i=>['梅花','黑桃'].includes(g.cards[i].suit)).slice(0,3-reds))
    const slash=give(g,3,'杀')
    top(g,...ids)
    run(g,{k:'endPhase',seat:1})
    pick(g,'invoke')
    pick(g,'target:3')
    run(g,{k:'startTurn',seat:3})
    assert.equal(g.players[3].hand.length,reds===3?5:reds===2?3:2)
    if(reds===3)g.turn.slashes=1
    if(reds===0)assert.ok(g.discard.includes(slash))
    else assert.equal(playable(g,3,'杀',[slash]),reds===3)
    if(reds===2){
      g.stack=[]
      pick(g,'end')
      for(let i=0;i<3;i++)give(g,3,'闪')
      run(g,{k:'discardPhase',seat:3})
      assert.equal(g.decision,null)
      assert.equal(g.players[3].hand.length,6)
    }
    conserved(g)
  }
})

test('身份#423 毅烈/奋命 · 双选付一点体力，连环或取牌；杀被闪抵消摸一且可再出杀',()=>{
  for(const linked of [false,true]){
    const g=board(423),p=g.players[1]
    g.players[3].hp=3
    g.players[3].flags.chained=linked
    const target=give(g,3,'桃'),a=give(g,1,'杀'),b=give(g,1,'杀'),d=give(g,2,'闪')
    run(g,{k:'play',seat:1})
    pick(g,'both')
    assert.equal(p.hp,3)
    pick(g,'skill:奋命')
    pick(g,'target:3')
    if(linked)pick(g,'hand')
    assert.equal(p.hand.includes(target),linked)
    assert.ok(g.players[3].flags.chained)
    const n=p.hand.length
    pick(g,card(a))
    pick(g,'seat:2')
    pick(g,card(d))
    assert.equal(p.hand.length,n)
    assert.ok(playable(g,1,'杀',[b]))
    conserved(g)
  }
})

test('身份#425 躁厉 · 旧手牌禁用，回合内新牌可用；厉上限四，移除后换牌并失体力',()=>{
  const g=board(425),p=g.players[1]
  const old=give(g,1,'杀')
  assert.equal(playable(g,1,'杀',[old]),false)
  for(const name of ['青釭剑','八卦阵','的卢','仁王盾','藤甲']){
    const id=find(g,name)
    moveToHand(g,1,id)
    assert.ok(playable(g,1,name,[id]))
    run(g,{k:'cardCommit',from:1,costs:[id],chosen:[],name})
  }
  assert.equal(p.flags.eastRage,4)
  run(g,{k:'startTurn',seat:1})
  pick(g,card(old))
  pick(g,'done')
  assert.equal(p.flags.eastRage,0)
  assert.equal(p.hand.length,7)
  assert.equal(p.hp,3)
  assert.ok(g.discard.includes(old))
  conserved(g)
})

test('身份#426 峻攻/等力 · 同体力指定目标后可摸，首杀闪避后费用增加，命中本回合封锁',()=>{
  const g=board(426),p=g.players[1]
  const a=give(g,1,'桃'),d=give(g,3,'闪')
  run(g,{k:'play',seat:1})
  pick(g,'skill:峻攻')
  pick(g,'discard')
  pick(g,card(a))
  pick(g,'target:3')
  pick(g,'invoke')
  assert.equal(p.hand.length,1)
  pick(g,card(d))
  pick(g,'skill:峻攻')
  assert.ok(!options(g).some(o=>o.id==='discard'))
  pick(g,'life')
  pick(g,'target:3')
  assert.equal(p.hp,2)
  assert.equal(g.players[3].hp,3)
  assert.equal(g.turn.slashes,0)
  assert.ok(!options(g).some(o=>o.id==='skill:峻攻'))
  conserved(g)
})
