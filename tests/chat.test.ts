import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readdirSync,readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import {table as gameTable,give,run} from '../game/card-test-support'
import {modelTable} from '../server/model-context'
import {TableError} from '../server/models'
import {endIfWon,project,type Data} from '../server/room'
import {d1Store,handleTable} from '../server/table'

/** Run the same revision-guarded D1 statements on SQLite and drive the API over an actual local HTTP socket. */
async function fixture(reply?:(context:any,decision:any)=>Promise<Record<string,unknown>|Response> | Record<string,unknown>|Response) {
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON')
  const migrations=new URL('../drizzle/',import.meta.url)
  for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL(file,migrations),'utf8'))
  class Statement{
    args:(number|string)[]=[]
    constructor(readonly sql:string){}
    bind(...args:(number|string)[]){this.args=args;return this}
    execute(){const result=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:result.changes}}}
    async run(){return this.execute()}
    async first(){return sqlite.prepare(this.sql).get(...this.args)}
    async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
  }
  const database={prepare:(sql:string)=>new Statement(sql),async batch(stmts:Statement[]){
    sqlite.exec('BEGIN')
    try{const result=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return result}catch(err){sqlite.exec('ROLLBACK');throw err}
  }}
  let now=100000,calls=0,code=''
  const db=d1Store(database as unknown as D1Database),master=btoa('01234567890123456789012345678901')
  const options={master,clock:()=>now,request:(async (_:RequestInfo|URL,init?:RequestInit)=>{
    calls++;const body=JSON.parse(String(init?.body)),payload=JSON.parse(body.messages[1].content)
    const answer=await reply?.(payload.decision?payload.table:payload,payload.decision)??(payload.decision?{choice:payload.decision.options[0].id}:{reply:'在呢。'})
    if(answer instanceof Response)return answer
    return Response.json({choices:[{message:{reasoning_content:'private provider scratchpad',content:JSON.stringify(answer)}}]})
  }) as typeof fetch}
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const part of req)chunks.push(part)
    const uid=(req.headers.cookie??'').replace('testSession=','')
    try{
      const room=await handleTable(db,uid,JSON.parse(Buffer.concat(chunks).toString('utf8')),options)
      res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(room))
    }catch(e){res.writeHead(e instanceof TableError?e.status:500);res.end(JSON.stringify({error:String(e)}))}
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port
  async function raw(uid:string,b:Data){
    const r=await fetch(url,{method:'POST',headers:{cookie:'testSession='+uid},body:JSON.stringify({code,...b})})
    return {status:r.status,room:await r.json() as ReturnType<typeof project>&{error?:string}}
  }
  async function op(uid:string,b:Data){const r=await raw(uid,b);assert.equal(r.status,200,r.room.error);return r.room as ReturnType<typeof project>}
  const create=await op('owner-secret-id',{op:'create',size:5,name:'掌柜'});code=create.code
  async function pureGame(){
    for(let i=0;i<5;i++)await op('owner-secret-id',{op:'seat',index:i,kind:'model',provider:'deepseek',key:'local-fake-provider-key',name:'谋士'+i,limit:80})
    return op('owner-secret-id',{op:'start'})
  }
  return {op,raw,db,code,clock:()=>now,step:(ms=1050)=>{now+=ms},calls:()=>calls,pureGame,
    async close(){server.close();server.closeAllConnections();await once(server,'close');sqlite.close()}}
}

