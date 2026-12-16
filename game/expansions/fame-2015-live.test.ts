import assert from 'node:assert/strict'
import test from 'node:test'
import { act, applyCardBatch, createGame, getDecision, view } from '../engine'
import { canSlash, distance, inAttackRange } from '../cards'
import { heroesForRuleset } from '../catalog'
import { conserved, give, pick, run, table } from '../card-test-support'
import { fireHandLimit } from '../fire'
import { skill, skillChanges } from '../shared'
import { humanDecision } from '../skill-ui'
import { offeredSkillText, relatedSkillTexts } from '../skill-references'
import { acquiredSkillText, seatHero } from '../seat-skills'
import { modelSkillRoster } from '../../server/model-skills'
import type { Game } from '../types'
import { mobileFame2015Heroes, mobileFame2015Ids } from './fame-2015-candidate'

function printed(g: Game, seat: number, name: string) {
  g.edition = 'mobile'
  g.ruleset = 'all'
  const hero = heroesForRuleset('all','mobile').find(h => h.name === name)
  assert.ok(hero,name)
  Object.assign(g.players[seat],{hero:name,heroId:hero.heroId,hp:hero.hp,maxHp:hero.hp,faction:hero.faction,gender:hero.gender})
}
function game(name: string) {
  const g = table(5,'identity')
  printed(g,0,name)
  return g
}
const choices = (g:Game) => getDecision(g)?.options.map(o => o.id) ?? []
const ui = (g:Game) => humanDecision(g,getDecision(g)!)
const reload = (g:Game): Game => JSON.parse(JSON.stringify(g))
const play = (g:Game) => run(g,{k:'play',seat:0})
const hit = (g:Game,from=0,to=1,n=1) => run(g,{k:'damage',from,to,n,name:'杀'})
const choose = (g:Game,...ids:string[]) => {for (const id of ids) pick(g,id)}

for (const [index,h] of mobileFame2015Heroes().entries()) {
  test('真实选将 · '+h.name+' · 移动版身份和军八',() => {
    for (const size of [5,8]) {
      const g = createGame(Array.from({length:size},(_,i) => '席'+i),100+index,'all','free',size===5?'identity':'military8',0,undefined,'mobile')
      const lord = g.active
      const available = mobileFame2015Heroes().map(other => other.name).filter(n => n !== h.name)
      for (const name of [h.name,...available.slice(0,size-1)]) {
        const option = getDecision(g)?.options.find(o => o.label === name)
        assert.ok(option,name)
        assert.equal(option.heroId,'mobile:identity:'+mobileFame2015Ids[name])
        pick(g,option.id)
      }
      assert.equal(g.players[lord].hero,h.name)
      assert.equal(g.players[lord].maxHp,h.hp+1)
      assert.equal(view(g,null).players[lord].heroId,g.players[lord].heroId)
      for (const s of h.skills) assert.ok(skill(g,lord,s.name),s.name)
      assert.equal(g.phase,'出牌阶段')
      if (h.name === '曹叡') {
        const to = (lord+1)%size
        const before = g.players[to].hand.length
        const gifted = [...g.players[lord].hand]
        assert.equal(ui(g).options.find(o => o.id==='skill:明鉴')?.skillName,'明鉴')
        pick(g,'skill:明鉴')
        const pending = getDecision(g)!
        const restored = reload(g)
        for (const live of [g,restored]) {
          pick(live,'target:'+to)
          assert.throws(() => act(live,lord,pending.id,'target:'+to))
          assert.equal(view(live,null).players[to].hand,undefined)
          assert.equal(view(live,to).players[to].hand?.length,before+gifted.length)
          assert.ok(view(live,null).players[to].statuses?.some(s => s.id==='mingjian-pending' && s.sourceSeat===lord))
          pick(live,'end')
          assert.equal(live.active,to)
          assert.ok(view(live,null).players[to].statuses?.some(s => s.id==='mingjian-active' && s.sourceSeat===lord))
          assert.equal(fireHandLimit(live,to),live.players[to].hp+1)
          assert.equal(live.turn.moreSlashes,1)
        }
        assert.deepEqual(JSON.stringify(restored),JSON.stringify(g))
      }
      conserved(g)
    }
  })
}

