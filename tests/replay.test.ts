import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, getDecision } from '../game/engine'
import { parseReplay, type ReplayMeta } from '../lib/replay'
import { readReplayPage } from '../server/replay'
import { makeRoom, type Room } from '../server/room'
import { d1Store, handleTable } from '../server/table'
import { sqliteFixture } from './sqlite-fixture'
import {reviewObservation} from '../backend/review-observation'
import {synthesizeReviewObservation} from '../backend/browser/review-synth'

function table(names:string[],mode='identity'){
  const r=makeRoom('REPLAY','member-0',{size:names.length,mode},10)
  r.seats=names.map((name,i)=>({kind:'human',owner:'member-'+i,name}))
  r.members=Object.fromEntries(names.map((name,i)=>['member-'+i,name]))
  return r
}
const names=['青山','临江','长宁','明月','春秋']

test('队聊留在队友记忆里，当前和升级前的完整回放都不带队聊',async()=>{
  const {sqlite,database}=sqliteFixture(),store=d1Store(database),r=table(names.slice(0,4),'team2v2')
  const secret='由你决定第一张牌'
  try{
    await store.insert(r,1)
    const op=(uid:string,b:Record<string,unknown>)=>handleTable(store,uid,{code:r.code,...b},{master:'',clock:()=>10})
    await op('member-0',{op:'start'})
    await op('member-3',{op:'teamChat',text:secret,clientId:'private-replay'})
    const entry=(await store.load(r.code,10))!
    const teamRows=entry.room.game!.memory!.rows.filter(row=>JSON.stringify(row).includes(secret))
    assert.deepEqual(teamRows.map(row=>row[0]),[0,3])
    const raw=sqlite.prepare('SELECT full_frame FROM replay_frames').all()
    assert.ok(raw.length>=2)
    assert.ok(raw.every(row=>!String(row.full_frame).includes(secret)))
    // A completed demo recorded before the privacy fix also goes through the export filter.
    sqlite.prepare("UPDATE replay_frames SET info=json_set(info,'$.complete',json('true')), full_frame=json_insert(full_frame,'$.lines[#]',json(?))")
      .run(JSON.stringify({kind:'log',seat:0,text:'队聊 · 长宁：'+secret}))
    const stored=await readReplayPage(database,store,'member-1',{code:r.code,scope:'full'},10)
    assert.ok(stored.frames.length>=2)
    assert.ok(!JSON.stringify(stored).includes(secret))
  }finally{sqlite.close()}
})

test('五人实战从开局到终局，回放分页、访问权限、重试、归档、跨局与离线导入',async()=>{
  const {sqlite,database}=sqliteFixture(),store=d1Store(database,reviewObservation),r=table(names)
  let now=20
  async function read(match:number,scope:'full'|'public',until?:number){
    const frames=[]
    let meta:ReplayMeta|undefined
    let next:number|null=-1
    do{
      const page=await readReplayPage(database,store,'member-0',{code:r.code,matchNumber:match,scope,after:next,until},now)
      meta??=page.meta;until=page.until;next=page.next;frames.push(...page.frames)
      if(next===null)return parseReplay({format:'ink-sanguosha-replay',version:1,meta,frames})
    }while(next!==null)
    throw new Error('unreachable')
  }
  const op=(uid:string,b:Record<string,unknown>)=>handleTable(store,uid,{code:r.code,...b},{master:'',clock:()=>now})
  try{
    await store.insert(r,now)
    const base=(await store.load(r.code,now))!
    base.room.game=createGame(names,42);base.room.phase='playing';base.room.replayFromStart=true
    assert.ok(await store.save(base.room,base.rev,now))
    assert.equal(await store.save(base.room,base.rev,now),false)
    await assert.rejects(read(1,'full'),/结束后/)
    await assert.rejects(readReplayPage(database,store,'stranger',{code:r.code},now),/加入/)
    const initial=await read(1,'public')
    assert.equal(initial.frames.length,1)
    assert.ok(initial.frames[0].players.every(p=>!p.hand))
    assert.ok(!initial.frames[0].zones&&!initial.frames[0].choice)
    const pinned=initial.frames[0].rev
    for(let i=0;i<700;i++){
      const entry=(await store.load(r.code,now))!,g=entry.room.game!
      if(g.winner)break
      const decision=getDecision(g)!
      const target=decision.options.filter(o=>o.targetSeat!==undefined&&o.targetSeat!==decision.seat)
        .sort((a,b)=>g.players[a.targetSeat!].hp-g.players[b.targetSeat!].hp)[0]
      const use=decision.options.find(o=>o.id.startsWith('card:')&&!o.label.includes('闪电'))
      const choice=target??use??decision.options.find(o=>!['pass','end','cancel'].includes(o.id))??decision.options[0]
      if(i===7)await op('member-1',{op:'chat',text:'山河为证。',clientId:'replay-chat'})
      now+=800
      await op('member-'+decision.seat,{op:'act',decisionId:decision.id,optionId:choice.id})
    }
    const full=await read(1,'full'),publicFile=await read(1,'public')
    assert.ok(full.meta.complete);assert.equal(full.meta.origin,'start');assert.ok(full.meta.cardText?.酒)
    assert.ok(full.frames.length>10)
    assert.ok(full.frames.at(-1)?.winner)
    assert.equal(full.frames[0].winner,null)
    assert.ok(full.frames.some(f=>f.choice&&f.zones&&f.players.some(p=>p.hand?.length)))
    assert.ok(full.frames.some(f=>f.lines.some(l=>l.kind==='look'||l.kind==='decision')))
    assert.ok(full.frames.some(f=>f.shown.length))
    assert.ok(full.frames.some(f=>f.lines.some(l=>l.kind==='chat'&&l.text.includes('山河为证'))))
    assert.ok(publicFile.frames.filter(f=>!f.winner).every(f=>!f.choice&&!f.zones&&f.players.every(p=>!p.hand)))
    assert.ok(publicFile.frames.every(f=>f.lines.every(l=>!['hand','decision','look'].includes(l.kind))))
    assert.ok(publicFile.frames.every(f=>!f.review))
    const sampled=full.frames.filter(f=>f.review)
    assert.ok(sampled.length>1)
    for(const f of sampled){
      assert.equal(f.review!.seat,f.pending)
      // The first relative seat in the central critic vector is the deciding player.
      const role=['主公','忠臣','反贼','内奸'].indexOf(f.players[f.pending!].role!)
      assert.equal(f.review!.omni[role],1)
    }
    assert.throws(()=>parseReplay({...full,meta:{...full.meta,scope:'public'}}))
    assert.ok(!JSON.stringify(full).includes('member-0'))
    assert.deepEqual(await read(1,'public',pinned),initial)
    await op('member-0',{op:'rematch'})
    assert.deepEqual(await read(1,'full'),full)
    assert.throws(()=>parseReplay({...full,version:2}))
    assert.throws(()=>parseReplay({...full,frames:[full.frames[1],full.frames[0]]}))
    assert.deepEqual(parseReplay(JSON.parse(JSON.stringify(full))),full)
  }finally{sqlite.close()}
})

