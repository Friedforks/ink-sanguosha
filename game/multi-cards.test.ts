import assert from 'node:assert/strict'
import test from 'node:test'
import { give,pick,run,table } from './card-test-support'
import { applyCardBatch,getDecision } from './engine'
import { heroes } from './catalog'
import { cardBatch } from './multi-cards'
import { change,makeRoom,project } from '../server/room'
import type { Game } from './types'

function arena(name='张飞'){
  const g=table();g.ruleset='expansion'
  const hero=heroes.find(h=>h.name===name)!
  Object.assign(g.players[0],{hero:name,faction:hero.faction,hp:hero.hp,maxHp:hero.hp})
  return g
}
function batch(g:Game,ids:number[]){
  const d=g.decision!
  const next=applyCardBatch(g,d.seat,d.id,ids)
  assert.ok(next,d.prompt+' '+JSON.stringify(ids))
  return next
}
function invalid(g:Game,ids:unknown){
  const snapshot=JSON.stringify(g),d=g.decision!
  assert.equal(applyCardBatch(g,d.seat,d.id,ids),null)
  assert.equal(JSON.stringify(g),snapshot)
}
function hand(g:Game,n:number,seat=0){
  return Array.from({length:n},()=>give(g,seat,'杀'))
}
function privateRoom(g:Game){
  const room=makeRoom('ABCDEF','host',{size:5},0)
  room.game=g;room.phase='playing'
  room.seats=g.players.map((p,i)=>({kind:'human',owner:'uid'+i,name:p.name}))
  room.members={watch:'观众',...Object.fromEntries(room.seats.map(s=>[s.owner,s.name]))}
  return room
}

test('弃牌阶段一次请求，非法组完全回滚，身份和暗手隔离，重复/并发旧编号不再生效',async()=>{
  const g=arena('神司马懿'),ids=hand(g,7),equipped=give(g,0,'麒麟弓','equip'),other=give(g,1,'桃')
  g.players[0].hp=4
  run(g,{k:'discardPhase',seat:0})
  const d=g.decision!,room=privateRoom(g)
  const ui=project(room,'uid0',null).decision!.multiCards!
  assert.equal(ui.min,3);assert.equal(ui.max,3);assert.deepEqual(ui.cards.map(c=>c.id),ids)
  assert.equal(project(room,'watch','all').decision,null)
  assert.equal(project(room,'uid1','all').game!.players[0].hand,undefined)
  for(const bad of [[ids[0]],ids.slice(0,4),[ids[0],ids[0],ids[1]],[other,...ids.slice(0,2)],[equipped,...ids.slice(0,2)],['1',2,3],{},null])invalid(g,bad)
  assert.equal(applyCardBatch(g,1,d.id,ids.slice(0,3)),null)
  assert.equal(applyCardBatch(g,0,'stale-id',ids.slice(0,3)),null)
  const payload={op:'act',decisionId:d.id,optionId:'cards-batch',cardIds:JSON.stringify(ids.slice(0,3))}
  await assert.rejects(change(room,'watch',payload,'',1),/观战/)
  await change(room,'uid0',payload,'',2)
  assert.deepEqual(room.game!.players[0].hand,ids.slice(3));assert.equal(room.game!.players[0].flags.endurance,3)
  assert.deepEqual(room.game!.turn.phaseDiscards,ids.slice(0,3))
  await assert.rejects(change(room,'uid0',payload,'',3),/过期/)
})

test('伪帝打断批弃后可重连，选择赠予和放弃各自结算，保留全部后续已选牌',()=>{
  const g=arena('袁术'),ids=hand(g,7);g.players[0].hp=4
  g.players[1].faction=g.players[2].faction='群'
  run(g,{k:'discardPhase',seat:0})
  let n=batch(g,[ids[4],ids[0],ids[2]])
  assert.match(n.decision!.prompt,/伪帝/);assert.equal(n.players[0].hand.length,7)
  assert.deepEqual(n.decision!.skillContext?.selectedCards,[ids[4]])
  assert.equal(cardBatch(n),null)
  n=JSON.parse(JSON.stringify(n));pick(n,'target:1')
  assert.deepEqual(n.decision!.skillContext?.selectedCards,[ids[0]])
  assert.match(n.decision!.prompt,/伪帝/);assert.deepEqual(n.players[1].hand,[ids[4]])
  assert.ok(!n.decision!.options.some(o=>o.id==='target:1'))
  pick(n,'pass');pick(n,'target:2')
  assert.equal(n.players[0].hand.length,4);assert.deepEqual(n.players[2].hand,[ids[2]])
  assert.deepEqual(n.turn.phaseDiscards,[ids[0]]);assert.deepEqual(n.discard,[ids[0]])
})