test('夏侯氏 · 真实重铸界面包含牌面，梅花重铸不触发落英，属性杀计入燕语',() => {
  const g=game('夏侯氏')
  printed(g,1,'曹植')
  const first=give(g,0,'杀','hand','梅花'), second=give(g,0,'火杀')
  play(g)
  const action=ui(g).options.find(o => o.id==='skill:燕语:'+first)
  assert.equal(action?.cardId,first)
  assert.equal(action?.skillName,'燕语')
  choose(g,'skill:燕语:'+first,'skill:燕语:'+second)
  assert.equal(view(g,null).players[0].statuses?.find(s=>s.id==='yanyu')?.value,2)
  assert.deepEqual(g.reveals?.filter(r=>r.title==='燕语').map(r=>r.cards[0].id),[first,second])
  choose(g,'end','invoke','target:1')
  assert.equal(g.players[1].hand.length,2)
  assert.ok(!view(g,null).players[0].statuses?.some(s=>s.id==='yanyu'))
  conserved(g)
})

test('曹叡 · 非主公没有兴衰，多名魏将可在负体力时相继施救',() => {
  const g=game('曹叡')
  printed(g,1,'曹叡')
  assert.equal(skill(g,1,'兴衰'),false)
  g.players[3].faction='蜀'
  g.players[4].faction='吴'
  g.players[0].hp=1
  run(g,{k:'loseHp',to:0,n:2})
  choose(g,'invoke','invoke')
  assert.equal(g.players[0].hp,0)
  assert.equal(g.players[1].hp,3)
  assert.equal(getDecision(g)?.seat,2)
  const saved=reload(g)
  for(const live of [g,saved]){
    pick(live,'invoke')
    assert.equal(live.players[0].hp,1)
    assert.equal(live.players[1].hp,2)
    assert.equal(live.players[2].hp,4)
    assert.equal(live.players[0].flags.fameXingshuaiAgreed,undefined)
    assert.equal(live.players[0].flags.fameXingshuaiUsed,true)
    assert.ok(getDecision(live)?.prompt.includes('恢拓'))
    pick(live,'pass')
    assert.equal(live.players[2].hp,3)
    conserved(live)
  }
  assert.equal(JSON.stringify(saved),JSON.stringify(g))
})

test('曹休 · 千驹按已损失体力计算，铁骑保留锁定技，失去技能恢复距离',() => {
  const g=game('曹休')
  give(g,2,'绝影','equip')
  assert.equal(distance(g,0,2),3)
  g.players[0].hp=2
  g.turn.btSilenced={0:true}
  assert.equal(distance(g,0,2),1)
  assert.equal(skill(g,0,'倾袭'),false)
  g.players[0].flags.silenced=true
  assert.equal(distance(g,0,2),3)
  conserved(g)
})

test('曹休 · 倾袭允许批量支付手牌，武器脱离后只结算原伤害，非法费用不改变牌局',() => {
  const g=game('曹休')
  const weapon=give(g,0,'青釭剑','equip')
  const ids=[give(g,1,'杀'),give(g,1,'杀')]
  const left=give(g,1,'桃')
  const armor=give(g,1,'八卦阵','equip')
  hit(g)
  choose(g,'invoke','discard')
  const d=ui(g)
  assert.equal(d.multiCards?.min,2)
  assert.equal(d.multiCards?.max,2)
  assert.equal(applyCardBatch(g,1,d.id,[armor,ids[0]]),null)
  assert.equal(applyCardBatch(g,1,d.id,[ids[0],ids[0]]),null)
  const after=applyCardBatch(reload(g),1,d.id,ids)!
  assert.ok(after)
  assert.deepEqual(after.players[1].hand,[left])
  assert.equal(after.players[1].hp,3)
  assert.deepEqual(after.players[1].equip,[armor])
  assert.ok(after.discard.includes(weapon))
  assert.equal(after.players[0].equip.length,0)
  conserved(after)
})

