import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,draft,options,reload} from './mobile-identity-fixture'
import {conserved,give,run,pick} from '../game/card-test-support'
import {playable} from '../game/cards'
import {view} from '../game/engine'
import {red} from '../game/shared'

test('身份#382 备诛 · 私看后先后使用元素杀和普通杀，按实际受伤摸牌，不占当前角色次数',()=>{
  let g=board(382)
  const fire=give(g,3,'火杀'),slash=give(g,3,'杀')
  run(g,{k:'play',seat:1})
  pick(g,'skill:备诛')
  pick(g,'target:3')
  assert.equal(g.decision?.privateToActor,true)
  assert.deepEqual(g.decision?.skillContext?.revealed,[fire,slash])
  assert.doesNotMatch(JSON.stringify(view(g,4)),/的手牌 · /)
  g=reload(g)
  pick(g,'continue')
  if(g.decision?.options.some(o=>o.id==='pass'))pick(g,'pass')
  assert.equal(g.players[1].hand.length,2)
  assert.equal(g.players[1].hp,2)
  assert.ok(g.discard.includes(fire)&&g.discard.includes(slash))
  assert.equal(g.turn.slashes,0)
  assert.ok(!options(g).some(o=>o.id==='skill:备诛'))
  conserved(g)
})

test('身份#382 备诛 · 无杀时弃置并可送杀，取消不泄露或消耗次数',()=>{
  const g=board(382)
  const peach=give(g,2,'桃')
  run(g,{k:'play',seat:1})
  pick(g,'skill:备诛')
  pick(g,'pass')
  pick(g,'skill:备诛')
  assert.ok(!options(g).some(o=>o.id==='target:3'))
  pick(g,'target:2')
  pick(g,'continue')
  pick(g,card(peach))
  pick(g,'give')
  assert.ok(g.discard.includes(peach))
  assert.equal(g.players[2].hand.length,1)
  assert.match(g.cards[g.players[2].hand[0]].name,/杀$/)
  conserved(g)
})

test('身份#404 合击 · 红杀与决斗后可用手牌远程追加，不占次数并获红牌，黑杀无效',()=>{
  for(const kind of ['红桃','黑桃','决斗']){
    const g=board(404),hp=g.players[3].hp
    const lead=kind==='决斗'?give(g,2,'决斗'):give(g,2,'杀','hand',kind)
    const follow=give(g,1,'雷杀')
    g.active=2
    g.turn.slashes=1
    run(g,{k:'cardCommit',from:2,name:g.cards[lead].name,costs:[lead],chosen:[3]})
    const quota=g.turn.slashes
    assert.equal(g.players[3].hp,hp-1)
    if(kind==='黑桃')assert.equal(g.decision,null)
    else{
      pick(g,card(follow))
      assert.equal(g.players[3].hp,hp-2)
      assert.equal(g.players[1].hand.length,1)
      assert.ok(red(g,g.players[1].hand[0]))
      assert.equal(g.turn.slashes,quota)
    }
    conserved(g)
  }
})

test('身份#407 殉义 · 实际开局结义、互伤排除、第三人交战按点数摸弃，死亡可转交',()=>{
  const g=draft({1:407})
  pick(g,'target:2')
  assert.equal(g.players[1].flags.eastHonor,2)
  g.stack=[]
  g.decision=null
  g.active=1
  g.phase='出牌阶段'
  g.turn={slashes:0}
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
  const harm=(from:number,to:number,n:number)=>run(g,{k:'damage',from,to,n,name:'杀'})
  harm(1,2,1)
  assert.equal(g.players[1].hand.length+g.players[2].hand.length,0)
  harm(1,3,2)
  assert.equal(g.players[2].hand.length,2)
  harm(4,1,2)
  assert.equal(g.players[2].hand.length,0)
  harm(2,4,1)
  assert.equal(g.players[1].hand.length,1)
  const id=g.players[1].hand[0]
  harm(3,2,1)
  assert.ok(g.discard.includes(id))
  harm(3,2,2)
  assert.equal(g.players[2].alive,false)
  assert.ok(!options(g).some(o=>o.id==='target:2'))
  pick(g,'target:4')
  assert.equal(g.players[1].flags.eastHonor,4)
  conserved(g)
})

test('身份#409 天算 · 暗增签与五类结果，护甲后限伤、禁桃酒及下回合到期',()=>{
  for(const [i,seed] of [1250,5000,8000,11500,14700,16000].entries()){
    let g=board(409)
    const target=2,lot=i===5?2:i
    const armor=give(g,target,'藤甲','equip'),peach=give(g,target,'桃'),wine=give(g,target,'酒')
    run(g,{k:'play',seat:1})
    pick(g,'skill:天算')
    assert.equal(g.decision?.privateToActor,true)
    assert.doesNotMatch(JSON.stringify(view(g,2)),/暗中加一枚/)
    g=reload(g)
    g.rng=seed
    pick(g,i===5?'lot:2':'fair')
    pick(g,'target:2')
    assert.equal(g.players[target].flags.eastLot.lot,lot)
    if(lot===0){
      assert.equal(g.decision?.privateToActor,true)
      pick(g,card(peach))
      assert.ok(g.players[1].hand.includes(peach))
    }
    if(lot===1){
      pick(g,card(armor))
      assert.ok(g.players[1].hand.includes(armor))
    }
    assert.ok(!options(g).some(o=>o.id==='skill:天算'))
    pick(g,'end')
    const p=g.players[target],hp=p.hp,n=p.hand.length
    run(g,{k:'damage',from:4,to:target,n:2,name:'天雷'})
    assert.equal(p.hp,hp-[0,1,1,3,3][lot])
    assert.equal(p.hand.length,n+Number(lot===1))
    if(lot===2)assert.ok(g.events?.some(e=>e.type==='damage'&&e.to===2&&e.nature==='fire'))
    if(lot===4){
      assert.equal(playable(g,2,'桃',[peach]),false)
      assert.equal(playable(g,2,'酒',[wine]),false)
      run(g,{k:'response',seat:2,dyingSeat:2,name:'桃',success:[],failure:[],prompt:'自救'})
      assert.equal(g.decision,null)
    }
    run(g,{k:'startTurn',seat:1})
    assert.equal(p.flags.eastLot,undefined)
    conserved(g)
  }
})
