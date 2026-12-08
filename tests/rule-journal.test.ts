import test from 'node:test'
import assert from 'node:assert/strict'
import {appendStep,stateHash,verifyRuleFile,type RecordedStep,type RuleFile} from '../backend/rule-journal'
import {getDecision} from '../game/engine'
import {cardBatch,validBatch} from '../game/multi-cards'
import {currentStargaze} from '../game/skill-ui'
import {withRuleWords} from '../game/rule-random'
import {makeRoom,defaultOption} from '../server/room'
import {ruleTransition,observeRules,type Actor,type RuleAction} from '../server/rule-transition'
import type {TableMode} from '../game/room-rules'

test('100 局完整规则重演：私有随机字、初态、合法动作与终局摘要',t=>{
  const modes:[TableMode,number][]=[['identity',5],['military8',8],['kingdoms',8],['duel1v1',2],['team2v2',4],['team3v3',6],['standard',5]]
  let actions=0,batches=0,layouts=0,intents=0,timeouts=0
  for(let run=0;run<100;run++){
    const [mode,size]=modes[run%modes.length]
    const names=Array.from({length:size},(_,i)=>'复核'+i)
    const free=run===0
    const r=makeRoom('ABCDE2','host',{mode,size,draftMode:free?'free':'random'},0)
    const steps:RecordedStep[]=[]
    let entropy=796427+run*8913,select=73117+run*37
    const roll=()=>{select=(Math.imul(select,1664525)+1013904223)>>>0;return select/2**32}
    observeRules(r,(row,game)=>{steps.push(appendStep(r,row,game)!)})
    function apply(action:RuleAction,by:Actor){
      r.game=withRuleWords(()=>{
        entropy^=entropy<<13;entropy^=entropy>>>17;entropy^=entropy<<5;return entropy>>>0
      },()=>ruleTransition(r,action,by))
      assert.ok(r.game)
      if(r.game.memory&&r.game.memory.rows.length>96){r.game.memory.archived+=r.game.memory.rows.length;r.game.memory.rows=[]}
    }
    apply({op:'start',names,ruleset:'standard',draft:free?'free':'random',mode,counter:0},'automatic')
    let turn=0
    while(!r.game!.winner){
      assert.ok(++turn<20000,mode+' '+run+' exceeded action budget')
      const g=r.game!,d=getDecision(g)!
      if(turn%79===0)r.game=JSON.parse(JSON.stringify(g))
      const base={id:d.id,seat:d.seat}
      const c=g.competition
      if(mode==='team2v2'&&c?.pending[d.seat]&&!c.intents?.[d.seat]){
        apply({op:'intent',...base,hero:c.picks[d.seat][0]},'human');intents++
      }
      const layout=currentStargaze(g),batch=cardBatch(g)
      if(layout){apply({op:'layout',...base,layout:{top:layout.top.slice().reverse(),bottom:layout.bottom}},'human');layouts++;continue}
      if(batch&&batch.kind==='discardOne'){
        const ids=batch.ui.cards.slice(0,batch.ui.min).map(c=>c.id)
        if(ids.length&&validBatch(batch.ui,ids)){apply({op:'batch',...base,cards:ids},'human');batches++;continue}
      }
      const zhuge=free&&d.options.find(o=>o.id==='hero:诸葛亮')
      const timed=turn%37===0
      const choice=zhuge?zhuge.id:timed?defaultOption(d):d.options[Math.floor(roll()*d.options.length)].id
      if(timed)timeouts++
      apply({op:'act',...base,choice},timed?'timeout':'human')
    }
    const doc:RuleFile={format:'ink-rules',version:1,winner:r.game!.winner!,digest:r.ruleJournal!.digest,steps}
    const result=verifyRuleFile(JSON.parse(JSON.stringify(doc)))
    assert.equal(result.state,stateHash(r.game!));actions+=result.actions
    if(run===0){
      assert.throws(()=>verifyRuleFile({...doc,steps:steps.slice(0,-1)}))
      assert.throws(()=>verifyRuleFile({...doc,steps:[{...steps[0],words:[]},...steps.slice(1)]}))
      assert.throws(()=>verifyRuleFile({...doc,steps:[{...steps[0],engine:'different'},...steps.slice(1)]}))
    }
  }
  assert.ok(batches>0&&layouts>0&&intents>0&&timeouts>0)
  t.diagnostic(JSON.stringify({matches:100,actions,batches,layouts,intents,timeouts}))
})
