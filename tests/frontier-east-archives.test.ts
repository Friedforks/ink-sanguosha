import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,options,reload,top} from './mobile-identity-fixture'
import {find,conserved,give,run,pick} from '../game/card-test-support'
import {playable} from '../game/cards'
import {view} from '../game/engine'

test('身份#350 表召 · 暗置，任意同点数牌入弃牌堆时失去体力，留至准备阶段改为回复并摸三',()=>{
  for(const intact of [true,false]){
    let g=board(350)
    const note=contestCard(g,1,5),cost=contestCard(g,3,5)
    run(g,{k:'endPhase',seat:1})
    assert.ok(g.decision?.privateToActor)
    pick(g,card(note))
    g=reload(g)
    assert.deepEqual(g.players[1].flags.eastMemorial,[note])
    assert.doesNotMatch(JSON.stringify(view(g,3)),/表召 · 选择一张牌/)
    if(intact){
      g.players[2].hp--
      run(g,{k:'startTurn',seat:1})
      pick(g,'target:2')
      assert.equal(g.players[2].hand.length,3)
      assert.equal(g.players[2].hp,g.players[2].maxHp)
    }else{
      run(g,{k:'discard',card:cost})
      assert.equal(g.players[1].hp,2)
    }
    assert.ok(g.discard.includes(note))
    assert.equal(g.players[1].flags.eastMemorial,undefined)
    conserved(g)
  }
})

test('身份#350 业仇 · 只有已损失至少两点体力者可选，每回合末失去一点，自己的回合开始清除',()=>{
  const g=board(350)
  g.players[2].hp--
  g.players[4].hp=2
  run(g,{k:'damage',from:3,to:1,name:'杀',n:3})
  assert.ok(!options(g).some(o=>o.id==='target:2'))
  pick(g,'target:4')
  run(g,{k:'nextTurn',seat:1})
  assert.equal(g.players[4].hp,1)
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:4})
  assert.equal(g.players[4].flags.eastFeud,undefined)
  conserved(g)
})

test('身份#352 图南 · 仅目标可见牌堆顶，原牌无距离限制或以普通杀使用',()=>{
  for(const attack of [false,true]){
    const g=board(352),id=find(g,attack?'桃':'顺手牵羊'),gift=give(g,4,'桃')
    top(g,id)
    run(g,{k:'play',seat:1})
    pick(g,'skill:图南')
    pick(g,'target:2')
    assert.equal(g.decision?.seat,2)
    assert.ok(g.decision?.privateToActor)
    assert.deepEqual(g.decision?.skillContext?.revealed,[id])
    pick(g,attack?'slash':'use')
    if(attack){
      const hp=g.players[3].hp
      pick(g,'seat:3')
      assert.equal(g.players[3].hp,hp-1)
      assert.equal(g.turn.slashes,0)
    }else{
      pick(g,'seat:4')
      pick(g,'hand')
      assert.ok(g.players[2].hand.includes(gift))
    }
    assert.ok(g.discard.includes(id))
    assert.ok(!options(g).some(o=>o.id==='skill:图南'))
    conserved(g)
  }
})

test('身份#352 闭境 · 回合外失去令行动者额外弃二，留至准备则自行弃置',()=>{
  for(const lose of [false,true]){
    const g=board(352),id=give(g,1,'杀')
    run(g,{k:'endPhase',seat:1})
    pick(g,card(id))
    if(lose){
      g.active=2
      give(g,2,'桃')
      give(g,2,'闪')
      run(g,{k:'discard',card:id},{k:'discardPhase',seat:2})
      assert.equal(g.players[2].hand.length,0)
    }else{
      run(g,{k:'startTurn',seat:1})
      assert.equal(g.players[1].flags.eastClosed,undefined)
    }
    assert.ok(g.discard.includes(id))
    conserved(g)
  }
})

test('身份#355 通渠 · 开局自带渠，耗体力增渠，持有者多摸后交装备立即使用，濒死清除',()=>{
  const g=board(355),p=g.players[1]
  assert.equal(p.flags.eastCanal,true)
  const gear=find(g,'青釭剑')
  top(g,gear)
  run(g,{k:'startTurn',seat:1})
  pick(g,'target:2')
  assert.equal(p.hp,3)
  assert.equal(p.hand.length,3)
  assert.equal(g.players[2].flags.eastCanal,true)
  pick(g,'target:2')
  pick(g,card(gear))
  assert.ok(g.players[2].equip.includes(gear))
  g.stack=[]
  pick(g,'end')
  run(g,{k:'damage',from:1,to:2,n:4,name:'杀'})
  assert.equal(g.players[2].flags.eastCanal,undefined)
  conserved(g)
})

