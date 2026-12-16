import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run } from '../game/card-test-support'
import { distance, playable } from '../game/cards'
import { applyCardBatch, getDecision, view } from '../game/engine'
import { fireHandLimit } from '../game/fire'
import { describeCard } from '../game/match-memory'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, options, reload } from './mobile-identity-fixture'

const start=(g:Game)=>run(g,{k:'playPhase',seat:1})
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
function choose(g:Game,...tokens:string[]){
  for(const token of tokens)pick(g,token)
}

test('身份#90 功獒 · 他人死亡增加上限并恢复，非击杀者也能触发',()=>{
  const g=board(90)
  const p=g.players[1],max=p.maxHp
  p.hp=max-1
  run(g,{k:'forestDeath',to:2,from:3,direct:true})
  assert.equal(g.players[2].alive,false)
  assert.equal(p.maxHp,max+1)
  assert.equal(p.hp,max)
  checkCardOwnership(g)
})

test('身份#90 举义 · 上限严格大于存活人数且受伤才觉醒，后续崩坏减上限触发威重',()=>{
  for(const [max,hp] of [[5,3],[6,6],[6,5]]){
    const g=board(90)
    const p=g.players[1],awake=hp<max&&max>5
    p.maxHp=max;p.hp=hp
    give(g,1,'杀')
    run(g,{k:'startTurn',seat:1})
    assert.equal(skill(g,1,'崩坏'),awake)
    assert.equal(skill(g,1,'威重'),awake)
    assert.equal(p.hand.length,(awake?max:1)+2)
    if(awake){
      g.stack=[];g.decision=null
      run(g,{k:'endPhase',seat:1})
      pick(g,'max')
      assert.equal(p.maxHp,max-1)
      assert.equal(p.hand.length,max+3)
    }
    checkCardOwnership(g)
  }
})

test('身份#177 奔袭 · 使用后单向缩距，全部距离一可双目标并无视防具，下回合清除',()=>{
  const g=board(177,1,{3:2})
  give(g,2,'仁王盾','equip')
  give(g,3,'藤甲','equip')
  assert.equal(distance(g,1,3),2)
  play(g,give(g,1,'八卦阵'),1)
  assert.equal(distance(g,1,3),1)
  assert.equal(distance(g,3,1),2)
  play(g,give(g,1,'杀','hand','黑桃'),1)
  choose(g,'seat:2','seat:3')
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[3].hp,3)
  run(g,{k:'startTurn',seat:2})
  assert.equal(distance(g,1,3),2)
  checkCardOwnership(g)
})

test('身份#177 奔袭 · 仍有距离大于一的人时，黑杀仍会被仁王盾抵消',()=>{
  const g=board(177)
  give(g,3,'绝影','equip')
  give(g,2,'仁王盾','equip')
  assert.equal(distance(g,1,3),3)
  play(g,give(g,1,'杀','hand','黑桃'),1)
  pick(g,'seat:2')
  assert.equal(distance(g,1,3),2)
  assert.equal(g.players[2].hp,4)
  assert.equal(getDecision(g),null)
  checkCardOwnership(g)
})

test('身份#92 鸩毒 · 弃手牌使行动者先饮酒再受伤，拒绝不支付不增伤',()=>{
  const g=board(92)
  g.active=2
  const cost=give(g,1,'桃'),armor=give(g,1,'八卦阵','equip')
  const slash=give(g,2,'杀')
  run(g,{k:'playPhase',seat:2})
  assert.equal(getDecision(g)?.seat,1)
  assert.ok(!has(g,card(armor)))
  const pass=reload(g)
  pick(pass,'pass')
  assert.deepEqual(pass.players[1].hand,[cost])
  assert.equal(pass.players[2].hp,4)
  assert.ok(!pass.turn.wine)
  pick(g,card(cost))
  assert.equal(g.turn.wine,1)
  assert.equal(g.players[2].hp,3)
  assert.ok(g.discard.includes(cost))
  choose(g,card(slash),'seat:3')
  assert.equal(g.players[3].hp,g.players[3].maxHp-2)
  assert.ok(!g.turn.wine)
  checkCardOwnership(g)
})

