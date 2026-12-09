import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, getDecision } from '../game/engine'
import { parseReplay, type ReplayMeta } from '../lib/replay'
import { readReplayPage } from '../server/replay'
import { makeRoom, type Room } from '../server/room'
import { d1Store, handleTable } from '../server/table'
import { sqliteFixture } from './sqlite-fixture'

function table(names:string[],mode='identity'){
  const r=makeRoom('REPLAY','member-0',{size:names.length,mode},10)
  r.seats=names.map((name,i)=>({kind:'human',owner:'member-'+i,name}))
  r.members=Object.fromEntries(names.map((name,i)=>['member-'+i,name]))
  return r
}
const names=['青山','临江','长宁','明月','春秋']

test('五人实战从开局到终局，回放分页、访问权限、重试、归档、跨局与离线导入',async()=>{
  const {sqlite,database}=sqliteFixture(),store=d1Store(database),r=table(names)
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

