import {safePublicSpeech} from '../lib/public-speech'
import {queueReplies} from './chat-queue'
import {journal, type MatchMemory} from '../game/match-memory'
import {chatLimit, tidyChat, type ChatMember, type ChatMessage} from '../lib/table-chat'
import {fail} from './models'
import type {Room} from './room'

export interface ChatReceipt {
  at: number
  text: string
  ids: string[]
}
const visibleMessages=100
const humanDelay=1000

export function chatMembers(room:Room):ChatMember[] {
  const result:ChatMember[]=[], seated=new Set<string>()
  room.seats.forEach((s,seat)=>{
    if(s.kind==='empty')return
    result.push({name:s.name,seat})
    if(s.kind==='human')seated.add(s.owner)
  })
  for(const [uid,name] of Object.entries(room.members)){
    if(!seated.has(uid)&&!result.some(m=>m.seat===null&&m.name===name))result.push({name,seat:null})
  }
  return result
}

function addressed(text:string,members:ChatMember[]) {
  const seats=new Set<number>(),names=new Set<string>()
  const named=[...members].sort((a,b)=>b.name.length-a.name.length)
  for(const token of text.matchAll(/[@＠]/gu)){
    const at=token.index!
    if(at>0&&/[A-Za-z0-9_.-]/.test(text[at-1]))continue
    const rest=text.slice(at+1)
    const numbered=/^([1-8])号(?:席)?/u.exec(rest)
    if(numbered){
      const seat=Number(numbered[1])-1,m=members.find(m=>m.seat===seat)
      if(m){seats.add(seat);names.add(m.name)}
      continue
    }
    const match=named.find(m=>{
      const name=m.name.normalize('NFC')
      return name&&rest.startsWith(name)&&!(/[A-Za-z0-9_]$/.test(name)&&/^[A-Za-z0-9_]/.test(rest.slice(name.length)))
    })
    if(!match)continue
    for(const member of named)if(member.name===match.name){
      names.add(member.name);if(member.seat!==null)seats.add(member.seat)
    }
  }
  return {mentions:[...seats],mentionNames:[...names]}
}

function message(room:Room,author:ChatMember,kind:ChatMessage['kind'],text:string,now:number):ChatMessage {
  return {seq:(room.chat?.at(-1)?.seq??0)+1,at:now,...author,kind,text,...addressed(text,chatMembers(room))}
}
function record(room:Room,item:ChatMessage) {
  const list=room.chat??=[]
  list.push(item)
  if(list.length>visibleMessages)list.splice(0,list.length-visibleMessages)
  const memory:MatchMemory=room.game?journal(room.game):(room.lobbyHistory??={start:'deal',archived:0,rows:[]})
  memory.rows.push([-1,'chat',item])
  return item
}

export function sendChat(room:Room,uid:string,raw:unknown,clientId:unknown,now:number) {
  const text=tidyChat(raw)
  if(!text)fail('请先输入聊天内容。')
  if(Array.from(text).length>chatLimit)fail('每条消息最多 160 个字符。')
  if(clientId!==undefined&&(typeof clientId!=='string'||!/^[-A-Za-z0-9_:.]{1,96}$/.test(clientId)))fail('消息编号无效。')
  const receipts=room.chatReceipts??={},last=receipts[uid]
  if(typeof clientId==='string'&&last?.ids.includes(clientId))return
  if(!clientId&&last?.text===text&&now-last.at<5000)return
  if(last&&now-last.at<humanDelay)fail('发送较快，请稍后再发。',429)
  const seat=room.seats.findIndex(s=>s.kind==='human'&&s.owner===uid)
  const who=seat<0?{seat:null,name:room.members[uid]}:{seat,name:room.seats[seat].name}
  const item=message(room,who,seat<0?'spectator':'human',text,now)
  if(queueReplies(room,item)===false)fail('模型回复队列已满，请稍后重新发送。',429)
  record(room,item)
  receipts[uid]={at:now,text,ids:typeof clientId==='string'?[...(last?.ids??[]).slice(-11),clientId]:(last?.ids??[])}
}

/** Team messages never enter the public feed, reply queue or public replay journal. */
export function sendTeamChat(room:Room,uid:string,textInput:unknown,clientId:unknown,now:number) {
  const g=room.game
  const seat=room.seats.findIndex((s,i)=>s.kind==='human'&&s.owner===uid&&g?.players[i].alive)
  if(!g||room.phase!=='playing'||!['team2v2','team3v3'].includes(g.mode??'')||seat<0||!g.players[seat].alive)
    fail('队聊仅向存活的本队玩家开放。',403)
  const team=g.players[seat].role,text=tidyChat(textInput)
  if(!text||Array.from(text).length>chatLimit||typeof clientId!=='string'||!/^[-A-Za-z0-9_:.]{1,96}$/.test(clientId))fail('队聊消息无效。')
  const receipts=room.chatReceipts??={},key='team/'+uid,last=receipts[key]
  if(last?.ids.includes(clientId))return
  if(last&&now-last.at<humanDelay)fail('发送较快，请稍后再发。',429)
  const channels=room.teamChat??={},rows=channels[team]??=[]
  const item={...message(room,{seat,name:room.seats[seat].name},'human',text,now),seq:(rows.at(-1)?.seq??0)+1}
  rows.push(item);if(rows.length>visibleMessages)rows.shift()
  g.players.forEach((p,i)=>{if(p.alive&&p.role===team)journal(g).rows.push([i,'log','队聊 · '+item.name+'：'+text])})
  receipts[key]={at:now,text,ids:[...(last?.ids??[]).slice(-11),clientId]}
}

// Only the public-only chat worker calls this path. Private game decisions never publish speech.
export function publishPublicSpeech(room:Room,seat:number,raw:unknown,now:number){
  const text=safePublicSpeech(raw)
  if(!text)return false
  record(room,{...message(room,{seat,name:room.seats[seat].name},'model',text,now),publicSpeech:true})
  return true
}
