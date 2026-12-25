import type {Game} from '../types'
import {MAX_OPTIONS} from './vocab-v3'

type Scorer = (menu:Game) => Promise<Float32Array>

// Keep the main-thread fallback responsive during a long free draft. Ordinary
// single-pass decisions, including Worker replies, need no extra timer.
function yieldToTable(){
  const tasks=(globalThis as {scheduler?:{yield?:()=>Promise<void>}}).scheduler
  return tasks?.yield?.()??new Promise<void>(resolve=>setTimeout(resolve,0))
}

/** Candidate attention makes scores depend on their neighbours. Rank within
 * balanced groups, then score all finalists together. Never compare raw scores
 * between groups, including the short last group. Keep original option indices
 * to preserve ties and to let the response guard read the right payment. */
export async function rankPracticeMenu(g:Game,score:Scorer,blocked?:ReadonlySet<string>){
  const d=g.decision
  if(!d?.options.length)throw new Error('No pending practice menu')
  const opts=d.options
  let rows=opts.map((_,i)=>i)
  if(blocked?.size)rows=rows.filter(i=>opts[i].id==='end'||!blocked.has(opts[i].id))
  if(!rows.length)throw new Error('No legal practice choices')

  async function evaluate(ids:number[]){
    if(g.decision!==d)throw new Error('Practice menu changed')
    const menu=ids.length===opts.length?g:{...g,decision:{...d!,options:ids.map(i=>opts[i])}}
    const scores=await score(menu)
    if(g.decision!==d)throw new Error('Practice menu changed')
    for(let i=0;i<ids.length;i++)if(!Number.isFinite(scores[i]))throw new Error('Invalid practice policy score')
    return scores
  }

  const interactive=rows.length>MAX_OPTIONS&&typeof window!=='undefined'
  let sliceStart=interactive?performance.now():0
  while(rows.length>MAX_OPTIONS){
    const groups=Math.ceil(rows.length/MAX_OPTIONS)
    const keep=Math.max(1,Math.floor(MAX_OPTIONS/groups))
    const next:number[]=[]
    for(let i=0;i<groups;i++){
      const group=rows.slice(Math.floor(i*rows.length/groups),Math.floor((i+1)*rows.length/groups))
      const scores=await evaluate(group)
      const order=group.map((_,j)=>j).sort((a,b)=>scores[b]-scores[a]||a-b)
      for(const j of order.slice(0,keep))next.push(group[j])
      if(interactive&&performance.now()-sliceStart>=5){
        await yieldToTable()
        sliceStart=performance.now()
      }
    }
    rows=next.sort((a,b)=>a-b)
  }
  const last=await evaluate(rows)
  const logits=new Float32Array(opts.length).fill(-Infinity)
  let best=rows[0]
  for(let j=0;j<rows.length;j++){
    const i=rows[j]
    logits[i]=last[j]
    if(logits[i]>logits[best])best=i
  }
  return {choice:opts[best].id,logits}
}

/** Re-renders and repeated clicks can request the same decision again before
 * inference returns. Run once per game and decision, but allow a failed retry. */
export function oncePerDecision(run:(g:Game,signal?:AbortSignal)=>Promise<string>){
  const pending=new WeakMap<Game,{menu:Game['decision'];result:Promise<string>;signal?:AbortSignal}>()
  return (g:Game,signal?:AbortSignal)=>{
    const prior=pending.get(g)
    const menu=g.decision
    if(prior&&prior.menu===menu&&!prior.signal?.aborted)return prior.result
    const result=run(g,signal).catch(err=>{
      if(pending.get(g)?.result===result)pending.delete(g)
      throw err
    })
    pending.set(g,{menu,result,signal})
    return result
  }
}
