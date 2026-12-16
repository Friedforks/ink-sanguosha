import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { playable } from '../game/cards'
import { applyCardBatch, getDecision, view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, draft, options, reload, top } from './mobile-identity-fixture'

const start=(g:Game)=>run(g,{k:'playPhase',seat:1})
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
function choose(g:Game,...tokens:string[]){
  for(const token of tokens)pick(g,token)
}

test('身份#66 啖酪 · 多目标铁索只免除自己的效果，单目标不能发动',()=>{
  const g=board(66)
  g.active=2
  const iron=give(g,2,'铁索连环')
  const expected=g.pile.at(-1)!
  play(g,iron,2)
  choose(g,'seat:1','seat:3')
  assert.equal(getDecision(g)?.seat,1)
  const declined=reload(g)
  pick(declined,'pass')
  assert.ok(declined.players[1].flags.chained)
  pick(g,'invoke')
  assert.ok(!g.players[1].flags.chained&&g.players[3].flags.chained)
  assert.deepEqual(g.players[1].hand,[expected])
  const h=board(66)
  h.active=2
  play(h,give(h,2,'决斗'),2)
  pick(h,'seat:1')
  assert.equal(h.players[1].hp,h.players[1].maxHp-1)
  assert.ok(!has(h,'invoke'))
  checkCardOwnership(g)
  checkCardOwnership(h)
})

test('身份#66 啖酪 · 五谷亮牌前先摸一，跳过本席取牌，剩余牌入弃牌堆',()=>{
  const g=board(66)
  g.active=2
  const harvest=give(g,2,'五谷丰登')
  const six=g.pile.filter(id=>g.cards[id].name==='杀').slice(0,6)
  top(g,...six)
  play(g,harvest,2)
  assert.match(getDecision(g)?.prompt??'',/啖酪/)
  assert.ok(!view(g,null).reveals.some(r=>r.title==='五谷丰登'&&r.cards.length===5))
  pick(g,'invoke')
  assert.deepEqual(g.players[1].hand,[six[0]])
  assert.deepEqual(options(g).map(o=>o.id),six.slice(1).map(id=>'pick:'+id))
  for(const [index,seat] of [2,3,4,0].entries()){
    assert.equal(getDecision(g)?.seat,seat)
    pick(g,'pick:'+six[index+1])
  }
  assert.equal(getDecision(g),null)
  assert.ok(g.discard.includes(six[5]))
  checkCardOwnership(g)
})

test('身份#66 鸡肋 · 超出手牌上限时只弃可弃的牌，无法支付全额仍能结束弃牌',()=>{
  const g=board(66)
  g.active=2
  g.players[2].hp=1
  const kept=[give(g,2,'杀'),give(g,2,'闪')]
  const costs=[give(g,2,'决斗'),give(g,2,'青釭剑')]
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  pick(g,'basic')
  run(g,{k:'discardPhase',seat:2})
  assert.deepEqual(options(g).map(o=>o.id),costs.map(card))
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,2,token,[kept[0],costs[1]]),null)
  const h=applyCardBatch(reload(g),2,token,costs)!
  assert.deepEqual(h.players[2].hand,kept)
  assert.equal(getDecision(h),null)
  checkCardOwnership(h)
})

test('身份#66 鸡肋 · 禁止伤害来源使用或打出指定类别的手牌，仅持续本回合',()=>{
  const g=board(66)
  g.active=2
  const slash=give(g,2,'杀'),gear=give(g,2,'青釭剑')
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  pick(g,'basic')
  run(g,{k:'response',seat:2,name:'杀',respondOnly:true,success:[],failure:[]})
  assert.equal(getDecision(g),null)
  run(g,{k:'play',seat:2})
  assert.ok(!has(g,card(slash))&&has(g,card(gear)))
  g.stack=[];g.decision=null
  run(g,{k:'startTurn',seat:2,extra:true})
  assert.ok(has(g,card(slash)))
  checkCardOwnership(g)
})

test('身份#84 缓释 · 由被判定者私选改判，旁观视角不公开诸葛瑾手牌',()=>{
  const g=board(84)
  g.active=2
  const replacement=give(g,1,'杀','hand','梅花')
  const other=give(g,1,'闪')
  const before=find(g,'桃','红桃')
  top(g,before)
  run(g,{k:'judge',seat:2,then:{k:'message',text:'判定完毕'}})
  pick(g,'invoke')
  assert.equal(getDecision(g)?.seat,2)
  assert.ok(has(g,card(replacement))&&has(g,card(other)))
  assert.equal(view(g,null).players[1].hand,undefined)
  const h=reload(g)
  pick(h,card(replacement))
  assert.deepEqual(h.players[1].hand,[other])
  assert.ok(h.discard.includes(before)&&h.discard.includes(replacement))
  checkCardOwnership(h)
})

