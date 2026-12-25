import assert from 'node:assert/strict'
import { mobileHeroes } from '../game/catalog'
import { applyCardBatch, createGame, getDecision, type Game } from '../game/engine'
import { pick } from '../game/card-test-support'

export function assign(g:Game,id:number,seat:number){
  const h=mobileHeroes.find(x=>x.officialId===id)
  assert.ok(h,'未注册武将 '+id)
  Object.assign(g.players[seat],{hero:h.name,heroId:h.heroId,edition:g.edition,gender:h.gender,faction:h.faction,hp:h.hp,maxHp:h.hp})
}
export function arena(id:number,size=5,seat=0){
  const g=createGame(['甲','乙','丙','丁','戊','己','庚','辛'].slice(0,size),id,'all','random','identity',0,undefined,'mobile')
  g.stack=[];g.decision=null;g.active=seat;g.phase='出牌阶段';g.turn={slashes:0};g.round=1
  const roles=['主公','反贼','忠臣','反贼','内奸','反贼','忠臣','反贼']
  g.players.forEach((p,i)=>Object.assign(p,{hero:'',heroId:undefined,edition:'mobile',gender:'男',faction:'魏',role:roles[i],hp:4,maxHp:4,flags:{}}))
  assign(g,id,seat)
  return g
}
export const ids=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
export function choose(g:Game,...actions:string[]){for(const id of actions)pick(g,id)}
export function batch(g:Game,...ids:number[]){
  const d=getDecision(g)!
  const next=applyCardBatch(g,d.seat,d.id,ids)
  assert.ok(next,'拒绝批选 '+d.prompt)
  Object.assign(g,next)
}
