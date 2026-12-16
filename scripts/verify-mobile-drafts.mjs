// node --import tsx scripts/verify-mobile-drafts.mjs [--write]
// As in backend/self-host.test.mjs, put Go on PATH or set INK_GO to the compiler.
// Real, disposable loopback Go rooms. No external room or saved user data.
import assert from 'node:assert/strict'
import {execFileSync, fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rename, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {engineFingerprint} from '../backend/rule-journal.ts'
import {playableMobileHeroes} from '../game/catalog.ts'
import {isKingdomPair, kingdomHeroesForEdition} from '../game/kingdoms-catalog.ts'

const args=process.argv.slice(2)
assert.ok(args.length===0 || (args.length===1 && args[0]==='--write'), 'Only --write is supported')
const root=fileURLToPath(new URL('../',import.meta.url))
const size=8
const roster=playableMobileHeroes.map(h=>h.heroId)
const kingdoms=new Map(kingdomHeroesForEdition('mobile').map(h=>[h.heroId,h.name]))
const seen={identity:new Set(),military8:new Set(),head:new Set(),deputy:new Set()}
const rooms={identity:0,military8:0,kingdoms:0}
const maxKingdomRooms=Math.max(70,Math.ceil(kingdoms.size/size)*15)
const byId=ids=>[...ids].sort()
let origin

function checkPrivacy(state,viewer) {
  const game=state.game
  assert.equal(state.edition,'mobile')
  assert.equal(game.players.length,size)
  if(viewer===null){
    assert.equal(state.decision,null)
    assert.equal(game.kingdomCandidates,undefined)
  }else if(state.decision)assert.equal(state.decision.seat,viewer)
  for(const p of game.players){
    if(p.seat===viewer){
      assert.equal(p.hand.length,p.handCount)
      continue
    }
    assert.equal(p.hand,undefined)
    if(state.mode!=='kingdoms'){
      if(p.role!==undefined)assert.equal(p.role,'主公')
      continue
    }
    assert.equal(p.heroId,undefined)
    if(!p.kingdom)continue
    for(const slot of ['head','deputy']){
      if(!p.kingdom[slot+'Shown']){
        assert.ok(!p.kingdom[slot])
        assert.equal(p.kingdom[slot+'Id'],undefined)
      }
    }
  }
}

async function snapshot(code,member,viewer) {
  const ws=new WebSocket(origin.replace(/^http/,'ws')+'/api/table/ws?code='+code,
    {headers:{Cookie:member.cookie,Origin:origin}})
  try {
    const [e]=await once(ws,'message',{signal:AbortSignal.timeout(10000)})
    const frame=JSON.parse(e.data)
    assert.equal(frame.type,'snapshot')
    assert.equal(frame.seq,0)
    checkPrivacy(frame.room,viewer)
    return frame.room
  }finally{ ws.close() }
}

// The general names available to each player are private. Choose only from
// that actor's offers. Prefer pairs covering both missing slots in one draft.
function choosePair(options) {
  let best
  for(const {heroId:head} of options)for(const {heroId:deputy} of options){
    assert.ok(kingdoms.has(head)&&kingdoms.has(deputy))
    if(!isKingdomPair(kingdoms.get(head),kingdoms.get(deputy)))continue
    const score=Number(!seen.head.has(head))+Number(!seen.deputy.has(deputy))
    if(!best || score>best.score)best={head,deputy,score}
  }
  assert.ok(best,'No legal pair among private offers')
  return best
}

async function room(mode,ids) {
  const kg=mode==='kingdoms'
  const players=Array.from({length:size},(_,i)=>({name:'验收'+i}))
  const host=players[0], spectator={}
  const selected=new Map()
  let code
  async function op(member,op,fields={}){
    const res=await fetch(origin+'/api/table',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json',...(member.cookie?{Cookie:member.cookie}:{})},
      body:JSON.stringify({op,code,...fields}),signal:AbortSignal.timeout(15000)})
    const d=await res.json()
    assert.equal(res.status,200,op+' '+(d.error??''))
    assert.equal(res.headers.get('X-Ink-Transport'),'websocket')
    member.cookie=res.headers.getSetCookie().find(s=>s.startsWith('ink_player='))?.split(';')[0]??member.cookie
    return d.room
  }
  async function privateActor(){
    // Retry a read-only poll only when no seat is ready. Never resubmit an act.
    for(let attempt=0;attempt<5;attempt++){
      const states=await Promise.all(players.map(p=>op(p,'state')))
      states.forEach((s,seat)=>checkPrivacy(s,seat))
      const actors=states.filter(s=>s.decision)
      assert.ok(actors.length<=1,'Multiple seats received a private draft decision')
      if(actors.length)return actors[0]
      await delay(50*(attempt+1))
    }
    assert.fail('No private draft actor found in '+mode+' after '+selected.size+' picks')
  }
  try{
    const lobby=await op(host,'create',{mode,size,ruleset:'all',draftMode:kg?'random':'free',name:host.name})
    code=lobby.code
    assert.equal(lobby.mode,mode)
    assert.equal(lobby.edition,'mobile')
    await Promise.all(players.slice(1).map(p=>op(p,'join',{name:p.name})))
    await Promise.all(players.map((p,index)=>op(p,'seat',{index,kind:'human'})))
    await op(spectator,'join',{name:'旁观验收'})
    let state=await op(host,'start')
    for(let i=0;i<size;i++){
      state=kg?await privateActor():await op(players[state.pendingSeat],'state')
      const seat=state.decision.seat
      assert.ok(!selected.has(seat))
      const member=players[seat]
      const pair=kg?choosePair(state.decision.options):null
      for(const slot of kg?['head','deputy']:[mode]){
        const {decision}=state
        assert.equal(decision.seat,seat)
        const target=kg?pair[slot]:ids[i]
        const pick=decision.options.find(o=>o.heroId===target)
        assert.ok(pick?.heroId,slot+' missing '+target)
        if(slot==='deputy'){
          const observer=await op(spectator,'state')
          checkPrivacy(observer,null)
          assert.equal(observer.pendingSeat,null)
          const reconnect=await snapshot(code,member,seat)
          assert.deepEqual(reconnect.decision,decision)
        }
        state=await op(member,'act',{decisionId:decision.id,optionId:pick.id})
        checkPrivacy(state,seat)
        if(state.decision?.options[0]?.id.startsWith('faction:'))
          state=await op(member,'act',{decisionId:state.decision.id,optionId:state.decision.options[0].id})
        seen[slot].add(target)
      }
      selected.set(seat,kg?pair:ids[i])
    }
    const observer=await snapshot(code,spectator,null)
    if(!kg)assert.deepEqual(byId(observer.game.players.map(p=>p.heroId)),byId(ids))
    await Promise.all(players.map(async(member,seat)=>{
      const state=await snapshot(code,member,seat)
      const own=state.game.players[seat]
      const expected=selected.get(seat)
      if(kg){
        assert.equal(own.kingdom.headId,expected.head)
        assert.equal(own.kingdom.deputyId,expected.deputy)
      }else assert.equal(own.heroId,expected)
    }))
    rooms[mode]++
  }finally{
    if(code)await op(host,'close')
  }
}