test('身份#84 弘援 · 自己少摸一张，至多两名不同的其他角色各摸一张',()=>{
  const g=board(84)
  run(g,{k:'drawPhase',seat:1})
  const pass=reload(g)
  pick(pass,'pass')
  assert.equal(pass.players[1].hand.length,2)
  assert.ok(!has(g,'target:1'))
  pick(g,'target:2')
  assert.ok(!has(g,'target:2'))
  const one=reload(g)
  pick(one,'done')
  assert.deepEqual(one.players.map(p=>p.hand.length),[0,1,1,0,0])
  pick(g,'target:3')
  assert.deepEqual(g.players.map(p=>p.hand.length),[0,1,1,1,0])
  checkCardOwnership(g)
})

test('身份#84 明哲 · 回合外打出红牌可摸一，自己回合或黑色牌不触发',()=>{
  for(const [active,suit] of [[2,'红桃'],[1,'红桃'],[2,'黑桃']] as const){
    const g=board(84)
    g.active=active
    const slash=give(g,1,'杀','hand',suit)
    run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[]})
    pick(g,card(slash))
    const trigger=active!==1&&suit==='红桃'
    if(trigger)pick(g,'invoke')
    assert.equal(getDecision(g),null)
    assert.equal(g.players[1].hand.length,Number(trigger))
    checkCardOwnership(g)
  }
})

test('身份#89 自书 · 一次摸两张只加摸一，回合外所得留到当前回合结束再弃',()=>{
  const g=board(89)
  run(g,{k:'drawPhase',seat:1})
  assert.equal(g.players[1].hand.length,3)
  const kept=g.players[1].hand.slice()
  g.active=2
  run(g,{k:'draw',seat:1,n:2})
  const gained=g.players[1].hand.slice(3)
  assert.equal(gained.length,2)
  run(g,{k:'endPhase',seat:2},{k:'nextTurn',seat:2})
  assert.deepEqual(g.players[1].hand,kept)
  assert.ok(gained.every(id=>g.discard.includes(id)))
  checkCardOwnership(g)
})

test('身份#89 应援 · 只给出结算后的实体牌，同名不能再给，装备不触发',()=>{
  const g=board(89)
  play(g,give(g,1,'诸葛连弩'),1)
  assert.equal(getDecision(g),null)
  const first=give(g,1,'杀'),second=give(g,1,'杀')
  play(g,first,1)
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,3)
  assert.ok(g.discard.includes(first))
  assert.ok(!has(g,'target:1'))
  pick(g,'target:3')
  assert.deepEqual(g.players[3].hand,[first])
  play(g,second,1)
  pick(g,'seat:2')
  assert.equal(getDecision(g),null)
  assert.ok(g.discard.includes(second))
  checkCardOwnership(g)
})

test('身份#176 定品/法恩 · 黑判按已损体力摸牌并禁选原目标，红判翻面可再补牌',()=>{
  for(const red of [true,false]){
    const g=board(176)
    g.players[2].hp=2
    g.players[3].hp--
    const cost=give(g,1,'闪'),same=give(g,1,'杀'),other=give(g,1,'青釭剑')
    top(g,red?find(g,'桃','红桃'):find(g,'杀','黑桃'))
    start(g)
    choose(g,'skill:定品',card(cost),'target:2')
    if(red){
      assert.ok(g.players[1].flags.flipped)
      assert.match(getDecision(g)?.prompt??'',/法恩/)
      pick(g,'invoke')
      assert.equal(g.players[1].hand.length,3)
    }else assert.equal(g.players[2].hand.length,2)
    pick(g,'skill:定品')
    assert.ok(!has(g,card(same)))
    pick(g,card(other))
    assert.equal(has(g,'target:2'),red)
    assert.ok(has(g,'target:3'))
    checkCardOwnership(g)
  }
})

test('身份#183 渐营 · 同花色与同点数各可发动，跨出牌阶段不延续上张记录',()=>{
  const g=board(183)
  const cards=['青釭剑','绝影','赤兔'].map(name=>give(g,1,name))
  start(g)
  choose(g,card(cards[0]),card(cards[1]))
  assert.match(getDecision(g)?.prompt??'',/渐营/)
  pick(g,'invoke')
  assert.equal(g.players[1].hand.length,2)
  choose(g,card(cards[2]),'pass','end')
  const next=give(g,1,'麒麟弓')
  start(g)
  pick(g,card(next))
  assert.ok(has(g,'end'))
  checkCardOwnership(g)
})

