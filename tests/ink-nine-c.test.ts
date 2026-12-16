import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync} from 'node:fs'
import {heroAsset} from '../app/game-ui/public-portrait'
import {heroesForRuleset,inkDemonHeroes,mobileHeroes} from '../game/catalog'
import {give,pick,play,run} from '../game/card-test-support'
import {createGame,getDecision,view} from '../game/engine'
import {seatHero} from '../game/seat-skills'
import type {Game} from '../game/types'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {modelTable} from '../server/model-context'
import {card,options,reload} from './mobile-identity-fixture'

function board(hero:string,mode:'identity'|'military8'='identity'){
  const n=mode==='identity'?5:8
  const g=createGame(Array.from({length:n},(_,i)=>'席'+i),10000,'all','free',mode,0,undefined,'mobile')
  while(g.phase==='选将'){
    const d=getDecision(g)!
    const id=d.seat===1?hero:['黄盖','','张飞','关羽','刘备','孙权','甘宁','吕布'][d.seat]
    const o=d.options.find(x=>x.id==='hero:'+id)
    assert.ok(o,id)
    pick(g,o.id)
  }
  g.active=1;g.stack=[];g.decision=null;g.turn={slashes:0};g.phase='出牌阶段'
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
  return g
}
const has=(g:Game,key:string)=>options(g).some(o=>o.id===key)
function choose(g:Game,...keys:string[]){for(const key of keys)pick(g,key)}
function start(g:Game){run(g,{k:'playPhase',seat:1})}
function clear(g:Game,seat:number){
  g.active=seat;g.stack=[];g.decision=null;g.turn={slashes:0};g.phase='出牌阶段'
}

test('墨阵原创 · 四将不占官方编号，身份和军八的选将、图鉴、模型与立绘绑定一致',()=>{
  assert.equal(inkDemonHeroes.length,4)
  for(const h of inkDemonHeroes){
    assert.ok(h.heroId?.startsWith('ink:identity:'))
    assert.equal(h.officialId,undefined)
    assert.ok(!mobileHeroes.some(other=>other.name===h.name||other.portrait===h.portrait))
    assert.ok(!heroesForRuleset('all','classic').some(other=>other.name===h.name))
    assert.ok(existsSync('public'+heroAsset(h.name)+'.webp'))
    for(const mode of ['identity','military8'] as const){
      const g=board(h.name,mode)
      const self=view(g,1).players[1]
      assert.equal(self.heroId,h.heroId)
      assert.equal(seatHero(self)?.name,h.name)
      const shown=JSON.stringify(modelTable(g,2,false).players[1].skills)
      for(const s of h.skills)assert.ok(shown.includes(s.name),s.name)
      checkCardOwnership(g)
    }
  }
})

test('墨阵原创·魔吕布 · 血契双向独立加伤，非宿敌不加，翻面回合也清理',()=>{
  const g=board('魔吕布')
  g.players[2].hp=g.players[2].maxHp=7
  start(g)
  choose(g,'skill:血契','pass','skill:血契','target:2')
  assert.ok(!has(g,'skill:血契'))
  assert.ok(view(g,null).players[2].statuses?.some(s=>s.sourceSeat===1&&s.label==='宿敌'))
  clear(g,2)
  const hit=(from:number,to:number)=>run(g,{k:'damage',name:'决斗',from,to,n:1})
  hit(1,2);hit(1,2);hit(2,1);hit(1,3)
  assert.deepEqual(g.players.slice(1,4).map(p=>p.hp),[2,4,3])
  g.players[1].flags.flipped=true
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].flags.inkRival,undefined)
  checkCardOwnership(g)
})

test('墨阵原创·魔吕布 · 怀橘防止伤害不消耗血契的首次加伤',()=>{
  const g=board('魔吕布')
  start(g)
  choose(g,'skill:血契','target:2')
  clear(g,2)
  g.players[3].flags.gainedSkills=['怀橘']
  g.players[2].flags.oranges=1
  const hit=()=>run(g,{k:'damage',from:1,to:2,n:1,name:'决斗'})
  hit()
  assert.equal(g.players[2].hp,4)
  hit()
  assert.equal(g.players[2].hp,2)
  hit()
  assert.equal(g.players[2].hp,1)
  checkCardOwnership(g)
})

