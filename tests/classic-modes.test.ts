import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createGame, getDecision, view } from '../game/engine'
import { kingdomBurial, showKingdom, kingdomWinner } from '../game/kingdoms'
import { kingdomHero, kingdomHeroes, kingdomDeck, isKingdomPair, isPerfectPair } from '../game/kingdoms-catalog'
import { pick, give, run } from '../game/card-test-support'
import { countOutcome } from '../game/match-report'
import { deck, type Ruleset } from '../game/catalog'
import { militaryDeck } from '../game/military-deck'
import { savedGameMode } from '../game/room-rules'
import { discard, draw } from '../game/shared'
import { makeRoom, project } from '../server/room'
import { modelTable } from '../server/model-context'
import { publicChatInput } from '../server/public-chat'
import type { Game } from '../game/types'

const names=['一','二','三','四','五','六','七','八']
const draft=(n:number,seed=19)=>createGame(names.slice(0,n),seed,'standard','random','kingdoms')
function pair(g:Game,seat:number,head:string,deputy:string){
  Object.assign(g.players[seat],{hero:'',faction:'',role:'',gender:'',hp:4,maxHp:4,flags:{},hand:[],equip:[],judge:[],
    kingdom:{head,deputy,headShown:false,deputyShown:false}})
}
function fixed(){
  const g=draft(5)
  g.stack=[];g.decision=null;g.active=0;g.phase='出牌阶段';g.turn={slashes:0};g.kingdomFirstReveal=true
  pair(g,0,'刘备','关羽');pair(g,1,'司马懿','郭嘉');pair(g,2,'陆逊','小乔')
  pair(g,3,'张辽','许褚');pair(g,4,'张飞','赵云')
  return g
}
test('国战私选四名，合法主副将不重复，主将或副将分别独立保密，包括房主、纯模型及公开聊天',()=>{
  const g=draft(8)
  const r=makeRoom('KGTEST','host',{size:8,mode:'kingdoms',agentVision:'omniscient'},0)
  r.game=g;r.phase='playing';r.seats=names.map(name=>({kind:'model',owner:'host',name}))
  const cards=g.players.flatMap(p=>p.flags.kingdomDraft as string[])
  assert.equal(cards.length,32);assert.equal(new Set(cards).size,32)
  assert.equal(r.agentVision,'seat')
  while(g.phase==='选将'){
    const d=getDecision(g)!
    const mine=view(g,d.seat)
    assert.equal(mine.kingdomCandidates?.length,4)
    const publicState=project(r,'host','all')
    assert.equal(publicState.decision,null);assert.equal(publicState.game?.kingdomCandidates,undefined)
    for(const p of publicState.game!.players){assert.ok(!p.kingdom?.head&&!p.kingdom?.deputy);assert.equal(p.hero,'')}
    assert.equal(modelTable(g,d.seat,true).perspective,'按席位可见')
    assert.ok(modelTable(g,d.seat,false).draft?.length)
    assert.equal(modelTable(g,(d.seat+1)%8,false).draft,undefined)
    pick(g,d.options[0].id)
  }
  for(const [i,p] of g.players.entries()){
    assert.ok(isKingdomPair(p.kingdom!.head,p.kingdom!.deputy))
    assert.equal(p.maxHp,Math.floor(kingdomHero(p.kingdom!.head)!.hp+kingdomHero(p.kingdom!.deputy)!.hp))
    assert.deepEqual(view(g,i).players[i].kingdom,p.kingdom)
    assert.equal(view(g,null).players[i].role,undefined)
    const publicText=JSON.stringify(publicChatInput(r,i,null))
    assert.ok(!publicText.includes('"'+p.kingdom!.deputy+'"'))
  }
  const seat=g.active,p=g.players[seat];pick(g,'deputy')
  assert.equal(view(g,null).players[seat].kingdom?.head,null)
  assert.equal(view(g,null).players[seat].hero,p.kingdom!.deputy)
  assert.equal(g.decision?.prompt,'首亮 · 选择奖励')
  const before=p.hand.length;pick(g,'draw');assert.ok(p.hand.length>=before+2)
})
test('同势力过半成为独立野心家，阵亡势力计入人数，友伤统计按造成伤害时的明置状态',()=>{
  const g=fixed()
  pair(g,2,'夏侯惇','夏侯渊');pair(g,4,'曹操','典韦')
  countOutcome(g,{type:'damage',from:1,to:3,label:'杀',amount:2})
  showKingdom(g,1,['deputy']);showKingdom(g,3,['head'])
  countOutcome(g,{type:'damage',from:1,to:3,label:'杀',amount:1})
  const flow=g.stats!.pairs[0]
  assert.deepEqual([flow.hits,flow.damage,flow.alliedHits,flow.alliedDamage],[2,3,1,1])
  g.players[3].alive=false
  showKingdom(g,2,['head']);showKingdom(g,4,['deputy'])
  assert.match(g.players[2].role,/野心家/);assert.notEqual(g.players[2].role,g.players[4].role)
  for(const i of [0,1])g.players[i].alive=false
  kingdomWinner(g);assert.equal(g.winner,null)
  g.players[4].alive=false;kingdomWinner(g);assert.equal(g.winner,g.players[2].role)
})
test('珠联璧合与半鱼在首次双明时结算，倾城再次盖回后不重复；祸水保留死亡验明',()=>{
  const g=fixed();pair(g,1,'刘备','甘夫人')
  assert.ok(isPerfectPair('刘备','甘夫人'))
  showKingdom(g,1,['deputy']);assert.equal(g.players[1].gender,'女')
  showKingdom(g,1,['head']);assert.equal(g.players[1].gender,'男')
  assert.deepEqual(g.stack.filter(t=>t.k==='kgReward').map(t=>t.reason).sort(),['半阴阳鱼','珠联璧合'])
  g.stack=[];g.players[1].kingdom!.headShown=false;showKingdom(g,1,['head']);assert.equal(g.stack.filter(t=>t.k==='kgReward').length,0)
  pair(g,0,'邹氏','华佗');showKingdom(g,0,['head']);showKingdom(g,2,['head']);assert.equal(g.players[2].hero,'')
  showKingdom(g,2,['head','deputy'],true);assert.equal(g.players[2].role,'吴')
})
test('同势力击杀清空手牌和装备，击杀异方含死者人数，未确定势力无奖惩',()=>{
  const g=fixed();showKingdom(g,1,['deputy']);showKingdom(g,3,['deputy'])
  showKingdom(g,0,['head']);g.players[3].alive=false
  kingdomBurial(g,3,0);assert.equal(g.players[0].hand.length,2)
  kingdomBurial(g,3,4);assert.equal(g.players[4].hand.length,0)
  give(g,1,'杀');give(g,1,'八卦阵','equip')
  kingdomBurial(g,3,1);assert.deepEqual([...g.players[1].hand,...g.players[1].equip],[])
})
test('伤后双将可分别明置并在重连后依序触发反馈、遗计；改判前可直接用暗将鬼才',()=>{
  let g=fixed();const card=give(g,0,'杀')
  run(g,{k:'afterDamage',from:0,to:1,n:1})
  assert.equal(g.decision?.privateToActor,true);pick(g,'head')
  assert.equal(g.decision?.skillContext?.skill,'反馈');pick(g,'hand')
  assert.ok(g.players[1].hand.includes(card))
  assert.equal(g.decision?.privateToActor,true)
  assert.equal(g.players[1].kingdom!.deputyShown,false)
  g=JSON.parse(JSON.stringify(g));pick(g,'invoke')
  if(g.decision?.prompt.includes('半阴阳鱼'))pick(g,'pass')
  if(g.decision?.prompt.includes('珠联璧合'))pick(g,'pass')
  assert.equal(g.players[1].kingdom!.deputyShown,true)
  assert.ok(g.decision?.prompt.includes('遗计'))
  g=fixed();const substitute=give(g,1,'闪')
  run(g,{k:'judge',seat:0,then:{k:'message',text:'判定结束'}})
  assert.equal(g.decision?.seat,1);assert.equal(g.decision?.privateToActor,true)
  pick(g,'card:'+substitute);assert.equal(g.players[1].kingdom?.headShown,true)
  assert.ok(g.discard.includes(substitute))
})
test('经典国战60将108牌、军八160牌；普通及纯标准身份都支持五至八人',()=>{
  assert.equal(kingdomHeroes.length,60);assert.equal(kingdomDeck.length,108)
  for(const n of [4,5,6,7,8])assert.equal(draft(n).players.length,n)
  assert.throws(()=>makeRoom('ROOMAA','u',{size:7,mode:'military8'},0))
  assert.throws(()=>makeRoom('ROOMAA','u',{size:4},0))
  assert.throws(()=>makeRoom('ROOMAA','u',{size:8,mode:'unknown'},0))
  for(const size of [5,6,7,8]){
    const players=names.slice(0,size)
    const g=createGame(players,9)
    assert.equal(g.mode,'identity');assert.equal(g.cards.length,160)
    for(const pool of ['standard','all','wind'] satisfies Ruleset[]){
      for(const mode of ['standard','identity'] as const){
        const g=createGame(players,9,pool,'random',mode)
        const expected=mode==='standard'?deck:[...deck,...militaryDeck]
        assert.deepEqual(g.cards,expected.map((face,id)=>({...face,id})))
        assert.deepEqual([...g.pile].sort((a,b)=>a-b),g.cards.map(c=>c.id))
        assert.equal(view(g,null).mode,mode)
      }
    }
  }
  for(const mode of ['identity','standard'] as const)for(const size of [4,9]){
    assert.throws(()=>createGame(Array(size).fill('席'),9,'standard','random',mode))
    assert.throws(()=>makeRoom('ROOMAA','u',{size,mode},0))
  }
  const g=createGame(names,9,'standard','random','military8')
  assert.equal(g.cards.length,160)
  assert.deepEqual(view(g,null).roleCounts,{主公:1,忠臣:2,反贼:4,内奸:1})
  const free=createGame(names,42,'all','free')
  assert.ok(free.decision?.options.some(o=>o.id==='hero:陈琳'))
})

