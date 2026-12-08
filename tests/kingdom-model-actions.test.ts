import assert from 'node:assert/strict'
import test from 'node:test'
import { give, play, run, table } from '../game/card-test-support'
import { getDecision } from '../game/engine'
import { defaultOption, makeRoom, modelScope } from '../server/room'
import { handleTable, type Store } from '../server/table'
import { modelOptions, modelDefaultOption } from '../server/kingdom-model-actions'
import { modelTable } from '../server/model-context'
import { callModel, seal, type ModelSeat } from '../server/models'

function battle() {
  const g = table(5)
  g.mode = 'kingdoms'
  const pairs = [
    ['荀彧','郭嘉','魏'], ['张飞','黄忠','蜀'], ['颜良文丑','田丰','群'],
    ['曹操','许褚','魏'], ['孙权','周瑜','吴'],
  ]
  for (const [seat, [head, deputy, side]] of pairs.entries()) {
    const shown = seat !== 4
    Object.assign(g.players[seat], {
      hero: shown ? head : '', faction: shown ? side : '', role: shown ? side : '',
      kingdom: {head, deputy, headShown:shown, deputyShown:false},
    })
  }
  return g
}

test('国战模型的必须伤害兜底优先选择可见敌方，不以队友排列顺序为准', () => {
  const g = battle()
  run(g, {k:'fireDrive', seat:0, to:2})
  const d = getDecision(g)!
  assert.match(d.prompt, /驱虎/)
  assert.deepEqual(d.options.map(o => o.targetSeat), [3,1])
  assert.equal(defaultOption(d), 'target:3')
  assert.equal(modelDefaultOption(g,d), 'target:1')

  // If neither available target has shown, neither can be identified from their actual generals.
  for (const seat of [1,3]) {
    Object.assign(g.players[seat], {hero:'', faction:'', role:''})
    g.players[seat].kingdom!.headShown = false
  }
  assert.equal(modelDefaultOption(g,d), 'target:3')
  g.mode = 'identity'
  assert.equal(modelDefaultOption(g,d), defaultOption(d))
})

test('国战模型请求标明目标关系及明置距离选项，保留合法战术选择', async () => {
  const g = battle()
  Object.assign(g.players[0], {
    hero:'', role:'', faction:'', kingdom:{head:'马超',deputy:'黄忠',headShown:false,deputyShown:false},
  })
  play(g, give(g,0,'杀'), 0)
  const d = getDecision(g)!
  const visible = modelTable(g, 0, false)
  const options = modelOptions(d, visible.kingdomPerspective)
  const target = (id:string) => options.find(o => o.id === id)?.target
  assert.equal(target('seat:1')?.relation, '若现在明置则同势力')
  assert.equal(target('seat:4')?.relation, '未确定')
  assert.equal(target('kgRange:head:2')?.relation, '异势力')
  assert.equal(target('kgRange:head:2')?.seat, 2)
  assert.deepEqual(options.map(o => o.id), d.options.map(o => o.id))
  assert.equal(modelDefaultOption(g,d), 'cancel')
  const master = btoa('01234567890123456789012345678901')
  const seat: ModelSeat = {provider:'deepseek', model:'fixture', endpoint:'https://api.deepseek.com/chat/completions',
    cipher:await seal(master,'test','test-key'), calls:0, limit:10}
  const response = await callModel(seat, master, 'test', visible, {...d,options}, false, async (_url,init) => {
    const payload = JSON.parse(String(init?.body))
    assert.match(payload.messages[0].content, /优先选已知异势力/)
    const input = JSON.parse(payload.messages[1].content)
    assert.deepEqual(input.decision.options.map((o:{id:string;label:string;target?:{seat:number}})=>[o.id,o.label,o.target?.seat]),
      options.map(o=>[o.id,o.label,o.target?.seat]))
    assert.equal(input.table.kingdomPerspective.players[input.decision.options.find((o:{id:string})=>o.id==='kgRange:head:2').target.seat].relation,'异势力')
    assert.equal(input.table.kingdomPerspective.generalFaction,'蜀')
    return Response.json({choices:[{message:{content:'{"choice":"seat:1"}'}}]})
  })
  assert.deepEqual(response,{type:'choice',choice:'seat:1'})
})

for (const path of ['expired lease','invalid twice'] as const) {
  test('国战实际房间以模型可见敌我处理兜底：'+path, async () => {
    const now = 100_000
    const master = btoa('01234567890123456789012345678901')
    const room = makeRoom('AMBGRT','host',{size:5,mode:'kingdoms'},now)
    room.game = battle()
    room.phase = 'playing'
    room.seats[0] = {kind:'model',owner:'host',name:'国战测试'}
    const ai:ModelSeat = {provider:'deepseek',model:'fixture',endpoint:'https://api.deepseek.com/chat/completions',
      cipher:await seal(master,modelScope(room,0),'test-key'),calls:0,limit:8}
    room.seats[0].ai = ai
    run(room.game,{k:'fireDrive',seat:0,to:2})
    const decision = getDecision(room.game)!
    if (path==='expired lease') room.lease = {id:'prior',decision:decision.id,until:now-1}
    let saved = room, rev = 0, calls = 0
    const db:Store = {
      async load(){return {room:structuredClone(saved),rev}},
      async save(next,expected){assert.equal(expected,rev);saved=structuredClone(next);rev++;return true},
      async insert(){return false},
    }
    const request:typeof fetch = async (_url, init) => {
      calls++
      const body = JSON.parse(String(init?.body))
      const prompt = JSON.parse(body.messages[1].content)
      assert.deepEqual(prompt.decision.options.map((o:{target:{seat:number}})=>
        prompt.table.kingdomPerspective.players[o.target.seat].relation),['同势力','异势力'])
      return Response.json({choices:[{message:{content:'{"choice":"illegal"}'}}]})
    }
    const tick = () => handleTable(db,'host',{code:room.code,op:'tick'},{master,clock:()=>now,request})
    await tick()
    if (path==='invalid twice') {
      assert.equal(saved.game?.decision?.id,decision.id)
      await tick()
    }
    assert.equal(calls,path==='invalid twice' ? 2 : 0)
    assert.match(saved.notice,/默认动作/)
    assert.equal(saved.game!.players[1].hp,3)
    assert.equal(saved.game!.players[3].hp,4)
  })
}
