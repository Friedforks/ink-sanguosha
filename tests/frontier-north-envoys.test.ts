import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { discard,moveToHand,remove } from '../game/shared'
import { view } from '../game/engine'
import { kindOf } from '../game/expansions/frontier/north/envoys'
import { fireHandLimit } from '../game/fire'

test('身份#559 征建/众斥 · 同一角色反复上交仅计一人，奇数局三人交牌升级并承受杀增伤',()=>{
  const g=arena(559)
  run(g,{k:'deal'})
  pick(g,'law:0')
  g.players[0].hp=1
  for(const seat of [1,1,2,3]){
    g.active=seat
    run(g,{k:'playPhase',seat})
    const gift=g.players[seat].hand[0]
    choose(g,'end','card:'+gift,'pass')
    assert.ok(g.players[0].hand.includes(gift))
    assert.equal(!!g.players[0].flags.northDissent,seat===3)
  }
  assert.equal(g.players[0].hp,3)
  run(g,{k:'damage',to:0,from:1,n:1,name:'杀'})
  assert.equal(g.players[0].hp,1)
  g.active=4
  run(g,{k:'playPhase',seat:4})
  choose(g,'end','invoke','law:1')
  assert.equal(g.players[4].hp,3)
  assert.equal(g.players[0].flags.northReq,'获得牌')
  conserved(g)
})
test('身份#559 征建 · 满足获得牌要求后不追缴',()=>{
  const g=arena(559)
  run(g,{k:'deal'})
  pick(g,'law:1')
  g.active=1
  const a=give(g,1,'无中生有')
  run(g,{k:'playPhase',seat:1})
  pick(g,'card:'+a)
  while(g.decision&&g.decision.options.some(o=>o.id==='pass'))pick(g,'pass')
  pick(g,'end')
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hand.length,4)
  conserved(g)
})

test('身份#566 苦谏 · 标两张牌，打出一张摸二，弃另一张时双方各弃一',()=>{
  const g=arena(566),a=give(g,0,'闪'),b=give(g,0,'桃')
  run(g,{k:'play',seat:0})
  pick(g,'skill:苦谏')
  batch(g,a,b)
  choose(g,'target:1','end')
  assert.equal(g.players[1].hand.length,2)
  run(g,{k:'response',seat:1,name:'闪',success:[],failure:[]})
  pick(g,'card:'+a)
  assert.deepEqual(g.players.slice(0,2).map(p=>p.hand.length),[2,3])
  discard(g,b)
  run(g)
  choose(g,'card:'+g.players[0].hand[0],'card:'+g.players[1].hand[0])
  assert.deepEqual(g.players.slice(0,2).map(p=>p.hand.length),[1,1])
  conserved(g)
})
test('身份#566 睿敛 · 轮初指定自己，回合末只有实际弃过的类别可以选择',()=>{
  const g=arena(566)
  for(let i=0;i<4;i++)give(g,0,'杀')
  run(g,{k:'startTurn',seat:0})
  choose(g,'target:0','end')
  for(let i=0;i<3;i++)pick(g,'card:'+g.players[0].hand[0])
  assert.deepEqual(ids(g),['kind:基本','pass'])
  pick(g,'kind:基本')
  assert.equal(g.players[0].hand.length,5)
  assert.equal(g.discard.length,1)
  conserved(g)
})

test('身份#569 明任/贞良 · 任只在本人面板可见，按体力差弃同色牌，回合外其他人响应后翻回阳',()=>{
  const g=arena(569)
  let p=g.players[0]
  const ren=give(g,0,'闪'),a=give(g,0,'闪'),b=give(g,0,'闪')
  run(g,{k:'deal'})
  assert.equal(p.hand.length,9)
  pick(g,'card:'+ren)
  assert.equal(p.flags.ren,ren)
  assert.equal(p.hand.length,8)
  const own=view(g,0).players[0].statuses?.find(s=>s.id==='north-ren')
  const other=view(g,2).players[0].statuses?.find(s=>s.id==='north-ren')
  assert.ok(own?.detail.includes('闪'))
  assert.ok(other&&!other.detail.includes('闪'))
  p.hp=2
  g.active=0
  run(g,{k:'play',seat:0})
  choose(g,'skill:贞良','target:1')
  batch(g,a,b)
  p=g.players[0]
  assert.equal(g.players[1].hp,3)
  assert.equal(p.flags.贞良,true)
  pick(g,'end')
  g.active=2
  const answer=give(g,3,'杀'),before=p.hand.length
  run(g,{k:'response',seat:3,name:'杀',success:[],failure:[]})
  choose(g,'card:'+answer,'target:0')
  assert.equal(p.hand.length,before+2)
  assert.equal(p.flags.贞良,false)
  const replacement=p.hand[0]
  run(g,{k:'endPhase',seat:0})
  pick(g,'card:'+replacement)
  assert.equal(p.flags.ren,replacement)
  assert.ok(p.hand.includes(ren))
  const clone=structuredClone(g)
  clone.table.push(replacement)
  conserved(clone)
})

