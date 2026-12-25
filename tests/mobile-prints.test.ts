import {catalogueSkills} from '../game/skill-references'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {heroesForRuleset, identityHero, mobileHeroes} from '../game/catalog'
import {kingdomHero,kingdomHeroesForEdition,mobileKingdomHolds,kingdomPairHp,kingdomSkillAt,isKingdomPair} from '../game/kingdoms-catalog'
import {arrangeStargaze, createGame, getDecision, view} from '../game/engine'
import {table, run, pick, give, conserved, find} from '../game/card-test-support'
import {distance, cardOptions,attackRange,canSlash} from '../game/cards'
import {fireHandLimit} from '../game/fire'
import {skill, remove, effectiveSuit} from '../game/shared'
import {currentStargaze} from '../game/skill-ui'
import {kingdomSkills, hiddenKingdomSlot} from '../game/kingdoms'
import type {Game} from '../game/types'
import {modelTable} from '../server/model-context'
import {makeRoom,project} from '../server/room'
import {seatHero} from '../game/seat-skills'
import {expectedMobileSkills,factualIssues,verifyNoticeHero} from '../scripts/mobile-coverage'
import {mobileSkillForms} from '../scripts/mobile-skill-forms'

function arena(hero:string){
  const g=table(5,'identity')
  g.edition='mobile'
  g.ruleset='all'
  const h=identityHero(hero,g.edition)!
  Object.assign(g.players[0],{hero:h.name,heroId:h.heroId,edition:g.edition,faction:h.faction,hp:h.hp,maxHp:h.hp,gender:h.gender})
  return g
}
function pair(g:Game,seat:number,head:string,deputy:string,shown=true) {
  g.mode='kingdoms'
  Object.assign(g.players[seat],{heroId:undefined,hero:shown?head:'',kingdom:{head,deputy,headShown:shown,deputyShown:shown,edition:g.edition}})
}
const ids=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
const respond=(g:Game,name:string)=>run(g,{k:'response',seat:0,name,success:[],failure:[]})
const play=(g:Game)=>run(g,{k:'play',seat:0})
function place(g:Game,id:number){remove(g,id);g.pile.push(id)}
function hit(g:Game,from:number,to:number,physicals:number[]=[]){run(g,{k:'damage',name:'杀',from,to,n:1,physicals})}

