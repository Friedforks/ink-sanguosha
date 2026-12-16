import assert from 'node:assert/strict'
import test from 'node:test'
import {mythologyHeroes as heroes, mobileHeroes, inkDemonHeroes, expansionNamesFor, heroesForRuleset, packName, rulesetName, validRuleset} from '../game/catalog'
import {mobileFame2015Heroes} from '../game/expansions/fame-2015-candidate'
import {give,pick,run,table} from '../game/card-test-support'
import {createGame,getDecision,view} from '../game/engine'
import {mountainPrepare} from '../game/expansions/mountain'
import {prepThunder} from '../game/expansions/thunder'
import {skill} from '../game/shared'
import {acquiredDescriptions,humanDecision,skillClasses} from '../game/skill-ui'
import {seatHero} from '../game/seat-skills'
import {modelTable} from '../server/model-context'
import {makeRoom,project} from '../server/room'

function setup(hero:string){
  const g=table();g.ruleset='expansion'
  Object.assign(g.players[0],heroes.find(h=>h.name===hero),{hero})
  return g
}
const ui=(g:ReturnType<typeof setup>)=>humanDecision(g,getDecision(g)!)
function room(g:ReturnType<typeof setup>){
  const r=makeRoom('SECREG','usr0',{size:5,ruleset:'expansion'},0);r.game=g;r.phase='playing'
  r.seats=g.players.map((p,i)=>({kind:'human',owner:'usr'+i,name:p.name}))
  return r
}
test('手杀限定一将成名2013在图鉴与自由选将中开放，经典版不展示也不接受该扩展',()=>{
  assert.equal(validRuleset('fame2013','mobile'),true)
  assert.equal(validRuleset('fame2014','mobile'),true)
  assert.equal(validRuleset('fame2014','classic'),false)
  assert.equal(Object.hasOwn(expansionNamesFor('classic'),'fame2014'),false)
  assert.deepEqual(heroesForRuleset('fame2014','mobile'),mobileHeroes.filter(h=>h.pack==='standard'||h.pack==='fame2014'))
  assert.equal(validRuleset('fame2013','classic'),false)
  assert.equal(validRuleset('fame2013'),false)
  assert.equal(Object.hasOwn(expansionNamesFor('classic'),'fame2013'),false)
  assert.equal(Object.hasOwn(expansionNamesFor('mobile'),'fame2013'),true)
  assert.equal(rulesetName('fame2013'),'一将成名2013')
  assert.equal(packName('fame2013'),rulesetName('fame2013'))
  assert.ok(!heroesForRuleset('all','classic').some(h=>h.pack==='fame2013'))
  assert.deepEqual(heroesForRuleset('fame2013','mobile'),mobileHeroes.filter(h=>h.pack==='standard'||h.pack==='fame2013'))
  const g=createGame(['一','二','三','四','五'],10000,'all','free','identity',0,undefined,'mobile')
  const ids=getDecision(g)!.options.map(o=>o.heroId)
  assert.ok(ids.includes('mobile:identity:124'))
  const r=makeRoom('PACK13','usr0',{size:5,ruleset:'fame2013',edition:'mobile',draftMode:'random'},0)
  assert.equal(r.ruleset,'fame2013')
})
test('图鉴85将、移动版一将成名2013与2015、新增SP技与四项独有衍生技能均有分类与规则说明',t=>{
  const names=new Set([...heroes,...mobileFame2015Heroes()].flatMap(h=>h.skills.map(s=>s.name)))
  for (const [name,kind] of Object.entries({
    血契:'主动',炽锋:'转化',迷弦:'主动',回弦:'锁定',照影:'锁定',借势:'转化',江令:'主动',合流:'锁定',
    星魂:'主动',天涛:'锁定',神霈:'限定',回天:'触发',壮誓:'触发', 饮战:'锁定', 忠傲:'触发',
    骁果:'触发',短兵:'触发',奋迅:'主动',狂斧:'触发',神智:'触发',淑慎:'触发',义从:'锁定',
    独进:'触发',奋音:'触发',精策:'触发',勤政:'锁定',蒺藜:'触发',豹变:'锁定',歃盟:'主动',兴乱:'触发',
    龙吟:'触发',横江:'触发',冲阵:'触发',困奋:'触发',逢亮:'觉醒',单骑:'觉醒',戡难:'主动',
    谋溃:'触发',忠勇:'触发',伏骑:'锁定',骄恣:'锁定',凤魄:'触发',双刃:'触发',
    援护:'触发',离魂:'主动',燃殇:'锁定',悍勇:'触发',抚蛮:'主动',执义:'锁定',
    啖酪:'触发',鸡肋:'触发',缓释:'触发',弘援:'触发',明哲:'触发',自书:'锁定',应援:'触发',
    定品:'主动',法恩:'触发',渐营:'触发',矢北:'锁定',屯储:'触发',输粮:'触发',称象:'触发',仁心:'触发',
    峻刑:'主动',御策:'触发',慎行:'主动',秉壹:'触发',资援:'主动',巨贾:'锁定',
    功獒:'锁定',举义:'觉醒',鸩毒:'触发',戚乱:'触发',夺刀:'触发',暗箭:'锁定',奔袭:'锁定',图射:'触发',立牧:'主动',
    推锋:'触发',匡弼:'主动',辟撰:'触发',通博:'触发',狼袭:'触发',亦算:'触发',断发:'主动',诱敌:'触发',
    良助:'触发',返乡:'觉醒',傲才:'触发',黩武:'主动',咒缚:'主动',影兵:'锁定',设伏:'触发',贲育:'触发',
    绝策:'触发',灭计:'主动',焚城:'限定',先辅:'锁定',筹策:'触发',谏征:'触发',专对:'触发',天辩:'触发',
    精械:'主动',巧思:'主动',凌人:'触发',伏间:'锁定',慧识:'主动',天翊:'觉醒',辉逝:'限定',
  })) {
    names.add(name)
    assert.equal(skillClasses[name],kind)
    assert.ok([...mobileHeroes,...inkDemonHeroes].some(h=>h.skills.some(s=>s.name===name&&s.description.length>=10)),name)
  }
  assert.equal(heroes.length,85)
  assert.equal(skillClasses['怒斩'],'锁定')
  assert.equal(skillClasses['佐幸'],'转化')
  assert.match(acquiredDescriptions['佐幸'],/体力上限.*普通锦囊/)
  assert.equal(skillClasses['威重'],'锁定')
  assert.match(acquiredDescriptions['威重'],/上限.*摸/)
  assert.match(acquiredDescriptions['怒斩'],/锦囊.*装备/)
  for(const [name,info] of Object.entries(acquiredDescriptions)){assert.ok(info.length>=10);names.add(name)}
  assert.deepEqual([...names].sort(),Object.keys(skillClasses).sort())
  assert.equal(skillClasses['绽火'],'限定');assert.equal(skillClasses['鸿举'],'觉醒')
  assert.equal(skillClasses['成略'],'转换');assert.equal(skillClasses['龙魂'],'转化')
  t.diagnostic(names.size+' 个不同技能（含衍生技能）')
})
test('凿险与急袭获得同步、田牌转换菜单和选目标、重连，公开数据不带隐藏手牌',()=>{
  const g=setup('邓艾'),p=g.players[0];p.flags.fields=[g.pile.pop()!,g.pile.pop()!,g.pile.pop()!]
  const field=p.flags.fields[0];give(g,1,'桃')
  mountainPrepare(g,0)
  const publicPlayer=view(g,null).players[0]
  assert.deepEqual(publicPlayer.extraSkills,['急袭'])
  assert.equal(seatHero(publicPlayer)?.skills.find(s=>s.name==='急袭')?.description,acquiredDescriptions['急袭'])
  run(g,{k:'play',seat:0})
  const d=ui(g),o=d.options.find(o=>o.id==='jixi:'+field)
  assert.equal(o?.skillName,'急袭');assert.equal(o.cardId,field)
  assert.equal(d.skillUI?.cards.find(c=>c.id===field)?.zone,'田')
  pick(g,o!.id);assert.deepEqual(ui(g).skillUI?.selected,[field])
  assert.ok(ui(g).options.some(o=>o.targetSeat===1))
  assert.deepEqual(ui(JSON.parse(JSON.stringify(g))),ui(g))
  assert.equal(project(room(g),'usr1','all').decision,null)
})
test('破势会失去决堰并获得怀柔，夺锐与断肠禁用获得技，临时无双和化身只投影已公布名称',()=>{
  const g=setup('陆抗'),p=g.players[0]
  p.hp=1;prepThunder(g,0)
  const equip=give(g,0,'雌雄双股剑');run(g,{k:'play',seat:0})
  const changed=view(g,null).players[0]
  assert.deepEqual(changed.extraSkills,['怀柔']);assert.deepEqual(changed.disabledSkills,['决堰'])
  assert.deepEqual(modelTable(g,0,false).players[0].skills?.find(s=>s.name==='怀柔')?.description,acquiredDescriptions['怀柔'])
  assert.deepEqual(modelTable(g,1,false).players[0].disabledSkills,['决堰'])
  assert.ok(!skill(g,0,'决堰'));assert.ok(skill(g,0,'怀柔'))
  assert.deepEqual(ui(g).options.find(o=>o.id==='recast:'+equip),{id:'recast:'+equip,label:ui(g).options.find(o=>o.id==='recast:'+equip)!.label,skillName:'怀柔',cardId:equip})
  assert.equal(seatHero(changed)?.skills.find(s=>s.name==='怀柔')?.description,acquiredDescriptions['怀柔'])
  p.flags.stolenSilence=['怀柔'];g.decision=null;g.stack=[];run(g,{k:'play',seat:0})
  assert.ok(!skill(g,0,'怀柔'));assert.ok(!ui(g).options.some(o=>o.id==='recast:'+equip))
  assert.ok(view(g,null).players[0].disabledSkills?.includes('怀柔'))
  delete p.flags.stolenSilence;p.flags.silenced=true;g.decision=null;g.stack=[];run(g,{k:'play',seat:0})
  assert.ok(!ui(g).options.some(o=>o.id==='recast:'+equip))
  delete p.flags.silenced;p.flags.avatarSkill='强袭';p.flags.avatars=['典韦','于吉'];p.flags.avatarHero='典韦'
  g.turn.granted=['无双','强袭'];assert.deepEqual(view(g,null).players[0].extraSkills,['强袭','怀柔','无双'])
  assert.ok(!JSON.stringify(view(g,null).players[0]).includes('于吉'))
  g.active=1;assert.ok(!view(g,null).players[0].extraSkills?.includes('无双'))
  g.phase='选将';p.role='内奸';assert.equal(view(g,null).players[0].extraSkills,undefined)
})
test('清侧只弃装备或判定区，单有手牌不产生选项，失效不能以荣发动',()=>{
  const g=setup('毌丘俭'),p=g.players[0];p.flags.hongju=true;p.flags.rong=[g.pile.pop()!]
  give(g,1,'杀');run(g,{k:'play',seat:0});assert.ok(!ui(g).options.some(o=>o.id==='skill:清侧'))
  g.decision=null;g.stack=[];const delay=give(g,2,'乐不思蜀','judge')
  give(g,2,'杀');run(g,{k:'play',seat:0});pick(g,'skill:清侧')
  const cost=ui(g).skillUI!.cards[0];assert.equal(cost.zone,'荣')
  pick(g,'card:'+cost.id);assert.deepEqual(ui(g).options.flatMap(o=>o.targetSeat??[]),[2])
  pick(g,'target:2');assert.deepEqual(ui(g).options.map(o=>o.id),['card:'+delay])
  pick(g,'card:'+delay);assert.ok(g.discard.includes(delay))
  p.flags.rong=[g.pile.pop()!];give(g,2,'绝影','equip');p.flags.silenced=true
  g.decision=null;g.stack=[];run(g,{k:'play',seat:0});assert.ok(!ui(g).options.some(o=>o.id==='skill:清侧'))
})
test('飞军可点头像选择同时满足两个条件的角色，效果由王平挑选，再由对方交牌',()=>{
  const g=setup('王平'),cost=give(g,0,'闪'),gift=give(g,1,'杀');give(g,1,'绝影','equip')
  run(g,{k:'play',seat:0});pick(g,'skill:飞军');pick(g,'card:'+cost)
  assert.deepEqual(ui(g).options.flatMap(o=>o.targetSeat??[]),[1]);assert.deepEqual(ui(g).skillUI?.selected,[cost])
  pick(g,'target:1');assert.deepEqual(ui(g).options.map(o=>o.id),['give','drop','back']);assert.deepEqual(ui(g).skillUI?.selectedSeats,[1])
  pick(g,'back');pick(g,'target:1');pick(g,'give')
  assert.equal(getDecision(g)?.seat,1);assert.equal(project(room(g),'usr0',null).decision,null)
  pick(g,'card:'+gift);assert.ok(g.players[0].hand.includes(gift))
})
test('蛊惑响应、龙魂多牌、龙怒视为杀的选择均附技能标签，其余席看不到选择',()=>{
  const g=setup('于吉');give(g,0,'杀');run(g,{k:'response',seat:0,name:'闪',success:[],failure:[]})
  assert.equal(ui(g).options.find(o=>o.id==='guhuo')?.skillName,'蛊惑')
  const h=setup('神赵云');h.players[0].hp=1;const diamond=give(h,0,'闪','hand','方块')
  run(h,{k:'play',seat:0});assert.equal(ui(h).options.find(o=>o.id==='longhun:杀')?.skillName,'龙魂')
  pick(h,'longhun:杀');assert.equal(ui(h).options.find(o=>o.id==='card:'+diamond)?.cardId,diamond)
  const j=setup('神刘备'),id=give(j,0,'桃','hand','红桃');j.turn.dragonMode='fire'
  run(j,{k:'play',seat:0});assert.equal(ui(j).options.find(o=>o.id==='card:'+id)?.skillName,'龙怒')
  pick(j,'card:'+id);assert.deepEqual(ui(j).skillUI?.selected,[id])
})
test('魄袭的对方手牌标明私自所见；普通观看者、混合房其他席和纯AI全视角都不能看此询问',()=>{
  const g=setup('神甘宁'),enemy=give(g,1,'桃');give(g,0,'杀')
  run(g,{k:'play',seat:0});pick(g,'skill:魄袭');pick(g,'target:1')
  assert.equal(ui(g).skillUI?.cards.find(c=>c.id===enemy)?.zone,'所见手牌')
  const r=room(g)
  assert.equal(project(r,'usr1',null).decision,null);assert.equal(project(r,'watch','all').decision,null)
  r.seats.forEach(s=>{s.kind='model'});assert.equal(project(r,'watch','all').decision,null)
})
test('陆抗谦节阻止祝融在杀中造成伤害后以烈刃对其拼点',()=>{
  const g=setup('祝融');g.players[1].hero='陆抗';give(g,1,'闪');give(g,0,'杀')
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(g.players[1].hp,3);assert.equal(g.decision,null)
  const other=setup('祝融');give(other,1,'闪');give(other,0,'杀')
  run(other,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(ui(other).skillUI?.name,'烈刃')
})

test('模型选将只接收自己合法候选的势力、体力与技能，其他席的选将详情仍保密',()=>{
  const g=createGame(['一','二','三','四','五'],628,'expansion')
  for(let i=0;i<2;i++){
    const d=getDecision(g)!,ctx=modelTable(g,d.seat,false)
    assert.deepEqual(ctx.draft?.map(h=>'hero:'+h.name),d.options.map(o=>o.id))
    assert.ok(ctx.draft?.every(hero=>hero.hp>0&&hero.skills.every(s=>s.description)))
    assert.equal(modelTable(g,(d.seat+1)%5,false).draft,undefined)
    const human=d.options.find(o=>heroes.find(h=>h.name===o.id.slice(5))?.faction!=='神')!
    pick(g,human.id)
  }
})