test('旧房间只标记可恢复部分，国战暗将与候选在公开回放保持隐藏',async()=>{
  const {sqlite,database}=sqliteFixture(),store=d1Store(database),r:Room=table(names.slice(0,4),'kingdoms')
  try {
    r.phase='playing';r.game=createGame(r.seats.map(s=>s.name),19,'standard','random','kingdoms')
    await store.insert(r,1)
    const page=await readReplayPage(database,store,'member-1',{code:r.code},2)
    assert.equal(page.meta.origin,'partial')
    assert.equal(page.meta.scope,'public')
    assert.ok(!page.frames[0].choice)
    assert.ok(!JSON.stringify(page).includes('kgHero:'))
    assert.ok(page.frames[0].players.every(p=>!p.hand&&!p.kingdom?.head&&!p.kingdom?.deputy))
  }finally{sqlite.close()}
})

test('八人身份局记录原生复盘采样，且缺失采样的完整牌谱可客户端还原观测',()=>{
  const names8=['一','二','三','四','五','六','七','八']
  const g=createGame(names8,77,'all','random','identity')
  g.turns=1
  const obs=reviewObservation(g)
  assert.ok(obs)
  assert.equal(obs.seat,g.decision!.seat)
  assert.equal(obs.global.length,40)
  assert.equal(obs.omni.length,96)

  const synth=synthesizeReviewObservation([
    {
      rev:2,
      at:1000,
      round:2,
      phase:'出牌阶段',
      active:3,
      winner:null,
      deckCount:80,
      discardCount:20,
      pending:3,
      players:names8.map((name,i)=>({
        seat:i,
        name,
        hero:i===0?'曹操':'关羽',
        faction:i===0?'魏':'蜀',
        role:i===0?'主公':i<3?'忠臣':i<7?'反贼':'内奸',
        hp:4,
        maxHp:4,
        alive:true,
        handCount:4,
        hand:i===3?[{id:1,name:'杀',suit:'黑桃',rank:7},{id:2,name:'闪',suit:'红桃',rank:2}]:undefined,
        equip:[{id:10,name:'青龙偃月刀',suit:'黑桃',rank:5}],
        judge:[],
        skills:[],
      })),
      choice:{prompt:'出牌阶段 · 请出牌',options:['使用杀','结束出牌']},
      zones:{deck:[],discard:[{id:20,name:'桃',suit:'红桃',rank:3}],table:[]},
      last:null,
      resolution:[],
      lines:[{kind:'event',text:'一使用杀',seat:0,target:3,action:'杀',amount:1}],
      shown:[],
    },
  ],0)
  assert.ok(synth)
  assert.equal(synth.seat,3)
  assert.equal(synth.global.length,40)
  assert.equal(synth.seatInts.length,72)
  assert.equal(synth.seatFloats.length,128)
  assert.equal(synth.hand.length,64)
  assert.equal(synth.events.length,288)
  assert.equal(synth.omni.length,96)
  assert.ok(synth.global.every(Number.isFinite))
  assert.ok(synth.omni.every(Number.isFinite))
  // First relative seat in omni belongs to seat 3 (反贼 -> index 2).
  assert.equal(synth.omni[2],1)
})


