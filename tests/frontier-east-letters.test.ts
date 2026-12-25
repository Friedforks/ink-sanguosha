import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,card,contestCard,options,top,reload} from './mobile-identity-fixture'
import {conserved,find,give,run,pick} from '../game/card-test-support'
import {fireHandLimit} from '../game/fire'
import {targets,playable} from '../game/cards'
import {view} from '../game/engine'

test('身份#304 狂才 · 五秒开局，用牌各缩短一秒，距离与次数放开，摸五张立即离开出牌',()=>{
  let g=board(304)
  const hand=['杀','杀','青釭剑','八卦阵','的卢'].map(n=>give(g,1,n))
  run(g,{k:'playPhase',seat:1})
  pick(g,'invoke')
  assert.equal(g.turn.eastKuangcai,0)
  assert.ok(targets(g,1,'杀',[hand[0]]).includes(3))
  for(const [i,id] of hand.entries()){
    g=reload(g)
    assert.equal(g.turn.eastKuangcai,i)
    assert.ok(playable(g,1,g.cards[id].name,[id]))
    pick(g,card(id))
    if(i<2)pick(g,'seat:3')
  }
  assert.equal(g.players[1].hand.length,5)
  assert.equal(g.turn.eastKuangcai,undefined)
  assert.equal(g.decision,null)
  conserved(g)
})

test('身份#304 舌剑 · 弃两张花色不同可令他人失牌，同花色不触发',()=>{
  for(const suit of ['黑桃','梅花']){
    const g=board(304)
    const first=give(g,1,'杀','hand','黑桃'),second=give(g,1,'杀','hand',suit),target=give(g,2,'桃')
    for(let i=0;i<3;i++)give(g,1,'闪')
    run(g,{k:'discardPhase',seat:1})
    pick(g,card(first))
    pick(g,card(second))
    if(suit==='梅花'){
      pick(g,'target:2')
      pick(g,'hand')
    }else assert.equal(g.decision,null)
    assert.equal(g.discard.includes(target),suit==='梅花')
    conserved(g)
  }
})

test('身份#351 遣信 · 两封信分给不同角色，丢失后失效，保留可选择减上限或助摸',()=>{
  for(const how of ['draw','limit']){
    const g=board(351)
    const a=give(g,1,'杀'),b=give(g,1,'闪')
    run(g,{k:'play',seat:1})
    pick(g,'skill:遣信')
    pick(g,card(a))
    pick(g,card(b))
    pick(g,'target:2')
    assert.ok(!options(g).some(o=>o.id==='target:2'))
    pick(g,'target:3')
    assert.equal(g.players[2].hand.length,1)
    assert.equal(g.players[3].hand.length,1)
    pick(g,'end')
    run(g,{k:'discard',card:g.players[2].hand[0]})
    assert.deepEqual(g.players[2].flags.eastPost,[])
    run(g,{k:'startTurn',seat:3})
    pick(g,how)
    assert.equal(g.players[1].hand.length,how==='draw'?2:0)
    assert.equal(fireHandLimit(g,3),g.players[3].hp-(how==='draw'?0:2))
    conserved(g)
  }
})

test('身份#351 镇行 · 结束与受伤都有时机，私看三张只能取唯一花色，其余顺序不变',()=>{
  const g=board(351)
  const a=find(g,'杀','梅花'),b=find(g,'青釭剑'),c=find(g,'的卢')
  top(g,a,b,c)
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  assert.deepEqual(options(g).map(o=>o.id),[card(b)])
  pick(g,card(b))
  assert.deepEqual(g.pile.slice(-2),[c,a])
  assert.deepEqual(g.players[1].hand,[b])
  run(g,{k:'endPhase',seat:1})
  pick(g,'pass')
  conserved(g)
})

test('身份#359 昭汉 · 四次增上限并回复，接着三次削减，之后不再改变',()=>{
  const g=board(359),p=g.players[1]
  for(const hp of [4,5,6,7,6,5,4,4]){
    g.stack=[]
    g.decision=null
    run(g,{k:'startTurn',seat:1})
    assert.equal(p.maxHp,hp)
    assert.equal(p.hp,hp)
  }
  conserved(g)
})

test('身份#359 让节 · 按点数分别选择移动或获取对应牌类，两项均追加摸牌',()=>{
  const g=board(359)
  const gear=give(g,2,'八卦阵','equip')
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  pick(g,'move')
  pick(g,'move:'+gear)
  pick(g,'target:1')
  assert.ok(g.players[1].equip.includes(gear))
  assert.equal(g.players[1].hand.length,1)
  pick(g,'type:装备')
  assert.equal(g.players[1].hand.length,3)
  conserved(g)
})

