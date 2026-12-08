import {InferenceSession,ints,floats} from './local-onnx'
import modelURL from './practice-assets/review-v2.onnx?url'
import type {ReviewObservation} from '../../lib/replay'
let model:Promise<InferenceSession>|undefined

export async function evaluateStep(obs:ReviewObservation){
  const session=await (model??=InferenceSession.create(modelURL,{executionProviders:['wasm']}).catch(e=>{model=undefined;throw e}))
  const feed={global_feats:floats(obs.global,[1,40]),seat_ints:ints(obs.seatInts,[1,8,9]),
    seat_floats:floats(obs.seatFloats,[1,8,16]),hand_ints:ints(obs.hand,[1,16,4]),event_ints:ints(obs.events,[1,48,6]),
    omni_seat_floats:floats(obs.omni,[1,8,12])}
  try{
    const result=await session.run(feed)
    try{return {value:Number(result.value.data[0]),beliefs:Array.from(result.beliefs.data as Float32Array)}}
    finally{Object.values(result).forEach(t=>t.dispose())}
  }finally{Object.values(feed).forEach(t=>t.dispose())}
}
