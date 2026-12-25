import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {act,createGame,getDecision,view,type Game} from '../game/engine'
import {heroesForRuleset,team3v3Heroes} from '../game/catalog'
import {distance} from '../game/cards'
import {give,pick,play,run} from '../game/card-test-support'
import {seatHero} from '../game/seat-skills'
import {skill} from '../game/shared'
import {nextTeamTurn} from '../game/competition'
import {checkedBans} from '../game/ranked-pool'
import {matchedLobby} from '../backend/match-lobby'
import {modelTable} from '../server/model-context'
import {makeRoom} from '../server/room'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {card,options,reload} from './mobile-identity-fixture'

const names=['甲','乙','丙','丁','戊','己']
const pool=team3v3Heroes('all','mobile')
const data=JSON.parse(readFileSync('docs/expansions/mobile-50.json','utf8')) as {batches:{versions:{heroId:string}[]}[]}
const requested=[
  ...data.batches.flatMap(b=>b.versions.map(v=>v.heroId)),
  ...[235,571,615,643,645].map(id=>'mobile:identity:'+id),
  ...['lvbu','diaochan','simayi','sunquan'].map(id=>'ink:identity:mo-'+id),
]
const byId=new Map(pool.map(h=>[h.heroId,h]))
const create=(seed:number)=>createGame(names,seed,'all','random','team3v3',0,undefined,'mobile')
const seeds=new Map<string,number>()
function seedFor(id:string){
  if(!seeds.size){
    for(let seed=31290;seed<32190&&seeds.size<requested.length;seed++){
      for(const slot of create(seed).competition!.pool){
        const h=pool.find(h=>h.name===slot.hero)
        if(h?.heroId&&requested.includes(h.heroId)&&!seeds.has(h.heroId))seeds.set(h.heroId,seed)
      }
    }
  }
  assert.ok(seeds.has(id),'真实轮选池未出现 '+id)
  return seeds.get(id)!
}
function deploy(id:string,position:0|1|2=1){
  const h=byId.get(id)
  assert.ok(h,id)
  let g=create(seedFor(id))
  const actor=position===2?4:1
  assert.equal(getDecision(g)?.seat,4)
  pick(g,actor===4?'draft:first':'draft:second')
  const offered=view(g,null).competition!.pool
  assert.equal(offered.length,16)
  const draft=modelTable(g,actor,false).draft!
  assert.deepEqual(draft.map(h=>h.heroId),offered.map(o=>o.heroId))
  assert.deepEqual(draft.find(o=>o.heroId===id)?.skills.map(s=>s.name),h.skills.map(s=>s.name))
  assert.equal(new Set(offered.map(o=>o.hero)).size,16)
  assert.ok(offered.every(o=>o.hero&&o.heroId===pool.find(h=>h.name===o.hero)?.heroId))
  for(let i=0;i<16;i++){
    const d=getDecision(g)!
    assert.equal(d.seat,Math.floor((i+1)/2)%2===0?actor:5-actor)
    assert.equal(d.options.length,16-i)
    const option=i===0?d.options.find(o=>o.heroId===id):d.options[0]
    assert.ok(option,id)
    const index=Number(option.id.split(':')[1])
    assert.equal(option.heroId,offered[index].heroId)
    act(g,d.seat,d.id,option.id)
    assert.throws(()=>act(g,d.seat,d.id,option.id))
  }
  assert.deepEqual(g.competition!.picks.map(p=>p.length),[0,8,0,0,8,0])
  assert.deepEqual(Object.keys(g.competition!.pending),['1','4'])
  const selected=new Map<number,string>()
  for(const n of [0,1,2])for(const seat of [actor,5-actor]){
    const d=getDecision(g,seat)!
    assert.equal(d.seat,seat)
    assert.equal(d.options.length,8-n)
    const choices=modelTable(g,seat,false).draft!
    assert.deepEqual(choices.map(o=>o.heroId),d.options.map(o=>o.heroId))
    assert.equal(modelTable(g,seat-1,false).draft,undefined)
    const option=seat===actor&&position===(n===0?1:n===1?0:2)
      ?d.options.find(o=>o.heroId===id):d.options.find(o=>o.heroId!==id)
    assert.ok(option?.heroId,id)
    const deployed=n===0?seat:n===1?seat-1:seat+1
    selected.set(deployed,option.heroId)
    act(g,seat,d.id,option.id)
    if(g.phase==='选将'){
      assert.equal(view(g,null).competition!.rosters[seat].lineup,undefined)
      assert.equal(view(g,5-seat).competition!.rosters[seat].lineup,undefined)
      assert.ok(view(g,seat).competition!.rosters[seat].lineup?.includes(option.label))
      assert.ok(view(g,null).players.every(p=>!p.hero&&!p.heroId))
    }
    if(n===1)g=reload(g)
  }
  for(let i=0;i<6&&options(g)[0]?.id.startsWith('faction:');i++)pick(g,'faction:蜀')
  assert.ok(options(g).some(o=>o.id==='opening:1'),id)
  const visible=view(g,null)
  for(const [s,heroId] of selected){
    const actual=visible.players[s],hero=byId.get(heroId)!
    assert.equal(actual.heroId,heroId)
    assert.equal(actual.hero,hero.name)
    assert.equal(actual.maxHp,hero.hp+Number(s===1||s===4))
    assert.equal(actual.kingdom,undefined)
    // 忠傲 starts with 狂骨. The player panel shows it before the opening
    // move, but the printed roster lists only the three printed skills.
    const printed=hero.skills.map(a=>a.name)
    if(heroId==='mobile:identity:615')printed.push('狂骨')
    if(heroId==='mobile:identity:203')printed.push('奇才','八阵')
    assert.deepEqual(seatHero(actual)?.skills.map(a=>a.name),printed,hero.name)
  }
  const index=position===2?5:position
  assert.equal(g.players[index].heroId,id)
  const skills=JSON.stringify(modelTable(g,0,false).players[index].skills)
  for(const s of h.skills)assert.ok(skills.includes(s.name),h.name+' '+s.name)
  checkCardOwnership(g)
  return g
}