test('曹休 · 倾袭可放弃，缺牌时选择增伤，传导、转移和非杀伤害不重复触发',()=>{
  for(const extra of [{chain:true},{transferred:true},{name:'决斗'},{}]){
    const g=game('曹休')
    give(g,0,'青龙偃月刀','equip')
    run(g,{k:'damage',name:'杀',from:0,to:1,n:1,...extra})
    if (!Object.keys(extra).length) {
      const declined=reload(g)
      pick(declined,'pass')
      assert.equal(declined.players[1].hp,3)
      pick(g,'invoke')
      assert.equal(g.players[1].hp,2)
    } else assert.equal(g.players[1].hp,3)
    assert.equal(getDecision(g),null)
    assert.equal(g.players[0].equip.length,1)
    conserved(g)
  }
})

test('朱治 · 取消安国保留机会，收回武器使攻击目标数减少才摸牌，失去白银狮子结算回复',()=>{
  for(const equipment of ['青釭剑','白银狮子','大宛']){
    const g=game('朱治')
    const id=give(g,1,equipment,'equip')
    give(g,2,'八卦阵','equip')
    g.players[1].hp=3
    play(g)
    choose(g,'skill:安国','target:1','pass','skill:安国','target:1','card:'+id)
    assert.equal(g.players[1].hp,equipment==='白银狮子'?4:3)
    assert.deepEqual(g.players[1].hand,[id])
    assert.equal(g.players[0].hand.length,equipment==='白银狮子'?0:1)
    assert.ok(!choices(g).includes('skill:安国'))
    conserved(g)
  }
})

test('全琮 · 邀名共用每回合次数，手牌相等排除，拒绝不消耗，重放随机弃牌结果一致',()=>{
  const g=game('全琮')
  give(g,0,'桃')
  give(g,1,'杀')
  give(g,2,'杀')
  give(g,2,'闪')
  hit(g)
  assert.ok(!choices(g).includes('target:1'))
  pick(g,'pass')
  hit(g,1,0)
  const copy=reload(g)
  choose(g,'target:2')
  choose(copy,'target:2')
  assert.equal(g.players[2].hand.length,1)
  assert.equal(JSON.stringify(copy),JSON.stringify(g))
  hit(g)
  assert.equal(getDecision(g),null)
  g.turn={slashes:0}
  hit(g,1,0)
  pick(g,'target:3')
  assert.equal(g.players[3].hand.length,1)
  conserved(g)
})

test('公孙渊 · 怀异展示全部手牌，不暴露他人手牌或选择判定牌，获得两张才失去体力',()=>{
  for(const amount of [0,1,2]){
    const g=game('公孙渊')
    const shown=[give(g,0,'杀','hand','黑桃'),give(g,0,'杀','hand','梅花'),give(g,0,'闪')]
    const hidden=give(g,1,'桃')
    give(g,1,'杀')
    const equip=give(g,2,'八卦阵','equip')
    give(g,3,'乐不思蜀','judge')
    play(g)
    pick(g,'skill:怀异')
    assert.deepEqual(g.reveals?.at(-1)?.cards.map(c=>c.id),shown)
    pick(g,'black')
    assert.ok(!choices(g).includes('target:3'))
    if (amount) {
      pick(g,'target:1')
      assert.deepEqual(choices(g),['hand'])
      assert.deepEqual(ui(g).skillUI?.cards,[])
      assert.equal(view(g,null).players[1].hand,undefined)
      pick(g,'hand')
      assert.ok(!choices(g).includes('target:1'))
    }
    if (amount===2) choose(g,'target:2','card:'+equip)
    else pick(g,'done')
    assert.ok(!choices(g).includes('skill:怀异'))
    assert.equal(g.players[0].hp,amount>1?3:4)
    assert.equal(g.players[0].hand.length,1+amount)
    assert.ok(!g.reveals?.some(r => r.cards.some(c => c.id===hidden)))
    conserved(g)
  }
})

