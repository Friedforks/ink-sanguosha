import test from 'node:test'
import assert from 'node:assert/strict'
import {find,give,pick,run,table} from '../game/card-test-support'
import {createGame,view} from '../game/engine'
import {fireHandLimit} from '../game/fire'
import {heroes} from '../game/catalog'
import {seatHero} from '../game/seat-skills'
import {modelTable} from '../server/model-context'
import type {Game} from '../game/types'

function board(mobile:boolean) {
  const g=table()
  g.ruleset='mountain'
  if(!mobile)delete g.godZhaoyunVersion
  Object.assign(g.players[2],{hero:'神赵云',hp:1,maxHp:2})
  return g
}
function top(g:Game,id:number){
  g.pile=g.pile.filter(i=>i!==id);g.pile.push(id)
}
const triggers=(g:Game)=>g.events?.filter(e=>e.type==='skill'&&e.label==='绝境').length??0

test('新身份局绝境不加摸牌阶段，旧山包继续按失血加摸，两版手牌上限均加二',()=>{
  for(const mobile of [false,true]){
    const g=board(mobile)
    assert.equal(fireHandLimit(g,2),3)
    run(g,{k:'drawPhase',seat:2})
    assert.equal(g.players[2].hand.length,mobile?2:3)
    run(g,{k:'heal',to:2,n:1})
    assert.equal(triggers(g),0)
    assert.equal(fireHandLimit(g,2),4)
  }
})

test('进入濒死只摸一次，连续求桃或重连不再补摸，回复到正体力后才摸离开的一张',()=>{
  for(const mobile of [false,true]){
    let g=board(mobile)
    const first=give(g,0,'桃'),second=give(g,1,'桃')
    const card=find(g,'杀','梅花');top(g,card)
    run(g,{k:'damage',to:2,from:3,n:2,name:'决斗'})
    assert.equal(g.players[2].hp,-1)
    assert.equal(triggers(g),mobile?1:0)
    assert.equal(g.players[2].hand.includes(card),mobile)
    g=JSON.parse(JSON.stringify(g))
    pick(g,'card:'+first);assert.equal(g.players[2].hp,0);assert.equal(triggers(g),mobile?1:0)
    g=JSON.parse(JSON.stringify(g))
    pick(g,'card:'+second);assert.equal(g.players[2].hp,1)
    assert.equal(g.players[2].hand.length,mobile?2:0);assert.equal(triggers(g),mobile?2:0)
    assert.equal(g.players[2].flags.mobileJuejingDying,undefined)
  }
})

test('绝境摸到实体桃后可以自救；无人救援死亡时只触发进入绝境',()=>{
  for(const save of [true,false]){
    const g=board(true),card=save?find(g,'桃'):find(g,'杀','梅花')
    top(g,card);run(g,{k:'loseHp',to:2,n:1})
    if(save)pick(g,'card:'+card)
    assert.equal(g.players[2].alive,save);assert.equal(triggers(g),save?2:1)
  }
})

test('独立图鉴、真人席位和模型选将按各自版次说明绝境与龙魂，重连不重写旧存档',()=>{
  const names=['甲','乙','丙','丁','戊']
  const current=heroes.find(h=>h.name==='神赵云')!;assert.match(current.skills[0].description,/濒死/)
  for(const mobile of [false,true]){
    const g=createGame(names,117,'all','free','standard')
    if(!mobile)delete g.godZhaoyunVersion
    const draft=modelTable(g,g.decision!.seat,false).draft!.find(h=>h.name==='神赵云')!
    assert.match(draft.skills[0].description,mobile?/濒死/:/失体力/)
    assert.match(draft.skills[1].description,mobile?/两张/:/体力值/)
    const h=board(mobile),seen=seatHero(view(h,2).players[2])!
    assert.deepEqual(seen.skills,draft.skills)
    assert.deepEqual(modelTable(h,2,false).players[2].skills,draft.skills)
    if(!mobile)assert.equal('godZhaoyunVersion' in h,false)
  }
})
