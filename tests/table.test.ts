import {test} from "node:test";
import assert from "node:assert/strict";
import {handleTable,type Store} from "../server/table";
import {endIfWon,makeRoom,project,effectiveCipher,type Room,type Data} from "../server/room";
import {give,play,run as runRules,table as deal} from "../game/card-test-support";
import {ask,opt} from "../game/shared";
import {endpointURL,callModel,seal,seatKeyScope,unseal} from "../server/models";
import {createServer} from "node:http";
import {once} from "node:events";
import type {AddressInfo} from "node:net";

const master=btoa("01234567890123456789012345678901");
class Memory implements Store {
 entries=new Map<string,{room:Room;rev:number}>();
 async load(c:string){return structuredClone(this.entries.get(c)??null);}
 async insert(r:Room){if(this.entries.has(r.code))return false;this.entries.set(r.code,{room:structuredClone(r),rev:0});return true;}
 async save(r:Room,rev:number){if(this.entries.get(r.code)?.rev!==rev)return false;this.entries.set(r.code,{room:structuredClone(r),rev:rev+1});return true;}
}
test('唯一合法动作直接结算：并发轮询只推进一次，不访问模型或扣调用额度', async () => {
 const db=new Memory(),room=makeRoom('FORCEX','host',{size:5},100)
 const g=room.game=deal()
 room.phase='playing'
 room.seats[0]={kind:'model',owner:'host',name:'模型',ai:{provider:'deepseek',model:'fixture',
   endpoint:'https://example.com',cipher:'unused',calls:1,limit:1}}
 ask(g,0,'确认摸一张牌',[opt('ok','摸一张牌',{k:'draw',seat:0,n:1})])
 await db.insert(room)
 const tick=()=>handleTable(db,'host',{code:room.code,op:'tick'},{master,clock:()=>100,
   request:async()=>{throw new Error('不应发送模型请求')}})
 await Promise.all([tick(),tick()])
 const saved=(await db.load(room.code))!.room
 assert.equal(saved.paused,null)
 assert.equal(saved.seats[0].ai!.calls,1)
 assert.equal(saved.game!.players[0].hand.length,1)
 assert.equal(saved.game!.memory!.rows.filter(row=>row[1]==='decision'&&row[2]==='确认摸一张牌').length,1)
})
async function finishFixture(db:Memory,code:string){
 const entry=(await db.load(code))!,g=entry.room.game!;
 g.winner='反贼胜利';g.decision=null;endIfWon(entry.room);
 assert.ok(await db.save(entry.room,entry.rev));
}
test('房主可以原房再开：同一请求重复或并发只重置一次，旧请求不能推进新局',async()=>{
 const {op,db,code}=await setup(5,'human');
 const first=await op('u0',{op:'state'}),firstSeat=first.pendingSeat!;
 const old=(await op('u'+firstSeat,{op:'state'})).decision!;
 assert.equal(first.matchNumber,1);
 await assert.rejects(op('u0',{op:'rematch',matchNumber:1}),/结算后/);
 await op('u0',{op:'chat',text:'上一局的讨论',clientId:'first-game'});
 const saved=(await db.load(code))!;
 saved.room.emoteFeed={seq:1,recent:[],senders:{}};
 saved.room.lease={id:'old',decision:old.id,until:1};saved.room.retry=old.id;
 saved.room.game!.counter=84;
 await db.save(saved.room,saved.rev);await finishFixture(db,code);
 await assert.rejects(op('u1',{op:'rematch',matchNumber:1}),/仅房主/);
 const [a,b]=await Promise.all([op('u0',{op:'rematch',matchNumber:1}),op('u0',{op:'rematch',matchNumber:1})]);
 assert.deepEqual(a,b);assert.equal(a.phase,'lobby');assert.equal(a.matchNumber,2);assert.equal(a.code,code);
 assert.deepEqual(a.seats,first.seats);assert.equal(a.game,null);assert.equal(a.decisionDeadline,null);
 assert.deepEqual(a.chat,[]);assert.deepEqual(a.emotes,[]);assert.equal(a.chatReplyPending,false);
 assert.equal(a.mode,first.mode);assert.equal(a.ruleset,first.ruleset);assert.equal(a.draftMode,first.draftMode);
 const ready=(await db.load(code))!.room;
 assert.equal(ready.lease,null);assert.equal(ready.retry,null);assert.equal(ready.lobbyHistory,undefined);
 await assert.rejects(op('u0',{op:'start',matchNumber:1}),/已更新/);
 await assert.rejects(op('u0',{op:'start'}),/已更新/);
 const second=await op('u0',{op:'start',matchNumber:2}),seat=second.pendingSeat!;
 const next=(await op('u'+seat,{op:'state'})).decision!;
 assert.equal(second.game!.phase,'选将');assert.equal(second.game!.report,undefined);
 assert.ok(Number(next.id)>84);assert.equal(second.game!.players.filter(p=>p.hero).length,0);
 await assert.rejects(op('u'+seat,{op:'act',matchNumber:2,decisionId:old.id,optionId:next.options[0].id}),/过期/);
 const retry=await op('u0',{op:'rematch',matchNumber:1});
 assert.equal(retry.phase,'playing');assert.equal(retry.matchNumber,2);
 await finishFixture(db,code);
 assert.equal((await op('u0',{op:'rematch',matchNumber:1})).phase,'ended');
 assert.equal((await op('u0',{op:'rematch',matchNumber:2})).matchNumber,3);
});
test('模型留钥须由提供者选择，原房续局使用剩余额度；撤销、关房、旧房缺钥均可处理',async()=>{
 const db=new Memory(),opts={master,clock:()=>123000};
 const {code}=await handleTable(db,'host',{op:'create',size:5,name:'甲'},opts);
 const op=(uid:string,action:string,data:Data={})=>handleTable(db,uid,{code,op:action,...data},opts);
 await op('host','seat',{index:0,kind:'human'});
 await op('guest','join',{name:'乙'});
 const configured={kind:'model',provider:'custom',endpoint:'https://models.example.org/v1',model:'example',limit:8,key:'fixture-key'};
 await op('guest','seat',{...configured,index:1});
 await op('host','seat',{...configured,index:2,keepForRematch:true});
 await op('host','fillModels',{index:2});
 await op('host','start');
 const first=(await db.load(code))!;
 first.room.seats[1].ai!.calls=2;first.room.seats[2].ai!.calls=8;
 await db.save(first.room,first.rev);await finishFixture(db,code);
 const ended=(await db.load(code))!.room;
 assert.equal(ended.seats[1].ai!.cipher,'');
 for(const i of [2,3,4]){
   assert.equal(ended.seats[i].ai!.keepForRematch,true);
   assert.equal(await unseal(master,seatKeyScope(code,i,'host'),ended.seats[i].ai!.cipher),'fixture-key');
 }
 const lobby=await op('host','rematch',{matchNumber:1});
 assert.equal(lobby.seats[1].needsKey,true);assert.equal(lobby.seats[2].needsKey,false);
 assert.equal(lobby.seats[1].endpoint,undefined);assert.equal(lobby.seats[2].endpoint,endpointURL(String(configured.endpoint)));
 assert.equal(lobby.seats[1].calls,2);assert.equal(lobby.seats[2].calls,8);
 assert.doesNotMatch(JSON.stringify(lobby),/fixture-key|cipher/);
 await assert.rejects(op('host','start',{matchNumber:2}),/2号模型席/);
 await assert.rejects(op('host','seat',{...configured,index:1,matchNumber:2}),/属于另一名玩家/);
 await op('guest','seat',{...configured,index:1,matchNumber:2});
 await assert.rejects(op('host','start',{matchNumber:2}),/3号模型席/);
 await assert.rejects(op('host','seat',{...configured,index:2,matchNumber:2}),/高于已使用/);
 await op('host','seat',{...configured,index:2,matchNumber:2,limit:9,keepForRematch:true});
 const second=await op('host','start',{matchNumber:2});assert.equal(second.phase,'playing');
 assert.equal(second.seats[2].calls,8);
 await op('host','revoke',{matchNumber:2,index:2});
 assert.equal((await db.load(code))!.room.seats[2].ai!.cipher,'');
 await op('host','close',{matchNumber:2});
 assert.ok((await db.load(code))!.room.seats.every(s=>!s.ai?.cipher));
});
test('重开后上一局在途的模型回复和过期轮询不会调用新席位或代选新武将',async()=>{
 const fake=holdFirstModelCall(),{op,db,code}=await setup(5,'model',fake.transport);
 const before=(await db.load(code))!;
 for(const s of before.room.seats)s.ai!.keepForRematch=true;
 await db.save(before.room,before.rev);
 const pending=op('watch',{op:'tick',matchNumber:1});
 try{
   await Promise.race([fake.started,pending.then(()=>{throw Error('旧请求应已发出')})]);
   await finishFixture(db,code);
   await op('u0',{op:'rematch',matchNumber:1});
   await op('u0',{op:'start',matchNumber:2});
   await assert.rejects(op('watch',{op:'tick',matchNumber:1}),/已更新/);
   await assert.rejects(op('watch',{op:'chatTick'}),/已更新/);
 }finally{fake.release()}
 const after=await pending;
 assert.equal(after.matchNumber,2);assert.equal(after.phase,'playing');
 assert.equal(after.game!.players.filter(p=>p.hero).length,0);assert.equal(fake.calls(),1);
});
test('自由选将同一席的并发确认只生效一次，重新连接和下一席均以已提交结果为准',async()=>{
  const db=new Memory(), opts={master}
  const created=await handleTable(db,'u0',{op:'create',size:5,draftMode:'free'},opts)
  const op=(uid:string,action:string,data:Data={})=>handleTable(db,uid,{code:created.code,op:action,...data},opts)
  for(let i=0;i<5;i++){
    const uid='u'+i
    if(i)await op(uid,'join',{name:'玩家'+i})
    await op(uid,'seat',{index:i,kind:'human'})
  }
  const started=await op('u0','start')
  const lord=started.pendingSeat!,next=(lord+1)%5
  const d=(await op('u'+lord,'state')).decision!
  const competing=await Promise.allSettled(['张辽','于吉'].map(hero=>
    op('u'+lord,'act',{decisionId:d.id,optionId:'hero:'+hero})))
  assert.equal(competing.filter(result=>result.status==='fulfilled').length,1)
  const nextRoom=await op('u'+next,'state'),locked=nextRoom.game!.players[lord].hero
  assert.ok(['张辽','于吉'].includes(locked))
  assert.equal(nextRoom.decision!.options.length,84)
  await assert.rejects(op('u'+next,'act',{decisionId:nextRoom.decision!.id,optionId:'hero:'+locked}),/过期|刷新/)
  assert.deepEqual((await op('u'+next,'state')).decision,nextRoom.decision)
  assert.equal((await op('u'+lord,'state')).decision,null)
  assert.equal(nextRoom.game!.players.filter(p=>p.hero).length,1)
})
type D={id:string;seat:number;prompt:string;options:{id:string;label:string}[]};
test('两个客户端同时批弃只能提交一组，重试与其他席位不会再扣牌',async()=>{
  const db=new Memory(),room=makeRoom('BATCHX','owner',{size:5},100),g=deal()
  room.members={owner:'本人',viewer:'旁观者'};room.phase='playing';room.game=g
  room.seats[0]={kind:'human',name:'本人',owner:'owner'}
  g.players[0].hp=2
  const ids=Array.from({length:4},()=>give(g,0,'杀'))
  runRules(g,{k:'discardPhase',seat:0})
  assert.ok(await db.insert(room))
  const op=(uid:string,cardIds:number[])=>handleTable(db,uid,{code:room.code,op:'act',decisionId:g.decision!.id,optionId:'cards-batch',cardIds},{master,clock:()=>100})
  await assert.rejects(op('viewer',ids.slice(0,2)),/观战/)
  const outcomes=await Promise.allSettled([op('owner',ids.slice(0,2)),op('owner',ids.slice(2))])
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1)
  await assert.rejects(op('owner',ids.slice(0,2)),/过期/)
  const saved=(await db.load(room.code))!.room.game!
  assert.equal(saved.discard.length,2)
  assert.ok(JSON.stringify(saved.discard)===JSON.stringify(ids.slice(0,2))||JSON.stringify(saved.discard)===JSON.stringify(ids.slice(2)))
  assert.equal(saved.players[0].hand.length,2)
})
test('模型填座只复制空席、保留配置与补零编号，重复或并发填座不覆盖席位', async () => {
  const db = new Memory()
  const opts = {master}
  const {code} = await handleTable(db, 'host', {op:'create', size:6, name:'房主'}, opts)
  const op = (uid: string, action: string, args: Data = {}) =>
    handleTable(db, uid, {code, op:action, ...args}, opts)
  await op('guest', 'join', {name:'谋士010'})
  await op('host', 'seat', {index:2, kind:'human'})
  await op('guest', 'seat', {index:0, kind:'human'})
  await op('guest', 'seat', {index:3, kind:'model', provider:'deepseek', model:'deepseek-flash',
    name:'谋士009', key:'fill-test-secret', effort:'low', limit:14})
  const entry = (await db.load(code))!
  entry.room.seats[3].ai!.calls = 3
  await db.save(entry.room, entry.rev)
  await assert.rejects(op('host', 'fillModels', {index:3}), /自己/)
  await assert.rejects(op('guest', 'fillModels', {index:0}), /模型/)
  await assert.rejects(op('guest', 'fillModels', {index:23}), /无效/)
  await Promise.all([op('guest', 'fillModels', {index:3}), op('guest', 'fillModels', {index:3})])
  const result = await op('guest', 'fillModels', {index:3})
  assert.deepEqual(result.seats.map(s=>s.name), ['谋士010','谋士011','房主','谋士009','谋士012','谋士013'])
  assert.doesNotMatch(JSON.stringify(result), /fill-test-secret|cipher/)
  const loaded = (await db.load(code))!.room
  const seats = loaded.seats
  const ciphers = new Set<string>()
  for (const [i, s] of seats.entries()) {
    if (!s.ai) continue
    const {cipher: stored, calls, ...config} = s.ai
    assert.equal(s.owner, 'guest')
    assert.deepEqual(config, {provider:'deepseek', endpoint:'https://api.deepseek.com/chat/completions',
      model:'deepseek-flash', effort:'low', limit:14})
    assert.equal(calls, i === 3 ? 3 : 0)
    // 内存托管默认：快照不携带密文，同进程凭据由保险库解析。
    assert.equal(stored, '')
    const cipher = effectiveCipher(loaded, i)
    assert.equal(await unseal(master,seatKeyScope(code,i,'guest'),cipher), 'fill-test-secret')
    await assert.rejects(unseal(master,seatKeyScope(code,(i+1)%6,'guest'),cipher))
    ciphers.add(cipher)
  }
  assert.equal(ciphers.size, 4)
  await op('host', 'start')
  await assert.rejects(op('guest', 'fillModels', {index:3}), /锁定/)
})
test('同款模型保留无后缀昵称，全角数字连续进位，填座不会消耗模型调用', async () => {
  for (const [alias, expected] of [
    ['军师', ['军师','军师','军师','军师','军师']],
    ['军师９８', ['军师９８','军师９９','军师１００','军师１０１','军师１０２']],
  ] as const) {
    const db = new Memory()
    const opts = {master, request:async () => { throw new Error('填座不应发起模型调用') }}
    const {code} = await handleTable(db,'owner',{op:'create',size:5},opts)
    await handleTable(db,'owner',{op:'seat',code,index:0,kind:'model',provider:'openrouter',model:'provider/model',
      key:'local-dummy',name:alias,effort:'auto',limit:9},opts)
    const filled = await handleTable(db,'owner',{op:'fillModels',code,index:0},opts)
    assert.ok(filled.pureAI)
    assert.deepEqual(filled.seats.map(s=>s.name),expected)
    assert.ok(filled.seats.every(s=>s.calls===0))
  }
})
function chooser(d:D){
 const choices=d.options.filter(o=>!/(取消|放弃|跳过|结束出牌|不发动)/.test(o.label));
 return (choices.find(o=>o.label==="杀"||o.label.startsWith("使用杀")||o.label.startsWith("杀（"))??choices[0]??d.options[0]).id;
}
const good:typeof fetch=async (_url,init)=>{
 const b=JSON.parse(String(init?.body));
 const {decision,table}=JSON.parse(b.messages[1].content);
 assert.equal(table.players.filter((p:{hand?:unknown})=>p.hand!==undefined).length,1);
 assert.equal(table.players[decision.seat].hand!==undefined,true);
 assert.equal(Object.hasOwn(table,"pile"),false);
 for(const field of ['events','resolution','resolutionStack'])assert.equal(Object.hasOwn(table,field),false);
 assert.ok(decision.options.every((o:Record<string,unknown>)=>!Object.hasOwn(o,'targetSeat')));
 return Response.json({choices:[{message:{content:JSON.stringify({choice:chooser(decision)})}}]});
};
test("目标候选仅发送至当前真人席，纯模型旁观视角只看到已提交的指向",()=>{
 const room=makeRoom("TARGET","self",{size:5},1000);
 room.game=deal();room.phase="playing";
 room.seats=room.seats.map((_,i)=>({kind:"human",name:String(i),owner:i===0?"self":"u"+i}));
 play(room.game,give(room.game,0,"杀"));
 assert.ok(project(room,"self",null).decision?.options.some(o=>o.targetSeat===1));
 assert.equal(project(room,"u1",null).decision,null);
 room.seats.forEach(seat=>{seat.kind="model";});
 for(const viewAs of ["all",0,1,null])assert.equal(project(room,"watch",viewAs).decision,null);
});
test('真人决策计时不因刷新或重连重置；多观察者同时到期只结算一次',async()=>{
 const {op,advanceClock}=await setup(5,'human');
 const first=await op('watch',{op:'state'});const index=first.pendingSeat!;
 const before=await op('u'+index,{op:'state'});const id=before.decision!.id;
 assert.equal(first.decisionDeadline!-first.serverNow,45000);
 advanceClock(44000);
 const second=await op('u'+index,{op:'state'});
 assert.equal(second.decisionDeadline,first.decisionDeadline);
 assert.equal(second.decision!.id,id);
 advanceClock(1000);
 const reached=await Promise.all(Array.from({length:6},()=>op('watch',{op:'state'})));
 assert.ok(reached.every(r=>r.pendingSeat===reached[0].pendingSeat));
 assert.notEqual(reached[0].pendingSeat,index);assert.equal(reached[0].decisionDeadline!-reached[0].serverNow,45000);
 await assert.rejects(op('u'+index,{op:'act',decisionId:id,optionId:before.decision!.options[0].id}),/过期|轮到/);
});
test('旧房间首次读取补设计时，逾期动作先由服务器结算再拒绝',async()=>{
 const {op,db,code,advanceClock}=await setup(5,'human');
 const entry=(await db.load(code))!;delete entry.room.timer;await db.save(entry.room,entry.rev);
 const a=await op('watch',{op:'state'});const i=a.pendingSeat!;
 const {decision}=await op('u'+i,{op:'state'});advanceClock(45001);
 await assert.rejects(op('u'+i,{op:'act',decisionId:decision!.id,optionId:decision!.options[0].id}),/超时/);
 const b=await op('watch',{op:'state'});assert.notEqual(b.pendingSeat,i);
 assert.match(b.notice,/思考时间已到/);
});
async function setup(n:number,mode:"human"|"mixed"|"model",fetcher:typeof fetch=good){
 const db=new Memory();let now=100000;
 const opts={master,clock:()=>now,request:fetcher};
 const create=await handleTable(db,"u0",{op:"create",name:"测试0",size:n},opts);
 const op=(uid:string,b:Data)=>handleTable(db,uid,{code:create.code,...b},opts);
 for(let i=0;i<n;i++){
   const uid="u"+i;
   if(i)await op(uid,{op:"join",name:"测试"+i});
   if(mode==="human"||mode==="mixed"&&i%2===0)await op(uid,{op:"seat",index:i,kind:"human"});
   else {const s=await op(uid,{op:"seat",index:i,kind:"model",limit:10000,provider:i%2?"openai":"deepseek",key:"FAKE-TEST-"+uid});assert.doesNotMatch(JSON.stringify(s),/FAKE-TEST/);}
 }
 await op("watch",{op:"join",name:"观战"});
 await op("u0",{op:"start"});return {op,db,code:create.code,advanceClock:(ms:number)=>{now+=ms;}};
}
test('模型弃牌可以单次调用选多张，重复编号可纠正且不会部分支付',async()=>{
 const {run}=await import('../game/card-test-support');
 let calls=0;
 const ids:number[]=[];
 const request:typeof fetch=async (_url,init)=>{
   const body=JSON.parse(String(init?.body));
   const {decision,table}=JSON.parse(body.messages[1].content);
   assert.equal(table.players.filter((p:{hand?:unknown})=>p.hand).length,1);
   assert.deepEqual([decision.multiCards.min,decision.multiCards.max],[2,2]);
   assert.ok(ids.every(id=>decision.multiCards.cards.some((c:{id:number})=>c.id===id)));
   calls++;
   const reply={choice:'cards-batch',cardIds:calls===1?[ids[0],ids[0]]:ids};
   return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]});
 };
 const {op,db,code}=await setup(5,'mixed',request);
 const entry=(await db.load(code))!,g=deal(),seat=1;
 g.players[seat].hp=1;
 ids.push(give(g,seat,'杀'),give(g,seat,'闪'));
 const kept=give(g,seat,'桃');
 run(g,{k:'discardPhase',seat});
 entry.room.game=g;await db.save(entry.room,entry.rev);
 assert.equal((await op('watch',{op:'state'})).decision,null);
 const first=await op('watch',{op:'tick'});
 assert.match(first.notice,/无效/);assert.equal(first.decision,null);
 assert.deepEqual((await db.load(code))!.room.game!.players[seat].hand,[...ids,kept]);
 await op('watch',{op:'tick'});
 const saved=(await db.load(code))!.room;
 assert.equal(calls,2);assert.equal(saved.seats[seat].ai!.calls,2);
 assert.deepEqual(saved.game!.players[seat].hand,[kept]);
 assert.ok(ids.every(id=>saved.game!.discard.includes(id)));
});
for(const [n,mode] of [[5,"human"],[6,"mixed"],[7,"model"],[8,"mixed"]] as const){
 test(n+"人 "+mode+" 能从选将打到结束，视角隔离",async()=>{
   const {op}=await setup(n,mode);let r=await op("watch",{op:"state",viewAs:"all"});let count=0;
   if(mode==="model"){assert.equal(r.game!.players.filter(p=>p.hand).length,n);}
   else{assert.equal(r.game!.players.filter(p=>p.hand).length,0);assert.equal(r.decision,null);}
   while(r.phase==="playing"&&count++<16000){
     assert.equal(r.paused,null);
     // Only a participating human session can accept its own private response.
     const humans=r.seats.filter(s=>s.kind==="human"&&(r.pendingSeat===null||s.index===r.pendingSeat));
     const privateViews=await Promise.all(humans.map(s=>op("u"+s.index,{op:"state"})));
     const decisions=privateViews.flatMap(v=>v.decision?[v.decision]:[]);
     assert.ok(decisions.length<=1);
     if(decisions.length){
       const d=decisions[0];r=await op("u"+d.seat,{op:"act",decisionId:d.id,optionId:chooser(d)});
     }else{
       assert.equal(r.modelPending,true);r=await op("watch",{op:"tick"});
     }
   }
   assert.equal(r.phase,"ended");assert.ok(r.game?.winner);assert.equal(r.modelPending,false);
   const finalView=await op("watch",{op:"state"});
   for(const s of finalView.seats.filter(s=>s.kind==="model"))assert.ok(typeof s.calls==="number"&&s.calls>0);
   const lobby=await op("u0",{op:"rematch",matchNumber:r.matchNumber});
   assert.equal(lobby.phase,"lobby");assert.equal(lobby.matchNumber,2);
   assert.deepEqual(lobby.seats.map(s=>[s.kind,s.name]),finalView.seats.map(s=>[s.kind,s.name]));
   if(mode==="human"){
     const again=await op("u0",{op:"start",matchNumber:2});
     assert.equal(again.game!.phase,"选将");assert.ok(again.pendingSeat!==null);
   }
 });
}
test("同一模型决策只调用一次，关页暂停、回来续局、撤销密钥",async()=>{
 let release!:()=>void,calls=0;
 const gate=new Promise<void>(done=>release=done);
 const service:typeof fetch=async(...args)=>{calls++;await gate;return good(...args);};
 const {op,db,code,advanceClock}=await setup(5,"model",service);
 const wait=op("u0",{op:"tick"});while(calls===0)await new Promise(r=>setTimeout(r,1));
 await Promise.all(Array.from({length:5},()=>op("watch",{op:"tick"})));assert.equal(calls,1);
 release();await wait;advanceClock(26000);const paused=await op("watch",{op:"state"});
 assert.ok(paused.paused);await op("watch",{op:"tick"});assert.equal(calls,1);
 await op("watch",{op:"resume"});const s=await op("watch",{op:"tick"});assert.equal(calls,2);
 const i=s.pendingSeat!;await assert.rejects(op("watch",{op:"revoke",index:i}));
 const revoked=await op("u"+i,{op:"revoke",index:i});assert.ok(revoked.paused);
 await op("u"+i,{op:"seat",index:i,kind:"model",provider:"openai",model:"test",key:"replaced",limit:9999});
 assert.doesNotMatch(JSON.stringify((await db.load(code))?.room),/FAKE-TEST|replaced/);
 await op("u0",{op:"close"});assert.ok((await db.load(code))!.room.seats.every(s=>!s.ai?.cipher));
});
test("非法回复只纠正一次，鉴权失败暂停，预算用尽停止请求",async()=>{
 let calls=0;let status=200;
 const fake:typeof fetch=async()=>{calls++;return Response.json({choices:[{message:{content:"invalid choice"}}]},{status});};
 const {op,db,code}=await setup(5,"model",fake);
 const start=await op("watch",{op:"state",viewAs:"all"});const id=start.decision!.id;
 const first=await op("watch",{op:"tick",viewAs:"all"});assert.equal(first.decision!.id,id);
 const next=await op("watch",{op:"tick",viewAs:"all"});assert.notEqual(next.decision!.id,id);
 status=401;const bad=await op("watch",{op:"tick"});assert.match(bad.paused!,/密钥/);
 const index=bad.pendingSeat!;await op("u"+index,{op:"resume"});
 const entry=(await db.load(code))!;const ai=entry.room.seats[index].ai!;ai.limit=ai.calls;await db.save(entry.room,entry.rev);
 const limited=await op("watch",{op:"tick"});assert.match(limited.paused!,/上限/);assert.equal(calls,3);
});
test("自定义模型地址及接口路径",()=>{
 assert.equal(endpointURL("https://example.org/v1/"),"https://example.org/v1/chat/completions");
 assert.equal(endpointURL("https://example.org/v1/chat/completions"),"https://example.org/v1/chat/completions");
 for(const x of ["http://example.org","https://127.0.0.1","https://localhost","https://a.local","https://usr:pass@example.org"])assert.throws(()=>endpointURL(x));
});

