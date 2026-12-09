import {env,waitUntil} from "cloudflare:workers";
import {d1Store,handleTable} from "../../../server/table";
import {TableError} from "../../../server/models";
import {readReplayPage} from '../../../server/replay';
import {listModels} from "../../../server/model-catalog";

export const dynamic="force-dynamic";
const cookie="ink_player";
function reply(body:unknown,status:number,headers:Headers) {
  headers.set("Cache-Control","private, no-store");
  headers.set("Content-Type","application/json; charset=utf-8");
  return new Response(JSON.stringify(body),{status,headers});
}
export async function POST(req:Request){
  const headers=new Headers();
  try{
    const url=new URL(req.url); const origin=req.headers.get("Origin");
    if((origin&&new URL(origin).host!==url.host&&new URL(origin).host!==req.headers.get("host"))||req.headers.get("sec-fetch-site")==="cross-site")throw new TableError("请求来源无效。",403);
    if(!req.headers.get("Content-Type")?.startsWith("application/json"))throw new TableError("需要 JSON 请求。",415);
    const raw=await req.text();if(raw.length>10000)throw new TableError("请求太长。",413);
    let data;try{data=JSON.parse(raw);}catch{throw new TableError("请求格式错误。");}
    if(!data||typeof data!=="object"||Array.isArray(data))throw new TableError("请求格式错误。");
    let token=req.headers.get("cookie")?.match(/(?:^|;\s*)ink_player=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(!token){
      if(!["create","join"].includes(data.op))throw new TableError("请先输入昵称加入房间。",403);
      token=Array.from(crypto.getRandomValues(new Uint8Array(32)),i=>i.toString(16).padStart(2,"0")).join("");
      headers.append("Set-Cookie",cookie+"="+token+"; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"+(url.protocol==="https:"?"; Secure":""));
    }
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
    const uid=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    if(!env.DB)throw new TableError("牌桌数据库未连接。",503);
    const database=d1Store(env.DB);
    if(data.op==='replay')return reply(await readReplayPage(env.DB,database,uid,data),200,headers);
    if(data.op==='models'){
      const entry=typeof data.code==='string'?await database.load(data.code.toUpperCase(),Date.now()):null;
      if(!entry?.room.members[uid]||entry.room.phase==='closed')throw new TableError('请先加入房间。',403);
      return reply({models:await listModels(data.provider,data.key)},200,headers);
    }
    const options={master:env.ROOM_KEY_ENCRYPTION??""};
    const room=await handleTable(database,uid,data,options);
    if(data.op==='chat' && room.chatReplyPending){
      // Start the first reply even for an already-open tab running the older client.
      // A simultaneous browser chatTick competes for the same revision-guarded job.
      waitUntil(handleTable(database,uid,{op:'chatTick',code:room.code,matchNumber:room.matchNumber},options).catch(err=>{
        if(!(err instanceof TableError))console.error('Room chat dispatch failed');
      }));
    }
    return reply({room},200,headers);
  }catch(err){
    if(!(err instanceof TableError))console.error("Table request failed",err instanceof Error?err.name:"unknown");
    return reply({error:err instanceof TableError?err.message:"牌桌暂时无法处理请求。"},err instanceof TableError?err.status:500,headers);
  }
}
