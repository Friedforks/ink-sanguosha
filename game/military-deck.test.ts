import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cardMeta, deck} from './catalog'
import {cardOptions, distance} from './cards'
import {give, pick, play, run, table} from './card-test-support'
import {getDecision} from './engine'
import {militaryDeck} from './military-deck'
import {discard, remove} from './shared'
import {humanDecision} from './skill-ui'

function battle() {
  return table(5,'identity')
}

test('军争52格逐张匹配出版牌表，包含32基本、14锦囊、6装备',()=>{
  // Cross-check by card name and suit rather than transcribing the runtime rank rows.
  const expected:Record<string,string> = {
    火杀:'- 47T - 45', 雷杀:'45678 - 5678 -', 闪:'- 89JQ - 678TJ', 桃:'- 56 - 23',
    酒:'39 - 39 9', 火攻:'- 23 - Q', 铁索连环:'JQ - TJQK -', 兵粮寸断:'T - 4 -',
    无懈可击:'K AK - -', 古锭刀:'A - - -', 朱雀羽扇:'- - - A', 藤甲:'2 - 2 -',
    白银狮子:'- - A -', 骅骝:'- - - K',
  }
  assert.equal(militaryDeck.length,52)
  assert.equal(new Set(militaryDeck.map(c=>c.suit+c.rank)).size,52)
  assert.deepEqual(new Set(militaryDeck.map(c=>c.name)),new Set(Object.keys(expected)))
  for(const [name,bySuit] of Object.entries(expected)){
    const actual=['黑桃','红桃','梅花','方块'].map(suit=>militaryDeck
      .filter(c=>c.name===name&&c.suit===suit).map(c=>'A23456789TJQK'[c.rank-1]).join('')||'-')
    assert.equal(actual.join(' '),bySuit,name)
  }
  function counts(cards:typeof deck) {
    const groups=[0,0,0]
    for(const card of cards){
      const type=cardMeta[card.name].type
      groups[type==='基本'?0:type==='锦囊'||type==='延时'?1:2]++
    }
    return groups
  }
  assert.deepEqual(counts(militaryDeck),[32,14,6])
  assert.deepEqual(counts([...deck,...militaryDeck]),[85,50,25])
})

test('火雷杀共享次数，决斗、南蛮均接受属性杀作为响应',()=>{
  for(const name of ['火杀','雷杀']){
    const g=battle(), id=give(g,0,name), second=give(g,0,'杀')
    play(g,id);pick(g,'seat:1')
    assert.equal(g.players[1].hp,3)
    assert.equal(g.lastPlay?.name,name)
    assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+second))
    for(const trick of ['决斗','南蛮入侵']){
      const h=battle(),answer=give(h,1,name)
      play(h,give(h,0,trick));if(trick==='决斗')pick(h,'seat:1')
      pick(h,'card:'+answer)
      assert.equal(h.players[1].hp,4)
      assert.equal(h.players[0].hp,trick==='决斗'?3:4)
    }
  }
})

test('军争普通无懈取消一个铁索目标，第二名角色仍被横置',()=>{
  const g=battle(), counter=give(g,2,'无懈可击')
  play(g,give(g,0,'铁索连环'));pick(g,'seat:1');pick(g,'seat:3');pick(g,'card:'+counter)
  assert.ok(!g.players[1].flags.chained)
  assert.ok(g.players[3].flags.chained)
})

test('军争铁索重铸无目标且不触发集智，选择两人时分别翻转横置状态',()=>{
  const g=battle(), chain=give(g,0,'铁索连环')
  g.players[0].hero='黄月英'
  run(g,...cardOptions(g,0).find(o=>o.id==='recast:'+chain)!.next)
  assert.equal(getDecision(g),null)
  assert.ok(g.discard.includes(chain))
  assert.equal(g.players[0].hand.length,1)
  g.players[0].hero=''
  g.players[1].flags.chained=true
  play(g,give(g,0,'铁索连环'));pick(g,'seat:1');pick(g,'seat:2')
  assert.equal(g.players[1].flags.chained,false)
  assert.equal(g.players[2].flags.chained,true)
})