test('身份#183 矢北 · 按伤害事件次数处理，首次两点仍只回一，后续额外失去一点',()=>{
  const g=board(183)
  const p=g.players[1]
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  assert.equal(p.hp,p.maxHp-1)
  run(g,{k:'heal',from:1,to:1,n:1},{k:'damage',from:2,to:1,n:1,name:'决斗'})
  assert.equal(p.hp,p.maxHp-2)
  checkCardOwnership(g)
})

test('身份#94 屯储/输粮 · 粮有独立牌区且阻止主动用杀，仍能响应，输粮后恢复用杀',()=>{
  const g=board(94)
  const slash=give(g,1,'杀'),reply=give(g,1,'杀')
  const stored=g.pile.at(-1)!
  run(g,{k:'drawPhase',seat:1})
  pick(g,'yes')
  assert.equal(g.players[1].hand.length,6)
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,1,token,[stored,stored]),null)
  const two=applyCardBatch(reload(g),1,token,[stored,reply])!
  assert.deepEqual(two.players[1].flags.mobileGrain,[stored,reply])
  checkCardOwnership(two)
  run(two,{k:'forestDeath',to:1,from:null,direct:true})
  assert.ok(two.discard.includes(stored)&&two.discard.includes(reply))
  assert.ok(!two.players[1].flags.mobileGrain?.length)
  checkCardOwnership(two)
  choose(g,card(stored),'done')
  assert.deepEqual(g.players[1].flags.mobileGrain,[stored])
  assert.ok(!g.players[1].hand.includes(stored))
  checkCardOwnership(g)
  const duplicate=reload(g)
  duplicate.players[1].hand.push(stored)
  assert.throws(()=>checkCardOwnership(duplicate),/实体牌重复/)
  const missing=reload(g)
  missing.players[1].flags.mobileGrain=[]
  assert.throws(()=>checkCardOwnership(missing),/实体牌丢失/)
  g.phase='出牌阶段'
  assert.equal(playable(g,1,'杀',[slash]),false)
  g.active=2
  run(g,{k:'response',seat:1,name:'杀',respondOnly:true,success:[],failure:[]})
  pick(g,card(reply))
  assert.ok(g.discard.includes(reply))
  run(g,{k:'endPhase',seat:2})
  const decline=reload(g)
  pick(decline,'pass')
  assert.deepEqual(decline.players[1].flags.mobileGrain,[stored])
  pick(g,card(stored))
  assert.ok(g.discard.includes(stored))
  assert.equal(g.players[2].hand.length,2)
  g.active=1;g.phase='出牌阶段'
  assert.equal(playable(g,1,'杀',[slash]),true)
  checkCardOwnership(g)
})

test('身份#123 称象 · 亮四张，合计十三可取，超额不可取，重连后其余入弃牌堆',()=>{
  const g=board(123)
  const cards=[9,4,5,10].map(rank=>contestCard(g,1,rank))
  top(g,...cards)
  run(g,{k:'damage',from:2,to:1,n:1,name:'决斗'})
  pick(g,'yes')
  assert.deepEqual(view(g,null).reveals.at(-1)?.cards.map(c=>c.id),cards)
  checkCardOwnership(g)
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,1,token,[cards[0],cards[2]]),null)
  const exact=applyCardBatch(g,1,token,cards.slice(0,2))!
  assert.deepEqual(exact.players[1].hand,cards.slice(0,2))
  checkCardOwnership(exact)
  pick(g,card(cards[0]))
  assert.ok(!has(g,card(cards[2]))&&!has(g,card(cards[3])))
  const h=reload(g)
  pick(h,card(cards[1]))
  if(has(h,'done'))pick(h,'done')
  assert.deepEqual(h.players[1].hand,cards.slice(0,2))
  assert.ok(cards.slice(2).every(id=>h.discard.includes(id)))
  checkCardOwnership(h)
})

test('身份#123 仁心 · 目标恰好一血可弃装备翻面抵消整次伤害，二血不触发',()=>{
  for(const hp of [1,2]){
    const g=board(123)
    g.players[2].hp=hp
    const armor=give(g,1,'八卦阵','equip')
    const other=give(g,1,'闪')
    run(g,{k:'damage',from:3,to:2,n:hp===1?2:1,name:'杀'})
    if(hp===1){
      assert.ok(!has(g,card(other)))
      pick(g,card(armor))
    }
    assert.equal(g.players[2].hp,1)
    assert.equal(!!g.players[1].flags.flipped,hp===1)
    assert.equal(g.discard.includes(armor),hp===1)
    checkCardOwnership(g)
  }
})

