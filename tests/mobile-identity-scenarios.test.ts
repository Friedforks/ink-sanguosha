import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { canSlash, distance, playable } from '../game/cards'
import { applyCardBatch, getDecision, view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { remove, skill } from '../game/shared'
import { identityHero } from '../game/catalog'
import { seatHero } from '../game/seat-skills'
import { modelTable } from '../server/model-context'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'

import { board, card, contestCard, draft, options, reload, top } from './mobile-identity-fixture'

test('身份#287 戡难 · 赢后禁用，拼点同时亮牌，下一张杀即便被闪避仍消耗加成',()=>{
  for(const dodged of [false,true]){
    const g=board(287)
    const high=contestCard(g,1,13),low=contestCard(g,2,2)
    const first=give(g,1,'杀'),second=give(g,1,'杀')
    give(g,1,'诸葛连弩','equip')
    give(g,3,'杀')
    const dodge=dodged?give(g,2,'闪'):null
    run(g,{k:'playPhase',seat:1})
    pick(g,'skill:戡难')
    assert.ok(!options(g).some(o=>o.targetSeat===1||o.targetSeat===4))
    const canceled=reload(g)
    pick(canceled,'pass')
    assert.ok(options(canceled).some(o=>o.id==='skill:戡难'))
    assert.ok(canceled.players[1].hand.includes(high))
    pick(g,'target:2')
    const before=view(g,null).reveals.length
    pick(g,card(high))
    assert.equal(view(g,null).reveals.length,before)
    assert.equal(view(g,2).players[1].hand,undefined)
    assert.equal(getDecision(g)?.seat,2)
    const h=reload(g)
    pick(h,card(low))
    assert.deepEqual(view(h,null).reveals.at(-1)?.cards.map(c=>c.id),[high,low])
    assert.ok(h.discard.includes(high)&&h.discard.includes(low))
    assert.ok(!options(h).some(o=>o.id==='skill:戡难'))
    assert.equal(view(h,null).players[1].statuses?.find(s=>s.id==='kannan')?.value,'+1')
    pick(h,card(first))
    pick(h,'seat:2')
    if(dodge!==null)pick(h,card(dodge))
    assert.equal(h.players[2].hp,dodged?4:2)
    assert.ok(!view(h,null).players[1].statuses?.some(s=>s.id==='kannan'))
    pick(h,card(second))
    pick(h,'seat:2')
    assert.equal(h.players[2].hp,dodged?3:1)
    checkCardOwnership(h)
  }
})

test('身份#287 戡难 · 平点无奖励，同阶段不重复选人且按体力限次，败方不获得加成',()=>{
  const g=board(287,1,{3:2})
  g.players[1].hp=2
  const same=contestCard(g,1,7),other=contestCard(g,2,7)
  const low=contestCard(g,1,2),high=contestCard(g,3,13)
  give(g,1,'桃')
  give(g,2,'杀')
  give(g,4,'杀')
  const attack=give(g,3,'杀')
  run(g,{k:'playPhase',seat:1})
  for(const id of ['skill:戡难','target:2',card(same),card(other)])pick(g,id)
  assert.ok(!g.players.some(p=>p.flags.kannanBonus))
  pick(g,'skill:戡难')
  assert.ok(!options(g).some(o=>o.targetSeat===2))
  assert.ok(options(g).some(o=>o.targetSeat===4))
  for(const id of ['target:3',card(low),card(high)])pick(g,id)
  assert.ok(!options(g).some(o=>o.id==='skill:戡难'))
  assert.ok(!g.players[1].flags.kannanBonus)
  assert.equal(g.players[3].flags.kannanBonus,1)
  pick(g,'end')
  run(g,{k:'startTurn',seat:3})
  assert.equal(g.players[3].flags.kannanBonus,1)
  pick(g,card(attack))
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  assert.ok(!g.players[3].flags.kannanBonus)
  checkCardOwnership(g)
})

test('身份#287 戡难 · 纯响应打出的杀保留拼点奖励，出牌阶段重开后能再次拼点',()=>{
  const g=board(287)
  const high=contestCard(g,1,12),low=contestCard(g,2,1)
  give(g,1,'桃')
  give(g,2,'杀')
  run(g,{k:'playPhase',seat:1})
  for(const id of ['skill:戡难','target:2',card(high),card(low),'end'])pick(g,id)
  answerSlash(g)
  assert.equal(g.players[1].flags.kannanBonus,1)
  run(g,{k:'playPhase',seat:1})
  pick(g,'skill:戡难')
  assert.ok(options(g).some(o=>o.targetSeat===2))
  checkCardOwnership(g)
})

test('身份#126 龙吟 · 他人红杀可弃装备退次数并摸牌，自己黑杀不摸，放弃照常计次',()=>{
  for(const self of [true,false]){
    const g=board(126,1,{3:2})
    const actor=g.active=self?1:3
    const id=give(g,actor,'杀','hand',self?'黑桃':'红桃')
    const cost=give(g,1,'绝影','equip')
    const expected=g.pile.at(-1)!
    play(g,id,actor)
    pick(g,'seat:2')
    assert.equal(getDecision(g)?.seat,1)
    assert.match(getDecision(g)?.prompt??'',/龙吟/)
    const refused=reload(g)
    pick(refused,'pass')
    assert.equal(refused.turn.slashes,1)
    assert.ok(refused.players[1].equip.includes(cost))
    pick(g,card(cost))
    assert.equal(g.turn.slashes,0)
    assert.deepEqual(g.players[1].hand,self?[]:[expected])
    assert.ok(g.discard.includes(cost))
    assert.equal(g.players[2].hp,3)
    checkCardOwnership(g)
  }
})

test('身份#126 龙吟 · 决斗中打出的杀不触发龙吟',()=>{
  const g=board(126)
  const cost=give(g,1,'桃')
  const slash=give(g,2,'杀')
  play(g,give(g,1,'决斗'),1)
  pick(g,'seat:2')
  pick(g,card(slash))
  assert.equal(getDecision(g),null)
  assert.equal(g.players[1].hp,3)
  assert.deepEqual(g.players[1].hand,[cost])
  checkCardOwnership(g)
})

test('身份#321 横江 · 按伤害点数作用于回合角色，弃牌阶段有弃牌则不摸，回合后清除',()=>{
  for(const mustDiscard of [true,false]){
    const g=board(321,1,{3:2})
    g.active=2
    const limit=fireHandLimit(g,2)
    run(g,{k:'damage',from:3,to:1,name:'决斗',n:2})
    pick(g,'invoke')
    const once=reload(g)
    pick(once,'pass')
    assert.equal(fireHandLimit(once,2),limit-1)
    pick(g,'invoke')
    assert.equal(fireHandLimit(g,2),limit-2)
    assert.equal(fireHandLimit(g,3),g.players[3].hp)
    const ids=Array.from({length:limit-2+Number(mustDiscard)},()=>give(g,2,'杀'))
    run(g,{k:'discardPhase',seat:2},{k:'endPhase',seat:2},{k:'nextTurn',seat:2})
    if(mustDiscard)pick(g,card(ids[0]))
    assert.equal(g.players[1].hand.length,mustDiscard?0:2)
    assert.equal(g.active,3)
    assert.equal(fireHandLimit(g,2),limit)
    checkCardOwnership(g)
  }
})

test('身份#70 龙胆/冲阵 · 闪当杀抢在目标响应前取得唯一手牌，拒绝则目标仍可闪避',()=>{
  const g=board(70)
  const attack=give(g,1,'闪'),dodge=give(g,2,'闪')
  run(g,{k:'play',seat:1})
  pick(g,'longdan:'+attack)
  pick(g,'seat:2')
  assert.equal(getDecision(g)?.seat,1)
  assert.match(getDecision(g)?.prompt??'',/冲阵/)
  const declined=reload(g)
  pick(declined,'pass')
  pick(declined,card(dodge))
  assert.equal(declined.players[2].hp,4)
  pick(g,'invoke')
  assert.equal(g.players[2].hp,3)
  assert.deepEqual(g.players[1].hand,[dodge])
  assert.equal(view(g,2).players[1].hand,undefined)
  checkCardOwnership(g)
})

test('身份#70 龙胆/冲阵 · 回合外火杀转闪可获对方手牌，原生闪不触发',()=>{
  for(const convert of [true,false]){
    const g=board(70)
    g.active=2
    const response=give(g,1,convert?'火杀':'闪')
    const prize=give(g,2,'桃')
    const armor=give(g,2,'八卦阵','equip')
    play(g,give(g,2,'杀'),2)
    pick(g,'seat:1')
    pick(g,card(response))
    if(convert)pick(g,'invoke')
    assert.equal(getDecision(g),null)
    assert.equal(g.players[1].hp,g.players[1].maxHp)
    assert.deepEqual(g.players[1].hand,convert?[prize]:[])
    assert.deepEqual(g.players[2].equip,[armor])
    checkCardOwnership(g)
  }
})

test('身份#99 困奋/逢亮 · 失去体力濒死立即觉醒，回复到二再摸牌，之后困奋可选',()=>{
  const g=board(99)
  const p=g.players[1],max=p.maxHp
  p.hp=1
  run(g,{k:'endPhase',seat:1})
  assert.equal(p.hp,2)
  assert.equal(p.maxHp,max-1)
  assert.equal(p.hand.length,2)
  assert.ok(skill(g,1,'挑衅'))
  run(g,{k:'endPhase',seat:1})
  const decline=reload(g)
  pick(decline,'pass')
  assert.equal(decline.players[1].hp,2)
  assert.equal(decline.players[1].hand.length,2)
  pick(g,'invoke')
  assert.equal(p.hp,1)
  assert.equal(p.hand.length,4)
  checkCardOwnership(g)
})

test('身份#99 逢亮 · 负体力也恢复至二，第二次濒死不重复觉醒',()=>{
  const g=board(99)
  const p=g.players[1],max=p.maxHp
  run(g,{k:'damage',from:2,to:1,n:max+1,name:'决斗'})
  assert.equal(p.hp,2)
  assert.equal(p.maxHp,max-1)
  const peach=give(g,1,'桃')
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  assert.equal(p.hp,0)
  pick(g,card(peach))
  assert.equal(p.hp,1)
  assert.equal(p.maxHp,max-1)
  checkCardOwnership(g)
})

test('身份#68 武圣/单骑 · 超过体力且主公不是刘备才觉醒，锦囊杀返次数，装备杀增伤',()=>{
  for(const lord of [1,11])for(const over of [false,true]){
    const g=board(68,1,{0:lord,4:5})
    const p=g.players[1],max=p.maxHp
    p.hp=2
    const trick=give(g,1,'无中生有')
    const equip=give(g,1,'赤兔')
    if(over)give(g,1,'闪')
    run(g,{k:'turnPreparation',seat:1})
    const awake=over&&lord!==1
    assert.equal(p.maxHp,max-Number(awake))
    for(const name of ['怒斩','马术'])assert.equal(skill(g,1,name),awake)
    if(!awake)continue
    assert.equal(distance(g,1,3),1)
    g.stack=[];g.decision=null;g.phase='出牌阶段'
    run(g,{k:'play',seat:1})
    pick(g,'wusheng:'+trick)
    pick(g,'seat:2')
    assert.equal(g.turn.slashes,0)
    assert.equal(g.players[2].hp,3)
    pick(g,'wusheng:'+equip)
    pick(g,'seat:2')
    assert.equal(g.turn.slashes,1)
    assert.equal(g.players[2].hp,1)
    checkCardOwnership(g)
  }
})

test('身份#137 父魂 · 仅用两张手牌，造成伤害后获得武圣咆哮至本回合结束',()=>{
  for(const dodge of [true,false]){
    const g=board(137)
    const pair=[give(g,1,'桃'),give(g,1,'闪')]
    const horse=give(g,1,'赤兔','equip')
    const reply=dodge?give(g,2,'闪'):null
    run(g,{k:'play',seat:1})
    pick(g,'skill:父魂')
    const id=getDecision(g)!.id
    assert.equal(applyCardBatch(g,1,id,[pair[0],horse]),null)
    const h=applyCardBatch(reload(g),1,id,pair)!
    assert.ok(h)
    pick(h,'seat:2')
    if(reply!==null)pick(h,card(reply))
    assert.equal(h.players[2].hp,dodge?4:3)
    assert.ok(pair.every(i=>h.discard.includes(i)))
    for(const name of ['武圣','咆哮'])assert.equal(skill(h,1,name),!dodge)
    h.stack=[];h.decision=null
    run(h,{k:'startTurn',seat:2})
    for(const name of ['武圣','咆哮'])assert.equal(skill(h,1,name),false)
    checkCardOwnership(h)
  }
})

test('身份#137 父魂 · 回合外可打出杀但不授予技能，摸牌不触发旧版父魂',()=>{
  const g=board(137)
  g.active=2
  const pair=[give(g,1,'桃'),give(g,1,'闪')]
  run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[{k:'loseHp',to:1,n:1}]})
  pick(g,'fuhun')
  for(const i of pair)pick(g,card(i))
  assert.equal(g.players[1].hp,g.players[1].maxHp)
  assert.equal(skill(g,1,'咆哮'),false)
  assert.ok(pair.every(i=>g.discard.includes(i)))
  g.active=1
  run(g,{k:'drawPhase',seat:1})
  assert.equal(getDecision(g),null)
  assert.equal(g.players[1].hand.length,2)
  checkCardOwnership(g)
})

