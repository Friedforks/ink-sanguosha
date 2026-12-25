import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,assign,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,run } from '../game/card-test-support'
import { discard,remove } from '../game/shared'
import { pile,storeCards } from '../game/expansions/frontier/west/core'
import { checkCardOwnership } from '../scripts/simulate-mobile'

test('身份#583 清俭 · 受隐锋禁救阵亡，不能在清牌时把本人刚移出的牌再收回',()=>{
  for(const count of [1,3]){
    const g=arena(583,5,2)
    assign(g,692,1)
    assign(g,663,3)
    g.turns=1
    if(count===1)g.players[2].hp=1
    const held=['杀','闪','桃'].slice(0,count).map(name=>give(g,4,name))
    for(const id of held)discard(g,id)
    assert.deepEqual(pile(g,2,'清俭'),held)
    g.players[2].hp=1
    run(g,{k:'damage',from:1,to:2,n:1,name:'杀'})
    assert.deepEqual(ids(g),['ban'])
    pick(g,'ban')
    assert.equal(g.players[2].alive,false)
    assert.deepEqual(pile(g,2,'清俭'),[])
    assert.deepEqual(g.discard,held)
    assert.deepEqual(ids(g),[])
    conserved(g)
  }
})

test('身份#583 清俭 · 直接阵亡同样停止接牌，存活者仍可按上限从死亡清牌中收牌',()=>{
  const g=arena(583,5,2)
  const held=['杀','闪','桃'].map(name=>give(g,4,name))
  for(const id of held)discard(g,id)
  assign(g,583,3)
  g.players[3].hp=2
  assert.ok(g.players[2].hp>0)
  run(g,{k:'forestDeath',to:2,from:1,direct:true})
  assert.equal(g.players[2].alive,false)
  assert.deepEqual(pile(g,2,'清俭'),[])
  assert.deepEqual(pile(g,3,'清俭'),[held[0]])
  assert.deepEqual(g.discard,held.slice(1))
  checkCardOwnership(g)
})

test('身份#601 镇边 · 阵亡清理受赠的威牌时，不再补齐花色而增加体力上限',()=>{
  const g=arena(601,5,2),fallen=g.players[2],before=fallen.maxHp
  assign(g,513,4)
  const card=give(g,4,'杀')
  storeCards(g,2,'威',[card])
  fallen.flags.northWei=4
  fallen.flags.farCrown=['红桃','黑桃','梅花','方块'].filter(s=>s!==g.cards[card].suit)
  fallen.hp=1
  run(g,{k:'damage',from:1,to:2,n:1,name:'杀'})
  assert.equal(fallen.alive,false)
  assert.equal(fallen.maxHp,before)
  assert.equal(fallen.flags.northWei,undefined)
  assert.deepEqual(pile(g,2,'威'),[])
  assert.deepEqual(g.discard,[card])
  conserved(g)
})

test('身份#665 伺锋 · 来源与持有者任一方阵亡都回收扣置牌并解除关联',()=>{
  for(const to of [1,2]){
    const g=arena(665,5,2),cards=g.pile.slice(-3).reverse()
    run(g,{k:'endPhase',seat:2})
    pick(g,'invoke')
    for(const id of cards)choose(g,'card:'+id,'target:1')
    assert.deepEqual(pile(g,1,'伺锋'),cards)
    assert.equal(g.players[1].flags.northAmbusher,2)
    g.players[to].hp=1
    run(g,{k:'damage',from:3,to,n:1,name:'杀'})
    assert.equal(g.players[to].alive,false)
    assert.deepEqual(pile(g,1,'伺锋'),[])
    assert.equal(g.players[1].flags.northAmbusher,undefined)
    assert.deepEqual(g.discard,cards)
    conserved(g)
  }
})

test('阵亡释放独立牌区，终局跳过埋葬队列时仍保留公共仁区和移出游戏区',()=>{
  for(const seat of [0,2]){
    const g=arena(583,5,seat),p=g.players[seat],f=p.flags
    const zones=['rong','kong','kgLuoshenReserve','mobileGrain','mobileBrews','mobilePower','mobileArmy',
      'mobileFeng','mobileKuangbi','mobileBooks','mobileScepter','eastBells','eastMemorial','btReserve','btHidden']
    const held:number[]=[]
    function deal(){
      const id=g.pile.pop()!
      held.push(id)
      return id
    }
    for(const zone of zones)f[zone]=[deal()]
    f.fields=[deal()]
    f.ren=deal()
    f.mobileBrush={card:deal(),from:4}
    f.zhoufu={card:deal(),from:4}
    f.shefu={杀:deal()}
    const table=g.players[0].flags,mercy=g.pile.pop()!,removed=g.pile.pop()!
    table.eastMercy=[mercy]
    table.northRemoved=[removed]
    checkCardOwnership(g)
    p.hp=1
    run(g,{k:'damage',from:1,to:seat,n:1,name:'杀'})
    assert.equal(p.alive,false)
    assert.equal(!!g.winner,seat===0)
    assert.deepEqual(new Set(g.discard),new Set(held))
    assert.deepEqual(table.eastMercy,[mercy])
    assert.deepEqual(table.northRemoved,[removed])
    assert.deepEqual(pile(g,seat,'清俭'),[])
    checkCardOwnership(g)
  }
})

test('身份#139 武魂 · 嵌套击杀主公或判定无牌和局，原阵亡席的手牌、装备和判定牌各清理一次',()=>{
  for(const empty of [false,true]){
    const g=arena(139,5,2),p=g.players[2],lord=g.players[0]
    const held=[give(g,2,'闪'),give(g,2,'藤甲','equip'),give(g,2,'乐不思蜀','judge')]
    const lordCard=give(g,0,'杀')
    p.hp=1
    if(empty){
      g.players[4].hand.push(...g.pile.splice(0))
      lord.flags.nightmare=2
      run(g,{k:'forestDeath',to:2,from:0,direct:true})
    }else{
      const top=g.pile.find(id=>g.cards[id].name==='杀')!
      remove(g,top);g.pile.push(top)
      run(g,{k:'damage',to:2,from:0,name:'决斗',n:1})
    }
    assert.equal(g.winner,empty?'和局':'反贼')
    assert.equal(lord.alive,empty)
    assert.equal(lord.hand.includes(lordCard),empty)
    assert.equal(p.alive,false)
    assert.deepEqual([...p.hand,...p.equip,...p.judge],[])
    assert.deepEqual(g.discard,empty?held:[lordCard,...held])
    assert.deepEqual(g.stack,[])
    conserved(g)
  }
})

test('旧房兼容 · 经典与首版移动房保留荣牌的原清理时机，不改变后续洗牌顺序',()=>{
  for(const edition of ['classic','mobile'] as const){
    const g=arena(583,5,2),p=g.players[2],id=g.pile.pop()!
    g.edition=edition
    delete g.poolRevision
    Object.assign(p,{hero:'毌丘俭',heroId:edition+':identity:66',edition,hp:1})
    p.flags.rong=[id]
    run(g,{k:'damage',from:1,to:2,n:1,name:'杀'})
    assert.equal(p.alive,false)
    assert.deepEqual(p.flags.rong,[id])
    assert.deepEqual(g.discard,[])
    checkCardOwnership(g)
  }
})