test('统率三军 · 59 个新印次逐一进入公开将池，双方轮选、并行布阵、重连与模型技能均按印次解析',()=>{
  assert.equal(requested.length,59)
  assert.equal(new Set(requested).size,59)
  assert.equal(byId.size,pool.length)
  assert.equal(new Set(pool.map(h=>h.name)).size,pool.length)
  for(const id of requested){
    const g=deploy(id,1)
    const h=byId.get(id)!
    for(const s of h.skills)assert.equal(skill(g,1,s.name),s.name!=='回天',h.name+' '+s.name)
    const other=deploy(id,2)
    assert.equal(other.players[5].role,'暖色')
    assert.equal(other.players[5].maxHp,h.hp)
  }
})

test('统率三军 · 新房默认移动版全池，旧房、经典种子、单挑和双人模式不变',()=>{
  const current=makeRoom('XXXXXX','a',{mode:'team3v3',size:6},0)
  assert.equal(current.edition,'mobile')
  assert.equal(current.ruleset,'all')
  const old=makeRoom('XXXXXX','a',{mode:'team3v3',size:6,edition:'classic',ruleset:'standard'},0)
  assert.equal(old.edition,'classic')
  assert.equal(old.ruleset,'standard')
  for(const edition of [undefined,'classic'] as const){
    for(const [ruleset,line] of [
      ['standard','吕蒙 刘备 曹操 貂蝉 诸葛亮 张辽 孙尚香 黄盖 陆逊 甄姬 华佗 马超 关羽 周瑜 夏侯惇 吕布'],
      ['all','张昭张纮 诸葛瞻 界张辽 陆逊 钟会 许攸 左慈 界关羽 孙坚 界夏侯惇 于禁 陈到 界曹植 神诸葛亮 张绣 庞德'],
    ] as const){
      const g=createGame(names,42,ruleset,'random','team3v3',0,undefined,edition)
      assert.deepEqual(g.competition!.pool.map(s=>s.hero),line.split(' '))
      assert.ok(!view(g,null).competition!.pool.some(o=>o.heroId?.startsWith('mobile:')))
    }
  }
  for(const mode of ['duel1v1','team2v2'] as const){
    const size=mode==='duel1v1'?2:4
    assert.equal(makeRoom('XXXXXX','a',{mode,size},0).edition,'classic')
  }
  assert.ok(!heroesForRuleset('all','mobile').some(h=>h.heroId?.startsWith('mobile:kingdoms:')))
  assert.ok(!team3v3Heroes('all','classic').some(h=>h.heroId&&requested.includes(h.heroId)))
})

function prepare(id:string,position:0|1=1){
  const g=deploy(id,position)
  // Preserve the actual lineup and roles. Silence unrelated reactive skills and
  // remove the pending opening choice before isolating one resolution window.
  g.stack=[];g.decision=null;g.active=position;g.phase='出牌阶段'
  g.turn={slashes:0};g.turns=12;g.round=2
  g.players.forEach((p,s)=>{if(s!==position)p.flags.silenced=true})
  return g
}

