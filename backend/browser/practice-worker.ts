import {runPracticeBlock} from './practice-runtime'
import type {PracticeReply,PracticeRequest} from '../../game/practice/inference-channel'

const channel=self as unknown as {
  onmessage:(event:MessageEvent<PracticeRequest>)=>void
  postMessage:(message:PracticeReply)=>void
}

// The WASM backend is single-threaded. Keep concurrent callers in order.
let tail=Promise.resolve()
channel.onmessage=({data:{id,url,frame}})=>{
  tail=tail.then(async()=>{
    try{
      const logits=await runPracticeBlock(url,frame)
      channel.postMessage({id,logits})
    }catch{
      channel.postMessage({id})
    }
  })
}