test('两名真人与观众HTTP桌聊，座次/同名前缀提及、Unicode边界、冒名输入、重发与重连',async()=>{
  const x=await fixture()
  try{
    assert.equal((await x.raw('stranger',{op:'chat',text:'不可见'})).status,403)
    await x.op('guest-secret-id',{op:'join',name:'小吴'});await x.op('spectator-secret-id',{op:'join',name:'小吴老师'})
    await x.op('owner-secret-id',{op:'seat',index:0,kind:'human'});await x.op('guest-secret-id',{op:'seat',index:1,kind:'human'})
    const before=await x.op('owner-secret-id',{op:'state'})
    assert.deepEqual(before.chatMembers,[{name:'掌柜',seat:0},{name:'小吴',seat:1},{name:'小吴老师',seat:null}])
    const payload={op:'chat',text:'@小吴老师 @2号 这个回合怎么打？',clientId:'send-1',name:'伪造',kind:'model',mentions:[4]}
    const posts=await Promise.all([x.op('owner-secret-id',payload),x.op('owner-secret-id',payload),x.op('guest-secret-id',{op:'chat',text:'先看距离',clientId:'guest-1'})])
    const current=await x.op('spectator-secret-id',{op:'state'})
    assert.equal(current.chat.length,2);assert.deepEqual(current.chat.map(m=>m.seq),[1,2])
    const m=current.chat.find(m=>m.name==='掌柜')!
    assert.equal(m.kind,'human');assert.equal(m.seat,0);assert.deepEqual(m.mentions,[1]);assert.deepEqual(m.mentionNames,['小吴老师','小吴'])
    assert.ok(posts.every(s=>s.chat.filter(row=>row.text===payload.text).length<=1))
    assert.ok(!JSON.stringify(current).includes('secret-id'));assert.ok(!('chatReceipts' in current))
    assert.equal((await x.raw('owner-secret-id',{op:'chat',text:'太快',clientId:'send-2'})).status,429)
    assert.equal((await x.raw('spectator-secret-id',{op:'chat',text:'\n\u0000'})).status,400)
    assert.equal((await x.raw('spectator-secret-id',{op:'chat',text:'🚀'.repeat(161)})).status,400)
    const allowed=await x.op('spectator-secret-id',{op:'chat',text:'🚀'.repeat(160),clientId:'spec-1'})
    assert.equal(allowed.chat.at(-1)?.kind,'spectator');assert.equal(allowed.chat.at(-1)?.seat,null)
    assert.deepEqual((await x.op('guest-secret-id',{op:'state'})).chat,allowed.chat)
  }finally{await x.close()}
})

const host='owner-secret-id'
function defer(){let resolve!:()=>void;const promise=new Promise<void>(done=>{resolve=done});return {promise,resolve}}
const addModel=(index:number,name='谋士'+index,limit=80)=>({op:'seat',index,kind:'model',provider:'deepseek',key:'local-fake-provider-key',model:'local-model',name,limit})

test('大厅在窗口外前的消息不回放，真实归档的公开聊天可供新回复；重复请求只消费一次',async()=>{
  const contexts:any[]=[]
  const x=await fixture((input,d)=>{assert.equal(d,undefined);contexts.push(input);return {reply:'在呢，继续聊。'}})
  try{
    for(let i=0;i<102;i++){await x.op(host,{op:'chat',text:'开席'+i,clientId:'before-'+i});x.step()}
    const old=await x.op(host,{op:'chat',text:'开席0',clientId:'before-0'})
    assert.equal(old.chat.length,100);assert.equal(old.chat[0].seq,3)
    await x.op(host,addModel(2));assert.equal((await x.op(host,{op:'state'})).chatReplyPending,false)
    await x.op(host,{op:'chatTick'});assert.equal(x.calls(),0)
    const send={op:'chat',text:'@3号 现在可以聊吗？',clientId:'ask-first'}
    await Promise.all([x.op(host,send),x.op(host,send)])
    const queued=await x.op(host,{op:'state'});assert.deepEqual(queued.chatReplies,[{seq:103,seat:2,state:'queued'}]);assert.equal(queued.game,null)
    const result=await x.op(host,{op:'chatTick'})
    assert.equal(x.calls(),1);assert.equal(result.chatReplyPending,false);assert.equal(result.chat.at(-1)?.text,'在呢，继续聊。')
    assert.equal(result.chat.at(-1)?.publicSpeech,true);assert.equal(result.chat.at(-1)?.seat,2)
    assert.equal(contexts[0].table,null);assert.equal(contexts[0].trigger.seq,103)
    assert.equal(contexts[0].history.filter((row:any)=>row[1]==='chat').length,103);assert.equal(contexts[0].history[0][2].text,'开席0')
    await x.op(host,{op:'chatTick'});assert.equal(x.calls(),1)
  }finally{await x.close()}
})