async function verify(){
  const data=await mkdtemp(path.join(tmpdir(),'ink-draftqa-'))
  const env={...process.env}
  for(const k of Object.keys(env))if((k.startsWith('INK_')&&k!=='INK_GO')||k==='ROOM_KEY_ENCRYPTION')delete env[k]
  Object.assign(env,{INK_DATA_DIR:data,INK_LISTEN:'127.0.0.1:0',INK_API_ONLY:'1'})
  const child=fork(path.join(root,'backend/start.mjs'),[],{cwd:root,env,execArgv:[],
    stdio:['ignore','pipe','inherit','ipc'],windowsHide:true})
  const exited=once(child,'exit')
  const lines=createInterface({input:child.stdout})
  let timer
  try{
    origin=await Promise.race([
      (async()=>{
        for await(const line of lines)if(/^READY http:\/\/127\.0\.0\.1:\d+$/.test(line))return line.slice(6)
        throw Error('Go launcher exited before announcing its loopback port')
      })(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Startup timed out')),120000)}),
    ])
    clearTimeout(timer)
    lines.close()
    child.stdout.resume()
    assert.equal(new Set(roster).size,roster.length)
    for(const mode of ['identity','military8']){
      for(let i=0;i<roster.length;i+=size)await room(mode,roster.concat(roster).slice(i,i+size))
      assert.deepEqual(byId(seen[mode]),byId(roster))
      console.log(mode,seen[mode].size,rooms[mode]+' rooms')
    }
    while(rooms.kingdoms<maxKingdomRooms && (seen.head.size<kingdoms.size||seen.deputy.size<kingdoms.size))
      await room('kingdoms')
    for(const slot of ['head','deputy'])assert.deepEqual(byId(seen[slot]),byId(kingdoms.keys()))
    console.log('kingdoms',seen.head.size,seen.deputy.size,rooms.kingdoms+' rooms')
  }finally{
    clearTimeout(timer)
    lines.close()
    if(child.connected)child.send('shutdown')
    await exited
    await rm(data,{recursive:true,force:true,maxRetries:6})
  }
}

await verify()
// Force a fresh module load to reject reports spanning two engine versions.
const current=execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',
  "import {engineFingerprint} from './backend/rule-journal.ts'; console.log(engineFingerprint)"],{cwd:root,encoding:'utf8',windowsHide:true})
assert.equal(current.trim(),engineFingerprint,'Engine changed during the run')
if(args.includes('--write')){
  const file=path.join(root,'docs/expansions/mobile-drafts.json')
  const temp=file+'.'+process.pid+'.tmp'
  const report={engineFingerprint,rooms,seatsPerRoom:size,
    ...Object.fromEntries(Object.entries(seen).map(([key,values])=>[key,byId(values)]))}
  await writeFile(temp,JSON.stringify(report,null,2)+'\n')
  await rename(temp,file)
}
