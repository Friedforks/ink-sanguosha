import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame} from '../engine'
import {encodePracticeV3} from './observation-v3'
import {createPracticeChannel,practiceFrame,type PracticeRequest,type PracticeReply} from './inference-channel'
import {oncePerDecision} from './menu-policy'

function sample(){
  return createGame(['甲','乙','丙','丁','戊'],2504,'all','random','identity',0,undefined,'mobile')
}
const frame=practiceFrame(encodePracticeV3(sample()))
const logits=(n:number)=>new Float32Array([n])
class TestWorker {
  terminated=false
  requests:PracticeRequest[]=[]
  onmessage?:(message:{data:PracticeReply})=>void
  onerror?:()=>void
  postMessage(item:PracticeRequest){this.requests.push(item)}
  reply(index:number,n:number){
    const item=this.requests[index]
    this.onmessage!({data:{id:item.id,logits:logits(n)}})
  }
  terminate(){this.terminated=true}
  asWorker(){return this as unknown as Worker}
}

test('练习 Worker · 单通道复用、逆序回传和重复回包，不发送房间或操作标签',async()=>{
  const w=new TestWorker()
  let created=0
  const channel=createPracticeChannel(()=>{created++;return w.asWorker()},async()=>{throw Error('unexpected fallback')})
  assert.equal(created,0)
  const a=channel.score('identity',frame)
  const b=channel.score('kingdoms',frame)
  assert.equal(created,1)
  assert.equal(w.requests.length,2)
  assert.deepEqual(Object.keys(w.requests[0]).sort(),['frame','id','url'])
  assert.deepEqual(Object.keys(w.requests[0].frame).sort(),['eventInts','globalFeats','handInts','numOptions','optFloats','optInts','seatFloatDim','seatFloats','seatIntDim','seatInts'])
  assert.notEqual(w.requests[0].id,w.requests[1].id)
  w.reply(1,9)
  w.reply(1,3)
  w.reply(0,2)
  assert.deepEqual(await Promise.all([a,b]),[logits(2),logits(9)])
  channel.reset()
  assert.ok(w.terminated)
})

test('练习 Worker · 切局复位拒收旧回复、迟到异常与被取消的待处理结果',async()=>{
  const old=new TestWorker(),current=new TestWorker()
  let started=0
  const channel=createPracticeChannel(()=>(started++?current:old).asWorker(),async()=>logits(-1))
  const stale=channel.score('identity',frame)
  channel.reset()
  await assert.rejects(stale,/reset/)
  const live=channel.score('identity',frame)
  old.reply(0,1)
  old.onerror!()
  current.reply(0,2)
  assert.deepEqual(await live,logits(2))
  assert.equal(started,2)
  assert.equal(current.terminated,false)
  channel.reset()
  const g=sample(),controller=new AbortController()
  let finish!:(value:string)=>void
  let count=0
  const choose=oncePerDecision(async(_,signal)=>{
    count++
    if(signal){
      const id=await new Promise<string>(resolve=>{finish=resolve})
      if(signal.aborted)throw Error('aborted')
      return id
    }
    return 'new'
  })
  const staleChoice=choose(g,controller.signal)
  controller.abort()
  const newChoice=choose(g)
  finish('old')
  await assert.rejects(staleChoice,/aborted/)
  assert.equal(await newChoice,'new')
  assert.strictEqual(choose(g),newChoice)
  assert.equal(count,2)
})

test('练习 Worker · 不支持、超时和发送失败均走原模型，失联重试后不再重复创建',async()=>{
  for(const kind of ['absent','timeout','error','postFailure']){
    const w=new TestWorker()
    let started=0,local=0
    if(kind==='postFailure')w.postMessage=()=>{throw Error('send failed')}
    const channel=createPracticeChannel(()=>{
      started++
      if(kind==='absent')throw Error('not supported')
      return w.asWorker()
    },async(url,f)=>{local++;assert.strictEqual(f,frame);return logits(url==='identity'?5:8)},kind==='timeout'?15:2000)
    const first=channel.score('identity',frame)
    const second=channel.score('kingdoms',frame)
    if(kind==='error')w.onerror!()
    assert.deepEqual(await Promise.all([first,second]),[logits(5),logits(8)])
    assert.deepEqual(await channel.score('identity',frame),logits(5))
    assert.equal(started,1)
    assert.equal(local,3)
    channel.reset()
  }
})

