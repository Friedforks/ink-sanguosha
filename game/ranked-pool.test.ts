import test from 'node:test'
import assert from 'node:assert/strict'
import {checkedBans,duelHeroes} from './ranked-pool'
import {createGame,getDecision,act} from './engine'
import {isKingdomPair,kingdomHeroes} from './kingdoms-catalog'
import {matchedLobby} from '../backend/match-lobby'
import {change,makeRoom} from '../server/room'
import {competitiveSizes,type CompetitiveMode} from './room-rules'

test('season bans reject an impossible pool and never appear in any identity or team draft',()=>{
  assert.throws(()=>checkedBans('identity',['不存在']))
  assert.throws(()=>checkedBans('duel1v1',duelHeroes().slice(9).map(h=>h.name)))
  const socialNames=['甲','乙','丙','丁','戊','己','庚','辛']
  const ban='曹操'
  for(const mode of ['identity','military8','duel1v1','team2v2','team3v3'] as const){
    const size=mode==='identity'?5:mode==='military8'?8:competitiveSizes[mode as CompetitiveMode]
    const pool={season:7,heroes:checkedBans(mode,[ban])}
    for(let seed=0;seed<8;seed++){
      const g=createGame(socialNames.slice(0,size),seed,'all','random',mode,0,pool),d=getDecision(g)!
      assert.ok(!d.options.some(o=>o.id==='hero:'+ban))
      if(g.competition){
        assert.ok(!g.competition.pool.some(s=>s.hero===ban))
        assert.ok(!g.competition.picks.flat().includes(ban))
      }else {
        act(g,d.seat,d.id,d.options[0].id)
        assert.ok(g.players.every(p=>!(p.flags.draft??[]).includes(ban)))
      }
    }
  }
  const privateRoom=makeRoom('CUSTOM','uid',{size:5,mode:'identity',seasonPool:{season:7,heroes:[ban]}},1)
  assert.equal(privateRoom.seasonPool,undefined)
  const custom=createGame(socialNames.slice(0,5),11,'standard','free','identity')
  assert.ok(getDecision(custom)!.options.some(o=>o.id==='hero:'+ban))
})
test('national-war ranked deal reserves a same-faction pair per player even with a minimal remaining pool',()=>{
  const keep=kingdomHeroes.slice(0,32).map(h=>h.name)
  const heroes=checkedBans('kingdoms',kingdomHeroes.filter(h=>!keep.includes(h.name)).map(h=>h.name))
  for(let seed=0;seed<16;seed++){
    const g=createGame(Array.from({length:8},(_,i)=>''+i),seed,'all','random','kingdoms',0,{season:4,heroes})
    const hands:string[][]=g.players.map(p=>p.flags.kingdomDraft)
    assert.equal(new Set(hands.flat()).size,32)
    assert.ok(hands.every(h=>h.every(x=>keep.includes(x))&&h.some(a=>h.some(b=>isKingdomPair(a,b)))))
  }
})
test('a real match room retains the validated season list across start; casual rooms have no restrictions',async()=>{
  const members=Array.from({length:5},(_,i)=>({uid:(i+1).toString(16).padStart(64,'0'),handle:'玩家'+i}))
  const {room}=await matchedLobby({code:'BANNED',members,mode:'identity',season:3,ranked:true,bans:['曹操']})
  await change(room,members[0].uid,{op:'start'},'',100)
  assert.deepEqual(room.game!.seasonPool,{season:3,heroes:['曹操']})
  assert.equal(room.ruleset,'all')
  assert.ok(!room.game!.decision!.options.some(o=>o.id==='hero:曹操'))
  const casual=await matchedLobby({code:'CASUAL',members,mode:'identity',bans:['曹操']})
  assert.equal(casual.room.seasonPool,undefined)
})