test('公孙渊 · 单色公开后不弃牌且机会用尽，空手无入口',()=>{
  const g=game('公孙渊')
  play(g)
  assert.ok(!choices(g).includes('skill:怀异'))
  pick(g,'end')
  const id=give(g,0,'桃')
  play(g)
  pick(g,'skill:怀异')
  assert.ok(!choices(g).includes('skill:怀异'))
  assert.deepEqual(g.players[0].hand,[id])
  conserved(g)
})

test('张嶷 · 怃戎先暗选后同时公开，四种组合分别触发伤害、获得或无事发生',()=>{
  for (const own of ['雷杀','桃']) for (const other of ['闪','杀']) {
    const g=game('张嶷')
    const a=give(g,0,own),b=give(g,1,other)
    play(g)
    choose(g,'skill:怃戎','target:1','pass','skill:怃戎','target:1','card:'+a)
    assert.equal(getDecision(g)?.seat,1)
    assert.deepEqual(ui(g).skillUI?.cards.map(c=>c.id),[b])
    assert.ok(!g.reveals?.length)
    assert.equal(view(g,1).players[0].hand,undefined)
    const live=reload(g)
    pick(live,'card:'+b)
    assert.deepEqual(live.reveals?.at(-1)?.cards.map(c=>c.id),[a,b])
    const take=own==='桃'&&other==='闪',hurt=own==='雷杀'&&other==='杀'
    if (take) pick(live,'hand')
    assert.equal(live.players[1].hp,hurt?3:4)
    assert.equal(live.discard.includes(a),take||hurt)
    assert.equal(live.players[0].hand.includes(b),take)
    assert.ok(!choices(live).includes('skill:怃戎'))
    conserved(live)
  }
})

test('张嶷 · 矢志在一体力时禁止用闪响应闪，允许作杀主动和响应，回复即恢复',()=>{
  const g=game('张嶷')
  const id=give(g,0,'闪')
  g.players[0].hp=1
  const response={k:'response',seat:0,name:'闪',success:[],failure:[]}
  run(g,response)
  assert.equal(getDecision(g),null)
  const attack=reload(g)
  play(attack)
  assert.equal(ui(attack).options.find(o=>o.id==='card:'+id)?.skillName,'矢志')
  const healed=reload(g)
  run(healed,{k:'heal',to:0,n:1},response)
  assert.ok(choices(healed).includes('card:'+id))
  run(g,{...response,name:'杀'})
  pick(g,'card:'+id)
  assert.equal(g.players[0].hand.length,0)
  conserved(g)
})

test('郭图逢纪 · 急攻可拒绝，跳过阶段不询问，发动后只计算该阶段自己造成的实际伤害',()=>{
  const g=game('郭图逢纪')
  const skip=reload(g)
  skip.turn.skipPlay=true
  run(skip,{k:'playPhase',seat:0})
  assert.equal(getDecision(skip),null)
  run(g,{k:'playPhase',seat:0})
  const declined=reload(g)
  pick(declined,'pass')
  assert.equal(declined.players[0].hand.length,0)
  assert.equal(fireHandLimit(declined,0),3)
  choose(g,'invoke','end')
  assert.equal(g.players[0].hand.length,2)
  assert.equal(fireHandLimit(g,0),0)
  hit(g,1,2,1)
  hit(g,0,2,2)
  run(g,{k:'loseHp',to:1,n:1})
  assert.equal(fireHandLimit(g,0),2)
  g.phase='结束阶段'
  hit(g,0,1,1)
  assert.equal(fireHandLimit(g,0),2)
  g.turn={slashes:0}
  assert.equal(fireHandLimit(g,0),3)
  conserved(g)
})