test('新房间与存量房间隔离，不能用经典版本越过未开放包校验',()=>{
  const r=makeRoom('ABCDEF','u',{size:5},100)
  assert.equal(r.edition,'mobile')
  assert.throws(()=>makeRoom('ABCDEF','u',{size:5,edition:'other'},100))
  assert.throws(()=>makeRoom('ABCDEF','u',{size:5,edition:'classic',ruleset:'fame2015'},100))
  assert.equal(makeRoom('ABCDEF','u',{size:5,ruleset:'fame2015'},100).edition,'mobile')
  delete r.edition
  assert.equal(project(r,'u',null).edition,'classic')
  assert.equal(heroesForRuleset('all').length,138)
  assert.equal(kingdomHeroesForEdition().length,60)
  assert.equal(identityHero('曹叡'),undefined)
  assert.equal(identityHero('曹叡','mobile')?.officialId,185)
})
test('仲帝袁术经过自由选将后，公开座位和本席模型使用同一手杀编号',()=>{
  const names = ['甲', '乙', '丙', '丁', '戊']
  for (const mode of ['identity','military8'] as const) {
    const seats = mode === 'military8' ? [...names, '己', '庚', '辛'] : names
    const game = createGame(seats, 346, 'all', 'free', mode, 0, undefined, 'mobile')
    const actor = getDecision(game)!.seat
    const choice = getDecision(game, actor)!.options.find(o => o.id === 'hero:仲帝袁术')
    assert.equal(choice?.heroId, 'mobile:identity:346')
    pick(game, choice!.id)
    const seat = view(game, null).players[actor]
    assert.equal(seat.heroId, choice!.heroId)
    assert.equal(seatHero(seat)?.name, '仲帝袁术')
    assert.deepEqual(modelTable(game, actor, false).players[actor].skills.map(s => s.name), ['庸肆', '伪帝'])
  }
})
test('所有开放印次与两种官方技能名册一致，编号互异且属性不会从同名将串入',()=>{
  const data=JSON.parse(readFileSync('docs/expansions/mobile-official-facts.json','utf8'))
  const known=new Set<string>()
  assert.equal(kingdomHero('夏侯惇','mobile')?.hp,2.5)
  assert.equal(kingdomHero('夏侯惇')?.hp,2)
  for(const h of kingdomHeroesForEdition('mobile'))assert.ok(!mobileKingdomHolds.has(h.officialId!))
  for(const [mode,pool] of [['identity',mobileHeroes],['kingdoms',kingdomHeroesForEdition('mobile')]] as const){
    const portraits=new Set<number>()
    for(const h of pool){
      if(mode==='kingdoms'&&'noticeKey' in h&&h.noticeKey){
        const notice=verifyNoticeHero(h)
        assert.equal(h.officialId,undefined)
        assert.ok(!data.generals.some((v:{name:string;skills:{kingdoms?:string[]}})=>v.name===h.name&&v.skills.kingdoms))
        assert.ok(!known.has(h.heroId!),h.name)
        assert.ok(!portraits.has(h.portrait),h.name)
        known.add(h.heroId!)
        portraits.add(h.portrait)
        assert.deepEqual(catalogueSkills(h).map(s=>s.name).sort(),[...notice.skills].sort())
        continue
      }
      const x=data.generals.find((v:{id:number})=>v.id===h.officialId)
      assert.ok(x,h.name)
      assert.equal(h.heroId,'mobile:'+mode+':'+x.id)
      assert.ok(!known.has(h.heroId!),h.name)
      known.add(h.heroId!)
      assert.ok(!portraits.has(h.portrait),h.name)
      portraits.add(h.portrait)
      assert.equal(x.faction,h.faction)
      assert.equal(x.gender,h.gender)
      if(mode==='identity')assert.equal(x.hp,h.hp,h.name)
      else assert.ok(!x.issues.includes('kingdoms_label_conflict'))
      const expected=expectedMobileSkills(x,mode)
      const forms=mobileSkillForms(x,mode,x.skills[mode])
      if(forms)assert.deepEqual(forms.slots.flatMap((slots,i)=>slots.map(()=>expected[i])),x.skills[mode])
      else assert.deepEqual(expected.slice(0,x.skills[mode].length),x.skills[mode])
      assert.deepEqual(catalogueSkills(h).map(s=>s.name).sort(),expected.sort(),h.name)
      for(const s of catalogueSkills(h)){
        assert.equal(s.skillId,h.heroId+':'+s.name)
        assert.ok(s.description.trim())
      }
    }
  }
})
test('身份#429 的两栏镇庭仅在完全匹配时作为一个技能，两态不会产生两个技能编号',()=>{
  const raw=['镇庭','镇庭','尽瘁']
  const print={id:429,name:'蒋琬·改',faction:'蜀',gender:'男',hp:3,skills:{identity:raw,kingdoms:raw},issues:['duplicate_identity_skill']}
  const hero=mobileHeroes.find(h=>h.officialId===429)!
  assert.deepEqual(expectedMobileSkills(print,'identity'),['镇庭','尽瘁'])
  assert.deepEqual(factualIssues(print,'identity',hero),[])
  assert.deepEqual(expectedMobileSkills(print,'kingdoms'),raw)
  for(const broken of [{...print,id:428},{...print,name:'蒋琬'},{...print,faction:'魏'},
    {...print,skills:{identity:['镇庭','尽瘁','镇庭']}},{...print,skills:{identity:['镇庭','镇庭','尽瘁','尽瘁']}}]){
    assert.deepEqual(expectedMobileSkills(broken,'identity'),broken.skills.identity)
    assert.ok(factualIssues(broken,'identity',hero).includes('duplicate_identity_skill'))
    assert.ok(factualIssues(broken,'identity',hero).includes('skills'))
  }
  assert.deepEqual(raw,['镇庭','镇庭','尽瘁'])
})

