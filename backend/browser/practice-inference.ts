import {InferenceSession,ints,floats} from './local-onnx'
import identityURL from './practice-assets/identity.onnx?url'
import military8URL from './practice-assets/military8.onnx?url'
import kingdomsURL from './practice-assets/kingdoms.onnx?url'
import duel1v1URL from './practice-assets/duel1v1.onnx?url'
import team2v2URL from './practice-assets/team2v2.onnx?url'
import team3v3URL from './practice-assets/team3v3.onnx?url'
import {encodePracticeV3} from '../../game/practice/observation-v3'
import {guardPracticeResponse} from '../../game/practice/response-guard'
import type {Game} from '../../game/engine'

const modeURLs:Record<string,string>={
  identity:identityURL,
  standard:identityURL,
  military8:military8URL,
  kingdoms:kingdomsURL,
  duel1v1:duel1v1URL,
  team2v2:team2v2URL,
  team3v3:team3v3URL,
}

const sessions:Record<string,Promise<InferenceSession>|undefined>={}

type CancelGuard={sig:string;lastPlay:string|null;blocked:Set<string>;counts:Record<string,number>}
const cancelGuards=new Map<string,CancelGuard>()

export async function neuralChoice(g:Game){
  const rawMode=g.mode??'identity'
  const key=modeURLs[rawMode]?rawMode:'identity'
  const url=modeURLs[key]
  const session=await (sessions[key]??=InferenceSession.create(url,{executionProviders:['wasm']}))
  const enc=encodePracticeV3(g)
  const d=g.decision!
  const sp=g.players[d.seat]
  const stateSig=`${g.turns}|${d.seat}|${sp.hp}|${sp.hand.join(',')}|${sp.equip.join(',')}|${sp.kingdom?.headShown?1:0}|${sp.kingdom?.deputyShown?1:0}`
  const gKey=`${rawMode}:${d.seat}`
  let guard=cancelGuards.get(gKey)
  if(!guard||guard.sig!==stateSig){
    guard={sig:stateSig,lastPlay:null,blocked:new Set(),counts:{}}
    cancelGuards.set(gKey,guard)
    if(cancelGuards.size>64)cancelGuards.clear()
  }
  const hasEnd=enc.optionIds.includes('end')
  if(hasEnd){
    let validCnt=0
    for(let k=0;k<enc.numOptions;k++){
      const oid=enc.optionIds[k]
      if(oid!=='end'&&guard.blocked.has(oid))enc.optFloats[k*8]=0
      else validCnt++
    }
    if(validCnt===0)for(let k=0;k<enc.numOptions;k++)enc.optFloats[k*8]=1
  }
  const inputs={
    global_feats:floats(enc.globalFeats,[1,40]),
    seat_ints:ints(enc.seatInts,[1,8,enc.seatIntDim]),
    seat_floats:floats(enc.seatFloats,[1,8,enc.seatFloatDim]),
    hand_ints:ints(enc.handInts,[1,16,4]),
    event_ints:ints(enc.eventInts,[1,48,6]),
    opt_ints:ints(enc.optInts,[1,32,7]),
    opt_floats:floats(enc.optFloats,[1,32,8]),
  }
  const output=await session.run(inputs,['logits'])
  try {
    const logits=output.logits.data as Float32Array
    let best=-1
    for(let i=0;i<enc.numOptions;i++){
      if(hasEnd&&enc.optionIds[i]!=='end'&&guard.blocked.has(enc.optionIds[i]))continue
      if(best<0||logits[i]>logits[best])best=i
    }
    if(best<0)best=0
    const choice=guardPracticeResponse(g,enc.optionIds[best],logits)
    if(hasEnd){
      if(choice!=='end'){
        const c=(guard.counts[choice]??0)+1
        guard.counts[choice]=c
        guard.lastPlay=choice
        if(c>=2)guard.blocked.add(choice)
      }else{
        guard.lastPlay=null
      }
    }else if((choice==='cancel'||choice==='pass'||choice==='done')&&guard.lastPlay){
      guard.blocked.add(guard.lastPlay)
      guard.lastPlay=null
    }
    return choice
  }finally{
    for(const tensor of Object.values(inputs))tensor.dispose()
    output.logits.dispose()
  }
}