test('身份#596 悖逆 · 远处角色可以出虚拟杀，选择取牌时仅能获得对方场上的牌',()=>{
  for(const mode of ['slash','take']){
    const g=arena(596)
    g.players[1].hp=2
    const delayed=give(g,2,'闪电','judge')
    run(g,{k:'play',seat:0})
    pick(g,'skill:悖逆')
    assert.ok(!ids(g).includes('target:1'))
    choose(g,'target:2','draw:2',mode)
    if(mode==='take'){
      assert.deepEqual(ids(g),['card:'+delayed])
      pick(g,'card:'+delayed)
      assert.ok(g.players[0].hand.includes(delayed))
    }else{
      if(ids(g).includes('pass'))pick(g,'pass')
      assert.equal(g.players[2].hp,3)
      assert.equal(g.turn.slashes,0)
    }
    assert.equal(g.players[2].hand.length,2)
    assert.ok(!ids(g).includes('skill:悖逆'))
    conserved(g)
  }
})
test('身份#596 定法 · 弃牌阶段累计四张触发，体力回复和两张弃置分支独立',()=>{
  for(const mode of ['heal','target:1']){
    const g=arena(596)
    g.players[0].hp=2
    give(g,1,'闪');give(g,1,'桃')
    const cards=Array.from({length:6},()=>give(g,0,'杀'))
    run(g,{k:'discardPhase',seat:0})
    batch(g,...cards.slice(0,4))
    pick(g,mode)
    if(mode==='heal')assert.equal(g.players[0].hp,3)
    else{
      choose(g,'discard:2','hand','hand')
      assert.equal(g.players[1].hand.length,0)
    }
    assert.equal(g.players[0].hand.length,2)
    conserved(g)
  }
})

test('身份#609 急御 · 两种不同类别都使用后才可再次发动',()=>{
  const g=arena(609)
  const cost=give(g,0,'闪')
  const keep=['诸葛连弩','无中生有'].map(name=>g.pile.find(id=>g.cards[id].name===name)!)
  for(const id of [...g.pile])if(kindOf(g,id)!=='基本'&&!keep.includes(id)){remove(g,id);g.table.push(id)}
  run(g,{k:'play',seat:0})
  choose(g,'skill:急御','card:'+cost)
  assert.deepEqual(new Set(g.players[0].hand),new Set(keep))
  pick(g,'card:'+keep[0])
  assert.ok(!ids(g).includes('skill:急御'))
  pick(g,'card:'+keep[1])
  assert.ok(ids(g).includes('skill:急御'))
  conserved(g)
})
test('身份#609 灌沙 · 按手牌和装备总数替换，手牌上限按去重牌名增加',()=>{
  const g=arena(609)
  const old=[give(g,0,'决斗'),give(g,0,'青釭剑','equip'),give(g,0,'闪')]
  run(g,{k:'play',seat:0})
  choose(g,'end','invoke')
  const h=g.players[0].hand
  assert.equal(h.length,3)
  assert.ok(h.every(id=>kindOf(g,id)==='基本'))
  assert.ok(old.every(id=>g.discard.includes(id)))
  assert.equal(fireHandLimit(g,0),3+new Set(h.map(id=>g.cards[id].name)).size)
  assert.equal(g.players[0].flags.northSand,true)
  conserved(g)
})

test('身份#614 谙达 · 濒死时给异色两牌自救，给牌后本轮不再询问',()=>{
  const g=arena(614)
  const a=give(g,2,'桃'),b=give(g,2,'杀','hand','黑桃'),c=give(g,2,'闪')
  g.players[1].hp=1
  run(g,{k:'damage',to:1,from:2,n:1,name:'杀'})
  choose(g,'invoke','card:'+a)
  assert.ok(!ids(g).includes('card:'+c))
  choose(g,'card:'+b,'card:'+a)
  assert.equal(g.players[1].hp,1)
  assert.ok(g.players[1].hand.includes(b))
  run(g,{k:'damage',to:1,from:2,n:1,name:'杀'})
  assert.equal(g.players[1].alive,false)
  conserved(g)
})
test('身份#614 谙达/助国 · 无来源可直接救人，补牌最多者可对远处使用杀',()=>{
  const g=arena(614)
  g.players[1].hp=1
  run(g,{k:'loseHp',to:1,n:1})
  pick(g,'invoke')
  assert.equal(g.players[1].hp,1)
  const slash=give(g,1,'杀')
  run(g,{k:'play',seat:0})
  choose(g,'skill:助国','target:1','target:3','card:'+slash)
  assert.equal(g.players[3].hp,3)
  assert.equal(g.players[1].hand.length,3)
  assert.equal(g.turn.slashes,0)
  conserved(g)
})
test('身份#614 助国 · 超过五张须弃到五张，未摸牌额外回复',()=>{
  const g=arena(614)
  g.players[2].hp=3
  g.players[2].maxHp=6
  const cards=Array.from({length:7},()=>give(g,2,'杀'))
  run(g,{k:'play',seat:0})
  choose(g,'skill:助国','target:2')
  batch(g,...cards.slice(0,2))
  assert.equal(g.players[2].hand.length,5)
  assert.equal(g.players[2].hp,4)
  conserved(g)
})

test('身份#634 积戾 · 暗选二且未被指定，结束阶段摸两张，同轮数字排除',()=>{
  const g=arena(634)
  g.active=1
  run(g,{k:'turnPreparation',seat:1})
  assert.equal(g.decision?.privateToActor,true)
  choose(g,'number:2','end')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(g.players[0].flags.northNumbers[0],2)
  conserved(g)
})
test('身份#634 恃术 · 他人回合取得牌，补偿只接受另一类别，亦可弃置所得牌',()=>{
  for(const giveBack of [true,false]){
    const g=arena(634)
    g.active=1
    const a=give(g,0,'杀'),b=give(g,1,'决斗'),c=give(g,1,'闪')
    moveToHand(g,1,a)
    run(g)
    assert.ok(!ids(g).includes('card:'+c))
    pick(g,giveBack?'card:'+b:'discard')
    assert.equal(g.players[0].hand.includes(b),giveBack)
    assert.equal(g.discard.includes(a),!giveBack)
    conserved(g)
  }
})