test('身份#125 峻刑 · 弃牌须避开全部已付类别，拒绝改翻面摸等量，阶段限一次',()=>{
  const g=board(125)
  const basic=give(g,1,'杀'),gear=give(g,1,'赤兔')
  give(g,1,'桃')
  const same=give(g,2,'闪'),alsoSame=give(g,2,'青釭剑'),trick=give(g,2,'决斗')
  start(g)
  choose(g,'skill:峻刑',card(basic),card(gear),'done','target:2')
  assert.ok(!has(g,card(same))&&!has(g,card(alsoSame)))
  const h=reload(g)
  pick(h,'flip')
  assert.ok(h.players[2].flags.flipped)
  assert.equal(h.players[2].hand.length,5)
  pick(g,card(trick))
  assert.deepEqual(g.players[2].hand,[same,alsoSame])
  assert.ok(!has(g,'skill:峻刑'))
  checkCardOwnership(g)
  checkCardOwnership(h)
})

test('身份#125 御策 · 亮牌不扣手牌，伤害来源可弃异类手牌阻止回复',()=>{
  const g=board(125)
  const shown=give(g,1,'闪'),same=give(g,2,'杀'),other=give(g,2,'决斗')
  run(g,{k:'damage',from:2,to:1,n:1,name:'决斗'})
  pick(g,card(shown))
  assert.equal(getDecision(g)?.seat,2)
  assert.ok(!has(g,card(same)))
  const h=reload(g)
  pick(h,'pass')
  assert.equal(h.players[1].hp,h.players[1].maxHp)
  pick(g,card(other))
  assert.equal(g.players[1].hp,g.players[1].maxHp-1)
  assert.deepEqual(g.players[1].hand,[shown])
  assert.ok(g.discard.includes(other))
  checkCardOwnership(g)
})

test('身份#182 慎行 · 可弃置手牌与装备，弃两张摸一，资源仍足时可重复',()=>{
  const g=board(182)
  const eq=give(g,1,'青釭剑','equip'),cost=give(g,1,'杀')
  const kept=give(g,1,'闪'),reward=g.pile.at(-1)!
  start(g)
  choose(g,'skill:慎行',card(eq),card(cost))
  assert.deepEqual(g.players[1].hand,[kept,reward])
  assert.ok(g.discard.includes(eq)&&g.discard.includes(cost))
  choose(g,'skill:慎行',card(kept),card(reward))
  assert.equal(g.players[1].hand.length,1)
  assert.ok(!has(g,'skill:慎行'))
  checkCardOwnership(g)
})

test('身份#182 秉壹 · 同色不同花色允许选自己，不可重复指定，混色只展示',()=>{
  for(const uniform of [true,false]){
    const g=board(182)
    const hand=[give(g,1,'桃','hand','红桃'),give(g,1,'杀','hand',uniform?'方块':'黑桃')]
    run(g,{k:'endPhase',seat:1})
    pick(g,'yes')
    assert.deepEqual(view(g,null).reveals.at(-1)?.cards.map(c=>c.id),hand)
    if(uniform){
      pick(g,'target:1')
      assert.ok(!has(g,'target:1'))
      pick(g,'target:2')
    }
    assert.equal(getDecision(g),null)
    assert.equal(g.players[1].hand.length,2+Number(uniform))
    assert.equal(g.players[2].hand.length,Number(uniform))
    checkCardOwnership(g)
  }
})

test('身份#207 巨贾 · 发牌额外获得体力上限张，受伤仍按上限增加手牌额度',()=>{
  const g=draft({1:207})
  const p=g.players[1]
  assert.equal(p.hand.length,4+p.maxHp)
  p.hp--
  assert.equal(fireHandLimit(g,1),p.hp+p.maxHp)
  checkCardOwnership(g)
})

test('身份#207 资援 · 只交合计十三的手牌，受赠者回血，本阶段不可重复',()=>{
  const g=board(207)
  const a=contestCard(g,1,5),b=contestCard(g,1,8),c=contestCard(g,1,13)
  g.players[2].hp=3
  start(g)
  pick(g,'skill:资援')
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,1,token,[a]),null)
  assert.equal(applyCardBatch(g,1,token,[a,c]),null)
  const h=applyCardBatch(reload(g),1,token,[c])!
  pick(h,'target:2')
  assert.deepEqual(h.players[2].hand,[c])
  checkCardOwnership(h)
  pick(g,card(a))
  assert.ok(!has(g,card(c)))
  pick(g,card(b))
  assert.ok(!has(g,'target:1'))
  pick(g,'target:2')
  assert.deepEqual(g.players[2].hand,[a,b])
  assert.equal(g.players[2].hp,4)
  assert.ok(!has(g,'skill:资援'))
  checkCardOwnership(g)
})