test('郭图逢纪 · 饰非成功需弃置最多者一张牌，唯一领先时允许原有响应，不能重复刷牌',()=>{
  for (const tie of [true,false]){
    const g=game('郭图逢纪')
    const dodge=give(g,0,'闪')
    g.active=1
    if (!tie) give(g,1,'杀')
    run(g,{k:'response',seat:0,name:'闪',success:[{k:'draw',seat:2,n:1}],failure:[{k:'loseHp',to:0,n:1}]})
    pick(g,'skill:饰非')
    assert.equal(g.players[1].hand.length,tie?1:2)
    if (tie) {
      assert.deepEqual(choices(g),['target:1','target:0'])
      choose(g,'target:1','hand')
      assert.equal(g.players[1].hand.length,0)
      assert.deepEqual(g.players[0].hand,[dodge])
    } else {
      assert.ok(!choices(g).includes('skill:饰非'))
      pick(g,'card:'+dodge)
    }
    assert.equal(g.players[2].hand.length,1)
    assert.equal(g.players[0].hp,3)
    conserved(g)
  }
})

test('孙休 · 宴诛二选一，收装备后永久升级兴学，拒绝交装备时保持一级',()=>{
  for(const agree of [true,false]){
    const g=game('孙休')
    const weapon=give(g,1,'青釭剑','equip'),armor=give(g,1,'八卦阵','equip')
    g.players[0].hp=1
    play(g)
    choose(g,'skill:宴诛','target:1')
    if (agree) choose(g,'give')
    else choose(g,'discard','card:'+armor)
    assert.equal(skill(g,0,'宴诛'),!agree)
    assert.equal(!!skillChanges(g,0).disabledSkills?.includes('宴诛'),agree)
    assert.deepEqual(g.players[1].equip,agree?[]:[weapon])
    assert.deepEqual(g.players[0].hand,agree?[weapon,armor]:[])
    assert.ok(!choices(g).includes('skill:宴诛'))
    pick(g,'end')
    run(g,{k:'endPhase',seat:0})
    choose(g,'target:2')
    if (agree) {
      assert.ok(!choices(g).includes('target:2'))
      choose(g,'target:1','done')
      assert.equal(getDecision(g)?.seat,1)
      const card=g.players[1].hand[0]
      pick(g,'card:'+card)
      assert.equal(g.players[2].hand[0],card)
    }
    assert.equal(getDecision(g)?.seat,2)
    const top=g.players[2].hand[0]
    pick(g,'card:'+top)
    assert.equal(g.pile.at(-1),top)
    assert.ok(!g.reveals?.some(r=>r.cards.some(c=>c.id===top)))
    conserved(g)
  }
})

test('孙休 · 诏缚只影响其他吴将攻击范围，实际距离不变，失去主公身份和目标变远立即失效',()=>{
  const g=game('孙休')
  g.players[2].faction='吴'
  assert.equal(distance(g,2,4),2)
  assert.equal(inAttackRange(g,2,4),true)
  assert.equal(canSlash(g,2,4),true)
  assert.equal(inAttackRange(g,3,1),false)
  g.players[0].role='忠臣'
  assert.equal(canSlash(g,2,4),false)
  g.players[0].role='主公'
  give(g,4,'绝影','equip')
  assert.equal(canSlash(g,2,4),false)
  conserved(g)
})

