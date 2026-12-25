import type {PracticeV3Observation} from './observation-v3'

// A worker needs actor inputs only. Do not structured-clone Game, private
// decisions, action labels, internal IDs, or other seats' observations.
export type PracticeFrame=Omit<PracticeV3Observation,'optionIds'|'seat'>
export type PracticeRequest={id:number;url:string;frame:PracticeFrame}
export type PracticeReply={id:number;logits?:Float32Array}
export function practiceFrame(x:PracticeV3Observation):PracticeFrame{
  const {globalFeats,seatInts,seatFloats,seatIntDim,seatFloatDim,handInts,eventInts,optInts,optFloats,numOptions}=x
  return {globalFeats,seatInts,seatFloats,seatIntDim,seatFloatDim,handInts,eventInts,optInts,optFloats,numOptions}
}

type Pending = { resolve: (scores: Float32Array) => void; reject: (err: Error) => void }

/** One lazy channel for all practice modes. Keep a JS copy of the tensors for
 * the compatibility path. A hung fallback must not block the next game. */
export function createPracticeChannel(
  start: () => Worker,
  fallback: (url: string, frame: PracticeFrame, signal: AbortSignal) => Promise<Float32Array>,
  timeout = 15000,
) {
  let worker: Worker | undefined
  let disabled = false, sequence = 0, generation = 0
  const pending = new Map<number, Pending>()
  const local = new Set<() => void>()
  const stopped = () => new Error('Practice inference reset')

  function disconnect(active: Worker) {
    if (active !== worker) return
    worker = undefined
    active.terminate()
    for (const item of pending.values()) item.reject(new Error('Practice worker unavailable'))
    pending.clear()
  }
  function fail(active: Worker) {
    if (active !== worker) return
    disabled = true
    disconnect(active)
  }
  function connect() {
    const active = start()
    worker = active
    active.onmessage = ({ data }: MessageEvent<PracticeReply>) => {
      if (active !== worker) return
      const item = pending.get(data?.id)
      if (!item) return
      if (!(data.logits instanceof Float32Array)) { fail(active); return }
      item.resolve(data.logits)
    }
    active.onerror = active.onmessageerror = () => fail(active)
    return active
  }
  function reset() {
    generation++
    if (worker) disconnect(worker)
    for (const stop of local) stop()
    disabled = false
  }
  function recoverWorker() {
    // Retry support on a new game. A healthy worker keeps its hot sessions.
    disabled = false
  }
  function scoreLocal(url: string, frame: PracticeFrame, signal?: AbortSignal) {
    return new Promise<Float32Array>((resolve, reject) => {
      const controller = new AbortController()
      const finish = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
        local.delete(cancel)
      }
      const cancel = () => {
        finish()
        controller.abort()
        reject(stopped())
      }
      const timer = setTimeout(() => {
        finish()
        controller.abort()
        reject(new Error('Practice inference timeout'))
      }, timeout)
      if (signal?.aborted) return cancel()
      signal?.addEventListener('abort', cancel, { once: true })
      local.add(cancel)
      try {
        fallback(url, frame, controller.signal).then(
          output => { finish(); resolve(output) },
          error => { finish(); reject(error) },
        )
      } catch (err) { finish(); reject(err) }
    })
  }
  async function score(url: string, frame: PracticeFrame, signal?: AbortSignal) {
    const token = generation
    const check = () => {
      if (token !== generation || signal?.aborted) throw stopped()
    }
    check()
    if (!disabled) {
      try {
        const active = worker ?? connect()
        const id = ++sequence
        const logits = await new Promise<Float32Array>((resolve, reject) => {
          const timer = setTimeout(() => fail(active), timeout)
          const finish = () => {
            clearTimeout(timer)
            signal?.removeEventListener('abort', cancel)
            pending.delete(id)
          }
          const cancel = () => {
            finish()
            reject(stopped())
            // A healthy Worker keeps already loaded weights between games.
            // Late replies are ignored because finish removed this request id.
          }
          if (signal?.aborted) return cancel()
          signal?.addEventListener('abort', cancel, { once: true })
          pending.set(id, {
            resolve: output => { finish(); resolve(output) },
            reject: error => { finish(); reject(error) },
          })
          try { active.postMessage({ id, url, frame } satisfies PracticeRequest) }
          catch { fail(active) }
        })
        check()
        return logits
      } catch {
        check()
        disabled = true
      }
    }
    const output = await scoreLocal(url, frame, signal)
    check()
    return output
  }
  return { score, reset, recoverWorker }
}