test('身份#396 歃盟 · 异色和装备不可支付，取消不扣，批量选定后按目标二自己三顺序摸牌',()=>{
  const g=board(396)
  const equip=give(g,1,'青釭剑','equip')
  const red=give(g,1,'桃')
  const first=give(g,1,'杀','hand','黑桃')
  const invalid=reload(g)
  run(invalid,{k:'play',seat:1})
  assert.ok(!options(invalid).some(o=>o.id==='skill:歃盟'))
  const second=give(g,1,'杀','hand','梅花')
  const other=give(g,1,'闪')
  const expected=g.pile.slice(-5).reverse()
  run(g,{k:'play',seat:1})
  pick(g,'skill:歃盟')
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,1,token,[red,second]),null)
  assert.equal(applyCardBatch(g,1,token,[equip,first]),null)
  assert.equal(applyCardBatch(g,1,token,[first,first]),null)
  const selected=applyCardBatch(reload(g),1,token,[first,second])!
  assert.ok(selected)
  assert.ok(!options(selected).some(o=>o.targetSeat===1))
  pick(g,card(first))
  assert.ok(!options(g).some(o=>o.id===card(red)))
  pick(g,card(second))
  pick(g,'pass')
  assert.deepEqual(g.players[1].hand,[red,first,second,other])
  assert.ok(options(g).some(o=>o.id==='skill:歃盟'))
  pick(selected,'target:2')
  assert.deepEqual(selected.players[2].hand,expected.slice(0,2))
  assert.deepEqual(selected.players[1].hand,[red,other,...expected.slice(2)])
  assert.ok(selected.discard.includes(first)&&selected.discard.includes(second))
  assert.ok(!options(selected).some(o=>o.id==='skill:歃盟'))
  checkCardOwnership(selected)
})

