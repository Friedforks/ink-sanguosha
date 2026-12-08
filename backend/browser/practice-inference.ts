import {InferenceSession,ints,floats} from './local-onnx'
import modelURL from './practice-assets/identity.onnx?url'
import {allocBatchBuffers,encodeDecisionInto} from '../../game/practice/observation'
import type {Game} from '../../game/engine'

let loaded:Promise<InferenceSession>|undefined

export async function neuralChoice(g:Game){
  const session=await (loaded??=InferenceSession.create(modelURL,{executionProviders:['wasm']}))
  const buf=allocBatchBuffers(1)
  const {numOptions,optionIds}=encodeDecisionInto(g,buf,0)
  const inputs={
    global_feats:floats(buf.globalFeats,[1,40]),seat_ints:ints(buf.seatInts,[1,8,9]),
    seat_floats:floats(buf.seatFloats,[1,8,16]),hand_ints:ints(buf.handInts,[1,16,4]),
    event_ints:ints(buf.eventInts,[1,48,6]),opt_ints:ints(buf.optInts,[1,32,7]),opt_floats:floats(buf.optFloats,[1,32,4])
  }
  const output=await session.run(inputs,['logits'])
  try {
    const logits=output.logits.data as Float32Array
    let best=0
    for(let i=1;i<numOptions;i++)if(logits[i]>logits[best])best=i
    return optionIds[best]
  }finally{
    for(const tensor of [...Object.values(inputs),...Object.values(output)])tensor.dispose()
  }
}
