import type {Game,PublicEvent} from './types'

import type {ChatMessage} from '../lib/table-chat'

type SurveyedGeneral = { seat: number; slot: 'head' | 'deputy' }
export type MemoryRow = [-1,'chat',ChatMessage] | [-1,'reveal',string,string,string[]] | [number,'log',string] | [number,'event',Omit<PublicEvent,'seq'>] |
  [number,'decision',string,string,string[]?] | [number,'hand',string[],string[]] | [number,'look',string[],string?,SurveyedGeneral?]
export interface MatchMemory {
  start:'deal'|'retained'
  archived:number
  rows:MemoryRow[]
}
export function journal(g:Game):MatchMemory {
  if(g.memory)return g.memory
  // Older saved games only contain a rolling public log and animation buffer.
  const rows:MemoryRow[]=(g.log??[]).map(line=>[-1,'log',line])
  for(const event of g.events??[])rows.push([-1,'event',{...event}])
  return g.memory={start:'retained',archived:0,rows}
}
export function describeCard(g:Game,id:number){
  const c=g.cards[id]
  if(c?.suit==='无花色')return c.name
  return c?c.name+({黑桃:'♠',梅花:'♣',红桃:'♥',方块:'♦'}[c.suit])+({0:'—',1:'A',11:'J',12:'Q',13:'K'}[c.rank]??c.rank):''
}
export function rememberDecision(g:Game,seat:number,choice:string,extra:number[]=[]){
  const d=g.decision
  if(!d)return
  const seen=[...new Set([...(d.skillContext?.revealed??[]),...extra])]
  // Some private reveals (notably choosing a draft general and a borrowed identity)
  // communicate names rather than physical cards. Keep those offers with this seat.
  const labels=d.options.filter(o=>o.id.startsWith('hero:')||o.id.startsWith('kgHero:')||o.id.startsWith('avatar:')).map(o=>o.label)
  const row:MemoryRow=[seat,'decision',d.prompt,choice]
  const known=[...seen.map(id=>describeCard(g,id)),...labels]
  if(known.length)row.push(known)
  journal(g).rows.push(row)
}
export function rememberHand(g:Game, seat:number, gains:number[], losses:number[]) {
  if(!gains.length&&!losses.length)return
  journal(g).rows.push([seat,'hand',gains.map(id=>describeCard(g,id)),losses.map(id=>describeCard(g,id))])
}
export function rememberLook(g:Game,seat:number,cards:(number|string)[],reason:string,survey?:SurveyedGeneral) {
  if (!cards.length) return
  const row: MemoryRow = [seat,'look',cards.map(item=>typeof item==='number'?describeCard(g,item):item),reason]
  if (survey) row[4] = survey
  journal(g).rows.push(row)
}
export function rememberPublic(g:Game,event:Omit<PublicEvent,'seq'>){journal(g).rows.push([-1,'event',{...event}])}
export function rememberLog(g:Game,text:string){journal(g).rows.push([-1,'log',text])}
