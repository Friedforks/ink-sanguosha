import test from 'node:test'
import assert from 'node:assert/strict'
import { arena } from './frontier-north-fixture'
import { give, pick, run } from '../game/card-test-support'
import { getDecision, type Game } from '../game/engine'
import { storeMercy } from '../game/expansions/frontier/east/mercy'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { makeRoom } from '../server/room'
import { d1Store, handleTable } from '../server/table'
import { readReplayPage } from '../server/replay'
import { parseReplay, type ReplayFrame, type ReplayMeta } from '../lib/replay'
import { sqliteFixture } from './sqlite-fixture'

async function roomFixture(g:Game){
  const {database,sqlite}=sqliteFixture(),store=d1Store(database)
  const r=makeRoom('NAPQXR','p0',{size:5,mode:'identity',ruleset:'all',edition:'mobile'},1)
  r.seats=g.players.map((p,i)=>({kind:'human',owner:'p'+i,name:p.name}))
  r.members=Object.fromEntries(g.players.map((p,i)=>['p'+i,p.name]))
  let now=10
  await store.insert(r,now)
  const load=async()=>{const entry=await store.load(r.code,now);assert.ok(entry);return entry}
  const entry=await load()
  entry.room.game=g
  entry.room.phase='playing'
  entry.room.replayFromStart=true
  assert.ok(await store.save(entry.room,entry.rev,now))
  async function act(id:string){
    const game=(await load()).room.game!
    checkCardOwnership(game)
    const decision=getDecision(game)
    assert.ok(decision?.options.some(o=>o.id===id),id+' not available in '+decision?.prompt+' '+decision?.options.map(o=>o.id))
    now+=800
    await handleTable(store,'p'+decision!.seat,{code:r.code,op:'act',decisionId:decision!.id,optionId:id},{master:'',clock:()=>now})
  }
  async function read(scope:'public'|'full'){
    const frames:ReplayFrame[]=[]
    let meta:ReplayMeta|undefined
    let after:number|null=-1,until:number|undefined
    while(after!==null){
      const page=await readReplayPage(database,store,'p0',{code:r.code,scope,after,until},now)
      meta??=page.meta;until=page.until;after=page.next
      frames.push(...page.frames)
    }
    return parseReplay(JSON.parse(JSON.stringify({format:'ink-sanguosha-replay',version:1,meta,frames})))
  }
  return {read,act,load,sqlite}
}

function physicalCards(frame:ReplayFrame){
  const zones=frame.zones!
  const cards=[...zones.deck,...zones.discard,...zones.table,...zones.removed??[],...zones.mercy??[],
    ...frame.players.flatMap(p=>[...p.hand??[],...p.equip,...p.judge,...(p.piles??[]).flatMap(v=>v.cards)])]
  assert.equal(cards.length,new Set(cards.map(card=>card.id)).size,'实体牌重复记录于回放 '+frame.rev)
  return cards
}

test('完整回放从渠冲铸车到拆毁、回合末移出装备，每张实体牌仅处于一个牌区，公开视角无移出区',async()=>{
  const g=arena(593,5,1),before=g.cards.length
  g.players[0].hp=1
  const equipment=give(g,2,'青釭剑','equip')
  const first=give(g,1,'过河拆桥'),second=give(g,1,'过河拆桥')
  const duel=give(g,2,'决斗')
  run(g,{k:'playPhase',seat:1},{k:'nextTurn',seat:1})
  const {read,act,load,sqlite}=await roomFixture(g)
  try{
    await act('attack')
    await act('target:2')
    const id=(await load()).room.game!.players[2].equip[0]
    assert.equal(id,before)
    for(const card of [first,second]){
      await act('card:'+card);await act('seat:2')
      const current=(await load()).room.game!
      const choice=getDecision(current)?.options.find(o=>o.id.endsWith(':'+id))
      assert.ok(choice)
      await act(choice.id)
    }
    assert.deepEqual((await load()).room.game!.players[0].flags.northRemoved,[id])
    await act('end')
    assert.deepEqual((await load()).room.game!.players[0].flags.northRemoved,[id,equipment])
    await assert.rejects(read('full'),/结束后/)
    assert.ok((await read('public')).frames.every(f=>!f.zones))
    await act('card:'+duel)
    await act('seat:0')
    for(let i=0;i<5&&!(await load()).room.game!.winner;i++)await act('pass')
    const file=await read('full')
    assert.equal(file.meta.complete,true)
    assert.ok(file.frames.length>8,'必须经过多页导出')
    assert.ok(file.frames.some(f=>f.players[2].equip.some(c=>c.id===id)&&!f.zones?.removed))
    assert.ok(file.frames.some(f=>f.zones?.removed?.length===1&&f.zones.discard.some(c=>c.id===equipment)))
    const last=file.frames.at(-1)!
    assert.deepEqual(last.zones?.removed?.map(c=>c.id),[id,equipment])
    assert.equal(last.zones?.removed?.[0].name,'大攻车·进击')
    assert.equal(last.zones?.removed?.[0].suit,'无花色')
    assert.equal(last.zones?.removed?.[0].rank,0)
    for(const [index,f] of file.frames.entries()){
      const cards=physicalCards(f)
      assert.equal(cards.length,index<2?before:before+1)
    }
    assert.ok((await read('public')).frames.every(f=>!f.zones))
    assert.throws(()=>parseReplay({...file,meta:{...file.meta,scope:'public'}}),/完整回放/)
    assert.throws(()=>parseReplay({...file,meta:{...file.meta,complete:false}}),/完整回放/)
    const old=JSON.parse(JSON.stringify(file))
    for(const f of old.frames)delete f.zones.removed
    assert.deepEqual(parseReplay(old),old)
  }finally{sqlite.close()}
})