test('正在另一真人的秘密无懈窗口也可聊天；暂停期间可回复，聊天轮询及写回均不更改牌局与游戏租约',async()=>{
  const started=defer(),release=defer(),contexts:any[]=[]
  const x=await fixture(async(input,d)=>{assert.equal(d,undefined);contexts.push(input);if(contexts.length===1){started.resolve();await release.promise}return {reply:'我们可以聊公开的局势。'}})
  try{
    await x.op(host,addModel(0));await x.op('visitor',{op:'join',name:'旁观者'})
    const stored=(await x.db.load(x.code,x.clock()))!,r=stored.room
    r.game=gameTable();r.phase='playing';r.agentVision='omniscient'
    r.seats[2]={kind:'human',name:'王同学',owner:'host2'}
    give(r.game,2,'无懈可击');run(r.game,{k:'response',seat:2,name:'无懈可击',success:[],failure:[]})
    await x.db.save(r,stored.rev,x.clock())
    const publicRoom=await x.op('visitor',{op:'state'});assert.equal(publicRoom.pendingSeat,null)
    const before=(await x.db.load(x.code,x.clock()))!.room
    const answer=await x.op('visitor',{op:'chat',text:'@1号 在吗？'});assert.equal(answer.chatReplyPending,true)
    const work=x.op('visitor',{op:'chatTick'});await started.promise
    const timer=(await x.db.load(x.code,x.clock()))!.room.timer
    const reads=await Promise.all([x.op('visitor',{op:'chatTick'}),x.op(host,{op:'chatTick'})])
    assert.ok(reads.every(reply=>reply.chatReplies.some(j=>j.state==='thinking')));assert.equal(x.calls(),1)
    assert.equal(contexts[0].speaker.seat,0);assert.ok(contexts[0].table.players.every((p:any)=>p.hand===undefined));assert.equal(contexts[0].decision,undefined)
    assert.ok(contexts[0].history.every((row:any)=>row[0]===-1))
    release.resolve();await work
    const after=(await x.db.load(x.code,x.clock()))!.room
    assert.equal(after.game!.decision!.id,before.game!.decision!.id);assert.deepEqual(after.lease,before.lease);assert.deepEqual(after.timer,timer)
    x.step(1300);const next=(await x.db.load(x.code,x.clock()))!;next.room.paused='等待另一席恢复';await x.db.save(next.room,next.rev,x.clock())
    await x.op('visitor',{op:'chat',text:'再问一次'});const paused=await x.op('visitor',{op:'chatTick'})
    assert.equal(paused.paused,'等待另一席恢复');assert.equal(paused.chat.at(-1)?.kind,'model');assert.equal(x.calls(),2)
  }finally{release.resolve();await x.close()}
})

test('实际HTTP桌聊：上一局在途发言不能写入重开的房间，新一局仍可提及同一模型',async()=>{
  const started=defer(),release=defer(),inputs:any[]=[]
  const x=await fixture(async input=>{
    inputs.push(input)
    if(inputs.length===1){started.resolve();await release.promise;return {reply:'旧局回音'}}
    return {reply:'新局见。'}
  })
  try{
    await x.op(host,{...addModel(0),keepForRematch:true})
    await x.op(host,{op:'fillModels',index:0})
    await x.op(host,{op:'start'})
    await x.op(host,{op:'chat',text:'@1号 上一局问题',clientId:'same-message'})
    assert.ok(await x.db.seenChat!(x.code,{member:host,id:'same-message'}))
    const pending=x.op(host,{op:'chatTick',matchNumber:1})
    await started.promise
    const saved=(await x.db.load(x.code,x.clock()))!
    saved.room.game!.winner='反贼胜利';saved.room.game!.decision=null
    endIfWon(saved.room);await x.db.save(saved.room,saved.rev,x.clock())
    await x.op(host,{op:'rematch',matchNumber:1});await x.op(host,{op:'start',matchNumber:2})
    release.resolve()
    assert.deepEqual((await pending).chat,[])
    const nextChat={op:'chat',text:'@1号 本局准备好了么',clientId:'same-message',matchNumber:2}
    const posted=await x.op(host,nextChat)
    assert.deepEqual(posted.chat.map(m=>m.text),[nextChat.text])
    assert.ok(await x.db.seenChat!(x.code,{member:host,id:'2/same-message'}))
    const retried=await x.op(host,nextChat)
    assert.deepEqual(retried.chat,posted.chat)
    assert.deepEqual(retried.chatReplies,posted.chatReplies)
    const fresh=await x.op(host,{op:'chatTick',matchNumber:2})
    assert.equal(fresh.chat.at(-1)?.text,'新局见。')
    assert.doesNotMatch(JSON.stringify(inputs[1]),/上一局问题|旧局回音/)
    assert.equal(x.calls(),2)
  }finally{release.resolve();await x.close()}
})