test('身份#274 兴乱 · 不计双目标，在单目标结算后询问，拒绝可再发动，获得六后限次',()=>{
  const g=board(274)
  play(g,give(g,1,'铁索连环'),1)
  pick(g,'seat:2')
  pick(g,'seat:3')
  assert.equal(getDecision(g),null)
  play(g,give(g,1,'杀'),1)
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,3)
  assert.match(getDecision(g)?.prompt??'',/兴乱/)
  pick(g,'pass')
  play(g,give(g,1,'决斗'),1)
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  const sixes=g.pile.filter(i=>g.cards[i].rank===6)
  const resumed=reload(g)
  pick(resumed,'invoke')
  pick(g,'invoke')
  assert.deepEqual(resumed.players[1].hand,g.players[1].hand)
  assert.equal(g.players[1].hand.length,1)
  assert.ok(sixes.includes(g.players[1].hand[0]))
  play(g,give(g,1,'决斗'),1)
  pick(g,'seat:2')
  assert.equal(getDecision(g),null)
  assert.equal(g.players[2].hp,1)
  checkCardOwnership(g)
})

test('身份#274 兴乱 · 六已耗尽同样询问，不从弃牌堆取牌',()=>{
  const g=board(274)
  for(const id of [...g.pile])if(g.cards[id].rank===6){
    remove(g,id);g.discard.push(id)
  }
  play(g,give(g,1,'杀'),1)
  pick(g,'seat:2')
  pick(g,'invoke')
  assert.equal(g.players[1].hand.length,0)
  checkCardOwnership(g)
})

function answerSlash(g:Game){
  const id=give(g,1,'杀')
  run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[]})
  pick(g,card(id))
}

