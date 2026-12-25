/** Local port of V16 Inverse. Bind the returned state to one match and
 * one seat. It belongs in the server's private room payload, never the view.
 * No RNG, game history, player names, other hands or true assignments are saved.
 */
import {chooseMode} from './modes'
import {view,getDecision,type Game} from '../../game/engine'
import {newActor as legacy} from './v13-keep'
import {chooseRetainedOption} from './v7-retained'
import {chooseAdapted,resume,pause,type MenuMemory,type Infer} from './v8-core'
import {Ledger} from './v9-memory-features'
import {makeInfer} from './v10-mirror'
import {saveTerms,loadTerms} from './v10-density'
import {Observer,utility} from './v16-inverse-features'
import {Update} from './v16-inverse'
import {adaptAction,adaptDraft,type V16Adapter} from './v16-adapter'
import {tableModes,type TableMode} from '../../game/room-rules'
import {makeAdapter,type MobileWeights} from './mobile-policy'
import weightData from './mobile-weights.json'

export type {V16Adapter} from './v16-adapter'

// Evaluation can load a single mode, but a production release must include
// the contextual action heads for every playable mode before exposing a run.
const weights=weightData as MobileWeights
const modes=Object.keys(tableModes) as TableMode[]
if(Object.keys(weights.modes).length!==modes.length||modes.some(mode=>weights.modes[mode]?.act?.context?.version!==1))
  throw Error('Incomplete V16 production policy')
const releaseAdapter=makeAdapter(weights)
export const inverseModelRun=weights.run

export type InverseState={
  version:16
  seat:number
  menu?:MenuMemory
  ledger?:ReturnType<Ledger['save']>
  terms?:ReturnType<typeof saveTerms>
  observer?:ReturnType<Observer['save']>
  adjust?:ReturnType<Update['save']>
}

export function chooseInverse(g:Game,saved?:InverseState):{id:string,state:InverseState}{
  return chooseInverseWith(g,saved,releaseAdapter)
}

/** No adapter means the original V16 policy, suitable for paired evaluation. */
export function chooseInverseWith(g:Game,saved?:InverseState,adapter?:V16Adapter):{id:string,state:InverseState}{
  if(g.mode!=='military8'||g.players.length!==8||g.ruleset!=='all'||g.draftMode!=='random')
    return chooseMode(g,saved,adapter)
  const d=getDecision(g)
  if(!d?.options.length||g.winner)throw Error('Expected a live decision')
  const s=d.seat
  if(saved&&(saved.version!==16||saved.seat!==s))throw Error('Invalid V16 state for seat')
  const state:InverseState=saved??{version:16,seat:s}
  if(d.options.length===1)return {id:d.options[0].id,state}
  const hero=d.options[0].id.startsWith('hero:')
  const a=legacy('redirect')
  if(g.phase==='选将'||hero||d.options[0].id.startsWith('faction:')){
    const x=chooseRetainedOption(g,'single')
    if(!hero)return {id:x,state:{version:16,seat:s}}
    const b=view(g,s,false)
    return {id:adaptDraft(adapter,b,d,a.draft!(b,d,x)),state:{version:16,seat:s}}
  }
  const ledger=Ledger.restore(state.ledger)
  loadTerms(ledger,s,state.terms)
  resume(g,s,state.menu)
  const role=g.players[s].role
  const court=role==='主公'||role==='忠臣'
  const history=court?Observer.restore(ledger,state.observer):undefined
  const adjust=court?Update.restore(state.adjust):undefined
  const infer:Infer=history&&adjust?(b,i,prior)=>{
    const {q,shots}=history.observe(b,i)
    const ids=b.players.filter(p=>p.alive&&p.seat!==i&&p.role!=='主公').map(p=>p.seat)
    return utility(b,i,prior,adjust.update(q,shots,ids,b))
  }:makeInfer(ledger)
  const id=chooseAdapted(g,c=>adaptAction(adapter,c,a.pick(c),g.decision?.skillContext),infer)
  if(!d.options.some(o=>o.id===id))throw Error('V16 returned an illegal option')
  return {id,state:{version:16,seat:s,menu:pause(g,s),ledger:ledger.save(),
    terms:saveTerms(ledger),observer:history?.save(),adjust:adjust?.save()}}
}
