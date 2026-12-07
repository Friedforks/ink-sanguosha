import test from 'node:test'
import assert from 'node:assert/strict'
import { table, give, pick, play, run } from '../game/card-test-support'
import { view } from '../game/engine'
import type { Game } from '../game/types'
import { routesFor, signatureFor, skillCaption } from '../app/game-ui/event-routes'

function publicSkill(g:Game,name:string) {
  const event = view(g,null).events.findLast(e=>e.type==='skill' && e.label===name)
  assert.ok(event,'expected a public '+name+' event')
  return event
}

test('甘露的两端是被选中的装备区，单侧有牌时只从有牌的席位飞出',()=>{
  for (const oneWay of [false,true]) {
    const g=table();g.ruleset='all';g.players[0].hero='吴国太'
    g.players[0].hp=2
    give(g,1,'八卦阵','equip')
    if(!oneWay)give(g,3,'诸葛连弩','equip')
    run(g,{k:'play',seat:0});pick(g,'skill:甘露');pick(g,'target:1');pick(g,'target:3')
    const e=publicSkill(g,'甘露'),legs=routesFor(e)
    assert.equal(skillCaption(e).source,'1号席')
    assert.deepEqual(legs.map(r=>[r.from.zone,r.from.seat,r.to.zone,r.to.seat]),
      oneWay?[['equip',1,'equip',3]]:[['equip',1,'equip',3],['equip',3,'equip',1]])
    assert.equal(legs[0].visual,'exchange')
    const old={...e,swapCounts:undefined}
    assert.deepEqual(routesFor(old).map(r=>r.visual),['exchange-link'])
  }
})
test('公开关系标明离间的两名男性、奋威的受护席和断肠的凶手',()=>{
  const duel=table();duel.players[0].hero='貂蝉'
  const cost=give(duel,0,'闪')
  run(duel,{k:'play',seat:0});pick(duel,'skill:离间');pick(duel,'card:'+cost);pick(duel,'target:1');pick(duel,'target:2')
  assert.deepEqual(publicSkill(duel,'离间').targets,[1,2])
  const shelter=table();shelter.ruleset='all';shelter.players[2].hero='界甘宁'
  play(shelter,give(shelter,0,'南蛮入侵'));pick(shelter,'target:1');pick(shelter,'target:3');pick(shelter,'done')
  assert.deepEqual(skillCaption(publicSkill(shelter,'奋威')),{source:'3号席',targets:'2号席、4号席',result:'锦囊对所选席位无效'})
  const death=table();death.ruleset='all';death.players[2].hero='蔡文姬';death.players[1].hero='张飞'
  run(death,{k:'damage',from:1,to:2,n:5,name:'决斗'})
  assert.deepEqual(skillCaption(publicSkill(death,'断肠')),{source:'3号席',targets:'2号席',result:'失去技能'})
})

test('观星与破军只绘制公开动作；遗礼的标记落在获橘席',()=>{
  const stars=table();stars.players[0].hero='诸葛亮'
  run(stars,{k:'stargazeOffer',seat:0});pick(stars,'invoke')
  assert.deepEqual(routesFor(publicSkill(stars,'观星')),[{from:{zone:'deck',seat:undefined},to:{zone:'seat',seat:0},visual:'stargaze',label:'观星'}])
  assert.ok(!view(stars,null).reveals.length)
  const raid=table();raid.ruleset='all';raid.players[0].hero='界徐盛'
  give(raid,1,'桃');give(raid,1,'决斗')
  run(raid,{k:'slash',from:0,to:1});pick(raid,'hand');pick(raid,'done')
  const mark=view(raid,null).events.find(e=>e.type==='skill' && e.label==='破军' && e.amount)
  assert.ok(mark);assert.equal(skillCaption(mark).result,'扣置 1 张牌')
  assert.deepEqual(routesFor(mark).map(r=>[r.from.seat,r.to.seat,r.visual,r.label]),[[0,1,'raid','破军']])
  const gift=table();gift.ruleset='all';gift.players[0].hero='陆绩';gift.players[0].flags.oranges=2
  run(gift,{k:'shadowGiftOrange',seat:0});pick(gift,'give');pick(gift,'target:3')
  assert.equal(view(gift,null).players[3].statuses?.find(s=>s.id==='oranges')?.value,1)
  assert.deepEqual(routesFor(publicSkill(gift,'遗礼')).map(r=>[r.from.seat,r.to.seat,r.visual]),[[0,3,'orange']])
})

test('雷击和鬼才都指向嵌套判定的目标，铁骑指向自己所选的杀目标',()=>{
  const g=table();g.ruleset='expansion'
  ;['张飞','张角','马超','司马懿','吕蒙'].forEach((h,i)=>g.players[i].hero=h)
  const slash=give(g,0,'杀'),dodge=give(g,1,'闪'),black=give(g,3,'杀','hand','黑桃')
  play(g,slash);pick(g,'seat:1');pick(g,'card:'+dodge);pick(g,'target:2');pick(g,'card:'+black)
  assert.deepEqual(routesFor(publicSkill(g,'雷击')).map(r=>[r.from.seat,r.to.seat,r.visual]),[[1,2,'lightning']])
  assert.deepEqual(routesFor(publicSkill(g,'鬼才')).map(r=>[r.from.seat,r.to.seat,r.to.zone,r.visual]),[[3,2,'judge','rejudge']])
  const horse=table();horse.players[0].hero='马超'
  play(horse,give(horse,0,'杀'));pick(horse,'seat:2');pick(horse,'invoke')
  const event=publicSkill(horse,'铁骑')
  assert.deepEqual(routesFor(event).map(r=>[r.from.seat,r.to.seat,r.visual]),[[0,2,'cavalry']])
  assert.equal(signatureFor('铁骑 · 判定'),'cavalry')
})

test('火杀与雷杀在出牌阶段具有不同形状；群攻传达先宣告再逐席结算',()=>{
  for(const name of ['火杀','雷杀']){
    const g=table(5,'identity')
    play(g,give(g,0,name));pick(g,'seat:1')
    const start=view(g,null).events.find(e=>e.stage==='start')!
    assert.deepEqual(routesFor(start).map(r=>[r.from.seat,r.to.seat,r.visual]),[[0,1,name==='火杀'?'fire-card':'thunder-card']])
  }
  const group=table(8);play(group,give(group,0,'南蛮入侵'))
  const events=view(group,null).events
  const start=events.find(e=>e.stage==='start')!
  assert.equal(routesFor(start)[0].to.zone,'center')
  assert.deepEqual(start.targets,[1,2,3,4,5,6,7])
  assert.deepEqual(events.filter(e=>e.stage==='target').map(e=>routesFor(e)[0].to.seat),start.targets)
})