test('身份#401 勤政 · 混合使用与回合外打出跨回合累计，按三五八倍数独立取牌',()=>{
  let g=board(401)
  play(g,give(g,1,'青釭剑'),1)
  play(g,give(g,1,'赤兔'),1)
  assert.equal(g.players[1].flags.qinzhengCount,2)
  run(g,{k:'startTurn',seat:2})
  g.stack=[];g.decision=null
  assert.equal(g.active,2)
  for(let n=3;n<=15;n++){
    const before=g.players[1].hand.length
    const replay=reload(g)
    answerSlash(g)
    answerSlash(replay)
    assert.deepEqual(g.players[1].hand,replay.players[1].hand)
    assert.deepEqual(g.pile,replay.pile)
    const gained=g.players[1].hand.slice(before).map(id=>g.cards[id].name)
    assert.equal(gained.length,Number(n%3===0)+Number(n%5===0)+Number(n%8===0))
    if(n%3===0)assert.ok(gained.some(name=>['杀','火杀','雷杀','闪'].includes(name)))
    if(n%5===0)assert.ok(gained.some(name=>['桃','酒'].includes(name)))
    if(n%8===0)assert.ok(gained.some(name=>['无中生有','决斗'].includes(name)))
    assert.equal(view(g,null).players[1].statuses?.find(s=>s.id==='qinzheng')?.value,n)
    checkCardOwnership(g)
    g=reload(g)
  }
})

test('身份#401 勤政 · 多目标只计一张，弃牌堆里的奖励牌不可取得',()=>{
  const g=board(401)
  play(g,give(g,1,'铁索连环'),1)
  pick(g,'seat:2')
  pick(g,'seat:3')
  assert.equal(g.players[1].flags.qinzhengCount,1)
  answerSlash(g)
  const id=give(g,1,'闪')
  for(const i of [...g.pile])if(['杀','火杀','雷杀','闪'].includes(g.cards[i].name)){
    remove(g,i);g.discard.push(i)
  }
  run(g,{k:'response',seat:1,name:'闪',success:[],failure:[]})
  pick(g,card(id))
  assert.equal(g.players[1].flags.qinzhengCount,3)
  assert.equal(g.players[1].hand.length,0)
  checkCardOwnership(g)
})

test('身份#293 蒺藜 · 连换射程二和三的武器，可连续触发三次，放弃不取消计数',()=>{
  const g=board(293)
  for(const [name,n] of [['青釭剑',1],['青龙偃月刀',2],['赤兔',3]] as const){
    const before=g.players[1].hand.length
    play(g,give(g,1,name),1)
    assert.match(getDecision(g)?.prompt??'',/蒺藜/)
    const declined=reload(g)
    pick(declined,'pass')
    assert.equal(declined.players[1].hand.length,before)
    assert.equal(declined.turn.jiliCounts[1],n)
    pick(g,'invoke')
    assert.equal(g.players[1].hand.length,before+n)
    assert.equal(view(g,null).players[1].statuses?.find(s=>s.id==='jili')?.value,n)
    checkCardOwnership(g)
  }
})

test('身份#293 蒺藜 · 回合外首张响应可发动，同回合下一张不能重复，下个回合重置',()=>{
  const g=board(293)
  g.active=2
  answerSlash(g)
  pick(g,'invoke')
  assert.equal(g.players[1].hand.length,1)
  answerSlash(g)
  assert.equal(getDecision(g),null)
  run(g,{k:'startTurn',seat:2,extra:true})
  g.stack=[];g.decision=null
  answerSlash(g)
  pick(g,'pass')
  assert.equal(g.players[1].hand.length,1)
  checkCardOwnership(g)
})

test('身份#78 豹变 · 损血与回复即时调整三种技能、合法操作、公开状态与模型说明',()=>{
  const g=board(78)
  const slash=give(g,1,'杀')
  g.turn.slashes=1
  for(const hp of [4,3,2,1,2,3,4]){
    const delta=hp-g.players[1].hp
    if(delta)run(g,delta<0?{k:'damage',from:2,to:1,n:1}:{k:'heal',from:1,to:1,n:1})
    assert.equal(g.players[1].hp,hp)
    const expected=['挑衅','咆哮','神速'].slice(0,4-hp)
    const shown=view(g,null).players[1]
    assert.deepEqual(shown.extraSkills??[],expected)
    assert.equal(shown.statuses?.find(s=>s.id==='baobian')?.value,expected.length)
    for(const name of ['挑衅','咆哮','神速']){
      assert.equal(skill(g,1,name),expected.includes(name))
      assert.equal(!!modelTable(g,2,false).players[1].skills?.some(s=>s.name===name&&s.description.length>5),expected.includes(name))
    }
    assert.equal(playable(g,1,'杀',[slash]),hp<=2)
    const playPhase=reload(g)
    run(playPhase,{k:'play',seat:1})
    assert.equal(options(playPhase).some(o=>o.id==='skill:挑衅'),hp<=3)
    const judgment=reload(g)
    run(judgment,{k:'judgmentPhase',seat:1})
    assert.equal(getDecision(judgment)?.prompt.includes('神速')??false,hp===1)
    checkCardOwnership(g)
  }
})

function avatarOf(hero:string,name:string){
  const g=board(56)
  g.players[1].flags.avatars=[hero]
  run(g,{k:'mountAvatar',seat:1})
  pick(g,'avatar:'+hero+':'+name)
  assert.ok(skill(g,1,name))
  return reload(g)
}