test('同名模型只选一位，明确多个席位各自回答；普通消息轮流，单提真人或观众不抢答',async()=>{
  const x=await fixture(input=>({reply:'席位'+(input.speaker.seat+1)+'收到。'}))
  try{
    await x.op(host,addModel(0,'同名'));await x.op(host,addModel(1,'同名'))
    await x.op('human',{op:'join',name:'阿云'});await x.op('human',{op:'seat',index:2,kind:'human'})
    await x.op('watch',{op:'join',name:'访客'})
    const send=async(text:string)=>{x.step(1500);return x.op('watch',{op:'chat',text})}
    assert.equal((await send('@阿云 请出牌')).chatReplyPending,false);assert.equal((await send('@掌柜 在吗')).chatReplyPending,false)
    let r=await send('@同名 能说句话吗');assert.equal(r.chatReplies.length,1);await x.op('watch',{op:'chatTick'})
    r=await send('@1号@2号 都怎么看');assert.deepEqual(r.chatReplies.map(j=>j.seat),[0,1])
    await Promise.all([x.op('watch',{op:'chatTick'}),x.op(host,{op:'chatTick'})])
    r=await x.op('watch',{op:'state'});assert.equal(r.chatReplyPending,false);assert.equal(r.chat.filter(m=>m.kind==='model').length,3)
    const a=await send('各位好');await x.op('watch',{op:'chatTick'});const b=await send('再聊一轮')
    assert.notEqual(a.chatReplies[0].seat,b.chatReplies[0].seat);await x.op('watch',{op:'chatTick'})
  }finally{await x.close()}
})

test('回复超时不重复扣费，迟回与撤销后回复不能发布；额度耗尽及上游错误只进入聊天状态',async()=>{
  const started=defer(),release=defer()
  const x=await fixture(async()=>{started.resolve();await release.promise;return {reply:'迟到的话。'}})
  try{
    await x.op(host,addModel(0,'慢模型',1));await x.op(host,{op:'chat',text:'@1号 说说看'})
    const call=x.op(host,{op:'chatTick'});await started.promise
    x.step(46000);const timed=await x.op(host,{op:'chatTick'})
    assert.equal(timed.chatReplyPending,false);assert.match(timed.chatReplies[0].reason!,/超时/)
    release.resolve();const returned=await call;assert.equal(returned.chat.filter(m=>m.kind==='model').length,0)
    const restricted=await x.op(host,{op:'chat',text:'@1号 再来'});assert.match(restricted.chatReplies.at(-1)!.reason!,/上限/)
    await x.op(host,{op:'chatTick'});assert.equal(x.calls(),1)
  }finally{release.resolve();await x.close()}
  const start2=defer(),end2=defer();let attempt=0
  const y=await fixture(async()=>{if(++attempt===1){start2.resolve();await end2.promise;return {reply:'旧席位的回复'}}return new Response('private upstream response body',{status:429})})
  try{
    await y.op(host,addModel(0));await y.op(host,{op:'chat',text:'回复一条'})
    const work=y.op(host,{op:'chatTick'});await start2.promise;await y.op(host,{op:'revoke',index:0})
    end2.resolve();assert.equal((await work).chat.filter(m=>m.kind==='model').length,0)
    await y.op(host,addModel(0,'新模型'));y.step(2000);await y.op(host,{op:'chat',text:'@1号 还在吗'})
    const failed=await y.op(host,{op:'chatTick'});assert.equal(failed.chatReplies.at(-1)?.state,'failed')
    assert.ok(!JSON.stringify(failed).includes('private upstream response body'));assert.equal(failed.paused,null)
  }finally{end2.resolve();await y.close()}
})