test('身份#92 戚乱 · 他人回合击杀两名角色，结束时按击杀数摸六，放弃不摸',()=>{
  const g=board(92)
  g.active=2
  run(g,{k:'forestDeath',to:3,from:1,direct:true},{k:'forestDeath',to:4,from:1,direct:true})
  assert.ok(!g.winner)
  const before=g.players[1].hand.length
  run(g,{k:'nextTurn',seat:2})
  assert.equal(getDecision(g)?.seat,1)
  assert.match(getDecision(g)?.prompt??'',/戚乱/)
  const declined=reload(g)
  pick(declined,'pass')
  assert.equal(declined.players[1].hand.length,before)
  pick(g,'invoke')
  assert.equal(g.players[1].hand.length,before+6)
  checkCardOwnership(g)
})

test('身份#129 夺刀 · 只在受到杀伤害后可弃牌取武器，拒绝保留费用',()=>{
  for(const name of ['决斗','杀']){
    const g=board(129)
    const weapon=give(g,2,'青釭剑','equip'),cost=give(g,1,'闪')
    run(g,{k:'damage',from:2,to:1,n:1,name})
    if(name==='杀'){
      const pass=reload(g)
      pick(pass,'pass')
      assert.deepEqual(pass.players[1].hand,[cost])
      assert.deepEqual(pass.players[2].equip,[weapon])
      pick(g,card(cost))
      assert.ok(g.discard.includes(cost))
      assert.deepEqual(g.players[1].hand,[weapon])
      assert.equal(g.players[2].equip.length,0)
    }else assert.equal(getDecision(g),null)
    checkCardOwnership(g)
  }
})

test('身份#129 暗箭 · 以目标的攻击范围判断，距离二且对方有远程武器时不增伤',()=>{
  for(const armed of [false,true]){
    const g=board(129,1,{3:2})
    give(g,1,'青釭剑','equip')
    if(armed)give(g,3,'青龙偃月刀','equip')
    play(g,give(g,1,'杀'),1)
    pick(g,'seat:3')
    assert.equal(g.players[3].hp,armed?3:2)
    checkCardOwnership(g)
  }
})

test('身份#239 图射 · 双目标铁索按两人摸牌，保留基本牌时不询问，装备不触发',()=>{
  for(const keep of [false,true]){
    const g=board(239)
    play(g,give(g,1,'八卦阵'),1)
    assert.equal(getDecision(g),null)
    if(keep)give(g,1,'闪')
    play(g,give(g,1,'铁索连环'),1)
    choose(g,'seat:2','seat:3')
    if(!keep){
      const pass=reload(g)
      pick(pass,'pass')
      assert.equal(pass.players[1].hand.length,0)
      pick(g,'invoke')
    }
    assert.equal(getDecision(g),null)
    assert.equal(g.players[1].hand.length,keep?1:2)
    checkCardOwnership(g)
  }
})

test('身份#239 立牧 · 方块自置乐并恢复，判定区有牌才可向攻击范围内连续用杀',()=>{
  const g=board(239)
  const diamond=give(g,1,'闪','hand','方块')
  const first=give(g,1,'杀','hand','黑桃'),second=give(g,1,'杀','hand','梅花')
  give(g,1,'桃')
  const p=g.players[1]
  p.hp--
  start(g)
  pick(g,'skill:立牧')
  assert.ok(!has(g,card(first)))
  const pass=reload(g)
  pick(pass,'pass')
  assert.equal(pass.players[1].judge.length,0)
  assert.ok(pass.players[1].hand.includes(diamond))
  pick(g,card(diamond))
  assert.equal(p.hp,p.maxHp)
  assert.deepEqual(p.judge,[diamond])
  assert.equal(view(g,null).players[1].judge[0].name,'乐不思蜀')
  assert.ok(!has(g,'skill:立牧'))
  choose(g,card(first),'seat:2',card(second))
  assert.ok(!has(g,'seat:3'))
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,2)
  checkCardOwnership(g)
})

function checkStore(g:Game,zone:string){
  const ids:number[]=g.players[1].flags[zone]
  assert.ok(ids.length)
  checkCardOwnership(g)
  const publicStatus=view(g,null).players[1].statuses?.find(s=>s.id===zone)
  assert.equal(publicStatus?.value,ids.length)
  for(const id of ids)assert.ok(!publicStatus!.detail.includes(describeCard(g,id)))
  if(zone!=='mobileKuangbi'){
    const own=view(g,1).players[1].statuses?.find(s=>s.id===zone)
    for(const id of ids)assert.ok(own?.detail.includes(describeCard(g,id)))
  }
  const h=reload(g)
  h.players[1].hand.push(ids[0])
  assert.throws(()=>checkCardOwnership(h),/实体牌重复/)
  const dead=reload(g)
  dead.stack=[];dead.decision=null
  run(dead,{k:'forestDeath',to:1,from:null,direct:true})
  assert.equal(dead.players[1].alive,false)
  assert.ok(ids.every(id=>dead.discard.includes(id)))
  checkCardOwnership(dead)
}

