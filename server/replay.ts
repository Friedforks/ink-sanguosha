import { getDecision, view } from '../game/engine'
import type { Game } from '../game/types'
import { describeCard, type MemoryRow } from '../game/match-memory'
import { seatHero } from '../game/seat-skills'
import { currentStargaze } from '../game/skill-ui'
import { tableModes } from '../game/room-rules'
import { rulesetName, cardMeta } from '../game/catalog'
import { visibleHistory } from '../lib/public-speech'
import { tableEmotes } from '../lib/table-emotes'
import type { ReplayFrame, ReplayMeta, ReplayLine } from '../lib/replay'
import { project, type Room, type Data } from './room'
import { fail } from './models'
import { readHistory } from './history-store'
import type { Store } from './table'

export function replayCursor(r:Room) {
  const g=r.game
  return {match:r.matchNumber??1, started:!!g, decision:g?.decision?.id, winner:g?.winner,
    memory:(g?.memory?.archived??0)+(g?.memory?.rows.length??0), reveal:g?.reveals?.at(-1)?.seq??0,
    emote:r.emoteFeed?.seq??0}
}
type Cursor=ReturnType<typeof replayCursor>
const seatName=(n:number)=>String(n+1)+'席'
// Team speech is retained for teammates' agent context, never for downloadable demos.
function replayableLine(l:ReplayLine) {
  return !(l.kind==='log' && l.seat!=null && l.text.startsWith('队聊 · '))
}
function line(row:MemoryRow):ReplayLine {
  const seat=row[0]<0?undefined:row[0]
  switch (row[1]) {
    case 'log':return {kind:'log',text:row[2],seat}
    case 'chat':return {kind:'chat',text:row[2].name+'　'+row[2].text,seat:row[2].seat??undefined}
    case 'reveal':return {kind:'reveal',text:[row[2],row[3],...row[4]].filter(Boolean).join(' · ')}
    case 'event':{
      const e=row[2], actors=[e.from==null?'':seatName(e.from),e.to==null?'':seatName(e.to)].filter(Boolean)
      return {kind:'event',text:[actors.join(' → '),e.label,e.amount==null?'':String(e.amount),e.targets?.length?'目标 '+e.targets.map(seatName).join('、'):'',e.chainOrigin==null?'':'由'+seatName(e.chainOrigin)+'传导',e.result?({hit:'命中',dodged:'闪避',answered:'已应答',countered:'被抵消',resolved:'生效',prevented:'被防止',skipped:'已跳过'}[e.result]):''].filter(Boolean).join(' · '),
        seat:e.from,target:e.to,targets:e.targets,action:e.type,label:e.label,amount:e.amount,nature:e.nature,order:e.publicOrder}
    }
    case 'decision':return {kind:'decision',seat,text:[row[2],row[3],...(row[4]??[])].join(' · ')}
    case 'hand':return {kind:'hand',seat,text:[row[2].length?'获得 '+row[2].join('、'):'',row[3].length?'移出 '+row[3].join('、'):''].filter(Boolean).join(' ／ ')}
    case 'look':return {kind:'look',seat,text:[row[3]||'查看',...row[2]].join(' · ')}
  }
}

// Only physical owners, not history entries, skill targets, or marked hand
// cards. Keep this list in sync with checkCardOwnership in simulate-mobile.
const privatePiles:Record<string,string>={
  stars:'星',fields:'田',windWounds:'伤',rong:'荣',kong:'箜',kgLuoshenReserve:'洛神暂存',
  mobilePower:'权',mobileArmy:'破军扣置',mobileBrews:'醇',mobileScepter:'节',mobileGrain:'粮',
  btHidden:'谦逊',btReserve:'清俭',mobileFeng:'锋',mobileKuangbi:'匡弼',mobileBooks:'书',
  eastMemorial:'表',eastBells:'铃',
}
function playerPiles(g:Game,seat:number) {
  const f=g.players[seat].flags
  const groups=new Map<string,Game['cards']>()
  const add=(name:string,ids:unknown)=>{
    if(!Array.isArray(ids))return
    for(const id of ids){
      if(typeof id!=='number'||!g.cards[id])continue
      const group=groups.get(name)
      if(group)group.push(g.cards[id])
      else groups.set(name,[g.cards[id]])
    }
  }
  for(const [key,name] of Object.entries(privatePiles))add(name,f[key])
  for(const [name,ids] of Object.entries(f.westPiles??{}))add(name,ids)
  if(f.mobileBrush)add('笔伐',[f.mobileBrush.card])
  if(f.zhoufu)add('咒',[f.zhoufu.card])
  for(const [declared,id] of Object.entries(f.shefu??{}))add('伏兵 · '+declared,[id])
  if(f.ren!=null)add('任',[f.ren])
  return Array.from(groups,([name,cards])=>({name,cards}))
}

