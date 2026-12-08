import test from 'node:test'
import assert from 'node:assert/strict'
import {act,createGame,getDecision,settle,view,type Game} from './engine'
import {give,pick,play,run} from './card-test-support'
import {competitiveSizes,type CompetitiveMode} from './room-rules'
import {phaseDrawCount} from './expansions/mountain-gods'
import {heroesForRuleset} from './catalog'
import {skill} from './shared'
import {nextTeamTurn} from './competition'
import {change,makeRoom,project,syncTimer} from '../server/room'

function create(mode:CompetitiveMode){
  return createGame(['甲','乙','丙','丁','戊','己'].slice(0,competitiveSizes[mode]),42,'standard','random',mode)
}
function first(g:Game,seat?:number){
  const d=getDecision(g,seat)!
  act(g,d.seat,d.id,d.options[0].id)
}
function until(g:Game,done:()=>boolean){
  for(let n=0;n<80&&!done();n++)first(g)
  assert.ok(done())
}
function clear(g:Game){
  g.decision=null;g.stack=[];g.resolutionStack=[]
}
function kill(g:Game,to:number,from:number){
  clear(g);run(g,{k:'forestDeath',to,from,direct:true})
}

test('KOF blind drafting, private simultaneous lineups, two replacements and final elimination',()=>{
  const g=create('duel1v1'),c=g.competition!,start=c.first,other=1-start
  assert.ok(!g.cards.some(card=>card.name==='闪电'))
  assert.equal(g.decision!.seat,other)
  assert.deepEqual(view(g,null).competition!.pool.map(s=>!!s.hero),[true,true,true,true,true,true,false,false,false,false])
  pick(g,'pick-general:9')
  assert.equal(view(g,start).competition!.pool[9].hero,null)
  assert.equal(view(g,other).competition!.pool[9].hero,c.pool[9].hero)
  until(g,()=>Object.keys(c.pending).length>0)
  assert.deepEqual(c.picks.map(p=>p.length),[5,5])
  const old=c.pending[1];first(g,1)
  assert.throws(()=>act(g,1,old.id,old.options[0].id))
  first(g,1);first(g,1)
  assert.equal(view(g,0).competition!.rosters[1].remaining,0)
  assert.equal(view(g,0).players[1].hero,'')
  until(g,()=>g.turns>0)
  assert.equal(g.active,start)
  assert.equal(phaseDrawCount(g,start,2),1)
  const bench=[...c.lineup[other]]
  const original=g.players[other].hero
  g.players[other].flags.chained=true
  kill(g,other,start)
  assert.equal(g.winner,null);assert.equal(g.active,start)
  assert.equal(g.players[other].hero,bench[0])
  assert.equal(g.players[other].hand.length,4)
  assert.equal(g.players[other].flags.chained,undefined)
  g.active=other
  kill(g,other,start)
  assert.equal(g.active,start);assert.equal(g.players[other].hero,bench[1])
  kill(g,other,start)
  assert.equal(g.winner,g.players[start].role+'胜利')
  assert.deepEqual(c.fallen[other],[original,...bench])
})