test('完整回放保存仁区、扣置的任、伏兵、咒和其他特殊牌区，兼容旧文件将仁区挂在首席的写法',async()=>{
  const g=arena(569,5,1)
  const zero=g.pile.indexOf(0)
  assert.ok(zero>=0)
  g.players[1].hand.push(...g.pile.splice(zero,1))
  run(g,{k:'endPhase',seat:1})
  pick(g,'card:0')
  const mercy=give(g,2,'杀')
  storeMercy(g,[mercy])
  const f=g.players[2].flags
  const zones={kgLuoshenReserve:'洛神暂存',mobileGrain:'粮',mobileFeng:'锋',mobileKuangbi:'匡弼',mobileBooks:'书'}
  for(const key of Object.keys(zones))f[key]=[g.pile.pop()!]
  f.zhoufu={card:g.pile.pop()!,from:3,count:0}
  f.shefu={杀:g.pile.pop()!,闪:g.pile.pop()!}
  f.eastMemorial=[g.pile.pop()!]
  f.eastBells=[g.pile.pop()!]
  f.westPiles={创:[g.pile.pop()!]}
  checkCardOwnership(g)
  g.active=1;g.phase='出牌阶段';g.players[0].hp=1
  const strike=give(g,1,'杀')
  run(g,{k:'play',seat:1})
  const {read,act,sqlite}=await roomFixture(g)
  try{
    await act('card:'+strike);await act('seat:0')
    const file=await read('full')
    const frame=file.frames[0]
    assert.equal(physicalCards(frame).length,g.cards.length)
    assert.deepEqual(frame.zones?.mercy?.map(c=>c.id),[mercy])
    assert.ok(!frame.players.some(p=>p.piles?.some(v=>v.name==='仁')))
    assert.equal(frame.players[1].piles?.find(v=>v.name==='任')?.cards[0].id,0)
    const stored=Object.fromEntries(frame.players[2].piles!.map(v=>[v.name,v.cards.map(c=>c.id)]))
    for(const [key,name] of Object.entries(zones))assert.deepEqual(stored[name],f[key])
    assert.deepEqual(stored['咒'],[f.zhoufu.card])
    assert.deepEqual(stored['伏兵 · 杀'],[f.shefu.杀])
    assert.deepEqual(stored['伏兵 · 闪'],[f.shefu.闪])
    assert.deepEqual(stored['表'],f.eastMemorial)
    assert.deepEqual(stored['铃'],f.eastBells)
    assert.deepEqual(stored['创'],f.westPiles.创)
    const pub=await read('public')
    assert.ok(pub.frames.every(s=>!s.zones&&s.players.every(p=>!p.piles?.length)))
    const old=JSON.parse(JSON.stringify(file))
    for(const s of old.frames){
      s.players[0].piles=[{name:'仁',cards:s.zones.mercy}]
      delete s.zones.mercy
    }
    assert.deepEqual(parseReplay(old),old)
  }finally{sqlite.close()}
})
