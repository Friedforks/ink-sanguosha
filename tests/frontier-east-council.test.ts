import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,options,reload} from './mobile-identity-fixture'
import {conserved,give,run,pick} from '../game/card-test-support'
import {moveToHand} from '../game/shared'

test('身份#361 承诏 · 只在累计两张手牌后可拼点，平局不出杀，胜时远程无视藤甲',()=>{
  for(const rank of [4,9]){
    let g=board(361)
    g.active=2
    const a=contestCard(g,1,rank),b=contestCard(g,3,4),hp=g.players[3].hp
    give(g,3,'藤甲','equip')
    moveToHand(g,1,g.pile.at(-1)!)
    run(g,{k:'endPhase',seat:2})
    assert.equal(g.decision,null)
    moveToHand(g,1,g.pile.at(-1)!)
    run(g,{k:'endPhase',seat:2})
    pick(g,'target:3')
    pick(g,card(a))
    assert.ok(g.players[1].hand.includes(a))
    g=reload(g)
    pick(g,card(b))
    assert.equal(g.players[3].hp,hp-Number(rank>4))
    assert.ok(g.discard.includes(a)&&g.discard.includes(b))
    assert.equal(g.turn.slashes,0)
    conserved(g)
  }
})

test('身份#375 威风 · 首次用杀结算后留惧，同名伤害增加，异名取牌，准备时移除',()=>{
  for(const name of ['杀','决斗','准备']){
    const g=board(375),p=g.players[2],hp=p.hp
    const slash=give(g,1,'杀'),peach=give(g,2,'桃')
    run(g,{k:'play',seat:1})
    pick(g,card(slash))
    assert.equal(p.hp,hp)
    pick(g,'seat:2')
    assert.equal(p.hp,hp-1)
    pick(g,'target:2')
    assert.deepEqual(p.flags.eastFear,{source:1,name:'杀'})
    pick(g,'end')
    if(name==='准备')run(g,{k:'turnPreparation',seat:1})
    else run(g,{k:'damage',from:3,to:2,name,n:1})
    if(name==='决斗')pick(g,'hand')
    assert.equal(p.flags.eastFear,undefined)
    assert.equal(g.players[1].hand.includes(peach),name==='决斗')
    assert.equal(p.hp,hp-(name==='杀'?3:name==='决斗'?2:1))
    conserved(g)
  }
})

test('身份#389 胆守 · 其他角色未指定时自动摸牌，被两次指定可支付两张牌反击',()=>{
  for(const action of ['no','pay','pass']){
    const g=board(389),p=g.players[1],hp=g.players[2].hp
    g.active=2
    const a=give(g,1,'桃'),b=give(g,1,'青釭剑','equip')
    if(action!=='no')for(let j=0;j<2;j++)
      run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[],black:false})
    run(g,{k:'endPhase',seat:2})
    if(action==='no')assert.equal(p.hand.length,2)
    else{
      pick(g,card(a))
      assert.ok(p.hand.includes(a)&&p.equip.includes(b))
      pick(g,action==='pay'?card(b):'pass')
      assert.equal(g.discard.includes(a),action==='pay')
      assert.equal(g.discard.includes(b),action==='pay')
    }
    assert.equal(g.players[2].hp,hp-Number(action==='pay'))
    conserved(g)
  }
})

test('身份#392 精策 · 使用和响应进入弃牌堆均计数，置入装备区与普通弃置均不计',()=>{
  for(const hp of [2,3]){
    const g=board(392)
    g.players[1].hp=hp
    const gear=give(g,1,'青釭剑'),slash=give(g,1,'杀'),dodge=give(g,2,'闪'),spare=give(g,1,'桃')
    run(g,{k:'discard',card:spare},{k:'play',seat:1})
    pick(g,card(gear))
    pick(g,card(slash))
    pick(g,'seat:2')
    pick(g,card(dodge))
    pick(g,'end')
    run(g,{k:'endPhase',seat:1})
    if(hp===2)pick(g,'invoke')
    assert.equal(g.players[1].hand.length,hp===2?2:0)
    assert.ok(g.players[1].equip.includes(gear))
    conserved(g)
  }
})

test('身份#437 秉清 · 重复花色不触发，二三四种分别摸二、弃判定牌、造成伤害',()=>{
  const g=board(437),hp=g.players[3].hp
  const weapon=give(g,1,'青釭剑'),armor=give(g,1,'八卦阵','hand','梅花'),horse=give(g,1,'的卢')
  const wine=give(g,1,'酒','hand','方块'),draw=give(g,1,'无中生有'),judge=give(g,2,'乐不思蜀','judge')
  run(g,{k:'play',seat:1})
  pick(g,card(weapon))
  pick(g,card(armor))
  pick(g,'target:2')
  assert.equal(g.players[2].hand.length,2)
  pick(g,card(horse))
  assert.equal(g.decision?.skillContext?.skill,undefined)
  pick(g,card(wine))
  pick(g,'target:2')
  pick(g,card(judge))
  assert.ok(g.discard.includes(judge))
  pick(g,card(draw))
  assert.ok(!options(g).some(o=>o.id==='target:1'))
  pick(g,'target:3')
  assert.equal(g.players[3].hp,hp-1)
  conserved(g)
})

test('身份#496 邀名 · 取消不花费，交替返还，零次禁用，受伤后补充并最多四次',()=>{
  const g=board(496),f=g.players[1].flags
  const gear=give(g,2,'青釭剑','equip')
  give(g,2,'桃')
  run(g,{k:'play',seat:1})
  pick(g,'skill:邀名')
  pick(g,'pass')
  for(const action of ['draw','cut','draw']){
    pick(g,'skill:邀名')
    pick(g,action)
    pick(g,action==='draw'?'target:1':'target:2')
    if(action==='cut'){
      pick(g,card(gear))
      assert.equal(f.eastFame,1)
      assert.equal(f.eastLastFame,undefined)
      assert.ok(g.discard.includes(gear))
    }
  }
  assert.equal(f.eastFame,0)
  assert.ok(!options(g).some(o=>o.id==='skill:邀名'))
  pick(g,'end')
  for(const n of [2,3]){
    g.players[1].hp=4
    run(g,{k:'damage',from:2,to:1,n,name:'杀'})
    pick(g,'pass')
    assert.equal(f.eastFame,n===2?2:4)
  }
  conserved(g)
})
