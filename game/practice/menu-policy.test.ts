import assert from 'node:assert/strict'
import test from 'node:test'
import {act,createGame,getDecision} from '../engine'
import {rankPracticeMenu,oncePerDecision} from './menu-policy'
import {guardAIOrdering,guardPracticeResponse} from './response-guard'
import {encodePracticeV3} from './observation-v3'
import {practicePrintId} from './print-vocab'

function menu(size:number){
  const g=createGame(['甲','乙','丙','丁','戊'],2502,'standard','random','identity')
  g.decision!.options=Array.from({length:size},(_,i)=>({id:'action:'+i,label:String(i),next:[]}))
  return g
}

test('练习策略 · 超宽菜单逐项评估，均衡分组，统一复评，前中末位均可胜出',async()=>{
  for(const size of [1,31,32,33,63,64,65,551,554,1025,4097]){
    const g=menu(size)
    const initial=structuredClone(g.decision)
    for(const winner of [0,Math.floor(size/2),size-1]){
      const calls:number[][]=[]
      const result=await rankPracticeMenu(g,async state=>{
        const ids=state.decision!.options.map(o=>Number(o.label))
        assert.ok(ids.length>=1&&ids.length<=32)
        calls.push(ids)
        // No two blocks share a scale. Comparing raw per-block maxima
        // would select a non-finalist from an earlier block.
        return Float32Array.from(ids,i=>(i===winner?1:0)-calls.length*100)
      })
      assert.equal(result.choice,'action:'+winner)
      assert.equal(result.logits.length,size)
      const first=calls.slice(0,Math.ceil(size/32))
      const lengths=first.map(part=>part.length)
      assert.ok(Math.max(...lengths)-Math.min(...lengths)<=1)
      assert.deepEqual(first.flat(),Array.from({length:size},(_,i)=>i))
      assert.ok(calls.at(-1)!.includes(winner))
      if(size<=32)assert.equal(calls.length,1)
      if(size>1024)assert.ok(calls.length>first.length+1)
      assert.deepEqual(g.decision,initial)
    }
  }
})

test('练习策略 · 保留结束选项，重复点击共用推理，跨局、重试及过期请求隔离',async()=>{
  const g=menu(70),other=structuredClone(g)
  g.decision!.options[69].id='end'
  const blocked=new Set(g.decision!.options.map(o=>o.id))
  const safe=await rankPracticeMenu(g,async state=>{
    assert.deepEqual(state.decision!.options.map(o=>o.id),['end'])
    return new Float32Array([1])
  },blocked)
  assert.equal(safe.choice,'end')
  let calls=0
  const choose=oncePerDecision(async()=>String(++calls))
  assert.deepEqual(await Promise.all([choose(g),choose(g),choose(other)]),['1','1','2'])
  assert.equal(await choose(g),'1')
  g.decision=structuredClone(g.decision)
  assert.equal(await choose(g),'3')
  const retry=oncePerDecision(async()=>{if(++calls===4)throw Error('interrupted');return 'ok'})
  await assert.rejects(retry(g),/interrupted/)
  assert.equal(await retry(g),'ok')
  await assert.rejects(rankPracticeMenu(g,async()=>{
    g.decision=structuredClone(g.decision)
    return new Float32Array(32)
  }),/menu changed/)
  await assert.rejects(rankPracticeMenu(g,async()=>new Float32Array([NaN])),/Invalid/)
})

test('AI 私有排序 · 恂恂与星魂的撤回不会形成循环，人类菜单仍有撤回',()=>{
  const g=menu(4)
  const ids=['card:7','card:9','undo','keep']
  g.decision!.options.forEach((o,i)=>{o.id=ids[i]})
  assert.equal(guardPracticeResponse(g,'undo',new Float32Array([1,3,4,2])),'card:9')
  assert.equal(guardAIOrdering(ids,'undo'),'keep')
  assert.equal(guardAIOrdering(ids,'card:7'),'card:7')
  assert.equal(guardAIOrdering(['undo','other'],'undo'),'undo')
  assert.deepEqual(g.decision!.options.map(o=>o.id),ids)
})

test('国战印次 · 对手暗将与手牌不影响编码，明置才入表，移除后清空',()=>{
  const g=createGame(['甲','乙','丙','丁'],2503,'all','random','kingdoms',0,undefined,'mobile')
  for(let count=0;g.phase==='选将'&&count<40;count++){
    const d=getDecision(g)!
    act(g,d.seat,d.id,d.options[0].id)
  }
  const enemy=g.players.find((p,i)=>i!==g.decision!.seat&&p.kingdom&&!p.kingdom.headShown&&!p.kingdom.deputyShown)!
  assert.ok(enemy?.kingdom)
  const before=encodePracticeV3(g)
  enemy.kingdom.head='夏侯渊'
  enemy.kingdom.deputy='曹操'
  enemy.hand=enemy.hand.map(()=>0)
  assert.deepEqual(encodePracticeV3(g),before)
  const hero=practicePrintId(g,'夏侯渊')
  enemy.kingdom.headShown=true
  const visible=encodePracticeV3(g)
  const base=visible.seatInts.findIndex((x,i)=>i>0&&i%10===0&&x===hero)
  assert.ok(base>0)
  assert.equal(visible.seatInts[base+9],0)
  enemy.flags.kgRemovedSlots=['head']
  assert.equal(encodePracticeV3(g).seatInts[base],0)
})
