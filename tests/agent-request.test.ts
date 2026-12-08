import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, type TestContext } from 'node:test'
import { give, pick, play, run, table } from '../game/card-test-support'
import { heroes } from '../game/catalog'
import { createGame } from '../game/engine'
import { showKingdom } from '../game/kingdoms'
import type { Game } from '../game/types'
import { journal, type MemoryRow } from '../game/match-memory'
import { ask, log, opt } from '../game/shared'
import type { ModelTurnPayload } from '../server/model-decision'
import { change, makeRoom, type Data, type Room } from '../server/room'
import { handleTable, type Store } from '../server/table'

const master = btoa('01234567890123456789012345678901')
const now = 1_000_000
const actor = 3

type Payload = ModelTurnPayload
type Received = {
  payload: Payload
  path: string | undefined
  authorization: string | undefined
  raw: string
}

// The production endpoint and transport options come from handleTable. Only the
// network destination changes so the test can inspect the actual HTTP bytes.
async function endpoint(t:TestContext, choose=(payload:Payload)=>payload.decision.options[0].id) {
  const received: Received[] = []
  let status = 200
  const server = createServer(async (req,res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const raw = Buffer.concat(chunks).toString('utf8')
    const body = JSON.parse(raw)
    const payload:Payload = JSON.parse(body.messages.find((m:{role:string})=>m.role==='user').content)
    received.push({payload, path:req.url, authorization:req.headers.authorization, raw})
    res.writeHead(status,{'Content-Type':'application/json'})
    const response = status===200
      ? {choices:[{message:{content:JSON.stringify({choice:choose(payload)})}}]}
      : {error:{code:'context_length_exceeded',message:'Input exceeds the maximum context length.'}}
    res.end(JSON.stringify(response))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise<void>(done=>{server.close(()=>done());server.closeAllConnections()}))
  const port=(server.address() as AddressInfo).port
  const request:typeof fetch=(input,init)=>{
    const destination = new URL(String(input))
    assert.equal(destination.origin,'https://api.openai.com')
    return fetch('http://127.0.0.1:'+port+destination.pathname,init)
  }
  return {received,request,setStatus:(n:number)=>{status=n}}
}

async function seatedRoom(pure:boolean,vision:'seat'|'omniscient',mode:'identity'|'kingdoms'='identity') {
  const r=makeRoom('AGENTS','host',{size:5,agentVision:vision,mode},now)
  for(let i=0;i<5;i++){
    const uid='owner'+i
    await change(r,uid,{op:'join',name:'席'+i},master,now)
    await change(r,uid,pure||i===actor
      ? {op:'seat',kind:'model',index:i,provider:'openai',model:'test-model',key:'test-token-'+i}
      : {op:'seat',kind:'human',index:i},master,now)
  }
  return r
}

async function fixture(pure:boolean,vision:'seat'|'omniscient',request:typeof fetch) {
  const r=await seatedRoom(pure,vision)
  const g=table()
  g.players.forEach((p,i)=>{p.hero=['孙权','关羽','周瑜','刘备','张飞'][i]})
  const attack=give(g,1,'杀'), dodge=give(g,2,'闪')
  play(g,attack,1)
  pick(g,'seat:2')
  pick(g,'card:'+dodge)
  // Generate private history through the same engine decision handler that serves players.
  for(const seat of [2,actor]){
    ask(g,seat,'私下确认',[opt('keep','仅第'+seat+'席知道的选择')])
    pick(g,'keep')
  }
  const memory=journal(g)
  const archived=memory.rows.splice(0)
  memory.archived=archived.length
  const cards=['诸葛连弩','乐不思蜀','八卦阵','无中生有','麒麟弓'].map((name,i)=>give(g,i,name))
  log(g,'归档后继续进行的回合')
  g.active=actor
  run(g,{k:'play',seat:actor})
  return {...start(r,g,request,archived),cards,archived,game:g}
}

function start(r:Room,g:Game,request:typeof fetch,archived:MemoryRow[]=[]) {
  r.game=g
  r.phase='playing'
  let saved=structuredClone(r),revision=0
  const reads:number[]=[]
  const store:Store={
    async insert(){return false},
    async load(code){return code===saved.code?{room:structuredClone(saved),rev:revision}:null},
    async save(next,rev){if(rev!==revision)return false;saved=structuredClone(next);revision++;return true},
    async history(code,until){assert.equal(code,r.code);reads.push(until);return structuredClone(archived.slice(0,until))},
  }
  const op=(data:Data,uid='host')=>handleTable(store,uid,{code:r.code,...data},{master,clock:()=>now,request})
  return {op,reads,stored:():Room=>saved}
}

for(const [pure,vision,all] of [[false,'omniscient',false],[true,'seat',false],[true,'omniscient',true]] as const){
  test('模型 HTTP 正文按配置与实际座位投递整局历史：'+(pure?'纯模型':'混合桌')+' / '+vision,async t=>{
    const http=await endpoint(t)
    const f=await fixture(pure,vision,http.request)
    const initial=f.game.decision!.id
    const response=await f.op({op:'tick',viewAs:'all'})
    assert.equal(response.paused,null)
    assert.equal(http.received.length,1)
    const {payload,raw,path,authorization}=http.received[0]
    assert.equal(path,'/v1/chat/completions')
    assert.equal(authorization,'Bearer test-token-'+actor)
    assert.doesNotMatch(raw,/test-token|cipher|"targetSeat"/)
    assert.equal(payload.decision.id,initial)
    assert.equal(payload.decision.seat,actor)
    assert.equal(payload.table.yourSeat,actor)
    assert.equal(payload.decision.skillFocus?.some(p=>p.roles?.includes('出牌者')),false)
    assert.equal(payload.decision.skillFocus?.some(p=>p.roles?.includes('应答者')),false)
    assert.equal(payload.table.perspective,all?'全知纯模型局':'按席位可见')
    assert.deepEqual(f.reads,[f.archived.length])
    const timeline=payload.table.history.timeline
    const playAt=timeline.findIndex(r=>Array.isArray(r)&&r[0]==='card'&&r[2]===1&&r[4]==='start'&&
      (r[6] as {targets?:number[]}|undefined)?.targets?.includes(2))
    const dodgeAt=timeline.findIndex(r=>Array.isArray(r)&&r[0]==='card'&&r[2]===2&&r[4]==='response')
    const tailAt=timeline.indexOf('归档后继续进行的回合')
    assert.ok(playAt>=0 && playAt<dodgeAt && dodgeAt<tailAt,'别席的杀、闪和后续事件须保持原顺序')
    assert.ok(timeline.every(row=>typeof row[0]!=='number' || all || row[0]===actor))
    assert.ok(raw.includes('仅第3席知道的选择'))
    assert.equal(raw.includes('仅第2席知道的选择'),all)
    for(const p of payload.table.players){
      const reveal=all||p.seat===actor
      assert.equal(Object.hasOwn(p,'hand'),reveal)
      if(reveal)assert.deepEqual(p.hand?.map(c=>c[0]),[f.cards[p.seat]])
      assert.equal(p.role,reveal||p.seat===0?f.game.players[p.seat].role:undefined)
    }
    assert.ok(!Object.hasOwn(payload.table,'pile'))
    assert.notEqual(f.stored().game!.decision?.id,initial)
  })
}

test('所有席从真实开局选将起收到同一份完整规则，每次只带本席的候选', async t => {
  const http = await endpoint(t)
  const r = await seatedRoom(true, 'seat')
  const g = createGame(r.seats.map(s=>s.name), 1291, 'all', 'random', 'identity')
  const state = start(r,g,http.request)
  for (let i = 0; i < r.size; i++) {
    const current = state.stored().game!
    assert.equal(current.phase, '选将')
    const acting = current.decision!.seat
    const answer = await state.op({op:'tick'})
    assert.equal(answer.paused,null)
    const {payload,raw} = http.received.at(-1)!
    const system = JSON.parse(raw).messages[0].content as string
    assert.ok(system.startsWith('《墨阵三国杀 · 本局公开规则手册》'))
    assert.match(system,/实体牌共160张/)
    assert.match(system,/神司马懿｜/)
    assert.match(system,/极略→鬼才、放逐、集智、制衡、完杀/)
    assert.match(system,/酒的效果，即使被闪抵消/)
    assert.match(system,/白银狮子｜防具/)
    assert.equal(system,JSON.parse(http.received[0].raw).messages[0].content)
    assert.equal(payload.table.yourSeat,acting)
    assert.deepEqual(payload.table.draft, current.decision!.options.map(o=>o.id.slice(5)))
    assert.ok(payload.table.history.timeline.every(row=>typeof row[0]!=='number'||row[0]===acting))
  }
  assert.equal(new Set(http.received.map(r=>r.payload.table.yourSeat)).size,r.size)
})

test('选杀与连续打闪的模型 HTTP 均含全桌技能、完整牌文和当前交手者', async t => {
  const names=['司马懿','郭嘉','诸葛亮','吕布','夏侯惇']
  const http=await endpoint(t, ({table,decision}) => {
    if(decision.seat!==actor)return decision.options.find(o=>o.id.startsWith('card:'))?.id ?? 'pass'
    const safeTarget=decision.options.find(o=>o.target &&
      !table.players[o.target.seat].skills?.some(skill=>skill.name==='刚烈'))
    return safeTarget?.id ?? 'cancel'
  })
  const r=await seatedRoom(true,'seat')
  const g=table()
  g.active=actor
  for(const [i,p] of g.players.entries())p.hero=names[i]
  g.players[2].name=g.players[4].name='邻座'
  give(g,2,'闪');give(g,2,'闪')
  play(g,give(g,actor,'杀'),actor)
  const state=start(r,g,http.request)
  for(const expectedActor of [actor,2,2]){
    assert.equal(state.stored().game!.decision?.seat, expectedActor)
    await state.op({op:'tick'})
    const received = http.received.at(-1)!
    const {table:board,decision}=received.payload
    const book = JSON.parse(received.raw).messages[0].content as string
    assert.equal(board.yourSeat,expectedActor)
    assert.ok(decision.skillFocus?.every(s=>s.roles!.length && !('skills' in s)))
    for(const [i,name] of names.entries()){
      const expected=heroes.find(h=>h.name===name)!.skills.map(({name,description})=>({name,description}))
      const player=board.players[i]
      assert.deepEqual(player.skills.map(s=>s.name),expected.map(s=>s.name))
      for(const s of expected) assert.ok(book.includes(s.description) ||
        player.skills.some(v=>v.name===s.name && 'description' in v && v.description===s.description))
      if(i!==expectedActor)assert.equal(player.hand,undefined)
    }
    const roles=(seat:number)=>decision.skillFocus?.find(p=>p.seat===seat)?.roles??[]
    assert.ok(roles(expectedActor).includes('本席'))
    if(expectedActor===actor){
      for(const seat of [2,4]){
        assert.ok(roles(seat).includes('备选目标'))
        assert.equal(decision.options.find(o=>o.id==='seat:'+seat)?.target?.seat,seat)
      }
    }else{
      assert.ok(roles(actor).includes('出牌者'))
      assert.ok(roles(2).includes('当前目标'))
    }
  }
  const after=state.stored().game!
  assert.equal(after.players[2].hp,4)
  assert.equal(after.players[2].hand.length,0)
  assert.equal(http.received.length,3)
})

for (const revealed of [false,true]) {
  test('国战模型选杀收到本席势力与逐席敌友，暗将仍保密 · '+(revealed?'本席已亮':'本席未亮'), async t => {
    const http=await endpoint(t, payload => {
      if(payload.decision.seat!==actor)return 'pass'
      return payload.decision.options.find(o=>o.target &&
        payload.table.kingdomPerspective?.players[o.target.seat].relation==='异势力')?.id ?? 'cancel'
    })
    const r=await seatedRoom(true,'omniscient','kingdoms')
    const g=createGame(r.seats.map(s=>s.name),42,'standard','random','kingdoms')
    g.phase='出牌阶段';g.stack=[];g.decision=null;g.active=actor
    for(const p of g.players)delete p.flags.kingdomDraft
    journal(g).rows=[]
    // Both adjacent targets have the same display name; only their seats distinguish them.
    const pairs=[['貂蝉','吕布'],['孙权','周泰'],['张飞','关羽'],['刘备','甘夫人'],['曹仁','张辽']]
    for (const [i,p] of g.players.entries()) {
      const [head,deputy]=pairs[i]
      Object.assign(p,{hero:'',faction:'',role:'',flags:{},hp:4,maxHp:4,
        kingdom:{head,deputy,headShown:false,deputyShown:false}})
      if(i===2||i===4)p.name='同名玩家'
    }
    showKingdom(g,2,['head'],true)
    showKingdom(g,4,['head'],true)
    if(revealed){
      showKingdom(g,actor,['head'],true)
      run(g,{k:'kingdomSurvey',from:actor,to:0,zone:'head'})
      pick(g,'ok')
      give(g,4,'闪')
    }
    const memory=journal(g)
    const archive=memory.rows.splice(0)
    memory.archived=archive.length
    play(g,give(g,actor,'杀'),actor)
    const state=start(r,g,http.request,archive)
    const response=await state.op({op:'tick',viewAs:'all'})
    assert.equal(response.paused,null)
    assert.equal(http.received.length,1)
    const {payload,raw}=http.received[0]
    const sides=payload.table.kingdomPerspective!
    assert.equal(sides.generalFaction,'蜀')
    assert.equal(sides.publicSide,revealed?'蜀':null)
    assert.equal(sides.players[2].relation,revealed?'同势力':'若现在明置则同势力')
    assert.equal(sides.players[4].relation,'异势力')
    const ally=payload.decision.options.find(o=>o.id==='seat:2')!
    const enemy=payload.decision.options.find(o=>o.id==='seat:4')!
    assert.equal(ally.target?.seat,2)
    assert.equal(enemy.target?.seat,4)
    assert.equal(sides.players[0].relation,'未确定')
    assert.deepEqual(payload.table.players[0].kingdom,{head:null,deputy:null,headShown:false,deputyShown:false})
    assert.equal(payload.table.players[0].hand,undefined)
    const listed=(seat:number)=>payload.table.players[seat].skills?.map(s=>s.name)??[]
    assert.deepEqual(listed(0),revealed?['离间','闭月']:[])
    assert.deepEqual(listed(2),['咆哮'])
    assert.ok(['仁德','淑慎'].every(skill=>listed(actor).includes(skill)))
    assert.doesNotMatch(JSON.parse(raw).messages[0].content,/吕布｜群/) // Hidden pair cannot select the in-play reference.
    assert.doesNotMatch(JSON.stringify(payload),/吕布/)
    assert.doesNotMatch(JSON.stringify(payload),/无双|武圣|突袭/)
    if(revealed){
      await state.op({op:'tick'})
      assert.equal(http.received.length,2)
      const response=http.received[1].payload
      assert.equal(response.decision.seat,4)
      assert.deepEqual(response.table.players[0].skills,[])
      assert.doesNotMatch(JSON.stringify(response),/貂蝉|吕布|离间|闭月|无双/)
    }else{
      assert.doesNotMatch(JSON.stringify(payload),/貂蝉|离间|闭月/)
    }
    const after=state.stored().game!
    assert.equal(after.players[2].hp,4)
    assert.equal(after.players[4].hp,3)
  })
}

for(const status of [400,413,422]){
  test('模型 HTTP '+status+' 上下文超限会保留当前决策，换模型后完整重发',async t=>{
    const http=await endpoint(t)
    http.setStatus(status)
    const f=await fixture(false,'seat',http.request)
    const initial=f.game.decision!.id
    const stopped=await f.op({op:'tick'})
    assert.match(stopped.paused!,/整局记录.*输入上限/)
    assert.equal(stopped.blockedSeat,actor)
    assert.equal(f.stored().game!.decision?.id,initial)
    await f.op({op:'tick'})
    assert.equal(http.received.length,1)
    http.setStatus(200)
    await f.op({op:'seat',index:actor,kind:'model',provider:'openai',model:'test-long-context',key:'new-test-key'},'owner'+actor)
    const resumed=await f.op({op:'tick'})
    assert.equal(resumed.paused,null)
    assert.equal(http.received.length,2)
    assert.equal(JSON.parse(http.received[1].raw).model,'test-long-context')
    assert.deepEqual(JSON.parse(http.received[1].raw).messages, JSON.parse(http.received[0].raw).messages)
    assert.notEqual(f.stored().game!.decision?.id,initial)
  })
}
