import assert from 'node:assert/strict'
import test from 'node:test'
import { elementalImpact } from '../app/game-ui/elemental-impact'
import { give, pick, play, table } from '../game/card-test-support'
import { militaryDeck } from '../game/military-deck'

for (const name of ['火杀','雷杀']) {
  test(name+'逐席传导，公开事件保留伤害来源、起点和本席实际损血',()=>{
    const g=table(), nature=name==='火杀'?'fire':'thunder'
    for(const c of militaryDeck){const id=g.cards.length;g.cards.push({...c,id});g.pile.push(id)}
    for(const i of [1,2,4])g.players[i].flags.chained=true
    give(g,1,'藤甲','equip');give(g,4,'白银狮子','equip')
    play(g,give(g,0,name));pick(g,'seat:1')
    const hits=g.events!.filter(e=>e.type==='damage')
    assert.deepEqual(hits.map(h=>[h.from,h.to,h.nature,h.chainOrigin,h.amount]),[
      [0,1,nature,undefined,nature==='fire'?2:1], [0,2,nature,1,nature==='fire'?2:1], [0,4,nature,1,1],
    ])
    assert.deepEqual(hits.map(h=>elementalImpact(h)!.from),[0,1,1])
    assert.equal(elementalImpact(hits[2])!.route,'2号席 → 5号席')
    assert.equal(elementalImpact(hits[2])!.title,nature==='fire'?'火焰传导':'雷电传导')
    assert.ok(hits.every(h=>g.players[h.to!].hp===4-h.amount!))
  })
}
test('属性伤害可没有来源，正常伤害、旧事件和已防止的伤害不虚构传导',()=>{
  const lightning=elementalImpact({type:'damage',seq:1,to:0,label:'闪电',nature:'thunder',amount:3})
  assert.equal(lightning!.from,null);assert.equal(lightning!.route,'1号席')
  assert.equal(elementalImpact({type:'status',seq:2,to:2,result:'prevented',label:'大雾防止伤害'}),null)
  assert.equal(elementalImpact({type:'damage',seq:3,from:0,to:1,label:'杀',amount:1}),null)
})