function tableZones(g:Game):NonNullable<ReplayFrame['zones']>{
  // The engine stores these table-wide zones on the first seat, even if that
  // seat has died. They do not belong to that player. A live cart is already
  // counted in its owner's equipment and has no extra physical copy.
  const {northRemoved,eastMercy}=g.players[0].flags
  const cards=(ids:number[])=>ids.map(id=>g.cards[id])
  return {
    deck:cards([...g.pile].reverse()),discard:cards(g.discard),table:cards(g.table),
    ...(northRemoved?.length?{removed:cards(northRemoved)}:{}),
    ...(eastMercy?.length?{mercy:cards(eastMercy)}:{}),
  }
}

function makeFrame(r:Room,rev:number,at:number,full:boolean,rows:MemoryRow[],before?:Cursor):ReplayFrame {
  const g=r.game!
  const publicRoom=full?null:project(r,':replay:',null,at)
  const face=publicRoom?.game??view(g,null,full)
  const d=full?getDecision(g):null
  const layout=full?currentStargaze(g):null
  const stats=face.report?.stats
  const score=stats?[...stats.seats.map((s,i)=>seatName(i)+' · 伤害 '+s.dealt+' · 承伤 '+s.taken+' · 击杀 '+s.kills+' · 回复 '+s.healed+' · 摸牌 '+s.drawn),
    ...stats.pairs.map(s=>seatName(s.from)+' → '+seatName(s.to)+' · '+s.hits+' 次伤害 / '+s.damage+' 点 · 乐 '+s.placed+' · 兵粮 '+(s.shortages??0)+' · 铁索 '+(s.chains??0))]:undefined
  const emotes=(r.emoteFeed?.recent??[]).filter(e=>e.seq>(before?.emote??0)).map((e):ReplayLine=>({kind:'emote',seat:e.from,target:e.to,text:seatName(e.from)+' → '+seatName(e.to)+' · '+tableEmotes[e.kind].label}))
  return {rev,at,round:g.round,phase:g.phase,active:g.active,winner:g.winner,deckCount:face.deckCount,discardCount:face.discardCount,
    pending:full?(d?.seat??null):(publicRoom?.pendingSeat??null), last:face.lastCard,
    ...(face.tableOrder?{tableOrder:face.tableOrder}:{}),
    players:face.players.map(p=>({seat:p.seat,name:p.name,hero:p.hero,...(p.heroId?{heroId:p.heroId}:{}),faction:p.faction,role:p.role,hp:p.hp,maxHp:p.maxHp,alive:p.alive,
      ...(full&&g.mode==='duel1v1'&&g.winner?{deployed:[...new Set([...(g.competition?.fallen[p.seat]??[]),p.hero])].filter(Boolean)}:{}),
      flipped:p.flipped,chained:p.chained,handCount:p.handCount,hand:p.hand,equip:p.equip,judge:p.judge,statuses:p.statuses,kingdom:p.kingdom,
      ...(g.edition?{skillIds:(seatHero(p)?.skills??[]).flatMap(s=>s.skillId?[s.skillId]:[])}:{}),
      skills:(seatHero(p)?.skills??[]).map(s=>s.name+(p.disabledSkills?.includes(s.name)?'（失效）':'')+' · '+s.description),
      piles:full?playerPiles(g,p.seat):p.wounds?.length?[{name:'伤',cards:p.wounds}]:undefined})),
    resolution:(face.resolutionStack.length?face.resolutionStack:face.resolution?[face.resolution]:[]).map(p=>p.name+' · '+p.targets.map(t=>seatName(t.seat)+' '+(t.label??({pending:'待结算',active:'结算中',done:'结算完成',skipped:'已跳过'}[t.state]))).join(' ／ ')),
    shown:face.reveals.filter(s=>s.seq>(before?.reveal??0)).map(s=>({title:s.title,step:s.step,cards:s.cards,seat:s.seat,note:s.note,captions:s.captions})),
    lines:[...visibleHistory(rows,null,full).map(line).filter(replayableLine),...emotes],
    ...(full?{zones:tableZones(g)}:{}),
    ...(d?{choice:{prompt:d.prompt,options:d.options.map(o=>o.label),details:layout?['牌堆顶 '+layout.top.map(id=>describeCard(g,id)).join('、'),'牌堆底 '+layout.bottom.map(id=>describeCard(g,id)).join('、')]:undefined}}:{}),score}
}
function metadata(r:Room,scope:ReplayMeta['scope'],includeRules=false):ReplayMeta {
  const g=r.game!
  return {code:r.code,...(g.edition?{edition:g.edition,ruleVersion:g.ruleVersion}:{}),match:r.matchNumber??1,mode:tableModes[g.mode??'standard'],ruleset:g.edition==='mobile'&&g.ruleset==='fame2015'?'一将成名2015':rulesetName(g.ruleset),draft:g.draftMode==='free'?'自由选将':'标准抽选',
    ...(g.seasonPool?{seasonPool:g.seasonPool}:{}),
    ...(includeRules?{cardText:Object.fromEntries(Object.entries(cardMeta).map(([name,info])=>[name,info.type+(info.range?' · 攻击范围 '+info.range:'')+' · '+info.description]))}:{}),
    scope,origin:r.replayFromStart?'start':'partial',complete:!!g.winner}
}
export function replayWrite(db:D1Database,r:Room,rev:number,now:number,previous?:Cursor,observe?:(g:Game)=>ReplayFrame['review']) {
  if(!r.game || !['playing','ended'].includes(r.phase))return
  const current=replayCursor(r)
  const before=previous?.started && current.match===previous.match?previous:undefined
  if(before && before.decision===current.decision && before.winner===current.winner && before.memory===current.memory &&
    before.reveal===current.reveal && before.emote===current.emote)return
  const m=r.game.memory
  const rows=m?.rows.slice(Math.max(0,(before?.memory??0)-(m?.archived??0)))??[]
  const full=makeFrame(r,rev+1,now,true,rows,before)
  if(observe&&before?.decision!==current.decision)full.review=observe(r.game)
  return db.prepare('INSERT INTO replay_frames(room,match,rev,info,public_frame,full_frame) SELECT code,?,?,?,?,? FROM rooms WHERE code=? AND rev=? AND expires>?')
    .bind(current.match,rev+1,JSON.stringify(metadata(r,'public',!before)),JSON.stringify(makeFrame(r,rev+1,now,false,rows,before)),
      JSON.stringify(full),r.code,rev,now)
}