test('移动国战暗将的编号、技能只投影给本人，明置一张只公开一张',()=>{
  const g=createGame(['甲','乙','丙','丁'],172,'standard','random','kingdoms',0,undefined,'mobile')
  const me=g.decision!.seat
  const first=getDecision(g,me)!.options[0]
  assert.match(first.heroId!,/^mobile:kingdoms:/)
  pick(g,first.id)
  pick(g,getDecision(g,me)!.options[0].id)
  assert.equal(view(g,me).players[me].kingdom?.headId,first.heroId)
  for(const v of [view(g,null),view(g,(me+1)%4),modelTable(g,(me+1)%4,true)]){
    const p=v.players[me]
    assert.equal(p.heroId,undefined)
    assert.equal(p.kingdom?.headId,undefined)
    assert.equal(p.kingdom?.deputyId,undefined)
    assert.equal(seatHero(p),undefined)
  }
  g.players[me].kingdom!.headShown=true
  const seen=view(g,null).players[me]
  assert.equal(seen.kingdom?.headId,first.heroId)
  assert.equal(seen.kingdom?.deputyId,undefined)
  assert.deepEqual(seatHero(seen)?.skills,kingdomHero(seen.kingdom!.head!,'mobile')!.skills)
})
test('身份与军八自由选将逐一绑定印次，模型和本人获得同一组技能',()=>{
  for(const hero of mobileHeroes){
    const g=createGame(['甲','乙','丙','丁','戊','己','庚','辛'],hero.officialId,'all','free','military8',0,undefined,'mobile')
    const seat=g.decision!.seat
    const option=getDecision(g,seat)!.options.find(o=>o.heroId===hero.heroId)!
    assert.ok(option,hero.name)
    const offered=modelTable(g,seat,false).draft!.find(h=>h.heroId===hero.heroId)
    assert.ok(offered,hero.name)
    assert.deepEqual(offered.skills.map(s=>s.name),hero.skills.map(s=>s.name))
    pick(g,option.id)
    const projected=view(g,seat).players[seat]
    assert.equal(projected.heroId,hero.heroId)
    assert.equal(seatHero(projected)?.name,hero.name)
    assert.ok(!getDecision(g)?.options.some(o=>o.heroId===hero.heroId))
  }
})
test('义从体力二点边界，两种公孙瓒不共享趫猛',()=>{
  const g=arena('SP公孙瓒')
  assert.equal(distance(g,0,2),1)
  assert.equal(distance(g,2,0),2)
  g.players[0].hp=2
  assert.equal(distance(g,0,2),2)
  assert.equal(distance(g,2,0),3)
  assert.equal(skill(g,0,'趫猛'),false)
  assert.equal(skill(arena('公孙瓒'),0,'趫猛'),true)
  g.players[0].flags.silenced=true
  assert.equal(distance(g,2,0),2)
})
test('骁果 · 放弃、弃装补牌和无装备伤害，恢复后只扣一次',()=>{
  for(const mode of ['identity','kingdoms']){
    for(const action of ['pass','equipment','damage']){
      const g=arena('乐进')
      if(mode==='kingdoms')pair(g,0,'乐进','曹操')
      const paid=give(g,0,'闪')
      const equip=action==='equipment'?give(g,1,'八卦阵','equip'):undefined
      g.active=1
      run(g,{k:'endPhase',seat:1})
      pick(g,action==='pass'?'pass':'card:'+paid)
      const restored=JSON.parse(JSON.stringify(g)) as Game
      if(equip!==undefined)pick(restored,'card:'+equip)
      assert.equal(restored.players[1].hp,action==='damage'?3:4)
      assert.equal(restored.players[0].hand.length,action==='damage'?0:1)
      assert.equal(restored.discard.includes(paid),action!=='pass')
      if(equip!==undefined)assert.ok(restored.discard.includes(equip))
      conserved(restored)
    }
  }
})
test('丁奉 · 奋迅取消不扣牌，支付后仅单向改距离，短兵额外目标限距离一',()=>{
  const g=arena('丁奉')
  const card=give(g,0,'闪'),attack=give(g,0,'杀')
  play(g)
  pick(g,'skill:奋迅');pick(g,'card:'+card);pick(g,'pass')
  assert.ok(g.players[0].hand.includes(card))
  pick(g,'skill:奋迅');pick(g,'card:'+card);pick(g,'target:2')
  assert.equal(distance(g,0,2),1)
  assert.equal(distance(g,2,0),2)
  assert.ok(!ids(g).includes('skill:奋迅'))
  pick(g,'card:'+attack)
  pick(g,'seat:1')
  assert.ok(ids(g).includes('seat:2'))
  assert.ok(!ids(g).includes('seat:3'))
  g.turn={}
  assert.equal(distance(g,0,2),2)
  conserved(g)
})
test('潘凤 · 狂斧只在杀伤害后发动，移装与弃置均保持唯一，不能顶掉同栏',()=>{
  for(const occupied of [true,false]){
    const g=arena('潘凤')
    const id=give(g,1,'八卦阵','equip')
    if(occupied)give(g,0,'藤甲','equip')
    run(g,{k:'damage',name:'决斗',from:0,to:1,n:1})
    assert.ok(!g.decision)
    hit(g,0,1)
    assert.equal(ids(g).includes('equip:'+id),!occupied)
    pick(g,(occupied?'discard:':'equip:')+id)
    assert.ok((occupied?g.discard:g.players[0].equip).includes(id))
    conserved(g)
  }
})
test('甘夫人 · 神智和淑慎，空手不能发动，弃牌数到达体力才回血，给其他势力摸牌',()=>{
  for(const count of [0,1,2]){
    const g=arena('甘夫人')
    g.players[0].hp=2
    for(let i=0;i<count;i++)give(g,0,'闪')
    run(g,{k:'startTurn',seat:0})
    if(!count){assert.doesNotMatch(g.decision!.prompt,/神智/);continue}
    pick(g,'invoke')
    assert.equal(g.players[0].hp,count===2?3:2)
    if(count===2){
      assert.ok(!ids(g).includes('target:0'))
      pick(g,'target:1')
      assert.equal(g.players[1].hand.length,1)
    }
    conserved(g)
  }
})
test('界典韦 · 强袭按目标限次，取消不扣体力，两种代价均可用',()=>{
  const g=arena('界典韦')
  const weapon=give(g,0,'青釭剑')
  play(g)
  pick(g,'skill:强袭');pick(g,'lose');pick(g,'cancel')
  assert.equal(g.players[0].hp,4)
  pick(g,'skill:强袭');pick(g,'lose');pick(g,'target:1')
  assert.equal(g.players[0].hp,3)
  assert.equal(g.players[1].hp,3)
  pick(g,'skill:强袭');pick(g,'card:'+weapon)
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:4')
  assert.ok(g.discard.includes(weapon))
  assert.equal(g.players[4].hp,3)
  assert.ok(!ids(g).includes('skill:强袭'))
  conserved(g)
})
test('界诸葛亮 · 四人看五、三人看三，只有全部置底才有结束观星，全程不公开牌面',()=>{
  for(const alive of [3,4,5]){
    const g=arena('界诸葛亮')
    for(const p of g.players.slice(alive))p.alive=false
    g.phase='准备阶段'
    run(g,{k:'stargazeOffer',seat:0})
    pick(g,'invoke')
    const d=getDecision(g)!,current=currentStargaze(g)!
    const pile=[...current.top,...current.bottom]
    assert.equal(pile.length,alive===3?3:5)
    const room=makeRoom('ABCDEF','observer',{size:5},100)
    room.game=g
    room.phase='playing'
    assert.ok(!project(room,'observer',null).decision)
    assert.ok(!JSON.stringify(modelTable(g,1,false)).includes('置顶 ·'))
    const split=alive===3?1:0
    assert.equal(arrangeStargaze(g,0,d.id,{top:pile.slice(0,split),bottom:pile.slice(split)}),true)
    assert.equal(arrangeStargaze(g,0,d.id,{top:[],bottom:pile}),false)
    run(g,{k:'endPhase',seat:0})
    assert.equal(ids(g).includes('invoke'),split===0)
    if(!split)pick(g,'pass')
    conserved(g)
  }
})
test('界甄姬 · 黑判入手不计本回合手牌上限，红判终止，黑手牌可倾国响应',()=>{
  const g=arena('界甄姬')
  const black=find(g,'杀','黑桃'),red=find(g,'桃','红桃')
  place(g,red);place(g,black)
  run(g,{k:'luoshen',seat:0})
  pick(g,'invoke');pick(g,'invoke')
  assert.equal(g.decision,null)
  assert.deepEqual(g.players[0].hand,[black])
  assert.equal(fireHandLimit(g,0),4)
  for(let i=0;i<4;i++)give(g,0,'闪')
  run(g,{k:'discardLimit',seat:0})
  assert.ok(!ids(g).includes('card:'+black))
  pick(g,ids(g)[0])
  g.turn={}
  assert.equal(fireHandLimit(g,0),3)
  respond(g,'闪')
  assert.ok(ids(g).includes('card:'+black))
  conserved(g)
})
test('界貂蝉 · 闭月仅空手摸二，离间需要两名其他男性',()=>{
  for(const hand of [true,false]){
    const g=arena('界貂蝉')
    if(hand)give(g,0,'桃')
    run(g,{k:'endPhase',seat:0})
    pick(g,'invoke')
    assert.equal(g.players[0].hand.length,2)
    play(g);pick(g,'skill:离间');pick(g,'card:'+g.players[0].hand[0]);pick(g,'target:1')
    assert.ok(!ids(g).includes('target:0')&&!ids(g).includes('target:1'))
    pick(g,'target:2')
    assert.equal(g.players[0].hand.length,1)
    conserved(g)
  }
})
test('界荀彧 · 节命摸二后按新手牌判断，恰好达到体力上限不额外摸',()=>{
  for(const initial of [1,2]){
    const g=arena('界荀彧')
    for(let i=0;i<initial;i++)give(g,1,'闪')
    hit(g,2,0)
    pick(g,'target:1')
    assert.equal(g.players[1].hand.length,initial+2)
    assert.equal(g.players[0].hand.length,initial===1?1:0)
    conserved(g)
  }
})
test('界华雄 · 耀武的非红杀收益归本人，红杀由来源选，不能选满血回复',()=>{
  for(const suit of ['红桃','黑桃']){
    const g=arena('界华雄')
    const id=find(g,'杀',suit)
    hit(g,1,0,[id])
    if(suit==='红桃'){
      assert.deepEqual(ids(g),['draw'])
      pick(g,'draw')
    }
    assert.equal(g.players[suit==='红桃'?1:0].hand.length,1)
    assert.equal(g.players[0].hp,5)
    conserved(g)
  }
})
test('界卧龙诸葛亮 · 红装备火计、黑装备看破、空防具才触发八阵',()=>{
  const g=arena('界卧龙诸葛亮')
  const red=give(g,0,'赤兔','equip')
  give(g,1,'桃')
  assert.ok(cardOptions(g,0).some(o=>o.id==='huoji:'+red))
  respond(g,'闪')
  assert.ok(ids(g).includes('skill:八阵'))
  pick(g,'pass')
  const black=give(g,0,'藤甲','equip')
  respond(g,'闪')
  assert.ok(!ids(g).includes('skill:八阵'))
  if(g.decision)pick(g,'pass')
  respond(g,'无懈可击')
  assert.ok(ids(g).includes('card:'+black))
})
test('界邓艾 · 屯田红桃归手，其余存田，凿险觉醒一次并授予急袭',()=>{
  const g=arena('界邓艾')
  g.active=1
  const heart=find(g,'桃','红桃')
  for(const id of [heart,...g.pile.filter(i=>g.cards[i].suit!=='红桃').slice(0,3)]){
    place(g,id);run(g,{k:'mountFarm',seat:0});pick(g,'invoke')
  }
  assert.deepEqual(g.players[0].hand,[heart])
  assert.equal(g.players[0].flags.fields.length,3)
  run(g,{k:'startTurn',seat:0})
  assert.equal(g.players[0].maxHp,3)
  assert.ok(skill(g,0,'急袭'))
})
test('国战 · 暗将技能按对应印次解析，仁德两张回血，张飞不继承其他蜀将技能',()=>{
  const g=arena('刘备')
  pair(g,0,'刘备','张飞')
  g.players[0].hp=2
  assert.deepEqual(kingdomSkills(g.players[0]).map(s=>s.name),['仁德','咆哮'])
  const a=give(g,0,'闪'),b=give(g,0,'桃'),c=give(g,0,'赤兔','equip')
  play(g);pick(g,'skill:仁德');pick(g,'card:'+a);pick(g,'add:'+b);pick(g,'target:1')
  assert.equal(g.players[0].hp,3)
  assert.ok(!ids(g).includes('wusheng:'+c))
  g.decision=null;g.stack=[]
  respond(g,'杀')
  assert.ok(!ids(g).includes('card:'+c))
  conserved(g)
})
test('国战 · 倾城只可弃黑牌，装备代价允许依次暗置两名不同角色',()=>{
  const g=arena('曹操')
  pair(g,0,'邹氏','孔融')
  pair(g,1,'刘备','张飞')
  pair(g,2,'孙权','大乔')
  const black=give(g,0,'藤甲','equip'),red=give(g,0,'桃')
  play(g);pick(g,'skill:倾城')
  assert.ok(!ids(g).includes('card:'+red))
  pick(g,'card:'+black);pick(g,'target:1');pick(g,'head')
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2');pick(g,'deputy')
  assert.equal(g.players[1].kingdom!.headShown,false)
  assert.equal(g.players[2].kingdom!.deputyShown,false)
  assert.equal(g.discard.filter(i=>i===black).length,1)
  conserved(g)
})