test("自建端点按配置调用，域名解析到私网时停止发送凭据",async()=>{
 const scope="TEST/0/tester";
 const s={provider:"custom",model:"my-model",endpoint:endpointURL("https://ai.example.org/v1"),cipher:await seal(master,scope,"fixture-only"),calls:0,limit:20};
 let publicHost=true,posts=0;
 const transport:typeof fetch=async(input,init)=>{
   const u=new URL(String(input));
   if(u.hostname==="cloudflare-dns.com")return Response.json({Answer:u.searchParams.get("type")==="A"?[{type:1,data:publicHost?"93.184.216.34":"192.168.1.10"}]:[]});
   posts++;assert.equal(u.href,"https://ai.example.org/v1/chat/completions");assert.equal(init?.redirect,"manual");
   assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer fixture-only");
   return Response.json({choices:[{message:{content:'{"choice":"pass"}'}}]});
 };
 const d={id:"x",seat:0,prompt:"选择",options:[{id:"pass",label:"放弃"}]};
 assert.deepEqual(await callModel(s,master,scope,{},d,false,transport),{type:"choice",choice:"pass"});
 publicHost=false;assert.equal((await callModel(s,master,scope,{},d,false,transport)).type,"pause");assert.equal(posts,1);
});

test("仅官方 DeepSeek 预设发送快速 JSON 决策参数",async()=>{
 const scope="TEST/1/models",cipher=await seal(master,scope,"fixture-only");
 const decision={id:"1",seat:1,prompt:"请选择",options:[{id:"end",label:"结束出牌"}]};
 for(const provider of ["deepseek","openai","openrouter","custom"]){
   let payload:Record<string,unknown>|undefined;
   const transport:typeof fetch=async(url,init)=>{
     if(new URL(String(url)).hostname==="cloudflare-dns.com")return Response.json({Answer:[{type:1,data:"93.184.216.34"}]});
     payload=JSON.parse(String(init?.body));
     return Response.json({choices:[{message:{content:'{"choice":"end"}'}}]});
   };
   const seat={provider,endpoint:"https://ai.example.org/chat/completions",model:"fixture",cipher,calls:0,limit:10};
   assert.deepEqual(await callModel(seat,master,scope,{},decision,false,transport),{type:"choice",choice:"end"});
   assert.ok(payload);
   const {model,stream,messages,...extra}=payload;
   assert.equal(model,"fixture");assert.equal(stream,false);assert.ok(Array.isArray(messages));
   assert.deepEqual(extra,provider==="deepseek"?{thinking:{type:"disabled"},response_format:{type:"json_object"},max_tokens:128}:{});
 }
});