test('身份#359 义争 · 赢时仅跳过下次摸牌，输或同点时降低上限',()=>{
  for(const rank of [2,4,10]){
    const g=board(359)
    g.players[2].hp=3
    const a=contestCard(g,1,rank),b=contestCard(g,2,4)
    run(g,{k:'play',seat:1})
    pick(g,'skill:义争')
    pick(g,'target:2')
    pick(g,card(a))
    pick(g,card(b))
    assert.equal(g.players[1].maxHp,rank>4?3:2)
    pick(g,'end')
    g.active=2
    run(g,{k:'drawPhase',seat:2},{k:'drawPhase',seat:2})
    assert.equal(g.players[2].hand.length,rank>4?2:4)
    conserved(g)
  }
})

test('身份#360 周旋 · 猜中决斗应答用杀触发私分三张，只检查首张',()=>{
  const g=board(360)
  const pay=give(g,1,'桃'),slash=give(g,2,'雷杀')
  run(g,{k:'play',seat:1})
  pick(g,'skill:周旋')
  pick(g,card(pay))
  pick(g,'target:2')
  pick(g,'guess:杀')
  pick(g,'end')
  run(g,{k:'response',seat:2,name:'杀',from:3,prompt:'决斗',respondOnly:true,success:[],failure:[]})
  pick(g,card(slash))
  const ids=g.decision!.skillContext!.revealed!.slice()
  assert.equal(ids.length,3)
  for(const [i,id] of ids.entries()){
    assert.ok(g.decision?.privateToActor)
    pick(g,card(id))
    pick(g,'target:'+(i+1))
    assert.ok(g.players[i+1].hand.includes(id))
  }
  assert.equal(g.players[1].flags.eastPredict,undefined)
  conserved(g)
})

test('身份#360 丰积 · 与上个回合末手牌数比较，符合时多摸二且按上限留牌',()=>{
  const g=board(360),p=g.players[1]
  p.hp=1
  give(g,1,'桃')
  run(g,{k:'nextTurn',seat:1})
  assert.equal(p.flags.eastStock,1)
  g.decision=null;g.stack=[]
  run(g,{k:'startTurn',seat:1})
  assert.equal(p.hand.length,5)
  assert.equal(fireHandLimit(g,1),3)
  conserved(g)
})

test('身份#379 诤荐/告援 · 结算杀前转移给被荐者，期间的出牌在下回合开始兑换摸牌',()=>{
  const g=board(379),p=g.players[1],recipient=g.players[3]
  const pay=give(g,1,'桃'),blade=give(g,3,'青釭剑')
  run(g,{k:'endPhase',seat:1})
  pick(g,'target:3')
  const hp=recipient.hp
  run(g,{k:'slash',from:2,to:1,name:'杀',physicals:[]})
  pick(g,card(pay))
  assert.equal(p.hp,p.maxHp)
  assert.equal(recipient.hp,hp-1)
  run(g,{k:'cardCommit',from:3,name:'青釭剑',costs:[blade],chosen:[]})
  assert.equal(p.flags.eastPraise.count,1)
  run(g,{k:'startTurn',seat:1})
  assert.equal(recipient.hand.length,1)
  assert.equal(p.flags.eastPraise,undefined)
  conserved(g)
})

test('身份#380 血卫/烈斥 · 选择仅自己可见，替受与反击保留属性，首次消耗，濒死来源弃牌',()=>{
  const g=board(380),p=g.players[1],ward=g.players[2],foe=g.players[3]
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'target:2')
  assert.doesNotMatch(JSON.stringify(view(g,4)),/eastBlood/)
  g.decision=null;g.stack=[]
  const hp=ward.hp,base=foe.hp
  run(g,{k:'damage',from:3,to:2,n:2,name:'火攻',nature:'fire'})
  assert.equal(ward.hp,hp)
  assert.equal(p.hp,2)
  assert.equal(foe.hp,base-2)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.to===3&&e.nature==='fire'))
  run(g,{k:'damage',from:3,to:2,n:1,name:'杀'})
  assert.equal(ward.hp,hp-1)
  const id=give(g,3,'杀')
  run(g,{k:'damage',from:3,to:1,n:2,name:'杀'})
  assert.ok(g.discard.includes(id))
  conserved(g)
})