test('钟繇 · 活墨仅可置顶黑色非基本牌，取消目标不支付，属性杀共享次数且不公开代价',()=>{
  const g=game('钟繇')
  const cost=give(g,0,'过河拆桥','hand','黑桃')
  const next=give(g,0,'青釭剑','equip')
  give(g,0,'杀','hand','黑桃')
  give(g,0,'无中生有')
  g.turn.moreSlashes=1
  play(g)
  choose(g,'skill:活墨','basic:火杀')
  assert.deepEqual(choices(g),['card:'+cost,'card:'+next,'cancel'])
  choose(g,'card:'+cost,'cancel')
  assert.ok(g.players[0].hand.includes(cost))
  choose(g,'skill:活墨','basic:火杀','card:'+cost,'seat:1')
  assert.equal(g.players[1].hp,3)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.to===1&&e.nature==='fire'))
  assert.equal(g.pile.at(-1),cost)
  assert.ok(!g.reveals?.some(r=>r.cards.some(c=>c.id===cost)))
  assert.deepEqual(g.turn.fameBasics[0],['杀'])
  pick(g,'skill:活墨')
  assert.ok(!choices(g).some(id=>id.endsWith('杀')))
  assert.ok(choices(g).includes('card:'+next) || choices(g).includes('basic:酒'))
  conserved(g)
})

test('钟繇 · 使用过实体桃后不能活墨化桃，使用闪和救援允许，打出杀或打出闪不允许',()=>{
  const g=game('钟繇')
  const black=give(g,0,'青釭剑','equip'),peach=give(g,0,'桃')
  g.players[0].hp=1
  play(g)
  choose(g,'card:'+peach,'skill:活墨')
  assert.ok(!choices(g).includes('basic:桃'))
  choose(g,'cancel','end')
  const response={k:'response',seat:0,name:'闪',success:[{k:'draw',seat:1,n:1}],failure:[]}
  for(const name of ['闪','杀']){
    const noUse=reload(g)
    run(noUse,{...response,name,respondOnly:true})
    assert.ok(!choices(noUse).includes('skill:活墨'))
  }
  run(g,response)
  choose(g,'skill:活墨','card:'+black)
  assert.deepEqual(g.players[1].hand,[black])
  assert.deepEqual(g.turn.fameBasics[0],['桃','闪'])
  conserved(g)
  const save=game('钟繇')
  save.players[0].hp=1
  const id=give(save,0,'八卦阵','equip','黑桃')
  run(save,{k:'loseHp',to:0,n:1})
  choose(save,'skill:活墨','basic:酒','card:'+id)
  assert.equal(save.players[0].hp,1)
  assert.equal(save.pile.at(-1),id)
  conserved(save)
})

test('钟繇 · 佐定仅能给该黑桃牌的目标摸牌，受伤后关闭，当阶段无伤害则可拒绝',()=>{
  for (const alreadyHurt of [true,false]) {
    const g=game('钟繇')
    g.active=1
    const id=give(g,1,'杀','hand','黑桃')
    if(alreadyHurt)hit(g,2,3)
    run(g,{k:'play',seat:1})
    choose(g,'card:'+id,'seat:2')
    if(!alreadyHurt){
      assert.deepEqual(choices(g),['target:2','pass'])
      const declined=reload(g)
      pick(declined,'pass')
      assert.equal(declined.players[2].hand.length,0)
      pick(g,'target:2')
      assert.equal(g.players[2].hand.length,1)
    } else assert.equal(g.players[2].hand.length,0)
    conserved(g)
  }
})

test('刘谌 · 战绝败北时自己摸两张并失效，正常获胜各摸一张，跨阶段仍封锁到回合结束',()=>{
  for(const lose of [true,false]){
    const g=game('刘谌')
    const first=give(g,0,'闪'),second=give(g,0,'桃')
    const counter=lose?give(g,1,'杀'):null
    play(g)
    choose(g,'skill:战绝','cancel')
    assert.deepEqual(g.players[0].hand,[first,second])
    choose(g,'skill:战绝','seat:1')
    if(counter!=null)pick(g,'card:'+counter)
    assert.ok(g.discard.includes(first)&&g.discard.includes(second))
    assert.equal(g.players[0].hp,lose?3:4)
    assert.equal(g.players[1].hp,lose?4:3)
    assert.equal(g.players[0].hand.length,lose?2:1)
    assert.equal(g.players[1].hand.length,lose?0:1)
    assert.equal(choices(g).includes('skill:战绝'),!lose)
    if(!lose)choose(g,'skill:战绝','seat:2')
    assert.equal(g.turn.fameZhanjueLocked,true)
    pick(g,'end')
    run(g,{k:'playPhase',seat:0})
    assert.ok(!choices(g).includes('skill:战绝'))
    pick(g,'end')
    g.turn={slashes:0}
    play(g)
    assert.ok(choices(g).includes('skill:战绝'))
    conserved(g)
  }
})