test('身份#56 化身 · 非界版本同名技能保留原结算，不继承界将加成',()=>{
  const cao=avatarOf('曹休','倾袭')
  run(cao,{k:'damage',from:1,to:2,name:'决斗',n:1})
  assert.equal(getDecision(cao),null)
  assert.equal(cao.players[2].hp,3)
  const liao=avatarOf('廖化','当先')
  const slash=find(liao,'杀')
  remove(liao,slash)
  liao.discard.push(slash)
  run(liao,{k:'startTurn',seat:1})
  assert.ok(liao.discard.includes(slash))
  const liu=avatarOf('刘表','宗室')
  liu.players[1].hp=1
  give(liu,1,'杀')
  give(liu,1,'闪')
  run(liu,{k:'turnPreparation',seat:1})
  assert.ok(!liu.turn.jieZongshiUnlimited)
  for(const g of [cao,liao,liu])checkCardOwnership(g)
})

test('身份#56 化身 · 界曹休的倾袭无需武器且可以对决斗伤害发动',()=>{
  const g=avatarOf('界曹休','倾袭')
  const publicSeat=view(g,null).players[1]
  assert.equal(publicSeat.extraSkillSources?.['倾袭'],'mobile:identity:560')
  const description=identityHero('界曹休','mobile')!.skills.find(s=>s.name==='倾袭')!.description
  assert.equal(seatHero(publicSeat)?.skills.find(s=>s.name==='倾袭')?.description,description)
  assert.equal(modelTable(g,2,false).players[1].skills?.find(s=>s.name==='倾袭')?.description,description)
  run(g,{k:'damage',from:1,to:2,name:'决斗',n:1})
  assert.match(getDecision(g)?.prompt??'',/倾袭/)
  pick(g,'invoke')
  assert.equal(g.players[2].hp,2)
  checkCardOwnership(g)
})

test('身份#56 化身 · 界廖化的当先在额外出牌阶段取得弃牌堆的杀',()=>{
  const g=avatarOf('界廖化','当先')
  const slash=find(g,'杀')
  remove(g,slash)
  g.discard.push(slash)
  run(g,{k:'startTurn',seat:1})
  assert.ok(g.players[1].hand.includes(slash))
  assert.equal(g.phase,'出牌阶段')
  checkCardOwnership(g)
})

test('身份#56 化身 · 界刘表的宗室在准备阶段满足条件时解除杀次数限制',()=>{
  const g=avatarOf('界刘表','宗室')
  g.players[1].hp=1
  const slash=give(g,1,'杀')
  give(g,1,'闪')
  run(g,{k:'turnPreparation',seat:1})
  assert.equal(g.turn.jieZongshiUnlimited,true)
  g.turn.slashes=2
  assert.equal(playable(g,1,'杀',[slash]),true)
  checkCardOwnership(g)
})

test('身份#59 独进 · 只按在场装备每两件加一，允许放弃，跳过摸牌不询问',()=>{
  for(const count of [0,1,2,3,4]){
    const g=board(59)
    for(const name of ['青釭剑','八卦阵','赤兔','绝影'].slice(0,count))give(g,1,name,'equip')
    give(g,1,'的卢')
    const skipped=reload(g)
    skipped.turn.skipDraw=true
    run(skipped,{k:'drawPhase',seat:1})
    assert.equal(getDecision(skipped),null)
    assert.equal(skipped.players[1].hand.length,1)
    run(g,{k:'drawPhase',seat:1})
    assert.match(getDecision(g)!.prompt,/独进/)
    const declined=reload(g)
    pick(declined,'pass')
    assert.equal(declined.players[1].hand.length,3)
    pick(g,'invoke')
    assert.equal(g.players[1].hand.length,4+Math.floor(count/2))
    checkCardOwnership(g)
  }
})

test('身份#124 精策 · 结束出牌再核对当前体力，达到阈值可选择摸二或放弃',()=>{
  for(const hp of [1,2,3]){
    const g=board(124)
    const first=give(g,1,'青釭剑'),second=give(g,1,'赤兔')
    run(g,{k:'playPhase',seat:1})
    pick(g,card(first))
    pick(g,card(second))
    assert.deepEqual(g.players[1].hand,[])
    g.players[1].hp=hp
    pick(g,'end')
    if(hp>2){
      assert.equal(getDecision(g),null)
      assert.equal(g.players[1].hand.length,0)
    }else{
      assert.match(getDecision(g)!.prompt,/精策/)
      const declined=reload(g)
      pick(declined,'pass')
      assert.equal(declined.players[1].hand.length,0)
      pick(g,'invoke')
      assert.equal(g.players[1].hand.length,2)
      assert.equal(getDecision(g),null)
    }
    checkCardOwnership(g)
  }
})

test('身份#93 奋音 · 首张与同色不摸，连续换色各摸一次，序列跨重连保留，回合外不摸',()=>{
  for(const active of [1,2]){
    let g=board(93)
    g.active=active
    for(const [name,draws] of [['青釭剑',0],['八卦阵',0],['赤兔',1],['绝影',2]] as const){
      const id=give(g,1,name)
      play(g,id,1)
      assert.equal(g.players[1].hand.length,active===1?draws:0,name)
      checkCardOwnership(g)
      g=reload(g)
    }
  }
})

test('身份#560 千驹/倾袭 · 按修正距离批量弃手牌，拒绝装备、重复牌及过期响应',()=>{
  const g=board(560,1,{3:2})
  const weapon=give(g,1,'青釭剑','equip')
  const horse=give(g,3,'绝影','equip')
  const ids=[give(g,3,'杀'),give(g,3,'闪')]
  const kept=give(g,3,'桃')
  assert.equal(distance(g,1,3),3)
  g.players[1].hp--
  assert.equal(distance(g,1,3),2)
  assert.equal(distance(g,3,1),2)
  run(g,{k:'damage',from:1,to:3,name:'决斗',n:1})
  assert.equal(getDecision(g)?.seat,1)
  pick(g,'invoke')
  assert.equal(getDecision(g)?.seat,3)
  pick(g,'discard')
  const id=getDecision(g)!.id
  for(const bad of [[horse,ids[0]],[ids[0],ids[0]],[ids[0]],[...ids,kept]]){
    assert.equal(applyCardBatch(g,3,id,bad),null)
  }
  const after=applyCardBatch(reload(g),3,id,ids)!
  assert.ok(after)
  assert.equal(applyCardBatch(after,3,id,ids),null)
  assert.deepEqual(after.players[3].hand,[kept])
  assert.deepEqual(after.players[3].equip,[horse])
  assert.deepEqual(after.players[1].equip,[weapon])
  assert.equal(after.players[3].hp,3)
  assert.ok(ids.every(i=>after.discard.includes(i)))
  checkCardOwnership(after)
})