test('身份#355 挽澜 · 仅致命伤害可用，结算藤甲加成后防止或照常进入濒死',()=>{
  for(const action of ['invoke','pass']){
    const g=board(355),a=give(g,1,'青釭剑','equip'),b=give(g,1,'八卦阵','equip')
    give(g,2,'藤甲','equip')
    run(g,{k:'damage',from:3,to:2,name:'决斗',n:2})
    assert.equal(g.decision,null)
    run(g,{k:'damage',from:3,to:2,name:'火攻',n:1,nature:'fire'})
    pick(g,action)
    if(action==='invoke'){
      assert.ok(g.discard.includes(a)&&g.discard.includes(b))
      assert.equal(g.players[2].hp,2)
    }else{
      assert.equal(g.players[2].alive,false)
      assert.equal(g.players[2].hp,0)
      assert.equal(g.players[1].equip.length,2)
    }
    conserved(g)
  }
})

test('身份#362 度断 · 重铸后使用者选择摸牌取消或弃置令其不能闪，回合仅一次',()=>{
  for(const how of ['draw','cut']){
    const g=board(362)
    const a=give(g,1,'杀'),b=give(g,2,'桃')
    give(g,1,'闪')
    g.active=2
    run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[]})
    pick(g,card(a))
    assert.equal(g.decision?.seat,2)
    pick(g,how)
    assert.equal(g.players[2].hand.length,how==='draw'?3:0)
    assert.equal(g.players[1].hp,how==='draw'?3:2)
    assert.equal(g.players[1].hand.length,2)
    assert.equal(g.discard.includes(b),how==='cut')
    run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[]})
    assert.notEqual(g.decision?.skillContext?.skill,'度断')
    conserved(g)
  }
})

test('身份#362 共损 · 双方同名手牌无法使用打出或弃置，回合开始解禁',()=>{
  const g=board(362)
  const a=give(g,1,'桃'),b=give(g,1,'闪'),one=give(g,1,'杀'),two=give(g,2,'火杀')
  run(g,{k:'play',seat:1})
  pick(g,card(a))
  pick(g,card(b))
  pick(g,'target:2')
  pick(g,'name:杀')
  assert.equal(playable(g,1,'杀',[one]),false)
  assert.equal(playable(g,2,'火杀',[two]),false)
  pick(g,'end')
  run(g,{k:'response',seat:2,from:3,name:'杀',prompt:'打出杀',success:[],failure:[],respondOnly:true})
  assert.equal(g.decision,null)
  g.players[2].hp=1
  const other=give(g,2,'闪')
  run(g,{k:'discardPhase',seat:2})
  assert.deepEqual(options(g).map(o=>o.id),[card(other)])
  pick(g,card(other))
  run(g,{k:'startTurn',seat:1})
  assert.ok(playable(g,2,'火杀',[two]))
  conserved(g)
})

test('身份#376 锦帆/射却 · 铃花色互斥，响应和远射均补同花色牌且无视藤甲',()=>{
  let g=board(376)
  const slash=give(g,1,'杀','hand','梅花'),other=give(g,1,'的卢'),dodge=give(g,1,'闪')
  give(g,3,'藤甲','equip')
  run(g,{k:'discardPhase',seat:1})
  pick(g,card(slash))
  assert.ok(!options(g).some(o=>o.id===card(other)))
  pick(g,card(dodge))
  g=reload(g)
  assert.deepEqual(g.players[1].flags.eastBells,[slash,dodge])
  run(g,{k:'slash',name:'杀',from:2,to:1,physicals:[]})
  pick(g,'bell:'+dodge)
  const p=g.players[1],foe=g.players[3],hp=foe.hp
  assert.equal(p.hp,4)
  assert.equal(g.cards[p.hand.at(-1)!].suit,g.cards[dodge].suit)
  run(g,{k:'startTurn',seat:3})
  pick(g,card(slash))
  assert.equal(foe.hp,hp-1)
  assert.equal(g.cards[p.hand.at(-1)!].suit,'梅花')
  assert.deepEqual(p.flags.eastBells,[])
  conserved(g)
})

test('身份#406 定品/法恩 · 红桃返还类别，黑色摸牌并禁重复目标，方块翻面与连环触发法恩',()=>{
  const g=board(406)
  const a=give(g,1,'杀'),b=give(g,1,'桃'),c=give(g,1,'青釭剑')
  top(g,find(g,'桃','红桃'),find(g,'杀','梅花'))
  run(g,{k:'play',seat:1})
  for(const id of [a,b]){
    pick(g,'skill:定品')
    pick(g,card(id))
    pick(g,'target:2')
  }
  assert.equal(g.players[2].hand.length,3)
  top(g,find(g,'桃','方块'))
  pick(g,'skill:定品')
  pick(g,card(c))
  assert.ok(!options(g).some(o=>o.id==='target:2'))
  pick(g,'target:3')
  assert.equal(g.players[1].flags.flipped,true)
  pick(g,'invoke')
  assert.equal(g.players[1].hand.length,1)
  pick(g,'end')
  const chain=give(g,2,'铁索连环')
  run(g,{k:'cardCommit',name:'铁索连环',from:2,costs:[chain],chosen:[3]})
  pick(g,'invoke')
  assert.equal(g.players[3].hand.length,1)
  conserved(g)
})
