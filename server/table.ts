import type {MemoryRow} from '../game/match-memory';
import {modelTable} from './model-context';
import {modelDefaultOption} from './kingdom-model-actions';
import {modelDecision} from './model-decision';
import {pendingJudgment} from '../game/reveals';
import {replayCursor,replayWrite} from './replay';
import {historyWrite,readHistory} from './history-store';
import {publishPublicSpeech} from './chat';
import {claimChat,finishChat} from './chat-queue';
import {sendTableEmote} from './emotes';
import {publicChatInput,callPublicChat} from './public-chat';
import {getDecision} from "../game/engine";
import {cardBatch} from '../game/multi-cards';
import {callModel,fail,type ModelResult} from "./models";
import {type Room,type Data,makeRoom,project,change,pure,str,advance,advanceBatch,defaultOption,modelScope,syncTimer} from "./room";
import {modelWaitMs} from "../lib/model-config";

export interface ChatRequest {member:string;id:string}
export interface Store {
  seenChat?(code:string,request:ChatRequest):Promise<boolean>;
  load(code:string,now:number):Promise<{room:Room;rev:number}|null>;
  save(room:Room,oldRev:number,now:number,request?:ChatRequest):Promise<boolean>;
  insert(room:Room,now:number):Promise<boolean>;
  history?(code:string,until:number,base?:number):Promise<MemoryRow[]>;
}
export function d1Store(db:D1Database):Store {
 const cursors=new WeakMap<Room,ReturnType<typeof replayCursor>>();
 const expires=(now:number)=>now+24*60*60*1000;
 return {
 async seenChat(code,request){
   const row=await db.prepare("SELECT 1 AS found FROM chat_requests WHERE room=? AND member=? AND request=?").bind(code,request.member,request.id).first();
   return !!row;
 },
 history:(code,until,base)=>readHistory(db,code,until,base),
 async load(code,now){
   const row=await db.prepare("SELECT rev,payload FROM rooms WHERE code=? AND expires>?").bind(code,now).first<{rev:number;payload:string}>();
   if(!row)return null;
   const room=JSON.parse(row.payload) as Room;
   cursors.set(room,replayCursor(room));
   return {rev:row.rev,room};
 },
 async insert(room,now){
   await db.prepare("DELETE FROM rooms WHERE expires<=?").bind(now).run();
   const r=await db.prepare("INSERT OR IGNORE INTO rooms(code,rev,payload,expires) VALUES(?,0,?,?)").bind(room.code,JSON.stringify(room),expires(now)).run();
   return r.meta.changes===1;
 },
 async save(room,rev,now,request){
   const write=historyWrite(room,rev,db,now);
   const frame=replayWrite(db,room,rev,now,cursors.get(room));
   if(frame)write.chunks.push(frame);
   if(request)write.chunks.push(db.prepare("INSERT OR IGNORE INTO chat_requests(room,member,request) SELECT code,?,? FROM rooms WHERE code=? AND rev=? AND expires>?").bind(request.member,request.id,room.code,rev,now));
   const update=db.prepare("UPDATE rooms SET rev=rev+1,payload=?,expires=? WHERE code=? AND rev=? AND expires>?").bind(write.payload,expires(now),room.code,rev,now);
   const result=write.chunks.length?(await db.batch([...write.chunks,update])).at(-1)!:await update.run();
   if(result.meta.changes===1){write.committed();return true}return false;
 }};
}
const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function code(){return Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>alphabet[n%32]).join("");}
type Options={master:string;clock?:()=>number;request?:typeof fetch};
const QUIET=22000;
function applyModelResult(r:Room,d:NonNullable<ReturnType<typeof getDecision>>,result:ModelResult){
 const name=r.seats[d.seat].name;
 r.lease=null;
 if(result.type==="pause"){r.paused=name+"："+result.reason;r.blocked=d.seat;return;}
 if(result.type==="cards"){
   if(advanceBatch(r,d.seat,d.id,result.ids)){r.notice='';return;}
   result={type:'invalid'};
 }
 if(result.type==="invalid"&&r.retry!==d.id){
   r.retry=d.id;r.notice=name+" 的回复无效，将请求修正一次。";r.timer=null;return;
 }
 r.notice=result.type==="choice"?"":name+" 的回复超时或无效，采用默认动作。";
 advance(r,d.seat,d.id,result.type==="choice"?result.choice:modelDefaultOption(r.game!,d));
}
function wakeCheck(r:Room,now:number) {
 if(r.phase==="playing"&&pure(r)&&!r.paused&&now-r.watch>QUIET){
   r.paused="观众已离开，牌局已暂停。";return true;
 }
 return false;
}
export async function handleTable(db:Store,uid:string,b:Data,opts:Options) {
 const time=opts.clock??Date.now;const now=time();
 const resultFor=(r:Room)=>project(r,uid,b.viewAs,time());
 const commit=(r:Room,rev:number,at:number,request?:ChatRequest)=>{syncTimer(r,at);return db.save(r,rev,at,request);};
 if(b.op==="create"){
   for(let n=0;n<5;n++){const r=makeRoom(code(),uid,b,now);if(await db.insert(r,now))return resultFor(r);}
   fail("暂时无法分配房号，请重试。",503);
 }
 const roomCode=str(b.code,12).toUpperCase();
 if(!/^[A-Z2-9]{6}$/.test(roomCode))fail("房号由六位字母或数字组成。");
 for(let attempt=0;attempt<12;attempt++){
   const entry=await db.load(roomCode,time());if(!entry)fail("房间不存在或已过期。",404);
   const {room:r,rev}=entry;const current=time();
   if(b.op!=="join"&&!r.members[uid])fail("请先输入昵称加入房间。",403);
   if(r.phase==="closed")fail("房间已关闭。",410);
   if(!['state','join','rematch'].includes(String(b.op))&&(b.matchNumber??1)!==(r.matchNumber??1))
     fail('牌局已更新，请刷新牌桌。',409);
   if(b.op==='emote'){
     if(sendTableEmote(r,uid,b,current) && !await db.save(r,rev,current))continue;
     return resultFor(r);
   }
   // Preserve durable first-match receipts. A slash cannot occur in a client-supplied ID.
   const receiptPrefix=(r.matchNumber??1)>1?r.matchNumber+'/':'';
   const chatRequest=b.op==='chat'&&typeof b.clientId==='string'&&/^[-A-Za-z0-9_:.]{1,96}$/.test(b.clientId)?{member:uid,id:receiptPrefix+b.clientId}:undefined;
   if(chatRequest&&await db.seenChat?.(roomCode,chatRequest))return resultFor(r);
   if(b.op==='chatTick'){
     if(b.visible===false)return resultFor(r);
     const {job,changed}=claimChat(r,current);
     if(changed&&!await db.save(r,rev,current))continue;
     if(!job)return resultFor(r);
     const lease=job.lease!,seat=r.seats[job.seat];
     let reply:Awaited<ReturnType<typeof callPublicChat>>;
     try{
       const archived=r.game?.memory?.archived??r.lobbyHistory?.archived??0;
       const archive=await db.history?.(r.code,archived,r.historyBase)??[];
       const input=publicChatInput(r,job.seat,job.trigger,archive.filter(row=>row[0]===-1));
       reply=await callPublicChat(seat.ai!,opts.master,modelScope(r,job.seat),input,opts.request);
     }catch{reply={type:'error',reason:'暂时无法取得桌聊回复，请稍后重试。'};}
     for(let n=0;n<15;n++){
       const at=time(),fresh=await db.load(roomCode,at);if(!fresh)fail('房间已过期。',410);
       const latest=fresh.room;
       if(!finishChat(latest,lease,at,reply,(i,text)=>publishPublicSpeech(latest,i,text,at)))return resultFor(latest);
       if(await db.save(latest,fresh.rev,at))return resultFor(latest);
     }
     fail('牌桌繁忙，请刷新。',409);
   }
   const idleChange=wakeCheck(r,current);
   const timerChange=syncTimer(r,current);
   const waiting=r.game?.decision;
   if(waiting&&r.timer&&current>=r.timer.expires&&r.seats[waiting.seat].kind==='human'){
     const decision=getDecision(r.game!)!;
     advance(r,waiting.seat,waiting.id,defaultOption(decision));
     r.notice=r.seats[waiting.seat].name+' 思考时间已到，采用默认动作。';
     if(!await commit(r,rev,current))continue;
     if(b.op==='act')fail('本次操作已超时，牌局已继续。',409);
     if(b.op==='state'||b.op==='tick')return resultFor(r);
     continue;
   }
   if(b.op==="state"){
     const heartbeat=pure(r)&&r.phase==="playing"&&b.visible!==false&&current-r.watch>=6000;
     if(heartbeat)r.watch=current;
     if((heartbeat||idleChange||timerChange)&&!await commit(r,rev,current))continue;
     return resultFor(r);
   }
   if(b.op!=="tick"){
     await change(r,uid,b,opts.master,current);if(!await commit(r,rev,current,chatRequest))continue;
     return resultFor(r);
   }
   const d=r.game?getDecision(r.game):null;
   if(r.phase!=="playing"||!r.game||!d||r.paused||b.visible===false||r.seats[d.seat]?.kind!=="model"){
     if(idleChange&&!await commit(r,rev,current))continue;
     return resultFor(r);
   }
   const seat=r.seats[d.seat],ai=seat.ai!;
   if(r.lease?.decision===d.id&&r.lease.reply){
     applyModelResult(r,d,r.lease.reply);
     if(!await commit(r,rev,current))continue;return resultFor(r);
   }
   if(r.lease&&r.lease.until>current)return resultFor(r);
   if(r.lease&&r.lease.decision===d.id){
     r.notice=seat.name+" 的请求已超时，采用默认动作。";advance(r,d.seat,d.id,modelDefaultOption(r.game,d));
     if(!await commit(r,rev,current))continue;return resultFor(r);
   }
   if(!ai.cipher||ai.calls>=ai.limit){
     r.paused=!ai.cipher?"请提供者重新连接模型。":"该模型席已达到调用上限。";r.blocked=d.seat;
     if(!await commit(r,rev,current))continue;return resultFor(r);
   }
   const lease=crypto.randomUUID(),deadline=current+modelWaitMs(ai.effort,ai.provider);
   r.lease={id:lease,decision:d.id,deadline,until:deadline+15000};r.timer={id:d.id,expires:deadline};ai.calls++;r.watch=current;
   if(!await commit(r,rev,current))continue;
   const archive=await db.history?.(r.code,r.game.memory?.archived??0,r.historyBase)??[];
   const context=modelTable(r.game,d.seat,r.agentVision==='omniscient'&&pure(r),archive);
   const multiCards=cardBatch(r.game)?.ui;
   const result=await callModel(ai,opts.master,modelScope(r,d.seat),context,modelDecision(d,context,multiCards,pendingJudgment(r.game,d.seat)),r.retry===d.id,opts.request);
   for(let tries=0;tries<15;tries++){
     const fresh=await db.load(roomCode,time());if(!fresh)fail("房间已过期。",410);
     const latest=fresh.room;
     if(latest.lease?.id!==lease||latest.phase!=="playing"||!latest.game)return resultFor(latest);
     wakeCheck(latest,time());
     if(latest.paused)latest.lease.reply=result;
     else applyModelResult(latest,d,result);
     if(await commit(latest,fresh.rev,time()))return resultFor(latest);
   }
   fail("牌桌繁忙，请刷新。",409);
 }
 fail("另一名玩家刚操作了牌桌，请重试。",409);
}