test("两个独立 HTTP 模型端点各自接收私有视图和自己的凭据",async()=>{
 const seen=[0,0];
 const servers=[0,1].map(index=>createServer(async(req,res)=>{
   let body="";for await(const part of req)body+=part;
   try{
     const {table,decision}=JSON.parse(JSON.parse(body).messages[1].content);
     assert.equal(req.headers.authorization,"Bearer FAKE-TEST-u"+decision.seat);
     assert.equal(decision.seat%2,index);
     assert.equal(table.players.filter((p:{hand?:unknown})=>p.hand!==undefined).length,1);
     assert.ok(Array.isArray(table.players[decision.seat].hand));
     assert.equal(req.url,"/chat/completions");seen[index]++;
     res.writeHead(200,{"Content-Type":"application/json"});
     res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({choice:chooser(decision)})}}]}));
   }catch{res.writeHead(400);res.end();}
 }));
 try{
   await Promise.all(servers.map(async s=>{s.listen(0,"127.0.0.1");await once(s,"listening");}));
   const transport:typeof fetch=async(url,init)=>{
      const idx=new URL(String(url)).hostname==="api.openai.com"?1:0;
      const port=(servers[idx].address() as AddressInfo).port;
      return fetch("http://127.0.0.1:"+port+"/chat/completions",init);
   };
   const {op}=await setup(5,"model",transport);
   for(let n=0;n<5;n++){const r=await op("watch",{op:"tick"});assert.equal(r.paused,null);}
   assert.deepEqual(seen,[3,2]);
 }finally{
   await Promise.all(servers.map(s=>new Promise<void>(resolve=>{s.closeAllConnections();s.close(()=>resolve());})));
 }
});

