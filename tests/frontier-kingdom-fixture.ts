import assert from 'node:assert/strict'
import { createGame, getDecision, view } from '../game/engine'
import { pick } from '../game/card-test-support'
import { kingdomHeroesForEdition, isKingdomPair, kingdomPairHp, kingdomSkillAt } from '../game/kingdoms-catalog'
import { skill } from '../game/shared'
import type { Game } from '../game/types'

const pool=kingdomHeroesForEdition('mobile')
export function kingdomArena(id:number|string,hidden=false,deputy=false){
  const g=createGame(['甲','乙','丙','丁','戊'],typeof id==='number'?id:337,'all','random','kingdoms',0,undefined,'mobile')
  g.stack=[];g.decision=null;g.active=0;g.phase='出牌阶段';g.turn={slashes:0};g.kingdomFirstReveal=true
  const main=pool.find(h=>typeof id==='number'?h.officialId===id:h.noticeKey===id)
  assert.ok(main)
  const taken=new Set<string>()
  g.players.forEach((p,i)=>{
    const side=i===0?main.faction:['魏','蜀','吴','群'][i-1]
    const eligible=pool.filter(h=>h.faction===side&&!taken.has(h.name))
    const actor=i===0?main:eligible[0], partner=eligible.find(h=>isKingdomPair(actor.name,h.name))!
    assert.ok(isKingdomPair(actor.name,partner.name))
    taken.add(actor.name);taken.add(partner.name)
    const [head,mate]=!i&&deputy?[partner,actor]:[actor,partner]
    p.kingdom={head:head.name,deputy:mate.name,edition:'mobile',headShown:!!i||!hidden,deputyShown:!!i||!hidden}
    p.flags={kgBothRewarded:true,kgDisabledSlots:i?['head','deputy']:[deputy?'head':'deputy']}
    p.hero=head.name;p.gender=head.gender;p.role=p.faction=!i&&hidden?'':side
    p.hp=p.maxHp=Math.floor(kingdomPairHp(head.name,mate.name,'mobile'))
  })
  const slot=deputy?'deputyId':'headId'
  assert.equal(view(g,0).players[0].kingdom?.[slot],'mobile:kingdoms:'+id)
  for(const s of main.skills)assert.equal(skill(g,0,s.name),!hidden&&kingdomSkillAt(s,deputy?'deputy':'head'))
  if(hidden)for(const v of [null,1])assert.equal(view(g,v).players[0].kingdom?.[slot],undefined)
  return g
}
export const ids=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
export function choose(g:Game,...actions:string[]){for(const a of actions)pick(g,a)}
