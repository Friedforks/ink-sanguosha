import test from 'node:test'
import assert from 'node:assert/strict'
import {act,createGame,getDecision,view,type Game} from '../game/engine'
import {tableModes,validModeSize,type TableMode} from '../game/room-rules'
import {chooseInverse,chooseInverseWith,inverseModelRun,type InverseState} from '../server/inverse'
import {makeAdapter,type MobileWeights} from '../server/inverse/mobile-policy'
import promoted from '../server/inverse/mobile-weights.json'
import {supportsInverse} from '../lib/inverse-model'
import {inverseChoice} from '../backend/browser/practice-inverse'

const copy=<T>(value:T):T=>JSON.parse(JSON.stringify(value))
const modes=Object.keys(tableModes) as TableMode[]
function deal(mode:TableMode,size:number,free=false,seed=17492+size){
  const names=Array.from({length:size},(_,i)=>'hidden-alias-'+i)
  return createGame(names,seed,'all',free?'free':'random',mode,0,undefined,
    mode==='duel1v1'||mode==='team2v2'?'classic':'mobile')
}

test('V16 mode and size matrix agrees with all seven rule entry points',()=>{
  assert.equal(modes.length,7)
  for(const mode of modes)for(let size=1;size<=9;size++){
    const legal=validModeSize(mode,size)
    assert.equal(supportsInverse({mode,size,ruleset:'all',draftMode:'random'}),legal,mode+' '+size)
    if(!legal)continue
    const g=deal(mode,size)
    const d=getDecision(g)!
    assert.ok(d.options.some(o=>o.id===chooseInverse(g).id))
    assert.throws(()=>chooseInverse(g,{version:16,seat:(d.seat+1)%size}))
    assert.throws(()=>chooseInverse({...g,decision:null}))
  }
})

test('the promoted adapter changes a draft and a live decision in every mode, including browser practice',()=>{
  const weights=promoted as MobileWeights
  assert.equal(weights.run,inverseModelRun)
  assert.deepEqual(Object.keys(weights.modes).sort(),[...modes].sort())
  const reference=makeAdapter(weights)
  for(const [mode,size,seed] of [
    ['identity',5,9372],['military8',8,9372],['standard',5,9373],['kingdoms',4,9372],
    ['duel1v1',2,9373],['team2v2',4,9373],['team3v3',6,9374],
  ] as const){
    const context=weights.modes[mode]!.act.context!
    assert.equal(context.version,1)
    assert.deepEqual(Object.keys(context.heads).sort(),['choice','play','target'])
    const g=createGame(Array.from({length:size},(_,i)=>'p'+i),seed,'all','random',mode,0,undefined,
      mode==='team2v2'?'classic':'mobile')
    const memory:Record<number,InverseState>={}
    const changed=new Set<string>()
    for(let i=0;i<150&&!g.winner&&changed.size<2;i++){
      const d=getDecision(g)!,saved=memory[d.seat]
      const move=chooseInverse(g,saved)
      assert.equal(inverseChoice(g),move.id,mode+' practice at '+i)
      const stage=g.phase==='选将'?'draft':'live'
      if(!changed.has(stage)&&move.id!==chooseInverseWith(g,saved,undefined).id){
        assert.deepEqual(move,chooseInverseWith(g,saved,reference))
        changed.add(stage)
      }
      memory[d.seat]=copy(move.state)
      act(g,d.seat,d.id,move.id)
    }
    assert.deepEqual([...changed],['draft','live'],mode+' must use both promoted paths')
  }
})

function checkPrivate(g:Game,saved?:InverseState){
  const seat=getDecision(g)!.seat
  const pov=view(g,seat,false)
  const altered=copy(g)
  // Rotate one hidden card with the deck, keeping count, publicly known
  // equipment, allied hands and the actor's options identical.
  const enemy=pov.players.findIndex((p,i)=>!p.hand&&altered.players[i].hand.length>0)
  assert.ok(enemy>=0&&altered.pile.length)
  const hand=altered.players[enemy].hand
  ;[hand[0],altered.pile[0]]=[altered.pile[0],hand[0]]
  if(g.mode==='identity'||g.mode==='standard'||g.mode==='military8'){
    const left=g.players.findIndex((p,i)=>i!==seat&&p.role!=='主公')
    const right=g.players.findIndex((p,i)=>i!==seat&&p.role!=='主公'&&p.role!==g.players[left].role)
    assert.ok(right>=0)
    const a=altered.players[left],b=altered.players[right]
    ;[a.role,b.role]=[b.role,a.role]
  }else if(g.mode==='kingdoms'){
    const pair=altered.players[enemy].kingdom!
    assert.ok(!pair.headShown&&!pair.deputyShown)
    ;[pair.head,pair.deputy]=[pair.deputy,pair.head]
  }
  assert.deepEqual(copy(view(altered,seat,false)),copy(pov))
  assert.deepEqual(chooseInverse(altered,saved&&copy(saved)),chooseInverse(g,saved&&copy(saved)))
}