test('刘谌 · 勤王主动代杀需要蜀将，失败仍支付代价，成功者摸一张，火杀属性和主公出杀次数正确',()=>{
  for(const refuse of [true,false]){
    const g=game('刘谌')
    const payment=give(g,0,'桃')
    play(g)
    assert.ok(!choices(g).includes('skill:勤王'))
    pick(g,'end')
    g.players[1].faction='蜀'
    const slash=give(g,1,'火杀')
    play(g)
    choose(g,'skill:勤王','card:'+payment,'target:4')
    assert.equal(getDecision(g)?.seat,1)
    assert.ok(g.discard.includes(payment))
    pick(g,refuse?'pass':'card:'+slash)
    assert.equal(g.turn.slashes,refuse?0:1)
    assert.equal(g.players[4].hp,refuse?4:3)
    assert.equal(g.players[1].hand.length,1)
    if(!refuse) assert.ok(g.events?.some(e=>e.type==='damage'&&e.from===0&&e.to===4&&e.nature==='fire'))
    conserved(g)
  }
})

test('刘谌 · 勤王打出杀时轮询蜀将，接续原来响应，响应者本人获得奖励，重连接续同一决定',()=>{
  const g=game('刘谌')
  g.players[1].faction='蜀'
  g.players[2].faction='蜀'
  const first=give(g,1,'杀'),second=give(g,2,'雷杀'),payment=give(g,0,'闪')
  run(g,{k:'response',seat:0,name:'杀',respondOnly:true,success:[{k:'draw',seat:3,n:1}],failure:[{k:'loseHp',to:0,n:1}]})
  choose(g,'skill:勤王','cancel','skill:勤王','card:'+payment,'pass')
  assert.equal(getDecision(g)?.seat,2)
  const copy=reload(g)
  for(const live of [g,copy]){
    pick(live,'card:'+second)
    assert.deepEqual(live.players[1].hand,[first])
    assert.equal(live.players[2].hand.length,1)
    assert.equal(live.players[3].hand.length,1)
    assert.equal(live.players[0].hp,4)
    assert.equal(live.turn.slashes,0)
    conserved(live)
  }
  assert.equal(JSON.stringify(copy),JSON.stringify(g))
})

test('将五 · 公开技能、化身与已获得技能的文字一致，宴诛可以查阅兴学；主公技不向非主公开放',()=>{
  for (const h of mobileFame2015Heroes()){
    const g=game('曹休')
    printed(g,1,h.name)
    const publicSeats=view(g,null).players
    const roster=modelSkillRoster(g,publicSeats,null)
    for (const s of h.skills){
      assert.equal(acquiredSkillText(s.name).description,s.description)
      assert.equal(offeredSkillText('avatar:'+h.name+':'+s.name)?.description,s.description)
      assert.equal(roster[1].find(a=>a.name===s.name)?.description,s.description)
      if (s.description.includes('主公技')) {
        assert.equal(skill(g,1,s.name),false)
        assert.equal(roster[1].find(a=>a.name===s.name)?.status,'非主公')
      }
    }
  }
  assert.deepEqual(relatedSkillTexts('宴诛',{heroName:'孙休'}),[acquiredSkillText('兴学')])
  assert.deepEqual(relatedSkillTexts('宴诛',{kingdoms:true}),[])
})

