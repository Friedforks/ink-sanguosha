import assert from 'node:assert/strict';
import { cardOptions } from './cards';
import { act, createGame, getDecision, settle } from './engine';
import { push, remove } from './shared';
import type { Game, Task } from './types';
import type { TableMode } from './room-rules';
export function table(size=5,mode:Exclude<TableMode,'kingdoms'>='standard') {
  const g=createGame(['甲','乙','丙','丁','戊','己','庚','辛'].slice(0,size),42,'standard','random',mode,0,undefined,process.env.INK_TEST_PRINT==='mobile'?'mobile':undefined);
  g.stack=[];g.decision=null;g.phase='出牌阶段';g.active=0;g.turn={slashes:0};
  const roles=['主公','反贼','忠臣','反贼','内奸','反贼','忠臣','反贼'];
  g.players.forEach((p,i)=>Object.assign(p,{hero:'',gender:'男',faction:'魏',role:roles[i],hp:4,maxHp:4}));
  return g;
}
export function find(g:Game,name:string,suit?:string) {
  const id=g.pile.find(i=>g.cards[i].name===name && (!suit||g.cards[i].suit===suit));
  assert.notEqual(id,undefined,'missing '+name);return id!;
}
export function give(g:Game,seat:number,name:string,zone:'hand'|'equip'|'judge'='hand',suit?:string) {
  const id=find(g,name,suit);remove(g,id);g.players[seat][zone].push(id);return id;
}
export function run(g:Game,...tasks:Task[]) {push(g,...tasks);settle(g);}
export function play(g:Game,id:number,seat=0) {
  const option=cardOptions(g,seat).find(o=>o.id==='card:'+id);
  assert.ok(option,'expected playable card '+g.cards[id].name);run(g,...option.next);
}
export function pick(g:Game,id:string) {
  const d=getDecision(g);
  assert.ok(d,'expected a decision for '+id);
  assert.ok(d.options.some(o=>o.id===id),'missing '+id+' in '+JSON.stringify(d));
  act(g,d.seat,d.id,id);
}
export function conserved(g:Game) {
  const all=[...g.pile,...g.discard,...g.table,...g.players.flatMap(p=>[...p.hand,...p.equip,...p.judge])];
  assert.deepEqual([...all].sort((a,b)=>a-b),g.cards.map(c=>c.id));
}