test('身份#206 推锋 · 逐点可放弃，准备移除两锋后摸四，限本回合额外使用两张杀',()=>{
  const g=board(206)
  g.active=2
  const a=give(g,1,'闪'),b=give(g,1,'青釭剑','equip')
  run(g,{k:'damage',from:2,to:1,name:'决斗',n:2})
  pick(g,card(a))
  const pass=reload(g)
  pick(pass,'pass')
  assert.deepEqual(pass.players[1].flags.mobileFeng,[a])
  pick(g,card(b))
  assert.deepEqual(g.players[1].flags.mobileFeng,[a,b])
  checkStore(g,'mobileFeng')
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].hand.length,6)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  const slash=give(g,1,'杀')
  g.turn.slashes=2
  assert.equal(playable(g,1,'杀',[slash]),true)
  g.turn.slashes=3
  assert.equal(playable(g,1,'杀',[slash]),false)
  checkCardOwnership(g)
})

test('身份#219 匡弼 · 由对方选至多三张寄存，下回合取得原牌且补偿寄存者',()=>{
  const g=board(219)
  const cards=['杀','闪','桃','酒'].map(name=>give(g,2,name))
  start(g)
  choose(g,'skill:匡弼','target:2')
  assert.equal(getDecision(g)?.seat,2)
  assert.equal(view(g,null).players[2].hand,undefined)
  const token=getDecision(g)!.id
  assert.equal(applyCardBatch(g,2,token,cards),null)
  const partial=applyCardBatch(reload(g),2,token,cards.slice(0,2))!
  assert.deepEqual(partial.players[1].flags.mobileKuangbi,cards.slice(0,2))
  assert.deepEqual(partial.players[2].hand,cards.slice(2))
  checkCardOwnership(partial)
  for(const id of cards.slice(0,3))pick(g,card(id))
  assert.deepEqual(g.players[1].flags.mobileKuangbi,cards.slice(0,3))
  assert.deepEqual(g.players[2].hand,[cards[3]])
  assert.ok(!has(g,'skill:匡弼'))
  checkStore(g,'mobileKuangbi')
  pick(g,'end')
  const h=reload(g)
  run(h,{k:'startTurn',seat:1})
  assert.ok(cards.slice(0,3).every(id=>h.players[1].hand.includes(id)))
  assert.equal(h.players[1].hand.length,5)
  assert.equal(h.players[2].hand.length,4)
  assert.ok(!h.players[1].flags.mobileKuangbi?.length)
  checkCardOwnership(h)
})

test('身份#232 辟撰 · 自用与被指定的黑桃均可入书，保留隐私，最多四张并提高上限',()=>{
  const g=board(232)
  const limit=fireHandLimit(g,1)
  const expected:number[]=[]
  for(const [index,name] of ['青釭剑','绝影','八卦阵','寒冰剑','雌雄双股剑'].entries()){
    const equip=give(g,1,name,'hand','黑桃')
    const id=g.pile.at(-1)!
    play(g,equip,1)
    if(index<4){
      const pass=reload(g)
      pick(pass,'pass')
      assert.equal(fireHandLimit(pass,1),limit+index)
      pick(g,'yes')
      expected.push(id)
      assert.deepEqual(g.players[1].flags.mobileBooks,expected)
    }
    assert.equal(getDecision(g),null)
  }
  assert.equal(fireHandLimit(g,1),limit+4)
  checkStore(g,'mobileBooks')
  const h=board(232)
  h.active=2
  play(h,give(h,2,'杀','hand','黑桃'),2)
  choose(h,'seat:1','yes')
  assert.equal(h.players[1].flags.mobileBooks.length,1)
  checkCardOwnership(h)
})

