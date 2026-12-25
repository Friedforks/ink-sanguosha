import test from 'node:test'
import assert from 'node:assert/strict'
import {give,pick,play,run} from '../game/card-test-support'
import {view} from '../game/engine'
import {label} from '../game/shared'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import type {Game} from '../game/types'
import {board,card,options,reload} from './mobile-identity-fixture'
import {arena,assign,choose} from './frontier-north-fixture'

function turn(g:Game,seat:number){
  g.active=seat;g.phase='出牌阶段';g.stack=[];g.decision=null;g.turn={slashes:0}
}
function setTrap(g:Game,name:string){
  const id=give(g,1,name)
  play(g,id,1);choose(g,'seat:2','place','slot:武器')
  assert.equal(g.cards[id].name,'陷坚·武器')
  return id
}
test('身份#390 盗戟 · 取得陷坚后还原三种杀，既不装备也不追加武器伤害',()=>{
  for(const name of ['杀','火杀','雷杀']){
    const g=board(649,1,{3:390})
    const id=setTrap(g,name),cost=give(g,3,'无中生有'),weapon=give(g,3,'青釭剑','equip')
    const old=g.players[2].hp
    turn(g,3);run(g,{k:'play',seat:3})
    choose(g,'skill:盗戟',card(cost),'target:2')
    const next=reload(g)
    pick(next,card(id))
    assert.equal(next.cards[id].name,name)
    assert.deepEqual(next.players[3].equip,[weapon])
    assert.deepEqual(next.players[3].hand,[id])
    assert.equal(next.players[2].hp,old-1)
    assert.equal(next.players[2].flags.farTraps?.[id],undefined)
    assert.equal(next.events?.filter(e=>e.type==='damage'&&e.label==='盗戟').length,0)
    assert.ok(next.discard.includes(cost))
    checkCardOwnership(next)
  }
})
test('身份#355 通渠 · 给出陷坚时恢复为雷杀，只收入手牌，旧待办也不能装雷杀进装备区',()=>{
  const g=board(649,1,{2:355})
  const id=setTrap(g,'雷杀')
  turn(g,2)
  run(g,{k:'eastCanalHand',seat:2,to:3,card:id})
  assert.equal(g.cards[id].name,'雷杀')
  assert.deepEqual(g.players[3].hand,[id])
  assert.equal(g.players[3].equip.length,0)
  run(g,{k:'cardCommit',from:3,costs:[id],name:'雷杀',chosen:[]},{k:'cardEquip',from:3,card:id,name:'雷杀'})
  assert.deepEqual(g.players[3].hand,[id])
  assert.equal(g.players[3].equip.length,0)
  checkCardOwnership(g)
})
for(const id of [390,555])for(const mode of ['attack','defense']){
  test('身份#'+id+' '+(id===390?'盗戟':'借兵')+' · '+mode+' 攻车防止取得，耐久只减一次且不得伪造使用',()=>{
    const g=arena(593)
    assign(g,id,2)
    run(g,{k:'playPhase',seat:0});choose(g,mode,'target:1')
    const [gear]=g.players[1].equip,initial=g.players[0].flags.northCart.hp
    const shows=g.reveals?.length??0
    turn(g,2)
    if(id===390){
      const cost=give(g,2,'无中生有')
      run(g,{k:'play',seat:2});choose(g,'skill:盗戟',card(cost),'target:1',card(gear))
    }else{
      run(g,{k:'damage',from:3,to:2,n:1});pick(g,'target:1')
    }
    assert.equal(g.players[0].flags.northCart.hp,initial-1)
    assert.deepEqual(g.players[1].equip,[gear]);assert.equal(g.players[2].equip.length,0)
    assert.ok(!g.players[2].hand.includes(gear))
    assert.equal(g.players[1].hp,4)
    assert.ok(!g.reveals?.slice(shows).some(row=>row.cards.some(c=>c.name===g.cards[gear].name)))
    assert.ok(!g.events?.some(e=>e.from===2&&e.label===g.cards[gear].name))
    checkCardOwnership(g)
  })
}
test('身份#665 伺锋 · 私下分配时仅从操作菜单展示，观众及全知视角的武将状态无明牌',()=>{
  const g=board(665)
  const cards=g.pile.slice(-3)
  run(g,{k:'endPhase',seat:1});pick(g,'invoke')
  assert.equal(g.decision?.privateToActor,true)
  assert.ok(cards.every(i=>options(g).some(o=>o.id===card(i))))
  for(const viewer of [null,1,2])for(const all of [false,true]){
    const status=view(g,viewer,all).players[1].statuses?.find(x=>x.label==='待分配的伺锋')
    assert.equal(status?.value,3)
    assert.ok(cards.every(i=>!status?.detail.includes(label(g,i))))
  }
  checkCardOwnership(g)
})
test('身份#647 冲垒 · 迟注册飞径、料势、翊赞及蛊惑不能绕过限制；非基本手牌仍可当闪',()=>{
  for(const id of [622,654,241,148]){
    const g=board(647,1,{2:id})
    const cost=give(g,2,'决斗')
    if(id===654)g.players[2].flags.farPlotCards=[cost]
    if(id===241)give(g,2,'闪')
    const old=g.players[2].hp
    play(g,give(g,1,'南蛮入侵'),1)
    assert.equal(g.players[2].hp,old-1,String(id))
    assert.ok(g.players[2].hand.includes(cost))
    assert.equal(g.decision?.skillContext?.skill,'荡势')
    pick(g,'pass')
    turn(g,1)
    play(g,give(g,1,'杀'),1);pick(g,'seat:2')
    assert.ok(options(g).some(o=>o.id==='chonglei:'+cost))
    pick(g,'chonglei:'+cost)
    assert.equal(g.players[2].hp,old-1)
    checkCardOwnership(g)
  }
})
test('身份#647 冲垒 · 翊赞两步选择都排除非基本手牌，允许两张基本牌响应',()=>{
  const g=board(647,1,{2:241}),x=give(g,2,'闪'),y=give(g,2,'桃'),z=give(g,2,'决斗')
  const hp=g.players[2].hp
  play(g,give(g,1,'南蛮入侵'),1);pick(g,'skill:翊赞')
  assert.ok(!options(g).some(o=>o.id===card(z)));pick(g,card(x))
  assert.ok(!options(g).some(o=>o.id===card(z)));pick(g,card(y))
  assert.equal(g.players[2].hp,hp)
  checkCardOwnership(g)
})
test('身份#692 隐锋 · 不屈及三种涅槃均须完成被阻止回复后的濒死，不得零体力存活',()=>{
  for(const id of [147,36,268,508]){
    const g=board(692,1,{2:id})
    g.players[2].hp=1
    play(g,give(g,1,'杀'),1);choose(g,'seat:2','ban')
    if(id!==147)pick(g,'skill:涅槃')
    for(let i=0;i<6&&g.decision&&options(g).some(o=>o.id==='pass');i++)pick(g,'pass')
    assert.equal(g.players[2].alive,false,String(id))
    assert.equal(g.events?.filter(e=>e.type==='skill'&&e.label===(id===147?'不屈':'涅槃')).length,1)
    assert.ok(!g.events?.some(e=>e.type==='heal'&&e.to===2))
    checkCardOwnership(g)
  }
})


