import assert from 'node:assert/strict'
import test from 'node:test'
import { give, pick, play, run, table } from './card-test-support'
import { view } from './engine'
import { remove } from './shared'
import { countOutcome } from './match-report'
import type { Game } from './types'

function top(g:Game,red:boolean) {
  const i=g.pile.findIndex(id=>g.cards[id].suit===(red?'红桃':'黑桃'))
  g.pile.push(g.pile.splice(i,1)[0])
}

test('击杀成就按实际回合独立计数，主公无来源阵亡也能完成内奸单挑',()=>{
  const g=table()
  const kill=(from:number|undefined,to:number)=>countOutcome(g,{type:'death',label:'阵亡',from,to})
  kill(1,2); g.turns++; kill(1,3)
  assert.equal(g.stats!.seats[1].maxTurnKills,1)
  kill(1,4);kill(1,2)
  assert.equal(g.stats!.seats[1].maxTurnKills,3)
  g.players.forEach((p,i)=>{p.alive=i===1;p.role=i===1?'内奸':i===0?'主公':'反贼'})
  kill(undefined,0)
  assert.equal(g.stats!.seats[1].wonLordDuel,true)
})

test('公开视角终局才得到持久战报；阵营内双向伤害分别结算，多点伤害仍只记一次',()=>{
  const g=table()
  run(g,{k:'damage',from:0,to:2,n:2},{k:'damage',from:2,to:0,n:1},{k:'loseHp',to:0,n:1})
  run(g,{k:'heal',from:2,to:0,n:5},{k:'damage',from:null,to:1,n:3,name:'闪电'})
  assert.equal(g.stats!.seats[0].taken,1)
  assert.equal(g.stats!.seats[2].healed,2)
  assert.equal(g.stats!.seats[1].lightning,1)
  assert.deepEqual(g.stats!.pairs.map(p=>[p.from,p.to,p.hits,p.damage]),[[0,2,1,2],[2,0,1,1]])
  assert.ok(!('report' in view(g,null)))
  assert.ok(!('report' in view(g,0,true)))
  assert.equal(view(g,null).players[2].role,undefined)
  const stored=JSON.parse(JSON.stringify(g))
  run(stored,{k:'damage',from:2,to:0,n:5,name:'决斗'})
  const final=view(stored,null)
  assert.equal(final.winner,'反贼')
  assert.equal(final.players[2].role,'忠臣')
  assert.equal(final.report?.stats?.seats[2].kills,1)
  assert.equal(final.report?.stats?.pairs.find(p=>p.from===2&&p.to===0)?.damage,6)
})

test('防止或闪避的杀无实际伤害；摸牌统计记录真实张数',()=>{
  const g=table()
  const id=give(g,0,'杀')
  const dodge=give(g,1,'闪')
  play(g,id);pick(g,'seat:1');pick(g,'card:'+dodge)
  assert.equal(g.stats!.seats[0].dealt,0)
  g.pile=g.pile.slice(-1);g.discard=[]
  run(g,{k:'draw',seat:2,n:3})
  assert.equal(g.stats!.seats[2].drawn,1)
})

test('乐的来源跨重连保存，成功置入、判定失败和实际跳过分别对待',()=>{
  for(const outcome of ['skip','heart','removed','death']) {
    const g=table()
    const card=give(g,0,'乐不思蜀')
    play(g,card);pick(g,'seat:1')
    assert.equal(g.stats!.seats[0].placed,1)
    const h:Game=JSON.parse(JSON.stringify(g))
    if(outcome==='removed')remove(h,card)
    top(h,outcome==='heart')
    run(h,{k:'delayed',seat:1,card})
    assert.equal(h.stats!.seats[0].skipped,0)
    if(outcome==='death')h.players[1].alive=false
    run(h,{k:'playPhase',seat:1})
    assert.equal(h.stats!.seats[0].skipped,outcome==='skip'?1:0,outcome)
    assert.equal(h.stats!.seats[1].sufferedSkips,outcome==='skip'?1:0,outcome)
  }
})

test('旧存档绝不虚构来源或补写历史数字，和局记录也可重访',()=>{
  const g=table();delete g.stats;g.round=8
  const card=give(g,2,'乐不思蜀','judge')
  top(g,false)
  run(g,{k:'delayed',seat:2,card},{k:'playPhase',seat:2})
  assert.equal(g.stats!.sinceRound,8)
  assert.equal(g.stats!.seats[2].sufferedSkips,1)
  assert.equal(g.stats!.pairs.length,0)
  g.round=120
  run(g,{k:'startTurn',seat:0})
  assert.equal(view(g,null).winner,'和局')
  delete g.stats
  assert.equal(view(g,null).report?.stats,null)
})

test('转化兵粮跨重连跟随原始施加者，铁索解链不增加横置数',()=>{
  const g=table()
  const grain=give(g,0,'杀')
  run(g,{k:'cardInstallDelayed',from:0,to:1,card:grain,name:'兵粮寸断'})
  assert.equal(g.stats!.seats[0].shortages,1)
  const h:Game=JSON.parse(JSON.stringify(g));top(h,false)
  run(h,{k:'delayed',seat:1,card:grain})
  assert.equal(h.stats!.seats[0].drawSkips??0,0)
  run(h,{k:'drawPhase',seat:1});assert.equal(h.stats!.seats[0].drawSkips,1)
  run(h,{k:'cardEffect',from:0,to:1,name:'铁索连环'},{k:'cardEffect',from:0,to:1,name:'铁索连环'})
  assert.equal(h.stats!.seats[0].chains,1)
  assert.equal(h.stats!.pairs[0].drawSkips,1)
})