async function thinkingRoom(effort:string, transport:typeof fetch){
 const db=new Memory();
 let clock=3600000;
 const opts={master,clock:()=>clock,request:transport};
 const created=await handleTable(db,'host',{op:'create',name:'计时房主',size:5},opts);
 const op=(uid:string,data:Data)=>handleTable(db,uid,{code:created.code,viewAs:'all',...data},opts);
 for(let index=0;index<5;index++){
   await op('host',{op:'seat',index,kind:'model',provider:'deepseek',effort,key:'clock-fixture',limit:12});
 }
 await op('north',{op:'join',name:'北席观众'});
 await op('south',{op:'join',name:'南席观众'});
 const start=await op('host',{op:'start'});
 return {start,op,elapse:(ms:number)=>{clock+=ms;}};
}

// A second provider call returns immediately, so duplicate billing fails an assertion instead of hanging behind the first call.
function holdFirstModelCall(){
 let entered!:()=>void,release!:()=>void,count=0;
 const started=new Promise<void>(resolve=>{entered=resolve;});
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const transport:typeof fetch=async(...args)=>{
   if(++count===1){entered();await gate;}
   return good(...args);
 };
 return {transport,started,release,calls:()=>count};
}

test('房间时钟 · 长思考超过旧 50 秒后两个客户端同时轮询不会再次请求或提前代选',async()=>{
 const fake=holdFirstModelCall();
 const {start,op,elapse}=await thinkingRoom('high',fake.transport);
 const id=start.decision!.id,seat=start.pendingSeat!;
 const flight=op('north',{op:'tick'});
 try{
   await Promise.race([fake.started,flight.then(()=>{throw Error('未开始模型调用');})]);
   // Visible viewers send a heartbeat so the spectator idle-pause is independent of inference latency.
   for(let i=1;i<=5;i++){
     elapse(11000);
     const live=await op(i%2?'north':'south',{op:'state'});
     assert.equal(live.paused,null);assert.equal(live.decisionDeadline,start.decisionDeadline);
   }
   const snapshots=await Promise.all(['north','south','host','south'].map(uid=>op(uid,{op:'tick'})));
   for(const r of snapshots){
     assert.equal(r.decision!.id,id);assert.equal(r.pendingSeat,seat);
     assert.equal(r.decisionDeadline!-r.serverNow,35000);
     assert.equal(r.seats[seat].calls,1);assert.doesNotMatch(r.notice,/默认动作/);
   }
   assert.equal(fake.calls(),1);
 }finally{fake.release();}
 const completed=await flight;
 assert.notEqual(completed.decision!.id,id);assert.equal(completed.notice,'');
 assert.equal(completed.seats[seat].calls,1);assert.equal(fake.calls(),1);
});