test('琴音改变上限后重新询问新增弃牌；不会自动弃掉未选中的牌',()=>{
  const g=arena('神周瑜'),ids=hand(g,6);g.players[0].hp=4
  run(g,{k:'discardPhase',seat:0})
  const n=batch(g,ids.slice(0,2));assert.match(n.decision!.prompt,/琴音/)
  pick(n,'lose');const follow=cardBatch(n)!.ui
  assert.equal(follow.min,1);assert.equal(n.players[0].hand.length,4)
  assert.equal(batch(n,[ids[5]]).players[0].hand.length,3)
})

test('仁德、制衡、结姻的批量支付保持目标与单步语义，旧房的部分已选成本可继续',()=>{
  let g=arena('刘备');let ids=hand(g,4)
  run(g,{k:'play',seat:0});pick(g,'skill:仁德')
  let n=batch(g,ids.slice(0,3));assert.equal(n.players[0].hand.length,4)
  pick(n,'target:1');assert.deepEqual(n.players[1].hand,ids.slice(0,3))
  g=arena('孙权');ids=hand(g,4);const eq=give(g,0,'贯石斧','equip')
  run(g,{k:'play',seat:0});pick(g,'skill:制衡');pick(g,'card:'+ids[0])
  const persisted=JSON.parse(JSON.stringify(g));assert.deepEqual(batch(persisted,[]).discard,[ids[0]])
  n=batch(persisted,[ids[2],eq])
  assert.ok(n.turn['制衡']);assert.equal(n.players[0].hand.length,5);assert.deepEqual(n.discard,[ids[0],ids[2],eq])
  g=arena('孙尚香');ids=hand(g,3);g.players[1].hp=2
  run(g,{k:'play',seat:0});pick(g,'skill:结姻');invalid(g,[ids[1]])
  n=batch(g,[ids[1],ids[2]]);pick(n,'target:1');assert.equal(n.players[1].hp,3);assert.deepEqual(n.players[0].hand,[ids[0]])
})

test('好施、缔盟、英魂、神愤的定量支付沿用原结算、进趋与镇骨按指定张数弃置',()=>{
  for(const name of ['好施','英魂','缔盟','神愤']){
    const g=arena();const ids=hand(g,6)
    run(g,{k:'forestPickCards',seat:0,name,n:3,ids:[],handOnly:name==='好施',next:name==='好施'?{k:'forestGive',to:1}:
      name==='缔盟'?{k:'forestExchange',seat:0,first:1,other:2}:{k:'forestDiscardBatch'}})
    invalid(g,ids.slice(0,2));const n=batch(g,ids.slice(2,5))
    if(name==='好施')assert.deepEqual(n.players[1].hand,ids.slice(2,5))
    else assert.deepEqual(n.discard,ids.slice(2,5))
  }
  for(const name of ['悲歌','进趋','镇骨']){
    const g=arena(),ids=hand(g,6)
    if(name==='镇骨'){hand(g,3,1);run(g,{k:'tBalance',seat:1,to:0})}
    else run(g,{k:'packDiscard',seat:0,name,n:3,handOnly:name==='进趋'})
    const n=batch(g,[ids[2],ids[4],ids[0]])
    assert.deepEqual(n.players[0].hand,[ids[1],ids[3],ids[5]])
  }
})

test('同花色乱击/龙魂、异花色大业炎与涉猎、成略弃牌花色均由服务器验证',()=>{
  let g=arena('袁绍')
  const two=[give(g,0,'杀','hand','黑桃'),give(g,0,'杀','hand','黑桃')]
  const red=give(g,0,'杀','hand','红桃');give(g,0,'杀','hand','红桃')
  run(g,{k:'play',seat:0});pick(g,'skill:乱击');invalid(g,[two[0],red]);const arrows=batch(g,two)
  assert.equal(arrows.lastPlay?.name,'万箭齐发')
  g=arena('神赵云');delete g.godZhaoyunVersion;g.players[0].hp=2
  const diamonds=[give(g,0,'闪','hand','方块'),give(g,0,'闪','hand','方块')]
  run(g,{k:'mountSoul',seat:0,name:'杀',ids:[]})
  const soul=batch(g,diamonds);assert.match(soul.decision!.prompt,/目标/)
  g=arena('神周瑜');const suits=['黑桃','红桃','梅花','方块']
  const four=suits.map(s=>give(g,0,'杀','hand',s)),duplicate=give(g,0,'杀','hand','黑桃')
  run(g,{k:'godsInfernoCosts',seat:0,ids:[]});invalid(g,[...four.slice(0,3),duplicate])
  const inferno=batch(g,four);assert.match(inferno.decision!.prompt,/分配/)
  g=arena('神吕蒙');run(g,{k:'windHunt',seat:0})
  const ui=cardBatch(g)!.ui;const chosen=[...new Map(ui.cards.map(c=>[c.suit,c.id])).values()]
  assert.equal(ui.min,chosen.length)
  assert.deepEqual(batch(g,chosen).players[0].hand.slice().sort(),chosen.slice().sort())
  g=arena('许攸');const pay=[give(g,0,'杀','hand','黑桃'),give(g,0,'杀','hand','方块')]
  run(g,{k:'shadowPayment',seat:0,name:'成略',n:2})
  assert.deepEqual(batch(g,pay).turn.freeSuits,['黑桃','方块'])
})

