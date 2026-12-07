import assert from 'node:assert/strict'
import test from 'node:test'
import {mythologyHeroes as heroes,heroesForRuleset,standardHeroes,type Ruleset} from '../game/catalog'
import {act,createGame,getDecision,view} from '../game/engine'
import {humanDecision} from '../game/skill-ui'
import type {DecisionView} from '../game/skill-ui'
import type {Game} from '../game/types'
import {makeRoom,project} from '../server/room'

const rules:Ruleset[]=['standard','wind','fire','forest','mountain','shadow','thunder','expansion']
const picked=new Map<string,number>(),offered=new Set<string>()
const names=['零','一','二','三','四','五','六','七']
function conserved(g:Game){
  const counts=new Uint8Array(g.cards.length)
  const check=(zone:number[])=>{for(const id of zone){assert.ok(Number.isInteger(id)&&g.cards[id]);counts[id]++}}
  check(g.pile);check(g.table);check(g.discard)
  for(const p of g.players){
    for(const zone of [p.hand,p.equip,p.judge,...['stars','windWounds','fields','rong','kong'].map(key=>p.flags[key]??[])])check(zone)
    if(p.flags.ren!=null)check([p.flags.ren])
  }
  const invalid=Array.from(counts,(n,id)=>({id,n})).filter(x=>x.n!==1)
  assert.deepEqual(invalid,[],'实体牌每张只能归属一个区域，异常为 '+JSON.stringify(invalid))
}
function privateViews(g:Game,d:DecisionView){
  const publicState=view(g,null),self=view(g,d.seat)
  assert.ok(publicState.players.every(p=>p.hand===undefined))
  assert.deepEqual(self.players.filter(p=>p.hand!==undefined).map(p=>p.seat),[d.seat])
  assert.ok(publicState.players.every(p=>!p.role||p.role==='主公'||!p.alive))
  for(const hidden of ['flags','pile','rng','stack','decision','cards','memory'])assert.ok(!Object.hasOwn(publicState,hidden))
  for(const p of publicState.players)for(const hidden of ['flags','stars','draft','avatars','kong','rong'])assert.ok(!Object.hasOwn(p,hidden))
  const r=makeRoom('PACKAA','u0',{size:g.players.length,ruleset:g.ruleset},0)
  r.phase='playing';r.game=g;r.seats=g.players.map((p,i)=>({kind:'human',owner:'u'+i,name:p.name}))
  assert.equal(project(r,'watch','all').decision,null)
  assert.equal(project(r,'u'+((d.seat+1)%r.size),d.seat).decision,null)
  assert.deepEqual(project(r,'u'+d.seat,null).decision,humanDecision(g,d))
  if(g.decision?.privateToActor||['七星','狂风','大雾','观星'].includes(g.decision?.skillContext?.skill??'')&&d.options.some(o=>o.id==='keep'||o.id.startsWith('card:'))){
    r.seats.forEach(s=>s.kind='model')
    assert.equal(project(r,'watch','all').decision,null)
  }
}
function generator(seed:number){
  let x=seed>>>0
  return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
}
function simulate(mode:Ruleset,size:number,seed:number,strategy:number){
  const rnd=generator(seed^0x51f251),log:string[]=[]
  const choose=<T>(options:T[])=>options[Math.floor(rnd()*options.length)]
  const allowed=new Set(heroesForRuleset(mode).map(h=>h.name))
  let g=createGame(names.slice(0,size),seed,mode),steps=0
  try {
    while(!g.winner){
      assert.ok(++steps<=18000,'一局超过18000次合法决定')
      const d=getDecision(g)
      assert.ok(d?.options.length,'没有获胜结果，也没有合法动作')
      assert.equal(new Set(d.options.map(o=>o.id)).size,d.options.length,'同一决策存在重复选项 id')
      const owned=g.players[d.seat]
      assert.ok(owned?.alive||g.phase==='选将'||/武魂|断肠/.test(d.prompt),'阵亡席收到未授权时机的决策 '+d.prompt)
      if(steps%17===1)privateViews(g,d)
      if(steps%53===0){
        g=JSON.parse(JSON.stringify(g)) as Game
        assert.deepEqual(getDecision(g),d,'重连改变合法选项')
      }
      let option=choose(d.options)
      if(d.options.every(o=>o.id.startsWith('hero:'))){
        const candidates=d.options.map(o=>o.id.slice(5));candidates.forEach(n=>{assert.ok(allowed.has(n));offered.add(n)})
        // Drive less-seen generals through complete matches, while selecting exclusively from the real deal.
        const low=Math.min(...candidates.map(n=>picked.get(n)??0))
        option=choose(d.options.filter(o=>(picked.get(o.id.slice(5))??0)===low))
        const name=option.id.slice(5);picked.set(name,(picked.get(name)??0)+1)
      }else if(strategy&&rnd()<0.77){
        const actions=d.options.filter(o=>!['end','pass','cancel','keep'].includes(o.id))
        const skill=actions.filter(o=>o.id.startsWith('skill:')||o.id==='invoke')
        const targets=actions.filter(o=>o.targetSeat!==undefined)
        const low=targets.length?Math.min(...targets.map(o=>g.players[o.targetSeat!].hp)):0
        if(skill.length&&rnd()<0.6)option=choose(skill)
        else if(targets.length&&strategy===2)option=choose(targets.filter(o=>g.players[o.targetSeat!].hp===low))
        else if(actions.length)option=choose(actions)
      }
      log.push(d.seat+'/'+owned.hero+' '+d.prompt+' → '+option.id);if(log.length>12)log.shift()
      act(g,d.seat,d.id,option.id)
      conserved(g)
    }
    const final=view(g,null);assert.ok(final.winner);assert.equal(g.decision,null)
    assert.equal(final.players.filter(p=>p.role&&p.hand!==undefined).length,size)
    assert.ok(final.report)
    return {steps,rounds:g.round,draw:g.winner==='和局'?1:0}
  }catch(error){throw new Error([mode+'/'+size+'人/seed='+seed+'/strategy='+strategy,'第'+g.round+'轮、第'+steps+'个决策',...log,String(error)].join('\n'),{cause:error})}
}
test('八种规则集、五至八人、64盘：真实分池选将、三种合法策略、私密投影、断点续局与逐步守恒',t=>{
  const offset=Number(process.env.SGS_SEED_OFFSET??0)
  assert.ok(Number.isSafeInteger(offset),'SGS_SEED_OFFSET 需要整数')
  let total=0,draws=0,most=0
  for(const [index,mode] of rules.entries()){
    let modeSteps=0
    for(let size=5;size<=8;size++)for(let variation=0;variation<2;variation++){
      const seed=offset+(index+1)*10007+size*71+variation*541
      const result=simulate(mode,size,seed,(index+size+variation)%3)
      modeSteps+=result.steps;draws+=result.draw;most=Math.max(most,result.rounds)
    }
    total+=modeSteps;t.diagnostic(mode+' · 8盘，'+modeSteps+' 次操作')
  }
  assert.equal(standardHeroes.length,25);assert.equal(heroes.length,85)
  assert.deepEqual([...offered].sort(),heroes.map(h=>h.name).sort(),'每位将都应在真实分池中出现')
  assert.deepEqual([...picked.keys()].sort(),heroes.map(h=>h.name).sort(),'每位将至少参加一盘完整对局')
  t.diagnostic('64盘共'+total+'次决定，最长'+most+'轮，和局'+draws+'盘，实选'+picked.size+'名武将')
})
