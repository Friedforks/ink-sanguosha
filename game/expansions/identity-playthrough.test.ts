import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame, getDecision, view } from '../engine'
import type { Game } from '../types'
import { identityPackFor, mobileIdentityRoster } from './identity-mobile.roster'

function verifyDeck(g:Game) {
  const cards=[...g.pile,...g.discard,...g.table]
  for(const p of g.players) {
    cards.push(...p.hand,...p.equip,...p.judge)
    for(const zone of ['mobilePower','mobileScepter','mobileArmy','mobileBrews','btHidden','btReserve'])
      cards.push(...(p.flags[zone]??[]))
    if(p.flags.mobileBrush)cards.push(p.flags.mobileBrush.card)
  }
  const counts=new Map<number,number>()
  for(const id of cards)counts.set(id,(counts.get(id)??0)+1)
  assert.deepEqual(g.cards.filter(c=>counts.get(c.id)!==1).map(c=>c.id),[],'卡牌跨区域重复或丢失')
  assert.equal(counts.size,160)
}

test('八人军争全池自选：身份扩展全员登场，界将与原将同桌，验证断点续局及160张实体牌',t=>{
  const original=mobileIdentityRoster.filter(row=>identityPackFor(row.id)!=='fame2011Jie').map(row=>row.entry[1])
  const upgraded=mobileIdentityRoster.filter(row=>identityPackFor(row.id)==='fame2011Jie').map(row=>row.entry[1])
  assert.equal(original.length,46)
  assert.equal(upgraded.length,7)
  const matches=Array.from({length:Math.ceil(original.length/8)},(_,match)=>
    Array.from({length:8},(_,i)=>original[(match*8+i)%original.length]))
  matches.push([...upgraded,'徐盛'])
  const pool=[...original,...upgraded]
  const played=new Set<string>()
  let decisions=0
  for(const [match,seats] of matches.entries()) {
    let rng=131071+match*1201
    const next=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/2**32}
    let g=createGame(seats.map((_,i)=>'测试席'+(i+1)),rng,'all','free','military8')
    let step=0
    const recent:string[]=[]
    try {
      while(!g.winner) {
        assert.ok(++step<=18000,'未在18000次决策内结算')
        const d=getDecision(g)
        assert.ok(d?.options.length,'缺少合法动作')
        assert.equal(new Set(d.options.map(o=>o.id)).size,d.options.length)
        if(step%47===0) {
          g=JSON.parse(JSON.stringify(g)) as Game
          assert.deepEqual(getDecision(g),d,'复原后选项变化')
          assert.ok(view(g,null).players.every(p=>p.hand===undefined))
          assert.deepEqual(view(g,d.seat).players.filter(p=>p.hand!==undefined).map(p=>p.seat),[d.seat])
        }
        const choice=()=>{
          if(d.options.every(o=>o.id.startsWith('hero:'))) {
            const pick=d.options.find(o=>o.id==='hero:'+seats[d.seat]);assert.ok(pick)
            played.add(seats[d.seat]);return pick
          }
          let options=d.options
          if(next()<0.79) {
            const actions=options.filter(o=>!['cancel','pass','end','keep','decline'].includes(o.id))
            if(actions.length)options=actions
            const skills=options.filter(o=>o.id==='invoke'||o.id.startsWith('skill:'))
            if(skills.length&&next()<0.44)options=skills
          }
          return options[Math.floor(next()*options.length)]
        }
        const chosen=choice()
        recent.push(d.seat+':'+d.prompt+' → '+chosen.id);if(recent.length>10)recent.shift()
        act(g,d.seat,d.id,chosen.id)
        verifyDeck(g)
      }
      assert.deepEqual(g.players.map(p=>p.hero),seats)
      const report=view(g,null)
      assert.ok(report.winner&&report.report)
      assert.equal(report.players.filter(p=>p.role&&p.hand!==undefined).length,8)
      decisions+=step
    } catch(error) {throw new Error([seats.join('、'),'第'+step+'个决定',...recent,String(error)].join('\n'),{cause:error})}
  }
  assert.deepEqual([...played].sort(),[...pool].sort())
  t.diagnostic('完整军八'+matches.length+'局，'+decisions+'次决定，实际登场'+played.size+'名不同武将')
})