test('墨阵原创·魔吕布 · 炽锋取消不扣牌，火杀计次数，两种转化各一次，宿敌阵亡摸二',()=>{
  const g=board('魔吕布')
  const a=give(g,1,'八卦阵'),b=give(g,1,'无中生有')
  give(g,1,'顺手牵羊')
  start(g)
  choose(g,'skill:血契','target:2','skill:炽锋','as:火杀',card(a),'cancel')
  assert.ok(g.players[1].hand.includes(a))
  choose(g,'skill:炽锋','as:火杀',card(a),'seat:2')
  assert.equal(g.turn.slashes,1)
  assert.equal(g.players[2].hp,2)
  choose(g,'skill:炽锋','as:决斗',card(b),'seat:2')
  assert.equal(g.players[2].hp,1)
  assert.ok(!has(g,'skill:炽锋'))
  clear(g,3)
  run(g,{k:'forestDeath',from:null,to:2,direct:true})
  assert.equal(g.players[1].hand.length,3)
  assert.equal(g.players[1].flags.inkRival,undefined)
  checkCardOwnership(g)
})

test('墨阵原创·魔貂蝉 · 迷弦转向远席或保留原目标，杀造成伤害时回弦，成功闪避不触发',()=>{
  const g=board('魔貂蝉')
  const price=give(g,1,'闪')
  start(g)
  choose(g,'skill:迷弦',card(price),'pass')
  assert.deepEqual(g.players[1].hand,[price])
  choose(g,'skill:迷弦',card(price),'target:2')
  clear(g,2)
  const slash=g.players[2].hand[0]
  assert.match(g.cards[slash].name,/杀$/)
  const dodge=give(g,4,'闪')
  play(g,slash,2);pick(g,'seat:3')
  assert.equal(getDecision(g)?.seat,1)
  assert.ok(!has(g,'target:2')&&!has(g,'target:3'))
  const h=reload(g)
  pick(h,'pass')
  assert.equal(h.players[3].hp,3)
  assert.equal(h.players[1].hand.length,2)
  pick(g,'target:4')
  assert.equal(getDecision(g)?.seat,4)
  pick(g,card(dodge))
  assert.equal(g.players[3].hp,4)
  assert.equal(g.players[1].hand.length,0)
  assert.equal(g.players[1].flags.inkString,undefined)
  checkCardOwnership(g)
  checkCardOwnership(h)
})

test('墨阵原创·魔司马懿 · 照影只记录伤害牌，受伤取闪，借势重连后单牌名只用一次',()=>{
  const g=board('魔司马懿')
  run(g,{k:'damage',from:2,to:3,n:1,name:'绝策'},{k:'damage',from:3,to:2,n:1,name:'决斗'})
  assert.equal(g.players[1].hand.length,0)
  run(g,{k:'damage',from:2,to:1,n:1,name:'杀'})
  const dodge=g.players[1].hand[0]
  assert.equal(g.cards[dodge].name,'闪')
  assert.deepEqual(g.players[1].flags.inkEcho,['决斗','杀'])
  give(g,1,'闪')
  start(g)
  choose(g,'skill:借势','as:决斗')
  const h=reload(g)
  choose(h,card(dodge),'seat:2','skill:借势')
  assert.ok(!has(h,'as:决斗'))
  assert.ok(has(h,'as:杀'))
  assert.equal(h.players[2].hp,2)
  checkCardOwnership(h)
})

test('墨阵原创·魔孙权 · 军令保密，合流由目标猜测，三令分别增伤、禁闪、破甲',()=>{
  for(const i of [0,1,2]){
    const g=board('魔孙权')
    const slash=give(g,1,'杀','hand','黑桃')
    if(i===1)give(g,2,'闪')
    if(i===2)give(g,2,'仁王盾','equip')
    start(g)
    choose(g,'skill:江令','order:'+i)
    const detail=(seat:number|null)=>view(g,seat).players[1].statuses?.find(s=>s.id==='inkOrder')?.detail
    assert.match(detail(1)!,/破阵|渡江|焚舟/)
    for(const s of [null,2])assert.doesNotMatch(detail(s)!,/破阵|渡江|焚舟/)
    choose(g,card(slash),'seat:2')
    assert.equal(getDecision(g)?.seat,2)
    const h=reload(g)
    pick(h,'guess:'+i)
    assert.equal(h.players[1].hand.length,1)
    assert.equal(h.players[2].hand.length,i===1?2:1)
    pick(g,'guess:'+((i+1)%3))
    assert.equal(g.players[1].hand.length,2)
    assert.equal(g.players[2].hp,i===0?2:3)
    assert.ok(!has(g,'skill:江令'))
    checkCardOwnership(g)
    checkCardOwnership(h)
  }
})