test('房间时钟 · 各思考档位对客户端显示的预算与实际模型请求超时完全相同',async t=>{
 const timeout=t.mock.method(AbortSignal,'timeout');
 for(const [effort,expected] of [['none',27000],['low',45000],['auto',90000],['high',90000],['max',150000]] as const){
   let signal:AbortSignal|null|undefined;
   const transport:typeof fetch=async(...args)=>{signal=args[1]?.signal;return good(...args);};
   const {start,op}=await thinkingRoom(effort,transport);
   const before=timeout.mock.callCount();
   const second=await op('south',{op:'state'});
   assert.equal(second.decisionDeadline,start.decisionDeadline);
   const shown=second.decisionDeadline!-second.serverNow;
   assert.equal(shown,expected,effort);
   await op('north',{op:'tick'});
   const corresponding=timeout.mock.calls.slice(before).find(call=>call.result===signal);
   assert.ok(corresponding,'模型请求应有超时信号：'+effort);
   assert.equal(corresponding.arguments[0],shown,effort);
 }
});

test('房间时钟 · 纯 AI 无观众时隐藏计时，恢复同一决策后两端从完整预算重新计时',async()=>{
 let calls=0;
 const {start,op,elapse}=await thinkingRoom('high',async(...args)=>{calls++;return good(...args);});
 const id=start.decision!.id;
 elapse(23000);
 const paused=await op('south',{op:'state',visible:false});
 assert.ok(paused.paused);assert.equal(paused.decisionDeadline,null);assert.equal(paused.decision!.id,id);
 elapse(150000);
 const sleeping=await op('north',{op:'tick',visible:false});
 assert.equal(sleeping.decision!.id,id);assert.equal(sleeping.decisionDeadline,null);assert.equal(calls,0);
 const resumed=await op('north',{op:'resume'});
 assert.equal(resumed.paused,null);assert.equal(resumed.decision!.id,id);
 assert.equal(resumed.decisionDeadline!-resumed.serverNow,90000);
 elapse(7000);
 const observer=await op('south',{op:'state'});
 assert.equal(observer.decisionDeadline,resumed.decisionDeadline);
 assert.equal(observer.decisionDeadline!-observer.serverNow,83000);
 const advanced=await op('north',{op:'tick'});assert.notEqual(advanced.decision!.id,id);assert.equal(calls,1);
});