for(const [mode,size,free] of [
  ['standard',5,false],['identity',6,true],['military8',8,false],['kingdoms',4,false],
  ['duel1v1',2,false],['team2v2',4,false],['team3v3',6,false],
] as const)test('V16 practice and server decisions through draft and live play: '+mode,()=>{
  const g=deal(mode,size,free)
  const saved:Record<number,InverseState>={}
  const runKey={}
  let live=0,privacy=false
  for(let i=0;i<120&&!g.winner&&live<12;i++){
    const d=getDecision(g)!
    const before=JSON.stringify(g)
    const choice=chooseInverse(g,saved[d.seat])
    assert.ok(d.options.some(o=>o.id===choice.id),mode+' '+d.prompt)
    assert.equal(choice.state.seat,d.seat)
    assert.equal(choice.state.version,16)
    assert.doesNotMatch(JSON.stringify(choice.state),/hidden-alias-|"rng"|"pile"|"cipher"/)
    assert.equal(inverseChoice(g),choice.id)
    // A multi-card action can replace the game instance. Retain per-seat
    // memory across copies and ignore duplicate callbacks for this decision.
    assert.equal(inverseChoice(copy(g),runKey),choice.id)
    assert.equal(inverseChoice(copy(g),runKey),choice.id)
    assert.equal(JSON.stringify(g),before,'policy must not mutate a live game')
    if(g.phase!=='选将'&&d.options.length>1&&g.players.some(p=>p.hand.length)){
      if(!privacy){
        checkPrivate(g,saved[d.seat])
        privacy=true
      }
      live++
    }
    saved[d.seat]=copy(choice.state)
    act(g,d.seat,d.id,choice.id)
  }
  assert.ok(privacy&&live>=1)
  assert.ok(live===12||g.winner)
})

test('V16 duel draft stays blind when the concealed pool is permuted',()=>{
  const g=deal('duel1v1',2)
  for(let step=0;step<4;step++){
    const d=getDecision(g)!
    const hidden=d.options.filter(o=>o.id.startsWith('pick-general:')&&o.label.startsWith('暗将'))
    if(hidden.length>=2){
      const altered=copy(g)
      const [a,b]=hidden.map(o=>altered.competition!.pool[Number(o.id.split(':')[1])])
      ;[a.hero,b.hero]=[b.hero,a.hero]
      assert.deepEqual(getDecision(altered),d)
      assert.deepEqual(copy(view(altered,d.seat,false)),copy(view(g,d.seat,false)))
      assert.deepEqual(chooseInverse(altered),chooseInverse(g))
      return
    }
    act(g,d.seat,d.id,d.options[0].id)
  }
  assert.fail('expected concealed generals in the duel pool')
})

for(const mode of modes)test('V16 finishes a seeded game at every supported size: '+mode,()=>{
  for(let size=2;size<=8;size++){
    if(!validModeSize(mode,size))continue
    const seed=7878+size
    const g=deal(mode,size,false,seed)
    const memory:Record<number,InverseState>={}
    // Deliberately omit room timeouts, bot fallbacks and manual rescue.
    // Round-trip only each seat's memory, as an RPC worker does on reload.
    for(let step=0;step<3000&&!g.winner;step++){
      const d=getDecision(g)
      assert.ok(d,`${mode} seed=${seed} has no pending decision at step ${step}`)
      const {state,id}=chooseInverse(g,memory[d.seat])
      assert.ok(d.options.some(o=>o.id===id),`${mode} seed=${seed} invalid action ${id}`)
      memory[d.seat]=copy(state)
      act(g,d.seat,d.id,id)
    }
    assert.ok(g.winner,`${mode} seed=${seed} did not finish, last prompt: ${g.decision?.prompt}`)
    assert.throws(()=>chooseInverse(g))
  }
})
