import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame, getDecision } from '../game/engine'
import { mobileFame2015Heroes } from '../game/expansions/fame-2015-candidate'
import { checkCardOwnership } from '../scripts/simulate-mobile'

const pool = mobileFame2015Heroes()
const names = ['甲','乙','丙','丁','戊','己','庚','辛']
const avoid = new Set(['pass','cancel','end','decline','keep'])

test('将五轮转整局 · 每将两次主公，身份五至八人和军八，逐步守恒、断点恢复和完整重演',t=>{
  const plays = new Map(pool.map(h=>[h.name,0]))
  const lords = new Map(pool.map(h=>[h.name,0]))
  let decisions=0
  for(let round=0;round<pool.length*2;round++){
    const seed=150000+round
    const mode=round<pool.length?'identity':'military8'
    const n=mode==='identity'?5+round%4:8
    const start=()=>createGame(names.slice(0,n),seed,'all','free',mode,0,undefined,'mobile')
    const game=start()
    let mirror=start()
    let state=seed,step=0,draft=0
    const counts=new Uint8Array(game.cards.length)
    while (!game.winner){
      const d=getDecision(game)
      assert.ok(d?.options.length && ++step<12000,'seed='+seed+' step='+step)
      assert.deepEqual(getDecision(mirror),d,'seed='+seed+' step='+step)
      let choices=d.options
      if (game.phase==='选将'){
        const hero=pool[(round+draft++)%pool.length].name
        choices=choices.filter(o=>o.label===hero)
      }else{
        const proactive=choices.filter(o=>!avoid.has(o.id))
        if(proactive.length)choices=proactive
      }
      assert.ok(choices.length,'seed='+seed+' step='+step)
      state=(Math.imul(1664525,state)+1013904223)>>>0
      const choice=choices[state%choices.length].id
      act(game,d.seat,d.id,choice)
      if(step===n+2||step%89===0)mirror=JSON.parse(JSON.stringify(mirror))
      act(mirror,d.seat,d.id,choice)
      checkCardOwnership(game,counts)
    }
    decisions+=step
    assert.equal(JSON.stringify(mirror),JSON.stringify(game),'seed='+seed)
    assert.notEqual(game.winner,'和局','seed='+seed)
    for(const p of game.players){
      plays.set(p.hero,plays.get(p.hero)!+1)
      if(p.role==='主公')lords.set(p.hero,lords.get(p.hero)!+1)
    }
  }
  for(const h of pool){
    assert.equal(lords.get(h.name),2,h.name)
    assert.ok(plays.get(h.name)!>=10,h.name)
  }
  t.diagnostic('完整对局 '+pool.length*2+'，决策 '+decisions+'，出场次数 '+JSON.stringify(Object.fromEntries(plays)))
})