test('房间时钟 · 请求期间进入纯 AI 暂停，迟到回复不能在暂停中推进决策',async()=>{
 const fake=holdFirstModelCall();
 const {start,op,elapse}=await thinkingRoom('high',fake.transport);
 const id=start.decision!.id,flight=op('north',{op:'tick'});
 try {
   await Promise.race([fake.started,flight.then(()=>{throw Error('未开始模型调用');})]);
   elapse(23000);
   const paused=await op('south',{op:'state',visible:false});assert.ok(paused.paused);
   assert.equal(paused.decisionDeadline,null);assert.equal(paused.decision!.id,id);
   elapse(20000);
 }finally{fake.release();}
 await flight;
 const stillPaused=await op('south',{op:'state',visible:false});
 assert.ok(stillPaused.paused);assert.equal(stillPaused.decisionDeadline,null);assert.equal(stillPaused.decision!.id,id);
 assert.equal(fake.calls(),1);
 const resumed=await op('north',{op:'resume'});assert.equal(resumed.decision!.id,id);
 const accepted=await op('north',{op:'tick'});assert.notEqual(accepted.decision!.id,id);
 assert.equal(accepted.notice,'');assert.equal(accepted.seats[start.pendingSeat!].calls,1);assert.equal(fake.calls(),1);
});

