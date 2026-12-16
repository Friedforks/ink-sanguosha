import test from 'node:test'
import assert from 'node:assert/strict'
import {board,card,draft,options,reload,top} from './mobile-identity-fixture'
import {find,give,pick,play,run} from '../game/card-test-support'
import {humanDecision} from '../game/skill-ui'
import {createGame,getDecision,view} from '../game/engine'
import {skill,skillChanges} from '../game/shared'
import {canSlash,cardOptions} from '../game/cards'
import {checkCardOwnership} from '../scripts/simulate-mobile'
import {seatHero} from '../game/seat-skills'
import {heroImage} from '../app/game-ui/public-portrait'
import {existsSync} from 'node:fs'

test('身份#235 制衡 · 弃尽手牌奖励，装备单独弃置无额外收益',()=>{
  for(const equipment of [false,true]){
    const g=board(235)
    const id=equipment?give(g,1,'藤甲','equip'):give(g,1,'杀')
    run(g,{k:'play',seat:1})
    pick(g,'skill:制衡')
    pick(g,card(id))
    assert.equal(g.players[1].hand.length,equipment?1:2)
    assert.ok(!options(g).some(o=>o.id==='skill:制衡'))
    checkCardOwnership(g)
  }
})
test('身份#235 救援 · 吴将自用桃，转移回复或保留，非主公无权发动',()=>{
  const g=board(235,0),a=g.players[0],b=g.players[1]
  a.hp=1;b.faction='吴';b.hp=2;g.active=1
  play(g,give(g,1,'桃'),1)
  assert.equal(getDecision(g)?.seat,1)
  const h=reload(g)
  pick(g,'invoke')
  assert.equal(a.hp,2);assert.equal(b.hp,2);assert.equal(b.hand.length,1)
  pick(h,'pass')
  assert.equal(h.players[0].hp,1);assert.equal(h.players[1].hp,3)
  assert.ok(!skill(board(235),1,'救援'))
  checkCardOwnership(g)
})
test('身份#571 看破 · 轮初私密记录，取消一次，跨轮排除旧名，保留总次数',()=>{
  const g=draft({1:571})
  assert.equal(getDecision(g)?.seat,1)
  pick(g,'name:杀');pick(g,'done')
  g.stack=[];g.decision=null
  for(const p of g.players)g.pile.push(...p.hand.splice(0))
  const hp=g.players[1].hp
  play(g,give(g,0,'杀'))
  pick(g,'seat:1')
  assert.equal(getDecision(g)?.seat,1)
  assert.ok(reload(g).decision?.privateToActor)
  assert.ok(!view(g,3).players[1].statuses?.some(s=>s.id==='kanpo'))
  pick(g,'invoke')
  assert.equal(g.players[1].hp,hp)
  assert.equal(g.players[1].hand.length,1)
  assert.deepEqual(g.players[1].flags.kanpo,[])
  run(g,{k:'startTurn',seat:0})
  assert.ok(!options(g).some(o=>o.id==='name:杀'))
  pick(g,'name:闪');pick(g,'name:桃');pick(g,'name:酒')
  assert.equal(g.players[1].flags.kanpoUsed,4)
  checkCardOwnership(g)
})
test('身份#571 火计 · 同势力传播、限次、伤害累计，卧龙转化不混入',()=>{
  const g=board(571)
  const id=give(g,1,'桃')
  assert.ok(!cardOptions(g,1).some(o=>o.id==='huoji:'+id))
  g.players.forEach((p,i)=>p.faction=i===0||i===2?'吴':'蜀')
  const hp=g.players.map(p=>p.hp)
  run(g,{k:'play',seat:1})
  pick(g,'skill:火计');pick(g,'target:2')
  assert.equal(g.players[1].flags.mouDamage,2)
  assert.deepEqual(g.players.map(p=>p.hp),hp.map((n,i)=>n-Number(i===0||i===2)))
  assert.ok(!options(g).some(o=>o.id==='skill:火计'))
})
test('身份#571 观星/空城 · 星牌能响应，空城可被选择并实际判定，星数递减',()=>{
  const g=board(571),p=g.players[1]
  p.flags.mouDamage=5
  const dodge=find(g,'闪')
  top(g,dodge)
  run(g,{k:'turnPreparation',seat:1})
  assert.equal(p.flags.stars.length,7)
  assert.ok(!skill(g,1,'火计')&&!skill(g,1,'看破')&&skill(g,1,'观星')&&skill(g,1,'空城'))
  assert.ok(seatHero(view(g,1).players[1])?.skills.find(s=>s.name==='空城')?.description.includes('判定'))
  g.stack=[];pick(g,'done')
  g.active=0
  assert.ok(canSlash(g,0,1))
  play(g,give(g,0,'杀'));pick(g,'seat:1');pick(g,card(dodge))
  assert.equal(p.flags.stars.length,6)
  top(g,g.pile.find(i=>g.cards[i].rank===1)!)
  run(g,{k:'damage',to:1,from:0,n:1})
  assert.equal(p.hp,p.maxHp)
  for(const n of [4,1,0]){
    run(g,{k:'mobileMouPrepare',seat:1})
    assert.equal(p.flags.stars.length,n)
    if(n)pick(g,'done')
  }
  run(g,{k:'damage',to:1,from:0,n:1})
  assert.equal(p.hp,p.maxHp-2)
  checkCardOwnership(g)
})
test('身份#571 火计 · 濒死使命失败保留火计和看破',()=>{
  const g=board(571),p=g.players[1]
  p.hp=1
  const peach=give(g,1,'桃')
  run(g,{k:'loseHp',to:1,n:1})
  pick(g,card(peach))
  p.flags.mouDamage=8
  run(g,{k:'mobileMouPrepare',seat:1})
  assert.equal(p.flags.mouFate,'failed')
  assert.ok(skill(g,1,'火计')&&skill(g,1,'看破'))
})
test('身份#615 壮誓/饮战 · 联合支付，无距离、禁响应及免次数。饮战两条件同时满足',()=>{
  const g=board(615),p=g.players[1],b=g.players[3]
  const fodder=give(g,1,'闪'),slash=give(g,1,'杀'),dodge=give(g,3,'闪')
  b.hp=4;b.maxHp=4
  run(g,{k:'playPhase',seat:1})
  pick(g,card(fodder));pick(g,'hp:1')
  assert.ok(canSlash(g,1,3))
  pick(g,card(slash));pick(g,'seat:3')
  assert.equal(b.hp,2)
  assert.equal(g.turn.slashes,0)
  pick(g,'hand')
  assert.equal(p.hp,4)
  assert.deepEqual(p.hand,[dodge])
  assert.ok(!canSlash(g,1,3))
  checkCardOwnership(g)
})
test('身份#615 忠傲/困奋/狂骨 · 放弃壮誓，获得锁定困奋；狂骨单次伤害选择摸一张',()=>{
  const g=board(615),p=g.players[1]
  run(g,{k:'playPhase',seat:1});pick(g,'pass')
  assert.ok(!skill(g,1,'壮誓')&&skill(g,1,'困奋')&&skill(g,1,'狂骨'))
  assert.ok(skillChanges(g,1).disabledSkills?.includes('壮誓'))
  g.stack=[];g.decision=null
  run(g,{k:'endPhase',seat:1})
  assert.equal(p.hp,3);assert.equal(p.hand.length,2)
  run(g,{k:'damage',from:1,to:2,n:2})
  pick(g,'draw')
  assert.equal(p.hand.length,3)
  assert.equal(p.hp,3)
  assert.ok(!g.decision)
  checkCardOwnership(g)
})
test('身份#615 忠傲/狂骨 · 击杀升级，背水弃牌和次数增加',()=>{
  const g=board(615),p=g.players[1]
  const cost=give(g,1,'闪')
  p.hp=2;g.players[2].hp=1
  run(g,{k:'damage',from:1,to:2,n:1})
  assert.equal(p.flags.shiFate,'success')
  pick(g,card(cost))
  assert.equal(g.turn.moreSlashes,1)
  assert.equal(p.hp,3)
  assert.ok(g.discard.includes(cost))
  checkCardOwnership(g)
})
test('军八 · 三个版本均可通过移动版自由选将入场，初始技能不提前升级',()=>{
  const g=createGame(Array.from({length:8},(_,i)=>String(i)),10000,'all','free','military8',0,undefined,'mobile')
  for(const id of [235,571,615,11,3,9,1,8]){
    const seat=getDecision(g)!.seat
    const choice=options(g).find(o=>o.heroId==='mobile:identity:'+id)
    assert.ok(choice)
    pick(g,choice.id)
    if(id===571)assert.ok(!skill(g,seat,'观星')&&!skill(g,seat,'空城'))
    if(id===615)assert.ok(skill(g,seat,'狂骨')&&!skill(g,seat,'困奋'))
  }
  assert.equal(g.round,1)
  assert.ok(getDecision(g)?.prompt.includes('看破'))
  checkCardOwnership(g)
})
test('身份#571 观星 · 星牌在技能菜单可见并正常出牌，置顶顺序与私有区隔离',()=>{
  const g=board(571),p=g.players[1]
  p.flags.mouDamage=5
  const id=find(g,'杀'),second=find(g,'酒'),third=find(g,'桃')
  top(g,id,second,third)
  run(g,{k:'mobileMouPrepare',seat:1})
  pick(g,card(third));pick(g,card(second));pick(g,'done')
  assert.deepEqual(g.pile.slice(-2),[second,third])
  run(g,{k:'play',seat:1})
  const d=humanDecision(g,getDecision(g)!)
  assert.equal(d.options.find(o=>o.id===card(id))?.skillName,'观星')
  assert.equal(d.skillUI?.cards.find(c=>c.id===id)?.zone,'星')
  pick(g,card(id));pick(g,'seat:2')
  assert.equal(p.flags.stars.length,4)
  assert.ok(g.discard.includes(id))
  checkCardOwnership(g)
})
test('九张独立立绘 · 文件存在，界孙权不复用标将',()=>{
  for(const name of ['势邓艾','势魏延','界孙权','神姜维','谋诸葛亮','魔吕布','魔孙权','魔司马懿','魔貂蝉']){
    const path=heroImage(name)
    assert.ok(existsSync('public'+path.split('?')[0]),path)
    assert.equal(path,heroImage(name[0]+'·'+name.slice(1)))
  }
  assert.notEqual(heroImage('界孙权'),heroImage('孙权'))
})