test('身份#560 倾袭 · 回合外无需武器，拒绝不计次，发动后换目标仍限一次，下回合恢复',()=>{
  const g=board(560,1,{3:2})
  g.active=2
  const hit=(to:number)=>run(g,{k:'damage',from:1,to,name:'决斗',n:1})
  hit(3)
  pick(g,'pass')
  assert.equal(g.players[3].hp,3)
  hit(2)
  pick(g,'invoke')
  assert.equal(getDecision(g),null)
  assert.equal(g.players[2].hp,2)
  hit(3)
  assert.equal(getDecision(g),null)
  assert.equal(g.players[3].hp,2)
  run(g,{k:'startTurn',seat:3})
  assert.equal(g.active,3)
  g.stack=[]
  g.decision=null
  hit(2)
  assert.match(getDecision(g)!.prompt,/倾袭/)
  pick(g,'pass')
  assert.equal(g.players[2].hp,1)
  checkCardOwnership(g)
})

test('身份#560 倾袭 · 火攻首击放弃后可在传导时增伤，不回溯首个目标',()=>{
  const g=board(560,1,{3:2})
  g.players[2].flags.chained=g.players[3].flags.chained=true
  run(g,{k:'damage',from:1,to:2,name:'火攻',nature:'fire',n:1})
  pick(g,'pass')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[3].hp,4)
  pick(g,'invoke')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[3].hp,2)
  assert.equal(getDecision(g),null)
  checkCardOwnership(g)
})

test('身份#560 倾袭 · 距离四仍须弃一张，目标可保留手牌改受额外伤害，自伤不触发',()=>{
  const g=board(560,1,{3:64})
  g.players[3].hp=2
  give(g,3,'绝影','equip')
  assert.equal(distance(g,1,3),4)
  give(g,3,'闪')
  run(g,{k:'damage',from:1,to:3,name:'杀',n:1})
  pick(g,'invoke')
  pick(g,'discard')
  assert.equal(g.players[3].hand.length,0)
  assert.equal(g.players[3].hp,1)
  checkCardOwnership(g)
  const h=board(560)
  const kept=[give(h,2,'闪'),give(h,2,'杀'),give(h,2,'杀')]
  run(h,{k:'damage',from:1,to:1,n:1})
  assert.equal(getDecision(h),null)
  run(h,{k:'damage',from:1,to:2,name:'杀',n:1})
  pick(h,'invoke')
  pick(h,'damage')
  assert.equal(h.players[2].hp,2)
  assert.deepEqual(h.players[2].hand,kept)
  checkCardOwnership(h)
})

test('界董卓的酒池在酒杀被闪抵消时不免除崩坏',()=>{
  const g=board(284)
  const wine=give(g,1,'酒')
  const slash=give(g,1,'杀')
  const dodge=give(g,2,'闪')
  run(g,{k:'play',seat:1})
  pick(g,card(wine))
  pick(g,card(slash))
  pick(g,'seat:2')
  pick(g,card(dodge))
  assert.equal(g.turn.jieJiuchiSafe,undefined)
  g.decision=null
  run(g,{k:'forestDecay',seat:1})
  assert.match(getDecision(g)!.prompt,/崩坏/)
})

test('身份#370 当先/伏枥 · 取弃牌堆的杀，仅在体力独占最高时翻面',()=>{
  const g=board(370)
  const slash=find(g,'杀')
  remove(g,slash)
  g.discard.push(slash)
  run(g,{k:'fameExtra',seat:1})
  assert.ok(g.players[1].hand.includes(slash))
  assert.equal(g.phase,'出牌阶段')
  for(const tied of [true,false]){
    const h=board(370)
    h.players.forEach((p, index) => {p.hp=index===1?0:1})
    const factions=new Set(h.players.map(p=>p.faction)).size
    if(tied)h.players[2].hp=factions
    run(h,{k:'fameStallOffer',seat:1})
    pick(h,'invoke')
    assert.equal(h.players[1].hp,factions)
    assert.equal(!!h.players[1].flags.flipped,!tied)
    assert.equal(h.players[1].flags.mobileStall,true)
    checkCardOwnership(h)
  }
})

test('身份#372 自守/宗室 · 手牌超过体力才解除杀次数限制，自守仍限制目标',()=>{
  for(const over of [false,true]){
    const g=board(372)
    g.players[1].hp=1
    const slash=give(g,1,'杀')
    if(over)give(g,1,'闪')
    run(g,{k:'turnPreparation',seat:1})
    assert.equal(!!g.turn.jieZongshiUnlimited,over)
    assert.equal(fireHandLimit(g,1),1+new Set(g.players.map(p=>p.faction)).size)
    g.stack=[];g.decision=null;g.turn.slashes=3
    assert.equal(playable(g,1,'杀',[slash]),over)
    run(g,{k:'fameGuard',seat:1})
    assert.equal(g.turn.mobileOnlySelf,true)
    assert.equal(playable(g,1,'杀',[slash]),false)
  }
})