test('夺锐 · 识别移动版技能，神张辽实际生效，模型显示来源与失效，回合结束临时获得消失',()=>{
  const g=game('神张辽')
  printed(g,1,'朱治')
  const weapon=give(g,2,'青釭剑','equip')
  hit(g)
  assert.ok(choices(g).includes('steal:安国'))
  assert.equal(offeredSkillText('steal:安国')?.description,acquiredSkillText('安国').description)
  pick(g,'steal:安国')
  pick(g,choices(g).find(id=>id.startsWith('slot:'))!)
  const seats=view(g,null).players
  assert.equal(seatHero(seats[0])?.skills.find(s=>s.name==='安国')?.description,acquiredSkillText('安国').description)
  const visible=modelSkillRoster(g,seats,null)
  assert.equal(visible[0].find(s=>s.name==='安国')?.source,'本回合获得')
  assert.equal(visible[1].find(s=>s.name==='安国')?.status,'已失效')
  play(g)
  choose(g,'skill:安国','target:2','card:'+weapon,'end')
  assert.deepEqual(g.players[2].hand,[weapon])
  assert.equal(g.players[0].hand.length,1)
  g.turn={slashes:0}
  assert.equal(skill(g,0,'安国'),false)
  conserved(g)
})

test('曹叡 · 明鉴同一角色多次受赠保留来源，到真正开始的回合一起生效，随后移除',()=>{
  const g=game('曹叡')
  for(let phase=0;phase<2;phase++){
    give(g,0,'杀')
    run(g,{k:'playPhase',seat:0})
    choose(g,'skill:明鉴','target:1','end')
  }
  assert.deepEqual(g.players[1].flags.fameMingjianGrants,[0,0])
  g.players[1].flags.flipped=true
  run(g,{k:'startTurn',seat:1})
  assert.equal(getDecision(g)?.seat,2)
  assert.equal(g.players[1].flags.fameMingjian,true)
  assert.equal(g.players[1].flags.flipped,false)
  pick(g,'end')
  // Reach seat 1 again through the actual turn queue.
  for (let step=0;step<100 && g.active!==1;step++){
    const options=choices(g)
    pick(g,options.includes('end')?'end':options.includes('pass')?'pass':options[0])
  }
  assert.equal(g.active,1)
  assert.equal(g.turn.moreSlashes,2)
  assert.equal(fireHandLimit(g,1),g.players[1].hp+2)
  assert.equal(g.players[1].flags.fameMingjianGrants,undefined)
  pick(g,'end')
  assert.equal(g.active,2)
  assert.ok(!view(g,null).players[1].statuses?.some(s=>s.label==='明鉴'))
  conserved(g)
})

test('钟繇 · 活墨用于借刀所需的杀，可以选择雷属性，用过后同回合不能再转化',()=>{
  const g=game('钟繇')
  const id=give(g,0,'过河拆桥','hand','黑桃')
  give(g,0,'八卦阵','equip','黑桃')
  const request={k:'response',name:'杀',seat:0,useSlashTo:1,success:[{k:'cardFollowSlash',from:0,to:1}],failure:[]}
  run(g,request)
  choose(g,'skill:活墨','basic:雷杀','card:'+id)
  assert.equal(g.pile.at(-1),id)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.to===1&&e.nature==='thunder'))
  run(g,request)
  assert.ok(!choices(g).includes('skill:活墨'))
  conserved(g)
})

test('曹休和孙休 · 仅借助千驹或诏缚才够到的目标会收到正确的公开技能事件',()=>{
  for(const hero of ['曹休','孙休']) {
    const g=game(hero)
    const seat=hero==='曹休'?0:2,to=hero==='曹休'?2:4
    if(seat===0) g.players[0].hp=3
    else g.players[seat].faction='吴'
    g.active=seat
    const card=give(g,seat,'杀')
    run(g,{k:'play',seat})
    choose(g,'card:'+card,'seat:'+to)
    assert.ok(g.events?.some(e=>e.type==='skill' && e.from===0 && e.to===to && e.label===(seat===0?'千驹':'诏缚')))
    assert.equal(g.players[to].hp,3)
    conserved(g)
  }
})