test('练习 Worker · 取消后不触发兼容推理，其他同桌请求仍能完成', async () => {
  const w = new TestWorker(), canceled = new AbortController()
  let local = 0
  const channel = createPracticeChannel(() => w.asWorker(), async () => { local++; return logits(4) })
  const first = channel.score('identity', frame, canceled.signal)
  const second = channel.score('identity', frame)
  canceled.abort()
  await assert.rejects(first, /reset/)
  assert.equal(w.terminated, false)
  w.reply(0, 2)
  w.reply(1, 3)
  assert.deepEqual(await second, logits(3))
  assert.equal(local, 0)
  await assert.rejects(channel.score('identity', frame, canceled.signal), /reset/)
  assert.equal(w.requests.length, 2)
  const later = new AbortController()
  const pending = channel.score('identity', frame, later.signal)
  w.onerror!()
  later.abort()
  await assert.rejects(pending, /reset/)
  assert.equal(local, 0)
})

test('练习 Worker · 兼容路径永久 pending 会超时释放，切局恢复 Worker，迟到回包无效', async () => {
  const w = new TestWorker()
  let downloads = 0, attempts = 0, stopped = 0
  let finish!: (scores: Float32Array) => void
  const channel = createPracticeChannel(() => {
    if (++attempts === 1) throw Error('worker startup failed')
    return w.asWorker()
  }, async (_url, _frame, signal) => {
    downloads++
    signal.addEventListener('abort', () => stopped++, { once: true })
    return new Promise<Float32Array>(resolve => { finish = resolve })
  }, 15)
  await assert.rejects(channel.score('identity', frame), /timeout/)
  assert.equal(stopped, 1)
  const pending = channel.score('identity', frame)
  channel.reset()
  await assert.rejects(pending, /reset/)
  assert.equal(stopped, 2)
  channel.recoverWorker()
  const next = channel.score('identity', frame)
  finish(logits(8))
  w.reply(0, 2)
  assert.deepEqual(await next, logits(2))
  assert.equal(downloads, 2)
  assert.equal(attempts, 2)
  channel.reset()
})

test('练习 Worker · 失联后同一局避免重复启动，下一局重试，健康实例继续复用', async () => {
  const w = new TestWorker()
  let attempts = 0
  const channel = createPracticeChannel(() => {
    if (++attempts === 1) throw Error('temporary startup failure')
    return w.asWorker()
  }, async () => logits(7))
  assert.deepEqual(await channel.score('identity', frame), logits(7))
  assert.deepEqual(await channel.score('identity', frame), logits(7))
  channel.recoverWorker()
  const next = channel.score('identity', frame)
  w.reply(0, 8)
  assert.deepEqual(await next, logits(8))
  channel.recoverWorker()
  const last = channel.score('identity', frame)
  w.reply(1, 9)
  assert.deepEqual(await last, logits(9))
  assert.equal(attempts, 2)
  channel.reset()
})

test('练习 Worker · 重开时取消最后一条请求仍复用热模型，忽略该局的迟到回复', async () => {
  const worker = new TestWorker(), abort = new AbortController()
  let starts = 0, fallback = 0
  const channel = createPracticeChannel(() => { starts++; return worker.asWorker() }, async () => { fallback++; return logits(-1) })
  const old = channel.score('duel1v1', frame, abort.signal)
  abort.abort()
  await assert.rejects(old, /reset/)
  channel.recoverWorker()
  const live = channel.score('duel1v1', frame)
  worker.reply(0, 42)
  worker.reply(1, 12)
  assert.deepEqual(await live, logits(12))
  assert.equal(starts, 1)
  assert.equal(fallback, 0)
  assert.equal(worker.terminated, false)
  channel.reset()
})