test('魄袭只在私有决策给出他人的可见手牌，其他视角含纯模型旁观也看不到选牌池',()=>{
  const g=arena('神甘宁')
  const ids=['红桃','方块','黑桃','梅花'].map(s=>give(g,1,'杀','hand',s))
  run(g,{k:'tgPoxi',seat:0,seats:[1]});pick(g,'target:1')
  const r=privateRoom(g)
  assert.ok(project(r,'uid0',null).decision!.multiCards!.cards.every(c=>c.zone==='所见手牌'))
  assert.equal(project(r,'uid2','all').decision,null)
  r.seats.forEach(s=>s.kind='model')
  assert.equal(project(r,'watch',0).decision,null)
  assert.equal(project(r,'watch','all').decision,null)
  const n=batch(g,ids)
  assert.deepEqual(n.discard,ids);assert.equal(n.players[0].maxHp,g.players[0].maxHp-1)
})

test('装备批选与伤后刚烈：丈八使用和响应、贯石斧不能弃自己、寒冰剑隐藏的随机手牌保持逐次盲选',()=>{
  let g=arena();let ids=hand(g,3);give(g,0,'丈八蛇矛','equip')
  run(g,{k:'play',seat:0});pick(g,'spear');assert.match(batch(g,ids.slice(0,2)).decision!.prompt,/目标/)
  g=arena();ids=hand(g,3);give(g,0,'丈八蛇矛','equip')
  run(g,{k:'response',name:'杀',seat:0,success:[],failure:[]});pick(g,'spear')
  assert.deepEqual(batch(g,ids.slice(0,2)).players[0].hand,[ids[2]])
  g=arena();ids=hand(g,3);const axe=give(g,0,'贯石斧','equip')
  run(g,{k:'cardAxe',from:0,to:1,selected:[],candidates:ids,name:'杀',damage:1})
  invalid(g,[ids[0],axe]);const n=batch(g,ids.slice(0,2));assert.ok(n.players[0].equip.includes(axe));assert.equal(n.players[1].hp,3)
  g=arena();const gear=[give(g,1,'八卦阵','equip'),give(g,1,'仁王盾','equip')]
  run(g,{k:'cardChooseFrom',from:0,to:1,name:'寒冰剑',more:2});assert.deepEqual(batch(g,gear).discard,gear)
  g=arena();ids=hand(g,3);run(g,{k:'gangliePay',seat:0,ids:[]});assert.deepEqual(batch(g,ids.slice(1)).discard,ids.slice(1))
})

test('寒冰剑暗位只表达随机指令，服务端逐次抽取；选装备后枭姬可中断，再从当时的手牌盲弃',()=>{
  const g=arena();g.players[1].hero='孙尚香'
  const secret=[give(g,1,'无中生有'),give(g,1,'无懈可击')],gear=give(g,1,'赤兔','equip')
  run(g,{k:'cardChooseFrom',from:0,to:1,name:'寒冰剑',more:2})
  const ui=cardBatch(g)!.ui,hidden=ui.cards.filter(c=>c.blind)
  assert.deepEqual(hidden,[-1,-2].map(id=>({id,name:'随机手牌',suit:'未知',rank:0,zone:'暗手牌',blind:true})))
  assert.deepEqual(ui.cards.map(c=>c.id),[gear,-1,-2])
  assert.doesNotMatch(JSON.stringify(ui),/无懈可击|无中生有/)
  for(const forbidden of [[-3,-1],[-1,-1],[secret[1],-1],[-1,0.5]])invalid(g,forbidden)
  assert.ok(getDecision(g)!.options.some(o=>o.id==='hand'))
  const blind=batch(g,[-2,-1])
  assert.deepEqual(blind.discard.toSorted(),secret.toSorted());assert.equal(blind.players[1].hand.length,0)
  const cut=JSON.parse(JSON.stringify(batch(g,[gear,-2]))) as Game
  assert.equal(cut.decision?.seat,1);assert.match(cut.decision!.prompt,/枭姬/)
  assert.deepEqual(cut.discard,[gear]);assert.deepEqual(cut.players[1].hand,secret)
  const note=cut.memory!.rows.find(row=>row[0]===0&&row[1]==='decision')!
  assert.match(JSON.stringify(note),/随机手牌/);assert.doesNotMatch(JSON.stringify(note),/无懈可击|无中生有/)
  pick(cut,'invoke');assert.equal(cut.players[1].hand.length,3);assert.equal(cut.discard.length,2)
  const only=arena();const one=give(only,1,'闪')
  run(only,{k:'cardChooseFrom',from:0,to:1,name:'寒冰剑',more:2})
  assert.deepEqual(cardBatch(only)!.ui.cards.map(c=>c.id),[-1])
  assert.deepEqual(batch(only,[-1]).discard,[one])
})

