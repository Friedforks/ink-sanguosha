import {createHash,randomUUID} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import type {Game} from '../game/types'
import {replayRuleWords} from '../game/rule-random'
import {applyRule,observeRules,type RuleStep} from '../server/rule-transition'
import type {RuleJournalStore} from '../server/table'
import type {Room} from '../server/room'

function sum(input:string){return createHash('sha256').update(input).digest('hex')}
function fingerprint(){
  const root=fileURLToPath(new URL('../',import.meta.url)),files=['server/rule-transition.ts','backend/rule-journal.ts']
  function visit(relative:string){
    for(const f of readdirSync(path.join(root,relative),{withFileTypes:true})){
      const name=relative+'/'+f.name
      if(f.isDirectory()&&f.name!=='practice')visit(name)
      else if(f.isFile()&&f.name.endsWith('.ts')&&!f.name.endsWith('.test.ts')&&!f.name.endsWith('test-support.ts'))files.push(name)
    }
  }
  visit('game')
  const hash=createHash('sha256')
  for(const name of files.sort())hash.update(name+'\0').update(readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n')).update('\0')
  return hash.digest('hex')
}
export const engineFingerprint=fingerprint()
export type RecordedStep=RuleStep&{engine:string;seq:number;state?:string;digest:string}
export type RuleFile={format:'ink-rules';version:1;winner:string;digest:string;steps:RecordedStep[]}
function canonical(value:unknown){
  return JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
}
export function stateHash(game:Game){
  // Text/hand history is chunked outside the engine and contains private chat.
  // It is a consumer of engine events, never an input to rules.
  const {memory:_,...state}=game
  return sum(canonical(state))
}
export function appendStep(room:Room,step:RuleStep,game:Game):RecordedStep|undefined{
  if(step.action.op==='start')room.ruleJournal={id:randomUUID(),seq:0,digest:''}
  if(!room.ruleJournal)return // games opened by older binaries have no verifiable beginning
  const slot=room.ruleJournal
  const body={...step,engine:engineFingerprint,seq:slot.seq++,...(step.action.op==='start'||game.winner?{state:stateHash(game)}:{})}
  const digest=sum(slot.digest+'\n'+canonical(body))
  slot.digest=digest
  return {...body,digest}
}

export function goRuleJournal():RuleJournalStore{
  const writes=new WeakMap<Room,RecordedStep[]>()
  return {
    attach(room){
      const rows:RecordedStep[]=[];writes.set(room,rows)
      observeRules(room,(step,g)=>{const row=appendStep(room,step,g);if(row)rows.push(row)})
    },
    statements(db,r,rev,now){
      const rows=writes.get(r),slot=r.ruleJournal
      if(!rows?.length||!slot)return []
      const out:D1PreparedStatement[]=[]
      const match=r.matchNumber??1
      // Each write checks the same room revision as the final room update in
      // this transaction. A failed mutation or stale CAS produces zero rows.
      if(rows[0].seq===0){
        out.push(db.prepare('INSERT INTO ink_rule_games(id,room,match,started) SELECT ?,code,?,? FROM rooms WHERE code=? AND rev=? AND expires>?').bind(slot.id,match,now,r.code,rev,now))
        out.push(db.prepare("INSERT OR IGNORE INTO ink_rule_members(trace,uid) SELECT ?,json_extract(s.value,'$.owner') FROM rooms r,json_each(r.payload,'$.seats') s WHERE r.code=? AND r.rev=? AND r.expires>? AND json_extract(s.value,'$.owner')!=''").bind(slot.id,r.code,rev,now))
      }
      for(const row of rows)out.push(db.prepare('INSERT INTO ink_rule_steps(trace,seq,body) SELECT ?,?,? FROM rooms WHERE code=? AND rev=? AND expires>?').bind(slot.id,row.seq,JSON.stringify(row),r.code,rev,now))
      if(r.game?.winner)out.push(db.prepare('UPDATE ink_rule_games SET ended=?,winner=?,digest=?,steps=? WHERE id=? AND EXISTS(SELECT 1 FROM rooms WHERE code=? AND rev=? AND expires>?)').bind(now,r.game.winner,slot.digest,slot.seq,slot.id,r.code,rev,now))
      return out
    },
  }
}
export function verifyRuleFile(file:RuleFile){
  if(file.format!=='ink-rules'||file.version!==1||!Array.isArray(file.steps)||!file.steps.length||file.steps.length>200000)throw Error('无效的规则日志格式或长度')
  let g:Game|null=null,previous=''
  for(const [i,step] of file.steps.entries()){
    if(step.engine!==engineFingerprint)throw Error('需要与记录匹配的规则引擎版本')
    const begins=step.action.op==='start'
    if(step.seq!==i||(i===0)!==begins||g?.winner||!Array.isArray(step.words)||step.words.length>65536)throw Error('规则动作顺序无效')
    const {digest,...body}=step
    if(sum(previous+'\n'+canonical(body))!==digest)throw Error('规则日志校验和不匹配，位置 '+i)
    previous=digest
    const prior:Game|null=g
    g=replayRuleWords<Game|null>(step.words,()=>applyRule(prior,step.action))
    if(!g||((i===0||g.winner)&&!step.state)||step.state&&stateHash(g)!==step.state)throw Error('规则状态不一致，位置 '+i)
    if(g.memory&&g.memory.rows.length>=96){g.memory.archived+=g.memory.rows.length;g.memory.rows=[]}
  }
  if(!g?.winner||g.winner!==file.winner||previous!==file.digest)throw Error('缺少完整且匹配的终局')
  return {winner:g.winner,actions:file.steps.length-1,rounds:g.round,digest:file.digest,state:stateHash(g)}
}