test('身份#593 渠冲 · 旧房中已排队的失效攻车使用不能消费第二次耐久',()=>{
  const g=arena(593)
  run(g,{k:'playPhase',seat:0});choose(g,'defense','target:1')
  const [gear]=g.players[1].equip
  turn(g,2)
  run(g,{k:'cardCommit',from:2,name:g.cards[gear].name,costs:[gear],chosen:[]})
  assert.equal(g.players[0].flags.northCart.hp,3)
  assert.deepEqual(g.players[1].equip,[gear])
  assert.ok(!g.events?.some(e=>e.from===2&&e.label===g.cards[gear].name))
  checkCardOwnership(g)
})
test('身份#647 冲垒 · 手中只剩锦囊时，蛊惑不能发起无懈响应；有基本牌时也不可选择锦囊',()=>{
  for(const allowed of [false,true]){
    const g=board(647,1,{2:148})
    const trick=give(g,2,'决斗')
    const basic=allowed?give(g,2,'桃'):null
    run(g,{k:'response',name:'无懈可击',seat:2,from:1,success:[],failure:[]})
    if(basic==null)assert.equal(g.decision,null)
    else{
      pick(g,'guhuo')
      assert.ok(!options(g).some(o=>o.id===card(trick)))
      assert.ok(options(g).some(o=>o.id===card(basic)))
    }
    checkCardOwnership(g)
  }
})

