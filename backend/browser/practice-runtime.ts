import {InferenceSession,ints,floats} from './local-onnx'
import type {PracticeFrame} from '../../game/practice/inference-channel'

// Standard and identity share one local file. Cache by URL, not mode.
// Rejected downloads must not poison subsequent offline retries.
type ActiveSession = { ready: Promise<InferenceSession>; users: number }
const sessions = new Map<string, ActiveSession>()

export async function runPracticeBlock(url: string, enc: PracticeFrame, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error('Practice inference cancelled')
  let current = sessions.get(url)
  if (!current) {
    current = { ready: InferenceSession.create(url, { executionProviders: ['wasm'] }), users: 0 }
    sessions.set(url, current)
  }
  const entry = current
  const evict = () => {
    if (sessions.get(url) === entry) sessions.delete(url)
  }
  entry.users++
  signal?.addEventListener('abort', evict, { once: true })
  try {
    const session = await entry.ready
    if (signal?.aborted) throw new Error('Practice inference cancelled')
    return await score(session, enc)
  } catch (err) {
    evict()
    throw err
  } finally {
    signal?.removeEventListener('abort', evict)
    if (--entry.users === 0 && sessions.get(url) !== entry) {
      void entry.ready.then(session => session.release()).catch(() => {})
    }
  }
}

async function score(session: InferenceSession, enc: PracticeFrame) {
  const inputs={
    global_feats:floats(enc.globalFeats,[1,40]),
    seat_ints:ints(enc.seatInts,[1,8,enc.seatIntDim]),
    seat_floats:floats(enc.seatFloats,[1,8,enc.seatFloatDim]),
    hand_ints:ints(enc.handInts,[1,16,4]),
    event_ints:ints(enc.eventInts,[1,48,6]),
    opt_ints:ints(enc.optInts,[1,32,7]),
    opt_floats:floats(enc.optFloats,[1,32,8]),
  }
  try {
    const output=await session.run(inputs,['logits'])
    try {
      return (output.logits.data as Float32Array).slice(0,enc.numOptions)
    }finally{
      output.logits.dispose()
    }
  }finally{
    for(const tensor of Object.values(inputs))tensor.dispose()
  }
}