export async function readReplayPage(db:D1Database,store:Store,uid:string,b:Data,now=Date.now()) {
  const code=String(b.code??'').toUpperCase()
  if(!/^[A-Z2-9]{6}$/.test(code))fail('房号无效。')
  const entry=await store.load(code,now)
  if(!entry||!entry.room.members[uid])fail('请先加入保存这份回放的房间。',403)
  const room=entry.room,match=b.matchNumber??room.matchNumber??1
  if(typeof match!=='number'||!Number.isSafeInteger(match)||match<1||match>(room.matchNumber??1))fail('对局编号无效。')
  const after=b.after??-1,until=b.until??entry.rev
  if(typeof after!=='number'||!Number.isSafeInteger(after)||after < -1||typeof until!=='number'||!Number.isSafeInteger(until)||until<0||until>entry.rev)fail('回放进度无效。')
  if(b.scope!==undefined&&b.scope!=='public'&&b.scope!=='full')fail('回放视角无效。')
  const last=await db.prepare('SELECT info FROM replay_frames WHERE room=? AND match=? AND rev<=? ORDER BY rev DESC LIMIT 1')
    .bind(code,match,until).first<{info:string}>()
  const legacy=!last && match===(room.matchNumber??1)&&room.game&&until===entry.rev
  if(!last&&!legacy)fail('本局还没有可以读取的回放。',404)
  const info:ReplayMeta=last?JSON.parse(last.info):metadata(room,'public',true)
  const scope=b.scope??(info.complete?'full':'public')
  if(scope==='full'&&!info.complete)fail('完整视角在本局结束后开放。',403)
  info.scope=scope
  if(after===-1&&last&&!info.cardText){
    const opening=await db.prepare('SELECT info FROM replay_frames WHERE room=? AND match=? ORDER BY rev LIMIT 1').bind(code,match).first<{info:string}>()
    if(opening)info.cardText=(JSON.parse(opening.info) as ReplayMeta).cardText
  }
  if(legacy){
    const g=room.game!,archived=g.memory?.archived??0
    const rows=[...await readHistory(db,code,archived,room.historyBase),...(g.memory?.rows??g.log.map((s):MemoryRow=>[-1,'log',s]))]
    info.origin='partial'
    return {meta:info,frames:[makeFrame(room,entry.rev,now,scope==='full',rows)],until,next:null}
  }
  const column=scope==='full'?'full_frame':'public_frame'
  const page=await db.prepare('SELECT rev,'+column+' AS frame FROM replay_frames WHERE room=? AND match=? AND rev>? AND rev<=? ORDER BY rev LIMIT 9')
    .bind(code,match,after,until).all<{rev:number;frame:string}>()
  const rows=page.results.slice(0,8)
  const frames=rows.map(row=>{
    const frame=JSON.parse(row.frame) as ReplayFrame
    frame.lines=frame.lines.filter(replayableLine)
    return frame
  })
  return {meta:info,frames,until,next:page.results.length>8?rows[7].rev:null}
}