test('铁索重铸是本张牌的行动，选首个目标前可改为重铸，选人后仅可继续连环',()=>{
  for(const mode of ['identity','military8'] as const){
    const g=table(mode==='military8'?8:5,mode), chain=give(g,0,'铁索连环')
    give(g,1,'无懈可击')
    const option=()=>humanDecision(g,getDecision(g)!).options.find(o=>o.id==='recast:'+chain)
    run(g,{k:'play',seat:0})
    assert.equal(option()?.cardId,chain)
    assert.equal(option()?.skillName,undefined)
    pick(g,'card:'+chain);assert.equal(option()?.cardId,chain)
    pick(g,'seat:1');assert.equal(option(),undefined)
    pick(g,'cancel');pick(g,'card:'+chain);const drawn=g.pile.at(-1)!
    pick(g,'recast:'+chain)
    assert.deepEqual(g.players[0].hand,[drawn])
    assert.ok(g.discard.includes(chain))
    assert.ok(!g.players.some(p=>p.flags.chained))
    assert.equal(getDecision(g)?.seat,0)
    assert.ok(!g.events?.some(e=>e.type==='skill'&&e.label==='连环'))
  }
})

test('庞统的梅花手牌可在选人前用连环重铸；奇策与蛊惑声明的铁索没有重铸入口',()=>{
  const p=battle(),club=give(p,0,'杀','hand','梅花')
  p.ruleset='expansion';p.players[0].hero='庞统'
  run(p,{k:'play',seat:0})
  const projected=()=>humanDecision(p,getDecision(p)!).options.find(o=>o.id==='recast:'+club)
  assert.equal(projected()?.skillName,'连环')
  pick(p,'lianhuan:'+club);assert.equal(projected()?.skillName,'连环')
  pick(p,'recast:'+club);assert.ok(p.discard.includes(club))
  assert.ok(p.events?.some(e=>e.type==='skill'&&e.label==='连环'))
  for(const declaration of [{conversion:'奇策'},{windBluff:true}]){
    const g=battle(),iron=give(g,0,'铁索连环')
    run(g,{k:'cardSelect',from:0,name:'铁索连环',chosen:[],costs:[iron],...declaration})
    assert.ok(getDecision(g)?.options.some(o=>o.targetSeat===1))
    assert.ok(!getDecision(g)?.options.some(o=>o.id.startsWith('recast:')))
  }
})

test('往烈限制使用牌后，仍能单独重铸铁索连环',()=>{
  const g=battle(),iron=give(g,0,'铁索连环')
  g.turn.wanglieStop=true
  const options=cardOptions(g,0).map(o=>o.id)
  assert.ok(!options.includes('card:'+iron));assert.ok(options.includes('recast:'+iron))
})

test('酒杀按首目标实际掉血传导，中间的白银狮子不改变下一目标基数',()=>{
  const g=battle()
  for(const seat of [1,2,3])g.players[seat].flags.chained=true
  give(g,2,'白银狮子','equip')
  play(g,give(g,0,'酒'));play(g,give(g,0,'火杀'));pick(g,'seat:1')
  assert.deepEqual(g.players.slice(1,4).map(p=>p.hp),[2,3,2])
  assert.ok(g.players.slice(1,4).every(p=>!p.flags.chained))
  const events=g.events!.filter(e=>e.type==='damage')
  assert.deepEqual(events.map(e=>[e.from,e.to,e.amount]),[[0,1,2],[0,2,1],[0,3,2]])
})

test('首目标死亡后仍传导；被闪避则不传导且耗去酒',()=>{
  const g=battle()
  g.players[1].hp=1
  for(const i of [1,2])g.players[i].flags.chained=true
  play(g,give(g,0,'雷杀'));pick(g,'seat:1')
  assert.equal(g.players[1].alive,false);assert.equal(g.players[2].hp,3)
  const h=battle(),dodge=give(h,1,'闪')
  h.players[1].flags.chained=true;h.players[2].flags.chained=true
  give(h,0,'诸葛连弩','equip')
  play(h,give(h,0,'酒'));play(h,give(h,0,'火杀'));pick(h,'seat:1');pick(h,'card:'+dodge)
  assert.ok(h.players[1].flags.chained&&h.players[2].flags.chained)
  play(h,give(h,0,'杀'));pick(h,'seat:1')
  assert.equal(h.players[1].hp,3);assert.equal(h.players[2].hp,4)
})