test('每名移动国战将各作主副将，从四张私选候选进入真实选将，技能按槽明置与失效',()=>{
  const pool=kingdomHeroesForEdition('mobile')
  for(const h of pool)for(const slot of ['head','deputy'] as const){
    const mate=pool.find(x=>isKingdomPair(h.name,x.name))!
    const g=createGame(['甲','乙','丙','丁'],h.officialId??h.portrait,'standard','random','kingdoms',0,undefined,'mobile')
    const i=g.decision!.seat,p=g.players[i]
    const head=slot==='head'?h:mate,deputy=slot==='head'?mate:h
    p.flags.kingdomDraft=[head.name,deputy.name,...pool.filter(v=>v.faction!==h.faction).slice(0,2).map(v=>v.name)]
    g.decision=null;g.stack=[]
    run(g,{k:'kgDraft',seat:i})
    pick(g,'kgHero:'+head.name)
    pick(g,'kgHero:'+deputy.name)
    assert.equal(p.maxHp,Math.floor(kingdomPairHp(head.name,deputy.name,'mobile')))
    assert.deepEqual(kingdomSkills(p),[])
    const active=h.skills.filter(s=>kingdomSkillAt(s,slot))
    for(const s of h.skills)assert.equal(hiddenKingdomSlot(g,i,s.name),active.includes(s)?slot:undefined,h.name+s.name)
    run(g,{k:'kgShow',seat:i,slots:[slot]})
    assert.deepEqual(kingdomSkills(p),active)
    assert.equal(view(g,null).players[i].kingdom?.[slot==='head'?'headId':'deputyId'],h.heroId)
    p.flags.kgDisabledSlots=[slot]
    assert.deepEqual(kingdomSkills(p),[])
  }
})
test('国战孙权 · 制衡可超过体力上限，实体牌必须全弃后补齐',()=>{
  const g=arena('孙权')
  pair(g,0,'孙权','大乔')
  g.players[0].maxHp=g.players[0].hp=3
  const hand=Array.from({length:4},()=>give(g,0,'闪'))
  play(g);pick(g,'skill:制衡')
  for(const id of hand)pick(g,'card:'+id)
  assert.ok(hand.every(c=>g.discard.includes(c)))
  assert.equal(g.players[0].hand.length,4)
  assert.ok(!ids(g).includes('skill:制衡'))
  conserved(g)
})
test('国战甄姬 · 洛神每张黑牌生效后入手，不等循环结束',()=>{
  const g=arena('甄姬')
  pair(g,0,'甄姬','曹操')
  const black=find(g,'杀','梅花')
  place(g,black)
  run(g,{k:'luoshen',seat:0})
  pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(black))
  assert.ok(ids(g).includes('invoke'))
  pick(g,'pass')
  conserved(g)
})
test('国战蔡文姬 · 断肠移除凶手全部技能，暗置的一张不曝光',()=>{
  const g=arena('曹操')
  pair(g,0,'曹操','张辽')
  pair(g,1,'蔡文姬','张角')
  g.players[0].kingdom!.deputyShown=false
  run(g,{k:'kgSever',seat:1,to:0})
  assert.equal(g.decision,null)
  assert.deepEqual(kingdomSkills(g.players[0],false),[])
  assert.equal(view(g,null).players[0].kingdom!.deputy,null)
  assert.equal(hiddenKingdomSlot(g,0,'突袭'),undefined)
})
test('国战孙尚香 · 同一批失两件触发两次枭姬，红颜仅改手牌和判定',()=>{
  const g=arena('孙尚香')
  pair(g,0,'孙尚香','小乔')
  const spade=give(g,0,'青釭剑','equip')
  const armor=give(g,0,'八卦阵','equip')
  const card=give(g,0,'杀','hand','黑桃')
  assert.equal(effectiveSuit(g,0,card),'红桃')
  assert.equal(effectiveSuit(g,0,spade),'黑桃')
  remove(g,spade);g.discard.push(spade)
  remove(g,armor);g.discard.push(armor)
  run(g)
  pick(g,'invoke');pick(g,'invoke')
  assert.equal(g.players[0].hand.length,5)
  conserved(g)
})
test('国战太史慈 · 天义胜仅解除杀距离，不扩大攻击范围',()=>{
  const g=arena('太史慈')
  pair(g,0,'太史慈','孙尚香')
  assert.equal(canSlash(g,0,2),false)
  g.turn.tianyi='won'
  assert.equal(canSlash(g,0,2),true)
  assert.equal(attackRange(g,0),1)
})
test('界诸葛亮 · 空城保护无手牌者，获得一张手牌恢复合法性',()=>{
  const g=arena('界诸葛亮')
  assert.equal(canSlash(g,1,0),false)
  give(g,0,'闪')
  assert.equal(canSlash(g,1,0),true)
})
test('界荀彧 · 驱虎只允许体力较高者参与，未赢由对方造成伤害',()=>{
  const g=arena('界荀彧')
  const a=give(g,0,'闪'),b=give(g,1,'杀')
  give(g,2,'杀');g.players[2].hp=3
  g.cards[a].rank=g.cards[b].rank=6
  play(g);pick(g,'skill:驱虎')
  assert.ok(!ids(g).includes('target:2'))
  pick(g,'target:1');pick(g,'card:'+a);pick(g,'card:'+b)
  assert.equal(g.players[0].hp,2)
  assert.ok(g.decision?.prompt.includes('节命'))
  conserved(g)
})

test('星法正官方传记只核准 #650 完整身份印次，不接受同技能的阳球、错版或错误模式',()=>{
  const issue='shared_skill_list_pending_review'
  const x={id:650,name:'星·法正',hp:3,gender:'男',faction:'群',skills:{identity:['藏铗','堕洄','跃渊']},issues:[issue]}
  assert.deepEqual(factualIssues(x,'identity'),[])
  for(const other of [{...x,id:651,name:'阳球',hp:4},{...x,id:651},{...x,name:'阳球'},{...x,faction:'魏'},
    {...x,hp:4},{...x,gender:'女'},{...x,skills:{identity:['藏铗','堕洄']}}])assert.ok(factualIssues(other,'identity').includes(issue))
  assert.ok(factualIssues(x,'kingdoms').includes(issue))
})