test('身份#47 再起 · 受伤不提前摸牌，恢复后按失去的体力亮牌并分流红桃', () => {
  let g = board(47)
  run(g, {k:'damage', name:'决斗', from:2, to:1, n:3})
  assert.equal(g.decision, null)
  const hearts = [find(g,'桃','红桃'), find(g,'闪','红桃')]
  const other = find(g,'杀','梅花')
  top(g, hearts[0], other, hearts[1])
  const size = g.pile.length
  run(g, {k:'drawPhase',seat:1})
  g = reload(g)
  pick(g, 'invoke')
  assert.equal(g.players[1].hp, 3)
  assert.deepEqual(g.players[1].hand, [other])
  assert.equal(g.pile.length, size - 3)
  assert.ok(hearts.every(id => g.discard.includes(id)))
  assert.deepEqual(view(g,null).reveals.at(-1)?.cards.map(c => c.id), [hearts[0], other, hearts[1]])
  checkCardOwnership(g)
})

test('身份#56 新生 · 两点伤害可先拒绝后接受，新化身只对本人可见', () => {
  let g = draft({1:56})
  pick(g, options(g)[0].id)
  const original: string[] = [...g.players[1].flags.avatars]
  assert.equal(original.length, 2)
  g.stack = []
  g.decision = null
  run(g, {k:'damage', name:'决斗', from:2, to:1, n:2})
  pick(g, 'pass')
  assert.deepEqual(g.players[1].flags.avatars, original)
  g = reload(g)
  assert.match(getDecision(g)!.prompt, /新生/)
  pick(g, 'invoke')
  const names: string[] = g.players[1].flags.avatars
  assert.equal(new Set(names).size, 3)
  assert.ok(!g.players.some(p => names.includes(p.hero)))
  assert.ok(view(g,1).players[1].skillState?.join().includes(names[2]))
  assert.ok(!view(g,null).players[1].skillState?.join().includes(names[2]))
  assert.equal(view(g,null).players[1].statuses?.find(s => s.id === 'avatars')?.value, 3)
  checkCardOwnership(g)
})

test('身份#252 立军 · 火杀被闪避仍可献给主公，奖励只归献牌者', () => {
  for (const donate of [false, true]) {
    const g = board(252, 0)
    g.active = 1
    const slash = give(g, 1, '火杀'), dodge = give(g, 2, '闪')
    const reward = g.pile.at(-1)!
    play(g, slash, 1)
    pick(g, 'seat:2')
    pick(g, card(dodge))
    assert.equal(g.players[2].hp, 4)
    assert.equal(getDecision(g)?.seat, 1)
    pick(g, donate ? 'invoke' : 'pass')
    if (donate) {
      assert.equal(getDecision(g)?.seat, 0)
      pick(g, 'invoke')
    }
    assert.deepEqual(g.players[0].hand, donate ? [slash] : [])
    assert.deepEqual(g.players[1].hand, donate ? [reward] : [])
    assert.equal(g.discard.includes(slash), !donate)
    checkCardOwnership(g)
  }
})

test('身份#254 恃才 · 收回首件装备压顶，寸目从底摸，同回合第二件装备留场', () => {
  const g = board(254)
  const weapon = give(g,1,'诸葛连弩'), armor = give(g,1,'仁王盾')
  const bottom = g.pile[0]
  play(g,weapon,1)
  assert.ok(g.players[1].equip.includes(weapon))
  pick(g,'invoke')
  assert.equal(g.pile.at(-1), weapon)
  assert.ok(g.players[1].hand.includes(bottom))
  play(g,armor,1)
  assert.equal(g.decision, null)
  assert.deepEqual(g.players[1].equip, [armor])
  run(g,{k:'draw', seat:2, n:1})
  assert.deepEqual(g.players[2].hand, [weapon])
  checkCardOwnership(g)
})

test('身份#255 明任 · 开局五选一，结束阶段换任时收回旧牌并同时公开两张', () => {
  let g = draft({1:255})
  assert.equal(g.players[1].hand.length, 5)
  assert.equal(options(g).length, 5)
  const [old, next] = g.players[1].hand
  pick(g,card(old))
  assert.equal(g.players[1].flags.ren, old)
  assert.equal(g.players[1].hand.length, 4)
  g.stack = []
  g.decision = null
  g.active = 1
  run(g,{k:'endPhase',seat:1})
  g = reload(g)
  pick(g,card(next))
  assert.equal(g.players[1].flags.ren, next)
  assert.ok(g.players[1].hand.includes(old))
  assert.deepEqual(view(g,null).reveals.at(-1)?.cards.map(c => c.id), [old,next])
  checkCardOwnership(g)
})

test('身份#145 绝境 · 入濒死摸到酒自救后再摸一张，重连不多摸', () => {
  let g = board(145)
  const wine = find(g,'酒'), exit = find(g,'闪')
  top(g,wine,exit)
  run(g,{k:'loseHp',to:1,n:2})
  assert.deepEqual(g.players[1].hand,[wine])
  g = reload(g)
  pick(g,card(wine))
  assert.equal(g.players[1].hp,1)
  assert.equal(fireHandLimit(g,1),3)
  assert.deepEqual(g.players[1].hand,[exit])
  assert.equal(g.events?.filter(e => e.label === '绝境').length,2)
  assert.equal(g.players[1].flags.mobileJuejingDying, undefined)
  checkCardOwnership(g)
})

test('身份#138 马术 · 隔位角色可被杀且满足潜袭距离，放弃潜袭照常扣血', () => {
  const g = board(138)
  assert.equal(distance(g,1,3),1)
  assert.equal(distance(g,3,1),2)
  play(g,give(g,1,'杀'),1)
  pick(g,'seat:3')
  assert.match(getDecision(g)!.prompt,/潜袭/)
  pick(g,'pass')
  assert.equal(g.players[3].hp,3)
  assert.equal(g.players[3].maxHp,4)
  checkCardOwnership(g)
})