test('房间时钟 · 模型仍在处理时恢复，倒计时延用原请求截止时刻且不会重复计费',async()=>{
 const fake=holdFirstModelCall();
 const {start,op,elapse}=await thinkingRoom('high',fake.transport);
 const id=start.decision!.id,flight=op('north',{op:'tick'});
 try {
   await Promise.race([fake.started,flight.then(()=>{throw Error('未开始模型调用');})]);
   const inflight=await op('north',{op:'state'});const deadline=inflight.decisionDeadline!;
   elapse(23000);const paused=await op('south',{op:'state',visible:false});
   assert.ok(paused.paused);assert.equal(paused.decisionDeadline,null);
   elapse(12000);const resumed=await op('south',{op:'resume'});
   assert.equal(resumed.decision!.id,id);assert.equal(resumed.decisionDeadline,deadline);
   assert.equal(deadline-resumed.serverNow,55000);
   const polls=await Promise.all(['south','north'].map(uid=>op(uid,{op:'tick'})));
   assert.ok(polls.every(r=>r.decision!.id===id&&r.decisionDeadline===deadline));
   assert.equal(fake.calls(),1);
 }finally{fake.release();}
 const completed=await flight;assert.notEqual(completed.decision!.id,id);assert.equal(fake.calls(),1);
});

test('房间目标隐私 · 真人无懈与濒死救桃只把等候席及选项给本人，包括旧存档',async()=>{
 const {table,give,play,run}=await import('../game/card-test-support');
 for(const [kind,legacy] of [['无懈可击',false],['桃',true]] as const){
   const {op,db,code}=await setup(5,'mixed');
   const entry=(await db.load(code))!,g=table(),owner=2,secret=give(g,owner,kind);
   if(kind==='桃'){g.players[3].hp=1;run(g,{k:'damage',from:0,to:3,n:1});}
   else play(g,give(g,0,'南蛮入侵'));
   assert.equal(g.decision?.seat,owner);
   if(legacy)delete g.decision!.privateResponse;
   entry.room.game=g;await db.save(entry.room,entry.rev);
   const mine=await op('u2',{op:'state'});
   assert.equal(mine.pendingSeat,owner);assert.ok(mine.decision!.options.some(o=>o.id==='card:'+secret));
   for(const uid of ['watch','u0','u4']){
     const outsider=await op(uid,{op:'state',viewAs:'all'});
     assert.equal(outsider.pendingSeat,null);assert.equal(outsider.modelPending,true);
     assert.equal(outsider.decisionDeadline,null);
     assert.equal(outsider.decision,null);assert.equal(outsider.game!.players[owner].hand,undefined);
     assert.equal(outsider.game!.resolution?.responder??null,null);
     assert.equal(outsider.game!.resolution?.counter??null,null);
     assert.ok(!outsider.game!.events.some(e=>e.label===kind));
   }
   await op('u2',{op:'act',decisionId:mine.decision!.id,optionId:'card:'+secret});
   const revealed=await op('watch',{op:'state'});
   assert.ok(revealed.game!.events.some(e=>e.type==='card'&&e.from===owner&&e.label===kind));
 }
});