test('统率三军 · 国战关羽单将武圣保留方块距离效果，包括转化装牌，普通红桃杀仍受距离限制',()=>{
  for(const kind of ['方块','红桃','装备']){
    const g=prepare('mobile:kingdoms:2')
    assert.equal(g.players[1].maxHp,5)
    assert.equal(distance(g,1,4),3)
    const hp=g.players[4].hp
    if(kind==='装备'){
      const equip=give(g,1,'贯石斧','equip','方块')
      run(g,{k:'play',seat:1})
      pick(g,'wusheng:'+equip)
    }else play(g,give(g,1,'杀','hand',kind),1)
    assert.equal(options(g).some(o=>o.id==='seat:4'),kind!=='红桃')
    if(kind!=='红桃'){
      pick(g,'seat:4')
      assert.equal(g.players[4].hp,hp-1)
      assert.equal(g.players[1].equip.length,0)
    }
    checkCardOwnership(g)
  }
})

test('统率三军 · 国战黄月英单将集智可拒绝，真实延时锦囊可摸，转化与虚拟锦囊均不摸',()=>{
  const g=prepare('mobile:kingdoms:7')
  assert.equal(g.players[1].maxHp,4)
  const delay=give(g,1,'兵粮寸断'),top=g.pile.at(-1)!
  assert.equal(distance(g,1,4),3)
  play(g,delay,1)
  pick(g,'seat:4')
  const h=reload(g)
  pick(g,'invoke')
  pick(h,'pass')
  assert.deepEqual(g.players[1].hand,[top])
  assert.deepEqual(h.players[1].hand,[])
  assert.deepEqual(g.players[4].judge,[delay])
  checkCardOwnership(g)
  for(const converted of [true,false]){
    const q=prepare('mobile:kingdoms:7')
    const before=q.players[4].hp
    run(q,{k:'cardCommit',from:1,name:'决斗',costs:converted?[give(q,1,'闪')]:[],chosen:[4],conversion:converted?'借势':undefined})
    assert.equal(getDecision(q),null)
    assert.equal(q.players[4].hp,before-1)
    assert.deepEqual(q.players[1].hand,[])
    checkCardOwnership(q)
  }
})

test('统率三军 · 国战许褚单将先摸两张，再弃牌发动裸衣，传导和火攻不增伤',()=>{
  for(const kind of ['杀','决斗','传导','火攻']){
    const g=prepare('mobile:kingdoms:19')
    assert.equal(g.players[1].maxHp,5)
    const hp=g.players[4].hp,price=give(g,1,'青釭剑','equip')
    run(g,{k:'drawPhase',seat:1})
    assert.equal(g.players[1].hand.length,2)
    const h=reload(g)
    pick(h,'pass')
    assert.ok(!h.turn.luoyi)
    assert.deepEqual(h.players[1].equip,[price])
    pick(g,card(price))
    assert.ok(g.turn.luoyi&&g.discard.includes(price))
    run(g,{k:'damage',from:1,to:4,n:1,name:kind==='传导'?'杀':kind,chain:kind==='传导'})
    assert.equal(g.players[4].hp,hp-(['杀','决斗'].includes(kind)?2:1))
    checkCardOwnership(g)
  }
})

test('统率三军 · 界孙权主帅救援与前锋制衡分别按移动印次生效',()=>{
  const g=prepare('mobile:identity:235',0)
  assert.equal(skill(g,0,'救援'),false)
  const cost=give(g,0,'杀')
  run(g,{k:'play',seat:0})
  pick(g,'skill:制衡')
  pick(g,card(cost))
  assert.equal(g.players[0].hand.length,2)
  assert.ok(g.discard.includes(cost))
  const h=prepare('mobile:identity:235')
  assert.equal(skill(h,1,'救援'),true)
  h.players[1].hp=1
  h.players[0].faction='吴';h.players[0].hp=2
  h.active=0
  play(h,give(h,0,'桃'),0)
  assert.equal(getDecision(h)?.seat,0)
  pick(h,'invoke')
  assert.equal(h.players[1].hp,2)
  assert.equal(h.players[0].hp,2)
  assert.equal(h.players[0].hand.length,1)
  checkCardOwnership(h)
})

test('统率三军 · 原创魔吕布布阵后血契加伤，前锋阵亡双方奖惩与主帅终局',()=>{
  const g=prepare('ink:identity:mo-lvbu')
  run(g,{k:'play',seat:1})
  pick(g,'skill:血契');pick(g,'target:3')
  g.stack=[];g.decision=null
  g.players[3].hp=2
  run(g,{k:'damage',from:1,to:3,n:1,name:'决斗'})
  assert.equal(g.players[3].alive,false)
  assert.equal(g.players[1].hand.length,5)
  assert.equal(g.winner,null)
  run(g,{k:'forestDeath',to:4,from:1,direct:true})
  assert.equal(g.winner,'冷色胜利')
  checkCardOwnership(g)
})