test('身份#232 通博 · 等量交换后四种花色必须交给其他人，拒绝交换则保留原书',()=>{
  const g=board(232)
  const books=[give(g,1,'桃','hand','红桃'),give(g,1,'杀','hand','黑桃'),give(g,1,'杀','hand','梅花'),give(g,1,'闪','hand','红桃')]
  g.players[1].flags.mobileBooks=g.players[1].hand.splice(0)
  const exchange=give(g,1,'闪','hand','方块')
  run(g,{k:'drawPhase',seat:1})
  const pass=reload(g)
  pick(pass,'pass')
  assert.deepEqual(pass.players[1].flags.mobileBooks,books)
  choose(g,'yes',card(exchange),card(books[3]))
  if(has(g,'done'))pick(g,'done')
  const distributed=[...books.slice(0,3),exchange]
  for(const [i,id] of distributed.entries()){
    pick(g,card(id))
    assert.ok(!has(g,'target:1'))
    pick(g,'target:'+(2+i%2))
  }
  assert.ok(g.players[1].hand.includes(books[3]))
  assert.ok(!g.players[1].flags.mobileBooks?.length)
  assert.deepEqual(g.players[2].hand,[books[0],books[2]])
  assert.deepEqual(g.players[3].hand,[books[1],exchange])
  checkCardOwnership(g)
})

test('身份#259 狼袭 · 不能选择高体力者，随机零到两点可按相同初态重演',()=>{
  const damage=new Set<number>()
  for(const seed of [1,8192,14000]){
    const g=board(259)
    g.players[1].hp=g.players[2].hp=3
    run(g,{k:'turnPreparation',seat:1})
    assert.ok(!has(g,'target:1')&&!has(g,'target:4'))
    g.rng=seed
    const replay=reload(g)
    pick(g,'target:2')
    pick(replay,'target:2')
    assert.equal(g.players[2].hp,replay.players[2].hp)
    assert.equal(g.rng,replay.rng)
    damage.add(3-g.players[2].hp)
    checkCardOwnership(g)
  }
  assert.deepEqual([...damage].sort(),[0,1,2])
})

test('身份#259 亦算 · 结算后减上限取回锦囊仅一次，放弃保留上限',()=>{
  const g=board(259)
  const max=g.players[1].maxHp
  const duel=give(g,1,'决斗')
  play(g,duel,1)
  pick(g,'seat:2')
  assert.equal(g.players[2].hp,3)
  assert.ok(g.discard.includes(duel))
  const h=reload(g)
  pick(h,'pass')
  assert.equal(h.players[1].maxHp,max)
  assert.ok(h.discard.includes(duel))
  pick(g,'yes')
  assert.equal(g.players[1].maxHp,max-1)
  assert.ok(g.players[1].hand.includes(duel))
  play(g,duel,1)
  pick(g,'seat:2')
  assert.equal(getDecision(g),null)
  assert.ok(g.discard.includes(duel))
  checkCardOwnership(g)
})

test('身份#286 断发 · 只可弃黑牌，累计弃置达到体力上限后不能再发动',()=>{
  const g=board(286)
  const p=g.players[1]
  p.hp=1
  const red=give(g,1,'桃')
  const costs=Array.from({length:p.maxHp+1},()=>give(g,1,'杀','hand','黑桃'))
  start(g)
  pick(g,'skill:断发')
  assert.ok(!has(g,card(red)))
  choose(g,card(costs[0]),'done','skill:断发')
  for(const id of costs.slice(1,p.maxHp))pick(g,card(id))
  assert.ok(!has(g,'skill:断发'))
  assert.ok(costs.slice(0,p.maxHp).every(id=>g.discard.includes(id)))
  assert.ok(p.hand.includes(costs[p.maxHp]))
  assert.equal(p.hand.length,p.maxHp+2)
  checkCardOwnership(g)
})

test('身份#286 诱敌 · 非黑色与非杀独立判定，四种组合分别结算',()=>{
  for(const [name,suit,draw,take] of [['杀','黑桃',false,false],['杀','红桃',true,false],
    ['决斗','黑桃',false,true],['闪','红桃',true,true]] as const){
    const g=board(286)
    const cost=give(g,1,name,'hand',suit),reward=give(g,2,'桃')
    const topId=g.pile.at(-1)!
    run(g,{k:'endPhase',seat:1})
    pick(g,'target:2')
    assert.equal(getDecision(g)?.seat,2)
    pick(g,'hand')
    if(take)pick(g,'hand')
    assert.ok(g.discard.includes(cost))
    assert.equal(g.players[1].hand.includes(topId),draw)
    assert.equal(g.players[1].hand.includes(reward),take)
    checkCardOwnership(g)
  }
})