test('实体酒可连续自救至正体力，即使本回合已经饮酒，其他席的酒只留在手中',()=>{
  const g=battle()
  play(g,give(g,0,'酒'))
  const a=give(g,0,'酒'),b=give(g,0,'酒'),other=give(g,1,'酒')
  assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+a))
  g.players[0].hp=1;run(g,{k:'damage',from:1,to:0,n:2})
  pick(g,'card:'+a);pick(g,'card:'+b)
  assert.equal(g.players[0].hp,1)
  assert.ok(g.players[1].hand.includes(other))
})

test('朱雀羽扇可选择保留普杀或转火，藤甲分别处理普通杀、属性杀和群攻',()=>{
  for(const [name,choice,hp] of [['杀','normal',4],['杀','fire',2],['雷杀','',3],['南蛮入侵','',4],['万箭齐发','',4]] as const){
    const g=battle()
    give(g,0,'朱雀羽扇','equip');give(g,1,'藤甲','equip')
    play(g,give(g,0,name))
    if(['杀','雷杀'].includes(name))pick(g,'seat:1')
    if(choice)pick(g,choice)
    assert.equal(g.players[1].hp,hp,name+choice)
  }
})

test('古锭刀仅对无手牌原目标加伤，青釭剑效果仅适用于原目标防具',()=>{
  const g=battle()
  give(g,0,'古锭刀','equip')
  g.players[1].flags.chained=g.players[2].flags.chained=true
  play(g,give(g,0,'雷杀'));pick(g,'seat:1')
  assert.equal(g.players[1].hp,2);assert.equal(g.players[2].hp,2)
  const h=battle()
  give(h,0,'青釭剑','equip');give(h,1,'藤甲','equip');give(h,2,'藤甲','equip')
  h.players[1].flags.chained=h.players[2].flags.chained=true
  play(h,give(h,0,'火杀'));pick(h,'seat:1')
  assert.equal(h.players[1].hp,3);assert.equal(h.players[2].hp,2)
})

test('白银狮子只在移出装备区时回复，失去体力不受免伤保护',()=>{
  const g=battle(),lion=give(g,0,'白银狮子','equip')
  run(g,{k:'loseHp',to:0,n:2});assert.equal(g.players[0].hp,2)
  play(g,give(g,0,'藤甲'));assert.equal(g.players[0].hp,3)
  assert.ok(g.discard.includes(lion))
  remove(g,lion);g.players[0].hand.push(lion)
  discard(g,lion);run(g)
  assert.equal(g.players[0].hp,3)
})

test('兵粮受骅骝距离及同名限制，梅花通过与非梅花跳摸各有独立结算',()=>{
  for(const suit of ['梅花','红桃']){
    const g=battle(),shortage=give(g,0,'兵粮寸断'),horse=give(g,1,'骅骝','equip')
    assert.equal(distance(g,0,1),2);assert.equal(distance(g,1,0),1)
    play(g,shortage);assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:1'));pick(g,'cancel')
    discard(g,horse);play(g,shortage);pick(g,'seat:1')
    const second=give(g,0,'兵粮寸断');play(g,second)
    assert.ok(!getDecision(g)!.options.some(o=>o.id==='seat:1'));pick(g,'cancel')
    const judge=g.pile.find(id=>g.cards[id].suit===suit)!
    remove(g,judge);g.pile.push(judge)
    run(g,{k:'delayed',seat:1,card:shortage})
    assert.equal(Boolean(g.turn.skipDraw),suit!=='梅花')
    assert.ok(g.discard.includes(shortage)&&g.discard.includes(judge))
  }
})

test('火攻只接受展示牌的同花色；桃与军争新增的闪沿用标准响应',()=>{
  const g=battle(),shown=give(g,1,'闪','hand','红桃'),redDiamond=give(g,0,'桃','hand','方块')
  const payment=give(g,0,'桃','hand','红桃')
  play(g,give(g,0,'火攻'));pick(g,'seat:1');pick(g,'card:'+shown)
  assert.ok(!getDecision(g)!.options.some(o=>o.id==='card:'+redDiamond))
  pick(g,'card:'+payment)
  assert.ok(g.players[1].hand.includes(shown));assert.equal(g.players[1].hp,3)
  g.players[0].hp=3;play(g,redDiamond);assert.equal(g.players[0].hp,4)
})