test('统率三军 · 休闲及排位房沿用移动池，国战单将按独立名称禁用，不影响同名身份将',async()=>{
  const members=names.map((handle,i)=>({handle,uid:String(i+1).repeat(64)}))
  const bans=['国战黄月英','魔貂蝉']
  assert.throws(()=>checkedBans('team2v2',bans))
  assert.throws(()=>checkedBans('team3v3',['国战黄月英','国战黄月英']))
  for(const ranked of [true,false]){
    const {room}=await matchedLobby({members,code:'TEAMXA',mode:'team3v3',ranked,season:3,bans})
    assert.equal(room.edition,'mobile')
    assert.equal(room.ruleset,'all')
    assert.deepEqual(room.seasonPool,ranked?{season:3,heroes:[...bans].sort()}:undefined)
    const seen=new Set<string>()
    for(let seed=1;seed<=150;seed++){
      const g=createGame(names,seed,room.ruleset,'random','team3v3',0,room.seasonPool,room.edition)
      for(const s of g.competition!.pool)seen.add(s.hero)
    }
    assert.ok(seen.has('黄月英'))
    for(const name of bans)assert.equal(seen.has(name),!ranked,name)
  }
})

test('统率三军 · 谋诸葛亮开局和换轮各记录一次，前锋行动不重置轮次',()=>{
  const g=deploy('mobile:identity:571',0)
  for(const [i,p] of g.players.entries())if(i!==0)p.flags.silenced=true
  pick(g,'opening:1')
  assert.equal(g.round,1)
  assert.equal(getDecision(g)?.seat,0)
  pick(g,'name:杀')
  pick(g,'done')
  g.stack=[];g.decision=null
  g.competition!.acted=[1]
  nextTeamTurn(g,1)
  pick(g,'unit:3')
  assert.equal(g.round,1)
  assert.ok(!getDecision(g)?.prompt.includes('看破'))
  g.stack=[];g.decision=null
  g.competition!.acted=[0,1,2,3,4,5]
  nextTeamTurn(g,5)
  assert.equal(g.round,2)
  if(options(g).some(o=>o.id==='unit:1'))pick(g,'unit:1')
  assert.equal(getDecision(g)?.seat,0)
  assert.ok(getDecision(g)?.prompt.includes('看破'))
  assert.ok(!options(g).some(o=>o.id==='name:杀'))
  checkCardOwnership(g)
})

test('统率三军 · SP关羽单骑只检查己方主帅，敌军刘备不阻止觉醒',()=>{
  for(const lord of [1,4]){
    const g=prepare('mobile:identity:68',0)
    g.players[lord].hero='刘备';g.players[5-lord].hero='曹操'
    g.players[0].hp=1
    give(g,0,'杀');give(g,0,'闪')
    run(g,{k:'startTurn',seat:0})
    assert.equal(!!g.players[0].flags.danqi,lord===4)
    assert.equal(skill(g,0,'怒斩'),lord===4)
    checkCardOwnership(g)
  }
})

test('统率三军 · 神姜维回天先结额外回合，换轮时前锋移出候选，主帅死亡立即终局',()=>{
  for(const seat of [0,1] as const){
    const g=prepare('mobile:identity:645',seat)
    const owner=g.players[seat]
    assert.equal(skill(g,seat,'回天'),false)
    owner.hp=1
    run(g,{k:'loseHp',to:seat,n:1})
    pick(g,'target:4')
    assert.equal(owner.hp,1)
    assert.equal(skill(g,seat,'回天'),true)
    g.active=5
    g.competition!.acted=[1,0,2,4,3,5]
    run(g,{k:'nextTurn',seat:5})
    assert.equal(getDecision(g)?.seat,seat)
    assert.ok(getDecision(g)?.prompt.includes('回天'))
    pick(g,'invoke')
    assert.equal(g.active,seat)
    assert.ok(owner.alive)
    assert.equal(g.round,2)
    assert.deepEqual(g.competition!.acted,[1,0,2,4,3,5])
    const h=reload(g)
    h.stack=[];h.decision=null
    run(h,{k:'nextTurn',seat})
    assert.equal(h.players[seat].alive,false)
    assert.equal(h.round,3)
    if(seat===1){
      assert.equal(h.winner,'暖色胜利')
      assert.equal(getDecision(h),null)
    }else{
      assert.equal(h.winner,null)
      assert.equal(getDecision(h)?.seat,1)
      assert.deepEqual(options(h).map(o=>o.id),['unit:1','unit:2'])
    }
    checkCardOwnership(h)
  }
})