test('身份#156 马术 · 对手防御坐骑抵消技能，己方进攻坐骑恢复隔位杀的合法性', () => {
  const g = board(156)
  give(g,3,'绝影','equip')
  assert.equal(distance(g,1,3),2)
  assert.ok(!canSlash(g,1,3))
  give(g,1,'赤兔','equip')
  assert.ok(canSlash(g,1,3))
  play(g,give(g,1,'杀'),1)
  pick(g,'seat:3')
  assert.match(getDecision(g)!.prompt,/铁骑/)
  pick(g,'pass')
  assert.equal(g.players[3].hp,3)
  checkCardOwnership(g)
})

test('身份#158 奇袭 · 黑杀可拆远处防具，取消不耗牌，转换不占杀次数', () => {
  let g = board(158)
  const black = give(g,1,'杀','hand','梅花'), red = give(g,1,'杀','hand','红桃')
  const armor = give(g,3,'仁王盾','equip')
  run(g,{k:'play',seat:1})
  assert.ok(!options(g).some(o => o.id === 'qixi:' + red))
  pick(g,'qixi:' + black)
  pick(g,'cancel')
  assert.ok(g.players[1].hand.includes(black))
  pick(g,'qixi:' + black)
  pick(g,'seat:3')
  g = reload(g)
  pick(g,'visible:' + armor)
  assert.ok([armor,black].every(id => g.discard.includes(id)))
  assert.ok(options(g).some(o => o.id === card(red)))
  assert.equal(g.turn.slashes,0)
  checkCardOwnership(g)
})

test('身份#159 克己 · 决斗中打出火杀也会失去跳过弃牌的资格', () => {
  for (const answered of [false,true]) {
    const g = board(159)
    g.players[1].hp = 1
    const duel = give(g,1,'决斗')
    const retain = [give(g,1,'闪'),give(g,1,'桃')]
    const response = answered ? [give(g,2,'杀'),give(g,1,'火杀')] : []
    play(g,duel,1)
    pick(g,'seat:2')
    for (const id of response) pick(g,card(id))
    run(g,{k:'discardPhase',seat:1})
    if (answered) {
      assert.ok(!options(g).some(o => o.id === 'invoke'))
      pick(g,card(retain[0]))
      assert.deepEqual(g.players[1].hand,[retain[1]])
    } else {
      pick(g,'invoke')
      assert.deepEqual(g.players[1].hand,retain)
    }
    checkCardOwnership(g)
  }
})

test('身份#162 流离 · 改指雷杀后只有新目标能应闪，确认目标前不扣代价', () => {
  let g = board(162)
  g.active = 0
  const cost = give(g,1,'闪'), dodge = give(g,2,'闪')
  play(g,give(g,0,'雷杀'))
  pick(g,'seat:1')
  pick(g,'liuli:' + cost)
  assert.deepEqual(options(g).map(o => o.id), ['seat:2','pass'])
  assert.ok(g.players[1].hand.includes(cost))
  g = reload(g)
  pick(g,'seat:2')
  assert.equal(getDecision(g)?.seat,2)
  assert.ok(g.discard.includes(cost))
  pick(g,card(dodge))
  assert.equal(g.players[1].hp,3)
  assert.equal(g.players[2].hp,4)
  checkCardOwnership(g)
})

test('身份#164 护驾 · 应对无双时先由魏将出闪，再由另一魏将倾国代闪', () => {
  const g = board(164,0,{1:172,2:18,3:21})
  g.active = 1
  const dodge = give(g,2,'闪'), black = give(g,3,'杀','hand','黑桃')
  play(g,give(g,1,'杀'),1)
  pick(g,'seat:0')
  for (const [seat,id] of [[2,dodge],[3,black]]) {
    assert.equal(getDecision(g)?.seat,0)
    pick(g,'lord')
    assert.equal(getDecision(g)?.seat,seat)
    pick(g,card(id))
  }
  assert.equal(g.decision,null)
  assert.equal(g.players[0].hp,g.players[0].maxHp)
  assert.ok([dodge,black].every(id => g.discard.includes(id)))
  checkCardOwnership(g)
})

test('身份#171 急救 · 回合外连续以红装备和红手牌将负体力角色救回', () => {
  let g = board(171)
  g.active = 0
  const horse = give(g,1,'赤兔','equip'), red = give(g,1,'闪','hand','红桃')
  const black = give(g,1,'杀','hand','黑桃')
  g.players[2].hp = 1
  run(g,{k:'damage',name:'决斗',from:3,to:2,n:2})
  assert.ok(!options(g).some(o => o.id === card(black)))
  pick(g,card(horse))
  assert.equal(g.players[2].hp,0)
  g = reload(g)
  pick(g,card(red))
  assert.equal(g.players[2].hp,1)
  assert.ok(g.players[2].alive)
  assert.deepEqual(g.players[1].hand,[black])
  assert.ok([horse,red].every(id => g.discard.includes(id)))
  checkCardOwnership(g)
})

test('身份#172 无双 · 决斗每次轮到对方均需两杀，第二轮缺一张才受伤', () => {
  const g = board(172)
  const replies = [give(g,2,'火杀'), give(g,2,'雷杀'), give(g,1,'杀'), give(g,2,'杀')]
  play(g,give(g,1,'决斗'),1)
  pick(g,'seat:2')
  for (const [i, seat] of [2,2,1,2].entries()) {
    assert.equal(getDecision(g)?.seat, seat)
    assert.equal(g.players[2].hp,4)
    pick(g,card(replies[i]))
  }
  assert.equal(g.players[1].hp,5)
  assert.equal(g.players[2].hp,3)
  assert.ok(replies.every(id => g.discard.includes(id)))
  checkCardOwnership(g)
})