test('旧身份局的108张实体、副本中的衍生牌、待响应和洗牌按原存档继续',()=>{
  for(const oldMode of [undefined,'identity'] as const){
    const original=createGame(names.slice(0,5),19,'standard','random','standard')
    original.mode=oldMode
    while(original.phase==='选将'){const d=getDecision(original)!;pick(original,d.options[0].id)}
    const restored=JSON.parse(JSON.stringify(original)) as Game
    assert.deepEqual(getDecision(restored),getDecision(original))
    assert.equal(view(restored,null).mode,'standard');assert.equal(restored.mode,oldMode)
    assert.deepEqual(restored.cards,original.cards);assert.deepEqual(restored.pile,original.pile)
    for(let n=0;n<60&&!restored.winner;n++){
      const d=getDecision(original)!,choice=d.options[0].id
      act(original,d.seat,d.id,choice);act(restored,d.seat,d.id,choice)
      assert.deepEqual(getDecision(restored),getDecision(original))
      assert.equal(restored.cards.length,108)
    }
    assert.deepEqual(restored.pile,original.pile);assert.deepEqual(restored.discard,original.discard)
    for(const game of [restored,original]){
      while(game.pile.length)discard(game,game.pile.at(-1)!)
      assert.ok(game.discard.length>=3)
    }
    assert.deepEqual(draw(restored,0,3),draw(original,0,3))
    assert.deepEqual(restored.pile,original.pile);assert.ok(restored.pile.length)
    assert.equal(restored.cards.length,108);checkZones(restored)
    const generated=Array.from({length:52},()=>({...deck[0]}))
    assert.equal(savedGameMode({mode:oldMode,cards:[...deck,...generated]}),'standard')
  }
})
function checkZones(g:Game){
  const zones=[g.pile,g.table,g.discard,...g.players.flatMap(p=>[p.hand,p.equip,p.judge,p.flags.windWounds??[],p.flags.fields??[],p.flags.kgLuoshenReserve??[]])]
  const ids=zones.flat()
  assert.equal(ids.length,g.cards.length);assert.equal(new Set(ids).size,ids.length)
}
test('国战明置后仍可指定目标，陆逊谦逊取消已使用的顺手，黄月英集智先获得发动时机',()=>{
  const g=fixed();pair(g,0,'黄月英','刘备')
  showKingdom(g,0,['head']);showKingdom(g,2,['head'])
  g.stack=[];give(g,2,'杀')
  const trick=give(g,0,'顺手牵羊')
  run(g,{k:'play',seat:0});pick(g,'card:'+trick);pick(g,'seat:2')
  assert.equal(g.decision?.skillContext?.skill,'集智');pick(g,'invoke')
  assert.ok(g.discard.includes(trick));assert.equal(g.players[2].hand.length,1)
  assert.ok(g.events?.some(e=>e.label==='谦逊'))
})
test('明置空城的诸葛亮仍可被杀指定，支付后取消；贾诩可为黑色锦囊明置帷幕',()=>{
  const g=fixed();pair(g,1,'诸葛亮','马超');showKingdom(g,1,['head']);g.stack=[]
  pair(g,2,'贾诩','纪灵');give(g,2,'闪')
  const slash=give(g,0,'杀')
  run(g,{k:'play',seat:0});pick(g,'card:'+slash);pick(g,'seat:1')
  assert.ok(g.discard.includes(slash));assert.equal(g.players[1].hp,4)
  const trick=give(g,0,'过河拆桥','hand','黑桃')
  g.decision=null;g.stack=[]
  run(g,{k:'play',seat:0});pick(g,'card:'+trick);pick(g,'seat:2');pick(g,'head')
  assert.equal(g.players[2].hero,'贾诩');assert.equal(g.players[2].hand.length,1)
  assert.ok(g.events?.some(e=>e.label==='帷幕'));assert.ok(g.discard.includes(trick))
})
test('国战基础六十将都通过实际抽取的候选入场并走到终局',t=>{
  const seen=new Map<string,number>();let matches=0,decisions=0
  for(let seed=1;seed<=180&&seen.size<kingdomHeroes.length;seed++){
    const g=draft(8,seed*314159);let state=seed*99
    const roll=()=>{state=(Math.imul(state,1103515245)+12345)>>>0;return state/4294967296}
    let steps=0
    while(!g.winner){
      assert.ok(++steps<22000)
      const d=getDecision(g)!
      let choices=d.options
      if(choices[0]?.id.startsWith('kgHero:')){
        const n=Math.min(...choices.map(o=>seen.get(o.id.slice(7))??0))
        choices=choices.filter(o=>(seen.get(o.id.slice(7))??0)===n)
      }else if(choices.some(o=>o.id==='both'))choices=choices.filter(o=>o.id==='both')
      else if(roll()<.8&&choices.some(o=>!['pass','end','cancel'].includes(o.id)))choices=choices.filter(o=>!['pass','end','cancel'].includes(o.id))
      const choice=choices[Math.floor(roll()*choices.length)]
      if(choice.id.startsWith('kgHero:')){const name=choice.id.slice(7);seen.set(name,(seen.get(name)??0)+1)}
      act(g,d.seat,d.id,choice.id);checkZones(g)
    }
    matches++;decisions+=steps
  }
  assert.deepEqual([...seen.keys()].sort(),kingdomHeroes.map(h=>h.name).sort())
  t.diagnostic(matches+'盘完整国战，60名实选武将，'+decisions+'次决定')
})
test('普通身份、纯标准、经典军八与国战在各自合法人数中走到终局，途中续局且牌张守恒',t=>{
  let rounds=0,actions=0,draws=0
  for(const [mode,sizes] of [['kingdoms',[4,5,6,7,8]],['military8',[8]],['standard',[5,6,7,8]],['identity',[5,6,7,8]]] as const){
    for(const size of sizes)for(let n=1;n<=4;n++){
      let g=createGame(names.slice(0,size),n*1307+size*31,'standard','random',mode)
      let rnd=n*9331+size,steps=0
      const random=()=>{rnd=(Math.imul(rnd,1664525)+1013904223)>>>0;return rnd/4294967296}
      while(!g.winner){
        const d=getDecision(g)!
        assert.ok(++steps<=22000&&d?.options.length,mode+' '+size+' / '+n+' / '+g.phase)
        let options=d.options
        if(options.some(o=>o.id==='both'))options=options.filter(o=>o.id==='both')
        else if(random()<0.8&&options.some(o=>!['end','pass','cancel'].includes(o.id)))options=options.filter(o=>!['end','pass','cancel'].includes(o.id))
        if(steps%67===0){g=JSON.parse(JSON.stringify(g));assert.deepEqual(getDecision(g),d)}
        act(g,d.seat,d.id,options[Math.floor(random()*options.length)].id)
        checkZones(g)
      }
      actions+=steps;rounds++;if(g.winner==='和局')draws++
      const final=view(g,null);assert.ok(final.report)
      if(mode==='kingdoms')assert.ok(final.players.every(p=>p.kingdom?.head&&p.kingdom?.deputy))
    }
  }
  t.diagnostic(rounds+'盘，'+actions+'次决定，'+draws+'盘和局')
})
