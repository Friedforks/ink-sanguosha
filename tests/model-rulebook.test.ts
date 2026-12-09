import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardMeta, deck, heroesForRuleset } from '../game/catalog'
import { cardOrigins } from '../game/card-sources'
import { createGame, getDecision } from '../game/engine'
import { kingdomDeck, kingdomHeroes } from '../game/kingdoms-catalog'
import { militaryDeck } from '../game/military-deck'
import { modelTable } from '../server/model-context'
import { modelRulebook } from '../server/model-rulebook'
import { callModel, presets, seal } from '../server/models'
import { callPublicChat, publicChatInput } from '../server/public-chat'
import { makeRoom } from '../server/room'

test('各牌堆及武将包的规则手册包含全部实体与可生成牌、技能及武器范围', () => {
  for (const mode of ['identity','military8','standard','kingdoms'] as const) {
    for (const ruleset of ['standard','all','fire','mountain'] as const) {
      const book = modelRulebook({mode,ruleset})
      const roster = mode === 'kingdoms' ? kingdomHeroes : heroesForRuleset(ruleset)
      const physical = mode === 'standard' ? deck : mode === 'kingdoms' ? kingdomDeck : [...deck,...militaryDeck]
      for (const h of roster) {
        assert.ok(book.includes(h.name + '｜' + h.faction + '｜' + h.gender + '｜' + h.hp + '｜'), h.name)
        for (const s of h.skills) assert.ok(book.includes(s.description), h.name + s.name)
      }
      for (const c of cardOrigins) {
        const exists = physical.some(card => card.name === c.name) || c.skills.some(s =>
          s.modes.includes(mode === 'kingdoms' ? '国战' : '身份') && roster.some(h => h.name === s.hero) &&
          (s.skill !== '蛊惑' || c.name === '酒'))
        const info = cardMeta[c.name]
        const entry = book.split('\n').find(line => line.startsWith(c.name + '｜' + info.type + (info.range ? '·范围' + info.range : '') + '｜'))
        assert.equal(!!entry, exists, c.name)
        if (entry) assert.ok(entry.endsWith('｜' + info.description), c.name)
      }
    }
  }
  assert.match(modelRulebook({mode:'standard',ruleset:'fire'}), /火攻｜锦囊｜无实体牌｜可由卧龙诸葛亮·火计/)
  const bluff = modelRulebook({mode:'standard',ruleset:'wind'})
  assert.doesNotMatch(bluff, /火攻｜锦囊｜|铁索连环｜锦囊｜/)
  assert.match(bluff, /酒｜基本｜无实体牌｜可由于吉·蛊惑/)
  const legacy = modelRulebook({mode:'standard',ruleset:'mountain',godZhaoyunEdition:'mountain'})
  assert.match(legacy,/使用等于体力值（至少一张）的同花色牌/)
  assert.doesNotMatch(modelRulebook({mode:'identity',ruleset:'mountain'}), /使用等于体力值（至少一张）的同花色牌/)
  assert.match(legacy,/极略｜/)
  for (const name of ['鬼才','放逐','集智','制衡','完杀']) assert.ok(legacy.includes(name+'｜'))
})

test('每种模型接口第一次选将和公开桌聊均收到相同的版本规则前缀，并区分私有视角', async () => {
  const master = btoa('01234567890123456789012345678901')
  const cipher = await seal(master, 'scope', 'test-only')
  const room = makeRoom('BOOK', 'host', {size: 5, mode:'kingdoms'}, 0)
  const g = room.game = createGame(['甲','乙','丙','丁','戊'],19,'standard','random','kingdoms')
  const decision = getDecision(g)!
  const visible = modelTable(g, decision.seat, false)
  const chat = publicChatInput(room, decision.seat, null)
  const reference = modelRulebook({mode:'kingdoms'})
  for (const provider of [...Object.keys(presets),'custom']) {
    const seat = {provider, model:'test', endpoint: 'https://example.com/chat/completions', calls:0, limit:10, cipher}
    const received: {role:string;content:string}[][] = []
    let reply = {choice:decision.options[0].id} as Record<string,string>
    const request: typeof fetch = async (url,init) => {
      if (String(url).startsWith('https://cloudflare-dns.com/')) return Response.json({Answer:[{type:1,data:'93.184.216.34'}]})
      assert.equal(url,seat.endpoint)
      received.push(JSON.parse(String(init?.body)).messages)
      return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]})
    }
    assert.equal((await callModel(seat,master,'scope',visible,decision,false,request)).type,'choice')
    reply = {reply:'大家好'}
    assert.equal((await callPublicChat(seat,master,'scope',chat,request)).type,'speech')
    assert.equal(received.length,2)
    for (const messages of received) {
      assert.deepEqual(messages.map(m=>m.role),['system','user'])
      assert.ok(messages[0].content.startsWith(reference))
      assert.ok(!messages[1].content.includes('《墨阵三国杀 · 本局公开规则手册》'))
    }
    assert.deepEqual(JSON.parse(received[0][1].content).table.draft, visible.draft)
    const publicState = JSON.parse(received[1][1].content)
    assert.equal(publicState.table.draft, undefined)
    assert.ok(publicState.table.players.every((p: {hero?:string; hand?:unknown}) => !p.hero && !p.hand))
  }
  const different = createGame(['一','二','三','四','五'],113,'standard','random','kingdoms')
  assert.equal(modelRulebook(modelTable(different,different.decision!.seat,false)),reference)
})

test('开局前与保存的旧房间分别使用对应实体牌堆及龙魂版本', () => {
  const lobby = makeRoom('BOOK','host',{size:5,mode:'identity',ruleset:'mountain'},0)
  assert.match(modelRulebook(publicChatInput(lobby,0,null).rules),/实体牌共160张/)
  delete lobby.identityDeck
  assert.match(modelRulebook(publicChatInput(lobby,0,null).rules),/实体牌共108张/)
  lobby.game = createGame(['甲','乙','丙','丁','戊'],19,'mountain','random','standard')
  delete lobby.game.godZhaoyunVersion
  const book = modelRulebook(publicChatInput(lobby,0,null).rules)
  assert.equal(book,modelRulebook(modelTable(lobby.game,0,false)))
  assert.match(book,/使用等于体力值（至少一张）的同花色牌/)
})
