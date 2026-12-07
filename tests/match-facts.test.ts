import assert from 'node:assert/strict'
import test from 'node:test'
import {give,pick,run,table} from '../game/card-test-support'
import {getDecision} from '../game/engine'
import {describeCard,journal} from '../game/match-memory'
import {label} from '../game/shared'
import {modelTable} from '../server/model-context'

test('奇制弃置后洗回同一张牌，目标私有记忆依次记录离手及重新取得，其他席只知公开弃牌',()=>{
  const g=table();g.ruleset='expansion';g.players[0].hero='王基'
  const id=give(g,1,'桃');g.players[4].hand.push(...g.pile.splice(0))
  run(g,{k:'shadowOddCard',seat:0,to:1});pick(g,'hand')
  assert.deepEqual(g.players[1].hand,[id])
  const owner=modelTable(g,1,false).history.timeline.filter(row=>row[1]==='hand')
  assert.deepEqual(owner,[[1,'hand',[],[describeCard(g,id)]],[1,'hand',[describeCard(g,id)],[]]])
  assert.ok(modelTable(g,3,false).history.timeline.some(row=>row[1]==='log'&&row[2].includes('弃')&&row[2].includes(label(g,id))))
  assert.ok(!modelTable(g,3,false).history.timeline.some(row=>row[1]==='hand'))
})
test('局外席完整知悉五谷每张公开牌与归属、涉猎展示与去向、铁索实体牌及两个目标的横置变化',()=>{
  const g=table(),who=0,outsider=4;g.ruleset='expansion'
  const harvest=give(g,who,'五谷丰登'),shown=g.pile.slice(-5)
  run(g,{k:'play',seat:who});pick(g,'card:'+harvest)
  const taken:number[]=[]
  for(let i=0;i<5;i++){const d=getDecision(g)!;assert.equal(d.seat,i);const id=Number(d.options[0].id.split(':')[1]);taken.push(id);pick(g,'pick:'+id)}
  const publicRows=()=>modelTable(g,outsider,false).history.timeline.filter(row=>row[0]===-1&&row[1]==='log').map(row=>row[2]).join('\n')
  assert.ok(publicRows().includes('五谷丰登展示'));for(const id of shown)assert.ok(publicRows().includes(label(g,id)))
  for(const [seat,id] of taken.entries())assert.ok(publicRows().includes(g.players[seat].name+' 从五谷丰登获得'+label(g,id)))
  g.decision=null;g.stack=[];g.players[1].hero='神吕蒙';const dealt=g.pile.slice(-5)
  run(g,{k:'windHunt',seat:1});while(getDecision(g)?.prompt.includes('涉猎'))pick(g,getDecision(g)!.options[0].id)
  assert.ok(publicRows().includes('涉猎展示'));assert.ok(publicRows().includes('涉猎获得'))
  for(const id of dealt)assert.ok(publicRows().includes(label(g,id)))
  g.players[0].hero='庞统';const iron=give(g,0,'杀','hand','梅花')
  run(g,{k:'play',seat:0});pick(g,'lianhuan:'+iron);pick(g,'seat:2');pick(g,'seat:3')
  assert.ok(publicRows().split('\n').some(line=>line.includes('使用')&&line.includes('铁索连环')&&line.includes(label(g,iron))))
  for(const s of [2,3])assert.ok(modelTable(g,outsider,false).history.timeline.some(row=>row[1]==='event'&&row[2].to===s&&row[2].label==='连环'))
})
test('七星分发时所有七张星进入本人私有记忆，放弃交换也能回忆，其他席没有牌面',()=>{
  const g=table();g.ruleset='expansion';g.players[0].hero='神诸葛亮';give(g,0,'杀')
  run(g,{k:'godsFirstStars',seat:0});pick(g,'pass')
  const stars:number[]=g.players[0].flags.stars
  const marked=journal(g).rows.find(row=>row[0]===0&&row[1]==='look')
  assert.deepEqual(marked?.[2],stars.map(id=>describeCard(g,id)))
  assert.ok(!modelTable(g,1,false).history.timeline.some(row=>row[1]==='look'))
})
test('技能实际展示时就入档：明任公开，荣与化身只写所有者，私看目标手牌只写观看者',()=>{
  const g=table();g.ruleset='expansion'
  const mark=give(g,0,'杀'),secret=give(g,1,'闪')
  run(g,{k:'shadowPutRen',seat:0,card:mark})
  assert.ok(modelTable(g,4,false).history.timeline.some(row=>row[1]==='log'&&row[2].includes('为任')&&row[2].includes(label(g,mark))))
  run(g,{k:'tSetRong',seat:0,to:1,card:secret},{k:'mountGainAvatar',seat:0})
  const reserve=journal(g).rows.filter(row=>row[0]===0&&row[1]==='look')
  assert.ok(reserve.some(row=>row[1]==='look'&&row[2].includes(describeCard(g,secret))))
  assert.ok(reserve.some(row=>row[1]==='look'&&row[2].includes(g.players[0].flags.avatars[0])))
  assert.ok(!modelTable(g,4,false).history.timeline.some(row=>row[1]==='look'))
  const hidden=give(g,2,'桃')
  run(g,{k:'windInspect',seat:1,to:2})
  assert.ok(getDecision(g));assert.ok(modelTable(g,1,false).history.timeline.some(row=>row[1]==='look'&&row[2].includes(describeCard(g,hidden))))
  assert.ok(!modelTable(g,4,false).history.timeline.some(row=>row[1]==='look'))
})
test('反馈取公开装备记录来源和牌面；反馈盲取手牌只公开动作，不公布隐藏牌面',()=>{
  const g=table();g.players[0].hero='司马懿';const equip=give(g,1,'八卦阵','equip')
  const secret=give(g,1,'闪')
  run(g,{k:'damage',from:1,to:0,n:1});pick(g,'equip:'+equip)
  const rows=()=>modelTable(g,3,false).history.timeline
  assert.ok(rows().some(row=>row[1]==='log'&&row[2].includes(g.players[0].name)&&row[2].includes(g.players[1].name)&&row[2].includes(label(g,equip))))
  run(g,{k:'damage',from:1,to:0,n:1});pick(g,'hand')
  assert.ok(g.players[0].hand.includes(secret))
  assert.ok(!JSON.stringify(rows()).includes(label(g,secret)));assert.ok(!JSON.stringify(rows()).includes(describeCard(g,secret)))
})
