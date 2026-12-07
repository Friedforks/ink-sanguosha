import test from 'node:test'
import assert from 'node:assert/strict'
import { SoundHistory, eventCue, effects, renderEffect, type Effect } from '../app/game-ui/battle-audio'
import type { PublicEvent } from '../game/types'

const card=(seq:number,label:string,stage:PublicEvent['stage']='start'):PublicEvent=>({seq,type:'card',label,stage})
test('默认提示音在内存生成，适用于没有音频文件的安装', () => {
  const buffers = new Set<string>()
  for (const kind of Object.keys(effects) as Effect[]) {
    let data = new Float32Array()
    const buffer = renderEffect({
      createBuffer(channels, length, sampleRate) {
        assert.equal(channels, 1)
        data = new Float32Array(length)
        return {
          duration: length / sampleRate, length, sampleRate, numberOfChannels: channels,
          getChannelData: () => data,
          copyFromChannel: (target, _channel, start = 0) => target.set(data.subarray(start, start + target.length)),
          copyToChannel: (source, _channel, start = 0) => data.set(source, start),
        }
      },
    }, kind)
    assert.ok(buffer.duration > 0 && buffer.duration < 0.5)
    assert.equal(data[0], 0)
    assert.ok(data.some(sample => Math.abs(sample) > 0.1))
    assert.ok(data.every(sample => Number.isFinite(sample) && Math.abs(sample) <= 1))
    buffers.add(data.slice(250, 255).join(','))
  }
  assert.equal(buffers.size, Object.keys(effects).length)
})
test('audio follows committed public uses and actual responses and damage, without result echoes',()=>{
  const cursor=new SoundHistory(), history=[card(1,'杀')]
  assert.deepEqual(cursor.advance('A',history,null),[])
  const events:PublicEvent[]=[...history,card(2,'闪','response'),{seq:3,type:'status',label:'闪避',stage:'result'},card(4,'万箭齐发'),{seq:5,type:'damage',label:'万箭齐发'}]
  assert.deepEqual(cursor.advance('A',events,null).map(c=>c.kind),['dodge','arrows','hit'])
  assert.deepEqual(cursor.advance('A',events,null),[])
  assert.deepEqual(cursor.advance('A',events,'主公与忠臣'),[{kind:'finish'}])
  assert.deepEqual(cursor.advance('B',events,null),[])
  assert.deepEqual(cursor.advance(null,events,null),[])
  assert.deepEqual(eventCue({seq:1,type:'skill',label:'雷击'}),{kind:'skill',override:'skill:雷击'})
  assert.deepEqual(eventCue(card(1,'无懈可击','counter')),{kind:'counter',override:'card:无懈可击'})
  assert.equal(Object.keys(effects).length,18)
})
test('装备上身用通用装配音，武器、防具实际发动时才选择专属音效',()=>{
  assert.deepEqual(eventCue({seq:1,type:'equip',from:0,to:0,label:'寒冰剑'}),{kind:'equip'})
  assert.deepEqual(eventCue({seq:2,type:'equip',from:0,to:2,label:'寒冰剑'}),{kind:'equip',override:'equip:寒冰剑'})
  assert.deepEqual(eventCue({seq:3,type:'equip',from:1,label:'仁王盾'}),{kind:'equip',override:'equip:仁王盾'})
  for(const label of ['八卦阵','丈八蛇矛'])
    assert.deepEqual(eventCue({seq:4,type:'skill',from:1,label}),{kind:'equip',override:'equip:'+label})
  assert.deepEqual(eventCue({seq:5,type:'skill',from:1,label:'八阵'}),{kind:'skill',override:'skill:八阵'})
})
