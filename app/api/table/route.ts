import {env,waitUntil} from "cloudflare:workers";
import {d1Store} from "../../../server/table";
import {TableError} from "../../../server/models";
import {tableCommand} from "../../../server/table-command";

// LEGACY (frozen): the Worker path has no process-local credential vault
// (isolates come and go), so it keeps the pre-vault persistence behavior.
process.env.INK_CREDENTIAL_MODE = "persisted";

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
    return reply(await tableCommand(env.DB,database,uid,data,env.ROOM_KEY_ENCRYPTION??"",waitUntil),200,headers);
  }catch(err){
    if(!(err instanceof TableError))console.error("Table request failed",err instanceof Error?err.name:"unknown");
    return reply({error:err instanceof TableError?err.message:"牌桌暂时无法处理请求。"},err instanceof TableError?err.status:500,headers);
  }
}
