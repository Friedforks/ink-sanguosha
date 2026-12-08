import test from 'node:test'
import assert from 'node:assert/strict'
import { brushCue, combatCommands, physicalCosts } from '../app/game-ui/hooks/combat-commands'
import { visibleActor } from '../app/game-ui/public-portrait'
import type { TableFrame } from '../app/game-ui/table-motion'
import type { PublicReveal } from '../game/reveals'

const base:TableFrame={type:'card',label:'火杀',seq:20,publicOrder:38,from:0,to:1,stage:'start'}
test('attacks, guards and counterspells do not paint confirmed damage',()=>{
  assert.deepEqual([brushCue(base),brushCue({...base,label:'闪',stage:'response'}),
    brushCue({...base,label:'杀',stage:'response'}),brushCue({...base,stage:'counter',label:'无懈可击'})],
    ['fire','dodge','parry','counter'])
  assert.equal(combatCommands(base).seatHit,undefined)
  assert.equal(combatCommands({...base,type:'status',stage:'result',result:'prevented'}).combatVfx,false)
})
test('propagated damage uses the public origin and victim; an area response highlights only its target',()=>{
  const beat=combatCommands({...base,type:'damage',stage:undefined,from:0,to:5,chainOrigin:1,nature:'thunder'})
  assert.deepEqual([beat.cue,beat.chainPulse,beat.seatHit],['impact-thunder',[1,5],5])
  assert.equal(brushCue({...base,label:'万箭齐发',type:'status',stage:'target'}),'arrows-target')
  assert.equal(combatCommands({...base,label:'洛神',type:'skill'}).cutIn,true)
})
test('a real hand source requires a unique adjacent public cost for this seat and kind of play',()=>{
  const row:PublicReveal={seq:9,publicOrder:39,group:9,step:'use',seat:0,title:'火杀',
    cards:[{id:17,name:'火杀',suit:'红桃',rank:4}]}
  assert.deepEqual(physicalCosts(base,[row]),[17])
  for (const rows of [[{...row,step:'show' as const}],[{...row,publicOrder:37},row],[{...row,seat:1}],[{...row,publicOrder:41}]])
    assert.deepEqual(physicalCosts(base,rows),[])
  assert.deepEqual(physicalCosts({...base,publicOrder:undefined},[row]),[])
})
test('a cut-in cannot request a concealed kingdom portrait or advertise its faction',()=>{
  const p={seat:0,hero:'刘备',faction:'蜀',kingdom:{head:'刘备',headShown:false,deputy:'关羽',deputyShown:false}}
  assert.deepEqual(visibleActor(p,'武圣'),{name:'1号席',faction:''})
  const exposed=visibleActor({...p,kingdom:{...p.kingdom,deputyShown:true}},'武圣')
  assert.equal(exposed?.name,'关羽')
  assert.match(exposed?.portrait ?? '',/\.webp$/)
})