test('房间目标隐私 · 盲看纯模型无懈仍可推进，只有对应席位视角和全视角可见应答人',async()=>{
 const {table,give,play}=await import('../game/card-test-support');
 const {op,db,code}=await setup(5,'model');
 const entry=(await db.load(code))!,g=table();
 const owner=3,secret=give(g,owner,'无懈可击');play(g,give(g,0,'南蛮入侵'));
 entry.room.game=g;await db.save(entry.room,entry.rev);
 for(const pov of [undefined,1,owner,'all']){
   const state=await op('watch',{op:'state',viewAs:pov});
   assert.equal(state.modelPending,true);
   const authorized=pov===owner||pov==='all';
   assert.equal(state.pendingSeat,authorized?owner:null);
   assert.equal(!!state.decision?.options.some(o=>o.id==='card:'+secret),authorized);
   assert.equal(!!state.game!.players[owner].hand,authorized);
   assert.equal(state.decisionDeadline!==null,authorized);assert.equal(Object.hasOwn(state.seats[owner],'calls'),authorized);
 }
 const advanced=await op('watch',{op:'tick'});
 assert.ok(!Object.hasOwn(advanced.seats[owner],'calls'));
 const usage=await op('u'+owner,{op:'state'});assert.equal(usage.seats[owner].calls,1);
 assert.ok(advanced.game!.events.some(e=>e.stage==='counter'&&e.from===owner));
});

test('房间目标隐私 · 选择目标的候选座位仅提供给实际操作的人，纯模型观战也不显示候选',async()=>{
 const {table,give,play}=await import('../game/card-test-support');
 for(const mode of ['mixed','model'] as const){
   const {op,db,code}=await setup(5,mode);
   const entry=(await db.load(code))!,g=table();play(g,give(g,0,'杀'));
   entry.room.game=g;await db.save(entry.room,entry.rev);
   for(const [user,pov] of [['u0',undefined],['watch',0],['watch','all'],['u2',undefined]] as const){
     const state=await op(user,{op:'state',viewAs:pov});
     if(mode==='mixed'&&user==='u0')assert.ok(state.decision!.options.some(o=>o.targetSeat===1));
     else assert.equal(state.decision,null);
     assert.equal(state.modelPending,mode==='model');
     assert.equal(state.game!.resolution,null);
     assert.ok(!state.game!.events.some(e=>e.stage==='start'));
   }
 }
});

test('混合房保密响应 · 真人与模型持有无懈时，旁观与其他真人看到同样的轮询许可、时间和用量',async()=>{
 const {table,give,play}=await import('../game/card-test-support');
 const publicStates:unknown[]=[];
 for(const holder of [2,1]){
   const fake=holdFirstModelCall();
   const {op,db,code}=await setup(5,'mixed',fake.transport);
   const entry=(await db.load(code))!,g=table();
   give(g,holder,'无懈可击');give(g,holder===2?1:2,'闪');play(g,give(g,0,'南蛮入侵'));
   entry.room.game=g;await db.save(entry.room,entry.rev);
   const observed=await op('watch',{op:'state',viewAs:'all'});
   const summary=(r:typeof observed)=>[r.pendingSeat,r.decision,r.decisionDeadline,r.modelPending,r.seats.map(s=>s.calls)];
   const expected=[null,null,null,true,Array(5).fill(undefined)];
   assert.deepEqual(summary(observed),expected);
   assert.deepEqual(summary(await op('u4',{op:'state',viewAs:'all'})),expected);
   publicStates.push(observed.game);

   const own=await op('u1',{op:'state'});
   assert.equal(own.seats[1].calls,0);assert.equal(Object.hasOwn(own.seats[3],'calls'),false);
   if(holder===2){
     const legal=await op('u2',{op:'state'});
     assert.equal(legal.modelPending,false);assert.equal(legal.pendingSeat,holder);assert.ok(legal.decisionDeadline);
     const unchanged=await op('watch',{op:'tick'});assert.deepEqual(summary(unchanged),expected);
     assert.equal((await op('u2',{op:'state'})).decision!.id,legal.decision!.id);assert.equal(fake.calls(),0);
   }else{
     const flight=op('watch',{op:'tick'});
     try{
       await Promise.race([fake.started,flight.then(()=>{throw Error('模型请求未发出');})]);
       assert.deepEqual(summary(await op('watch',{op:'state'})),expected);
       assert.deepEqual(summary(await op('u0',{op:'state'})),expected);
       const paid=await op('u1',{op:'state'});
       assert.equal(paid.seats[1].calls,1);assert.equal(paid.pendingSeat,null);assert.equal(paid.decisionDeadline,null);
       assert.equal(Object.hasOwn(paid.seats[3],'calls'),false);
     }finally{fake.release();}
     await flight;assert.equal(fake.calls(),1);
     const after=await op('watch',{op:'state'});assert.equal(Object.hasOwn(after.seats[1],'calls'),false);
   }
 }
 assert.deepEqual(publicStates[0],publicStates[1]);
});

test('空房与纯真人房 · 包括暗问无懈在内的决策均无模型轮询许可',async()=>{
 let calls=0;const request:typeof fetch=async(...args)=>{calls++;return good(...args);};
 const lobby=await handleTable(new Memory(),'host',{op:'create',name:'房主',size:5},{master,request});
 assert.equal(lobby.modelPending,false);assert.equal(lobby.decisionDeadline,null);
 const {op,db,code}=await setup(5,'human',request);
 assert.equal((await op('watch',{op:'state'})).modelPending,false);
 const {table,give,play}=await import('../game/card-test-support');
 const entry=(await db.load(code))!,g=table();
 give(g,3,'无懈可击');play(g,give(g,0,'南蛮入侵'));entry.room.game=g;await db.save(entry.room,entry.rev);
 const unknown=await op('watch',{op:'state'});
 assert.equal(unknown.pendingSeat,null);assert.equal(unknown.modelPending,false);assert.equal(unknown.decisionDeadline,null);
 const player=await op('u3',{op:'state'});assert.equal(player.pendingSeat,3);assert.equal(player.modelPending,false);
 await op('watch',{op:'tick'});assert.equal(calls,0);
});