test('2v2 independent authenticated simultaneous draft, shared deadline, allied hand, compensation and victory',async()=>{
  const room=makeRoom('TEAMS','u0',{name:'0',size:4,mode:'team2v2'},0)
  const command=(user:number,b:Record<string,unknown>)=>change(room,'u'+user,b,'test',100)
  for(let i=0;i<4;i++){
    await command(i,{op:'join',name:''+i});await command(i,{op:'seat',index:i,kind:'human'})
  }
  await command(0,{op:'start'});syncTimer(room,100)
  const g=room.game!,c=g.competition!,option=c.pending[3].options[0]
  assert.equal(new Set(c.picks.flat()).size,20)
  await command(3,{op:'preselect',hero:option.label,decisionId:c.pending[3].id})
  assert.equal(project(room,'u0',null).game!.competition!.rosters[3].intent,option.label)
  assert.equal(project(room,'u1',null).game!.competition!.rosters[3].intent,undefined)
  await command(3,{op:'teamChat',text:'计划先打对面二号席',clientId:'plan'})
  assert.equal(project(room,'u0',null).teamChat?.[0].text,'计划先打对面二号席')
  assert.deepEqual(project(room,'u1',null).teamChat,[])
  assert.equal(project(room,'observer',null).teamChat,undefined)
  assert.ok(!g.memory!.rows.some(row=>row[0]===-1&&JSON.stringify(row).includes('先打对面')))
  await assert.rejects(()=>command(1,{op:'act',decisionId:c.pending[3].id,optionId:option.id}))
  await command(3,{op:'act',decisionId:c.pending[3].id,optionId:option.id})
  first(g,0);syncTimer(room,4000)
  assert.equal(room.timer?.expires,30100)
  until(g,()=>g.turns>0)
  assert.deepEqual(g.players.map(p=>p.role),['暖色','冷色','冷色','暖色'])
  assert.equal(g.players[3].hand.length,5);assert.equal(phaseDrawCount(g,0,2),1)
  assert.ok(view(g,0).players[3].hand)
  assert.equal(view(g,0).players[1].hand,undefined);assert.equal(view(g,null).players[3].hand,undefined)
  const before=g.players[3].hand.length
  kill(g,0,1)
  assert.equal(g.winner,null);assert.equal(g.players[3].hand.length,before+1)
  assert.equal(view(g,0).players[3].hand,undefined)
  kill(g,3,1);assert.equal(g.winner,'冷色胜利')
})

test('3v3 captains draft and deploy, alternate action units, reverse AOE and win on captain death',()=>{
  const g=create('team3v3'),c=g.competition!
  assert.equal(g.decision!.seat,4);pick(g,'draft:second')
  assert.equal(g.decision!.seat,1);assert.equal(view(g,null).competition!.pool.filter(s=>s.hero).length,16)
  until(g,()=>Object.keys(c.pending).length>0)
  assert.deepEqual(c.picks.map(q=>q.length),[0,8,0,0,8,0])
  until(g,()=>g.decision!.options.some(o=>o.id==='opening:1'))
  assert.ok(view(g,null).players.every(p=>!!p.hero))
  for(const i of [1,4])assert.equal(g.players[i].maxHp,heroesForRuleset(g.ruleset).find(h=>h.name===g.players[i].hero)!.hp+1)
  pick(g,'opening:1');assert.equal(g.active,1)
  g.players[1].hero='曹操';g.players[0].hero='曹操'
  assert.equal(skill(g,1,'护驾'),true);assert.equal(skill(g,0,'护驾'),false)
  clear(g);nextTeamTurn(g,1);pick(g,'unit:3')
  assert.equal(g.active,3);assert.equal(c.partner,5)
  clear(g);nextTeamTurn(g,3);settle(g);assert.equal(g.active,5)
  c.acted=[0,1,2,3,4,5];clear(g);nextTeamTurn(g,5);assert.equal(g.round,2);assert.equal(g.decision!.seat,1)
  clear(g);g.active=0
  const id=give(g,0,'南蛮入侵');play(g,id);pick(g,'direction:1')
  const use=g.events?.findLast(e=>e.label==='南蛮入侵'&&e.targets?.length)
  assert.deepEqual(use?.targets,[5,4,3,2,1])
  const before=g.players[3].hand.length
  kill(g,0,3);assert.equal(g.winner,null);assert.equal(g.players[3].hand.length,before+3)
  kill(g,1,3);assert.equal(g.winner,'暖色胜利')
})

test('two commanders control only their three seats, including captain-only draft decisions',async()=>{
  const r=makeRoom('CHIEFS','a',{name:'甲',size:6,mode:'team3v3',dualCommand:true},0)
  const cmd=(uid:string,b:Record<string,unknown>)=>change(r,uid,b,'test',0)
  await cmd('b',{op:'join',name:'乙'})
  await cmd('a',{op:'seat',index:0,kind:'human'});await cmd('b',{op:'seat',index:3,kind:'human'})
  await cmd('a',{op:'start'})
  const d=project(r,'b',null).decision!
  assert.equal(d.seat,4);assert.equal(project(r,'a',null).decision,null)
  await assert.rejects(()=>cmd('a',{op:'act',decisionId:d.id,optionId:'draft:second'}))
  await cmd('b',{op:'act',decisionId:d.id,optionId:'draft:second'})
  assert.equal(project(r,'a',null).controlledSeat,1)
})
