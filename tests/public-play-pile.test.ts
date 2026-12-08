import assert from 'node:assert/strict'
import test from 'node:test'
import type { PublicReveal } from '../game/reveals'
import { releasedPlays } from '../app/game-ui/public-play-pile'

function reveal(seq:number, step:PublicReveal['step'], title='杀', names=['杀']): PublicReveal {
  return {seq, step, title, group:seq, seat:0,
    cards:names.map((name,id) => ({id,name,rank:3,suit:'梅花'}))}
}

test('pile respects released cursor, ignores judgment, selection, and future public rows', () => {
  const rows = [
    reveal(1,'use'), reveal(2,'show','五谷丰登',['桃','酒']), reveal(3,'pick','五谷丰登',['酒']),
    reveal(4,'judge','八卦阵',['闪']), reveal(5,'respond','闪',['闪']), reveal(6,'use','火杀',['杀']),
  ]
  assert.deepEqual(releasedPlays(rows,4,null,null).map(c=>c.name), ['杀'])
  const visible = releasedPlays(rows,5,null,null)
  assert.deepEqual(visible.map(c=>[c.name,c.response]),[['杀',false],['闪',true]])
  assert.deepEqual(releasedPlays(rows,0,null,{seq:9,from:0,targets:[2],name:'火杀'}),[])
})

test('five plays maximum including converted and virtual cards without invented suits', () => {
  const rows = Array.from({length:6},(_,i) => reveal(i+1,'use'))
  rows.push(reveal(7,'use','杀',['闪','桃']),reveal(8,'respond','无懈可击',[]))
  const stack = releasedPlays(rows,8,null,null)
  assert.deepEqual(stack.map(c=>c.key),['4','5','6','7','8'])
  assert.equal(stack[3].conversion,'闪、桃作杀')
  assert.equal(stack[3].face,undefined)
  assert.equal(stack[4].face,undefined)
  const legacy = releasedPlays(undefined,0,{id:99,name:'桃',suit:'红桃',rank:1},{seq:5,from:2,targets:[],name:'杀'})
  assert.equal(legacy[0].face,undefined)
})