test('私有游戏回复及旧租约的say全部丢弃，纯模型只在发牌后的公开回合开始获得一个独立主动聊天机会',async()=>{
  const contexts:any[]=[]
  const x=await fixture((input,d)=>{if(d)return {choice:d.options[0].id,say:'旧系统私有决策泄漏'};contexts.push(input);return {reply:'开局了，大家好。'}})
  try{
    let state=await x.pureGame();assert.equal(state.chatReplyPending,false)
    const e=(await x.db.load(x.code,x.clock()))!,d=e.room.game!.decision!
    e.room.lease={id:'saved-old-lease',decision:d.id,until:x.clock()+5000,reply:{type:'choice',choice:d.options[0].id,say:'旧系统私有决策泄漏'} as any}
    await x.db.save(e.room,e.rev,x.clock());state=await x.op(host,{op:'tick'});assert.equal(state.chat.length,0);assert.equal(x.calls(),0)
    for(let i=0;i<20&&!state.chatReplyPending;i++){state=await x.op(host,{op:'tick'});assert.equal(state.chat.length,0)}
    assert.equal(state.game!.round,1);assert.equal(state.chatReplies[0].seq,0)
    const outcome=await x.op(host,{op:'chatTick'});assert.equal(outcome.chat.at(-1)?.text,'开局了，大家好。');assert.equal(contexts[0].trigger,null)
    assert.equal(contexts[0].table.round,1);assert.ok(!JSON.stringify(contexts).includes('旧系统私有决策泄漏'))
    const last=(await x.db.load(x.code,x.clock()))!.room.game!
    assert.ok(!JSON.stringify(modelTable(last,0,false)).includes('旧系统私有决策泄漏'))
  }finally{await x.close()}
})

test('同一席位的出牌和桌聊并发争用最后一次额度，只允许胜出的一次进行模型调用',async()=>{
  const x=await fixture((_input,d)=>d?{choice:d.options[0].id,say:'不公开的私有推理'}:{reply:'很高兴同桌。'})
  try{
    await x.pureGame()
    const stored=(await x.db.load(x.code,x.clock()))!
    const decision=stored.room.game!.decision!
    stored.room.seats[decision.seat].ai!.limit=1
    await x.db.save(stored.room,stored.rev,x.clock())
    await x.op(host,{op:'chat',text:'@'+(decision.seat+1)+'号 您好'})
    await Promise.all([x.op(host,{op:'tick'}),x.op(host,{op:'chatTick'})])
    const latest=(await x.db.load(x.code,x.clock()))!.room
    const publicReplies=(latest.chat??[]).filter(m=>m.publicSpeech)
    assert.equal(x.calls(),1);assert.equal(latest.seats[decision.seat].ai!.calls,1)
    if(latest.game!.decision?.id===decision.id)assert.deepEqual(publicReplies.map(m=>m.text),['很高兴同桌。'])
    else assert.equal(publicReplies.length,0)
    assert.ok(!JSON.stringify(latest.chat).includes('不公开的私有推理'))
    await x.op(host,{op:'chatTick'});assert.equal(x.calls(),1)
  }finally{await x.close()}
})

test('同席位连续两条请求在最短间隔内保留排队，稍后各回答一次',async()=>{
  const answered:number[]=[]
  const x=await fixture(input=>{answered.push(input.trigger.seq);return {reply:'收到。'}})
  try{
    await x.op(host,addModel(0))
    await x.op(host,{op:'chat',text:'@1号 第一问'})
    x.step(1050)
    await x.op(host,{op:'chat',text:'@1号 第二问'})
    const first=await x.op(host,{op:'chatTick'})
    assert.deepEqual(first.chatReplies,[{seq:2,seat:0,state:'queued'}])
    await Promise.all([x.op(host,{op:'chatTick'}),x.op(host,{op:'chatTick'})])
    assert.deepEqual(answered,[1])
    x.step(1200)
    const final=await x.op(host,{op:'chatTick'})
    assert.deepEqual(answered,[1,2]);assert.equal(final.chatReplyPending,false)
    assert.deepEqual(final.chat.filter(m=>m.publicSpeech).map(m=>m.seat),[0,0])
  }finally{await x.close()}
})