test('两区交换强制等量，七星/鸿举不可越区偷看；箜声确认确切数量',()=>{
  for(const zone of ['stars','rong']){
    const g=arena(zone==='stars'?'神诸葛亮':'张郃')
    const own=hand(g,4),reserve=g.pile.splice(-3)
    g.players[0].flags[zone]=reserve
    run(g,zone==='stars'?{k:'godsStarSwap',seat:0,give:[],take:[]}:{k:'tSwapRong',seat:0,used:[]})
    const ui=cardBatch(g)!.ui
    assert.equal(ui.min,2);assert.equal(ui.max,6);assert.ok(ui.equalGroups)
    invalid(g,[...own.slice(0,3),reserve[0]])
    const n=batch(g,[own[1],reserve[1],reserve[2],own[0]])
    assert.ok(reserve.slice(1).every(id=>n.players[0].hand.includes(id)))
    assert.ok(own.slice(0,2).every(id=>n.players[0].flags[zone].includes(id)))
    assert.equal(project(privateRoom(g),'watch','all').decision,null)
  }
  const g=arena('周妃'),ids=hand(g,4)
  run(g,{k:'tStore',seat:0});const n=batch(g,ids.slice(1,3))
  assert.deepEqual(n.players[0].flags.kong,ids.slice(1,3));assert.equal(n.players[0].hand.length,2)
})

test('零张不能免费发动；旧房已经付过制衡、箜声或配平七星时，允许直接确认先前所选',()=>{
  for(const name of ['制衡','箜声','七星']){
    const g=arena(name==='制衡'?'孙权':name==='箜声'?'周妃':'神诸葛亮'),ids=hand(g,4)
    const reserve=g.pile.splice(-3);g.players[0].flags.stars=reserve
    if(name==='制衡'){run(g,{k:'play',seat:0});pick(g,'skill:制衡')}
    else run(g,name==='箜声'?{k:'tStore',seat:0}:{k:'godsStarSwap',seat:0,give:[],take:[]})
    invalid(g,[]);assert.equal(cardBatch(g)!.ui.min,name==='七星'?2:1)
    pick(g,'card:'+ids[0])
    if(name==='七星'){
      assert.equal(cardBatch(g),null);pick(g,'card:'+reserve[0])
    }
    const saved=JSON.parse(JSON.stringify(g)) as Game
    assert.ok(saved.decision!.options.some(o=>o.id==='done'));assert.equal(cardBatch(saved)!.ui.min,0)
    const n=batch(saved,[])
    if(name==='制衡'){assert.deepEqual(n.discard,[ids[0]]);assert.ok(n.turn['制衡'])}
    if(name==='箜声'){assert.deepEqual(n.players[0].flags.kong,[ids[0]]);assert.equal(n.players[0].hand.length,3)}
    if(name==='七星'){assert.deepEqual(n.players[0].flags.stars,[...reserve.slice(1),ids[0]]);assert.ok(n.players[0].hand.includes(reserve[0]))}
  }
})

test('遗计批选给同一角色，或保留余牌继续分送；大雾先选星后仍逐个选择不同角色',()=>{
  let g=arena('郭嘉');const ids=hand(g,3)
  run(g,{k:'yijiGive',seat:0,ids});let n=batch(g,[ids[2],ids[0]])
  pick(n,'target:1');assert.deepEqual(n.players[1].hand,[ids[2],ids[0]])
  pick(n,'keep');assert.deepEqual(n.players[0].hand,[ids[1]])
  g=arena('神诸葛亮');const stars=g.pile.splice(-3);g.players[0].flags.stars=stars
  run(g,{k:'godsWeather',seat:0,name:'大雾'});n=batch(g,[stars[2],stars[0]])
  assert.equal(n.players[0].flags.stars.length,3)
  pick(n,'target:2');assert.ok(!n.decision!.options.some(o=>o.id==='target:2'))
  pick(n,'target:3');assert.deepEqual(n.players[0].flags.stars,[stars[1]])
  assert.deepEqual(n.players[2].flags.fogFrom,[0]);assert.deepEqual(n.players[3].flags.fogFrom,[0])
})
