import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { heroes, heroesForRuleset } from '../catalog'
import { give, pick, run, table } from '../card-test-support'
import { identityPackFor, mobileIdentityRoster } from './identity-mobile.roster'
import { fireHandLimit } from '../fire'
import { cardOptions, canSlash } from '../cards'
import { getDecision, view } from '../engine'
import { draw, discard, remove, skill } from '../shared'
import { identityStartTurn } from './identity-mobile'
import { handleFame } from './identity-fame'
import { settle } from '../engine'
import type {Game,Task} from '../types'

test('高顺陷阵拼点有独立胜负，酒须转杀，胜者额外攻击只放行被拼点者',()=>{
  const g=setup('高顺'),a=give(g,0,'杀'),b=give(g,2,'闪'),wine=give(g,0,'桃')
  g.cards[a].rank=13;g.cards[b].rank=1;g.cards[wine].name='酒'
  go(g,{k:'play',seat:0});pick(g,'skill:陷阵');target(g,2);choose(g,a);choose(g,b)
  assert.equal(g.turn.mobileDuelTarget,2);g.turn.slashes=1
  go(g,{k:'play',seat:0});choose(g,wine);assert.deepEqual(ids(g).filter(id=>id.startsWith('seat:')),['seat:2'])
  pick(g,'seat:2');assert.equal(g.players[2].hp,3);assert.ok(!g.turn.wineUsed)
  const h=setup('高顺'),c=give(h,0,'杀'),e=give(h,1,'闪'),f=give(h,0,'杀');h.cards[c].rank=h.cards[e].rank=4
  go(h,{k:'play',seat:0});pick(h,'skill:陷阵');target(h,1);choose(h,c);choose(h,e);assert.equal(h.turn.mobileUseNoSlash,true)
  assert.ok(!cardOptions(h,0).some(o=>o.id==='card:'+f));go(h,{k:'response',seat:0,name:'杀',success:[],failure:[]});choose(h,f)
})
test('程普疬火双目标均命中只失去一次体力；不命中保留体力；醇醪以濒死者自己的酒救援',()=>{
  const g=setup('程普'),c=give(g,0,'杀');give(g,0,'方天画戟','equip')
  go(g,{k:'play',seat:0});choose(g,c);pick(g,'fire');pick(g,'seat:1');pick(g,'seat:2')
  if(ids(g).includes('confirm'))pick(g,'confirm')
  assert.deepEqual(names(g).slice(0,3),[3,3,3])
  const h=setup('程普'),a=give(h,0,'杀'),b=give(h,1,'闪')
  go(h,{k:'play',seat:0});choose(h,a);pick(h,'fire');pick(h,'seat:1');if(ids(h).includes('confirm'))pick(h,'confirm');choose(h,b);assert.equal(h.players[0].hp,4)
  const brew=give(h,0,'杀');go(h,{k:'endPhase',seat:0});choose(h,brew);pick(h,'done')
  h.players[2].hp=0;go(h,{k:'dying',to:2,savers:[2]});choose(h,brew);assert.equal(h.players[2].hp,1)
  assert.ok(h.events?.some(ev=>ev.type==='card'&&ev.label==='酒'&&ev.from===2))
})

test('程普在借刀的出杀响应也能转换属性并增加目标，原生火杀不支付体力',()=>{
  for(const natural of [false,true]){
    const g=setup('程普'),k=give(g,0,'杀')
    if(natural)g.cards[k].name='火杀'
    g.active=3
    go(g,{k:'response',name:'杀',seat:0,useSlashTo:1,success:[{k:'cardFollowSlash',from:0,to:1}],failure:[]})
    choose(g,k)
    if(!natural)pick(g,'fire')
    pick(g,'seat:4')
    assert.equal(g.players[1].hp,3);assert.equal(g.players[4].hp,3)
    assert.equal(g.players[0].hp,natural?4:3)
    assert.ok(g.events?.some(e=>e.type==='card'&&e.label==='火杀'&&e.targets?.length===2))
  }
})

const go=(g:Game,...tasks:Task[])=>{g.stack=[];g.decision=null;run(g,...tasks)}
function setup(name:string,index=0) {
  const g=table(),h=heroes.find(h=>h.name===name)
  assert.ok(h,name+' must be selectable')
  g.ruleset='all'
  Object.assign(g.players[index],{hero:h.name,faction:h.faction,gender:h.gender,hp:h.hp,maxHp:h.hp})
  return g
}
function endResponse(g:Game){let n=40;while(g.decision&&n-->0){const o=g.decision.options.find(o=>['pass','end','decline','cancel'].includes(o.id));if(!o)break;pick(g,o.id)}}
function choose(g:Game,id:number){pick(g,'card:'+id)}
const target=(g:Game,n:number)=>pick(g,'target:'+n)
const hit=(from:number,to:number,n=1)=>({k:'damage',name:'杀',from,to,n})
const ids=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
function makeTop(g:Game,card:number){remove(g,card);g.pile.push(card)}
const names=(g:Game)=>g.players.map(p=>p.hp)
test('53个移动版独立武将编号逐一映射到文档、技能测试预期及官方来源',()=>{
  const doc=readFileSync(new URL('../../docs/expansions/identity-generals.md',import.meta.url),'utf8').replace(/\r\n/g,'\n')
  const groups:Record<string,number>={}
  for(const {id,entry} of mobileIdentityRoster){
    const group=identityPackFor(id);groups[group]=(groups[group]??0)+1
    const section=doc.split('### '+entry[1]+' · '+id+'\n')[1]?.split(/\n##/)[0]
    assert.ok(section,entry[1]);assert.ok(section.includes('hero-detail-'+id+'.html'))
    for(const [name] of entry.slice(4) as [string,string][]){
      assert.ok(section.split('\n').some(l=>l.includes('**'+name+'**')&&l.includes('验收：')),entry[1]+name)
    }
  }
  assert.deepEqual(groups,{fame2011:11,fame2012:12,breakthrough:21,sp:2,fame2011Jie:7})
  assert.equal(new Set(mobileIdentityRoster.map(r=>r.id)).size,53)
  assert.equal(heroesForRuleset('fame2011').filter(h=>h.pack==='fame2012').length,0)
})
test('手杀界一将独立分包，保留原一将、首发界包、已有立绘编号和六包旧房',()=>{
  const names=['界于禁','界曹植','界法正','界凌统','界吴国太','界徐盛','界高顺']
  const group=heroesForRuleset('fame2011Jie')
  assert.deepEqual(group.filter(h=>h.pack!=='standard').map(h=>h.name),names)
  assert.equal(group.length,32)
  assert.equal(heroesForRuleset('all').length,138)
  assert.equal(heroesForRuleset('expansion').length,85)
  const base=heroesForRuleset('fame2011').filter(h=>h.pack==='fame2011')
  for(const [i,name] of names.entries()){
    assert.ok(base.some(h=>h.name===name.slice(1)))
    assert.ok(!heroesForRuleset('breakthrough').some(h=>h.name===name))
    assert.equal(group.find(h=>h.name===name)?.portrait,500+i)
  }
  assert.equal(heroes.find(h=>h.name==='曹植')?.portrait,100)
  assert.equal(heroes.find(h=>h.name==='曹昂')?.portrait,400)
})
test('吴国太的甘露完整交换两个装备区，限制差值与阶段次数',()=>{
  const g=setup('吴国太'), a=give(g,1,'八卦阵','equip'),b=give(g,2,'仁王盾','equip')
  go(g,{k:'play',seat:0});pick(g,'skill:甘露');target(g,1);assert.ok(!ids(g).includes('target:0'));target(g,2)
  assert.deepEqual(g.players[1].equip,[b]);assert.deepEqual(g.players[2].equip,[a]);assert.ok(!ids(g).includes('skill:甘露'))
  const event=view(g,null).events.find(e=>e.label==='甘露')!
  assert.deepEqual(event.targets,[1,2])
  assert.deepEqual(event.swapCounts,[1,1])
  assert.ok(view(g,null).reveals.filter(r=>r.title.includes('甘露')).every(r=>r.publicOrder!>event.publicOrder!))
})
test('吴国太给凌统交换装备后旋风只触发一次，弃下的梅花可由曹植收回',()=>{
  const g=setup('吴国太')
  g.players[1].hero='凌统';g.players[2].hero='曹植'
  const shield=give(g,1,'八卦阵','equip'),sword=give(g,3,'雌雄双股剑','equip')
  const club=give(g,4,'杀','hand','梅花'),second=give(g,4,'丈八蛇矛','equip')
  go(g,{k:'play',seat:0});pick(g,'skill:甘露');target(g,1);target(g,3)
  assert.deepEqual(g.players[1].equip,[sword]);assert.deepEqual(g.players[3].equip,[shield])
  target(g,4);pick(g,'hand');assert.equal(g.decision?.seat,2);pick(g,'invoke')
  target(g,4);choose(g,second);assert.ok(g.players[2].hand.includes(club))
  assert.equal(g.decision?.seat,0);assert.ok(!ids(g).includes('skill:甘露'))
})
test('张春华对荀攸造成体力流失不触发智愚；换普通杀来源则可摸牌并展示',()=>{
  const g=setup('张春华')
  Object.assign(g.players[1],{hero:'荀攸',hp:3,maxHp:3})
  go(g,hit(0,1));assert.equal(g.players[1].hp,2);assert.equal(g.decision,null)
  go(g,hit(2,1));assert.equal(getDecision(g)?.seat,1);pick(g,'invoke')
  assert.ok(g.reveals?.some(r=>r.title==='智愚'&&r.cards.length===1))
})
test('吴国太补益在求桃前公开暗手牌，基本牌留在手中、非基本牌弃置并救回',()=>{
  for(const [name,heal] of [['决斗',true],['闪',false]] as const){
    const g=setup('吴国太');g.players[1].hp=0;const card=give(g,1,name);give(g,2,'桃')
    go(g,{k:'dying',to:1,savers:[1,2]});assert.deepEqual(ids(g),['hand','pass']);pick(g,'hand')
    assert.ok(g.reveals?.some(e=>e.title==='补益'&&e.cards[0].id===card))
    assert.equal(g.players[1].hp,heal?1:0);assert.equal(g.players[1].hand.includes(card),!heal)
  }
})
test('曹昂先摸后给，可将防具在普通杀命中之前装备；自身目标不允许自赠',()=>{
  const g=setup('曹昂'),shield=give(g,0,'仁王盾'),stack={k:'cardPrepareOne',group:{k:'cardPrepareStrikes',targets:[1],ready:[],from:3},strike:{k:'cardSlashDefend',from:3,to:1,black:true}}
  go(g,stack);pick(g,'invoke');choose(g,shield);pick(g,'equip')
  assert.ok(g.players[1].equip.includes(shield));assert.equal(g.players[1].hp,4)
  go(g,{...stack,strike:{...stack.strike,to:0},group:{...stack.group,targets:[0]}});pick(g,'invoke')
  assert.ok(!g.decision?.prompt.includes('慷忾'));assert.ok(g.players[0].hand.length>=2)
})
test('陈琳笔伐密置、拒绝叠放、可交换同类；颂词耗用跟随原目标',()=>{
  const g=setup('陈琳'),card=give(g,0,'决斗'),other=give(g,1,'南蛮入侵')
  go(g,{k:'endPhase',seat:0});choose(g,card);target(g,1)
  assert.equal(g.players[1].flags.mobileBrush.card,card)
  assert.ok(!JSON.stringify(view(g,2).players[1]).includes('mobileBrush'))
  g.active=1;identityStartTurn(g,1);settle(g);assert.ok(g.decision?.privateToActor)
  assert.equal(g.players[1].flags.mobileBrush.card,card)
  const saved=JSON.parse(JSON.stringify(g)) as Game
  assert.deepEqual(getDecision(saved),getDecision(g));pick(saved,'decline')
  assert.equal(saved.players[1].hp,3);assert.ok(saved.discard.includes(card));assert.equal(saved.players[1].flags.mobileBrush,undefined)
  choose(g,other)
  assert.ok(g.players[1].hand.includes(card));assert.ok(g.players[0].hand.includes(other))
  g.active=0;go(g,{k:'play',seat:0});pick(g,'skill:颂词');target(g,1);pick(g,'skill:颂词')
  assert.ok(!ids(g).includes('target:1'))
})
test('荀攸用全手牌奇策不能选延时，取消选目标可重试，智愚展示同色后要求来源弃手牌',()=>{
  const g=setup('荀攸');give(g,0,'杀');give(g,0,'闪')
  go(g,{k:'play',seat:0});pick(g,'skill:奇策');assert.ok(!ids(g).includes('trick:闪电'))
  pick(g,'trick:决斗');pick(g,'cancel');pick(g,'skill:奇策');pick(g,'trick:无中生有');endResponse(g)
  assert.ok(g.reveals?.some(r=>r.title==='无中生有'&&r.cards.length===2))
  const h=setup('荀攸'),a=give(h,1,'杀'),red=give(h,2,'闪','hand','方块');makeTop(h,red)
  go(h,hit(1,0));pick(h,'invoke');choose(h,a);assert.ok(h.discard.includes(a))
})
test('曹植按弃置者和花色发动落英，酒诗用酒翻面，实际受伤后可翻回',()=>{
  const g=setup('曹植'),c=give(g,1,'杀','hand','梅花')
  discard(g,c);settle(g);pick(g,'invoke');assert.ok(g.players[0].hand.includes(c))
  go(g,{k:'play',seat:0});pick(g,'skill:酒诗');assert.ok(g.players[0].flags.flipped);assert.equal(g.turn.wineUsed,true)
  go(g,hit(1,0));pick(g,'invoke');assert.equal(g.players[0].flags.flipped,false)
})
test('于禁节钺拒绝需弃牌、交牌期间颜色转化，准备阶段回收标记',()=>{
  const g=setup('于禁'),cost=give(g,0,'杀'),pledge=give(g,1,'闪'),red=give(g,0,'桃');go(g,{k:'endPhase',seat:0});choose(g,cost);target(g,1);choose(g,pledge)
  go(g,{k:'response',seat:0,name:'闪',success:[],failure:[]});assert.ok(ids(g).includes('scepter:'+red));pick(g,'scepter:'+red);assert.ok(g.discard.includes(red))
  identityStartTurn(g,0);assert.ok(g.players[0].hand.includes(pledge));assert.equal(g.players[0].flags.mobileScepter.length,0)
})
test('张春华绝情绕开伤害响应与传导，伤逝在失去手牌后可补到已损体力',()=>{
  const g=setup('张春华');g.players[1].flags.chained=true;g.players[2].flags.chained=true
  go(g,{...hit(0,1),nature:'fire'});assert.deepEqual(names(g).slice(1,3),[3,4]);assert.equal(g.players[1].flags.chained,true)
  g.players[0].hp=1;const card=give(g,0,'杀');discard(g,card);settle(g);pick(g,'invoke');assert.equal(g.players[0].hand.length,2)
})
test('法正眩惑红桃可取装备转给第三人，恩怨的两点伤害仅索牌一次',()=>{
  const g=setup('法正'),heart=give(g,0,'桃','hand','红桃'),weapon=give(g,1,'青龙偃月刀','equip')
  go(g,{k:'play',seat:0});pick(g,'skill:眩惑');choose(g,heart);target(g,1);choose(g,weapon);target(g,2);assert.ok(g.players[2].hand.includes(weapon))
  go(g,hit(1,0,2));assert.equal(g.decision?.seat,1);pick(g,'lose');assert.equal(g.players[1].hp,3);assert.ok(!g.decision)
  go(g,{k:'heal',from:2,to:0,n:2});assert.equal(g.players[2].hand.length,3)
})
test('马谡散谣只选并列体力最高者，制蛮可防止伤害换取装备或判定牌',()=>{
  const g=setup('马谡');g.players[1].hp=2;const c=give(g,0,'杀'),eq=give(g,2,'八卦阵','equip')
  go(g,{k:'play',seat:0});pick(g,'skill:散谣');choose(g,c);assert.ok(!ids(g).includes('target:1'));target(g,2);pick(g,'invoke');choose(g,eq)
  assert.ok(g.players[0].hand.includes(eq));assert.equal(g.players[2].hp,4)
})
test('徐庶无言双向防止锦囊伤害，举荐支付非基本牌并可复原横置与翻面',()=>{
  const g=setup('徐庶'),c=give(g,0,'决斗')
  go(g,{...hit(0,1),name:'决斗'},{...hit(1,0),name:'南蛮入侵'});assert.deepEqual(names(g).slice(0,2),[3,4])
  g.players[1].flags={flipped:true,chained:true};go(g,{k:'endPhase',seat:0});choose(g,c);target(g,1);pick(g,'reset')
  assert.equal(g.players[1].flags.flipped,false);assert.equal(g.players[1].flags.chained,false)
})
test('凌统失去装备时可选两张分弃；徐盛扣手牌、装备到回合末归还',()=>{
  const g=setup('凌统'),own=give(g,0,'八卦阵','equip'),a=give(g,1,'桃'),b=give(g,2,'闪')
  discard(g,own);settle(g);target(g,1);pick(g,'hand');target(g,2);pick(g,'hand');assert.ok([a,b].every(c=>g.discard.includes(c)))
  const h=setup('徐盛'),e=give(h,2,'仁王盾','equip');go(h,{k:'cardPrepareOne',strike:{k:'cardSlashDefend',from:0,to:2,black:true},group:{k:'cardPrepareStrikes',from:0,targets:[2],ready:[]}});choose(h,e)
  assert.deepEqual(h.players[2].flags.mobileArmy,[e]);h.decision=null;h.stack=[];handleFame(h,{k:'nextTurn',seat:0});assert.ok(h.players[2].hand.includes(e))
})
test('陈宫明策由受赠者作出最后选择，智迟只免疫受伤后的本回合',()=>{
  const g=setup('陈宫'),gift=give(g,0,'杀');go(g,{k:'play',seat:0});pick(g,'skill:明策');choose(g,gift);target(g,1);target(g,2)
  assert.equal(g.decision?.seat,1);pick(g,'draw');assert.equal(g.players[1].hand.length,2)
  g.active=1;go(g,hit(1,0),{k:'cardEffect',name:'决斗',from:1,to:0});assert.equal(g.players[0].hp,2);assert.equal(g.decision,null)
})
test('曹彰加摸与减摸分支区分主动出杀和响应，关兴张苞按两张牌颜色临时授技',()=>{
  const g=setup('曹彰');give(g,0,'杀');go(g,{k:'drawPhase',seat:0});pick(g,'invoke');pick(g,'more')
  assert.equal(g.players[0].hand.length,4);assert.ok(!cardOptions(g,0).some(o=>o.label.startsWith('杀')))
  go(g,{k:'response',seat:0,name:'杀',success:[],failure:[]});assert.equal(g.decision,null)
  const h=setup('关兴张苞'),c=give(h,1,'杀','hand','黑桃'),d=give(h,1,'桃','hand','红桃');makeTop(h,c);makeTop(h,d)
  go(h,{k:'drawPhase',seat:0});pick(h,'invoke');assert.ok(skill(h,0,'武圣'));assert.ok(skill(h,0,'咆哮'));assert.deepEqual(h.players[0].hand,[d,c])
})
test('钟会逐点权计、三权自立与排异摸后比较，手牌上限随实际权数变化',()=>{
  const g=setup('钟会');go(g,hit(1,0,2))
  for(let i=0;i<2;i++){pick(g,'invoke');choose(g,g.players[0].hand[0])}
  assert.equal(g.players[0].flags.mobilePower.length,2);assert.equal(fireHandLimit(g,0),4)
  const extra=g.pile.pop()!;g.players[0].flags.mobilePower.push(extra);identityStartTurn(g,0);settle(g);pick(g,'heal')
  assert.equal(g.players[0].maxHp,3);assert.ok(skill(g,0,'排异'))
  go(g,{k:'play',seat:0});pick(g,'skill:排异');choose(g,extra);target(g,1);assert.equal(g.players[1].hand.length,2);assert.equal(g.players[1].hp,3)
})
test('王异替换自己的判定牌，秘计黑判后整批暗给；马岱非红桃潜袭扣上限',()=>{
  const g=setup('王异');g.players[0].hp=1;const black=give(g,1,'杀','hand','黑桃'),first=give(g,1,'桃','hand','红桃')
  makeTop(g,black);makeTop(g,first);go(g,{k:'endPhase',seat:0});pick(g,'invoke');pick(g,'invoke');target(g,2)
  assert.equal(g.players[2].hand.length,2);assert.ok(g.reveals?.some(r=>r.step==='replace'&&r.cards[0].id===black))
  const h=setup('马岱'),card=give(h,0,'杀','hand','梅花');makeTop(h,card);go(h,hit(0,1));pick(h,'invoke');assert.equal(h.players[1].maxHp,3);assert.equal(h.players[1].hp,3)
})
test('廖化当先提供独立出牌窗口，伏枥限定回复至势力数然后翻面',()=>{
  const g=setup('廖化');g.players[1].faction='吴';identityStartTurn(g,0);settle(g);assert.equal(g.phase,'出牌阶段');pick(g,'end')
  g.players[0].hp=-1;go(g,{k:'dying',to:0,savers:[0,1]});pick(g,'invoke');assert.equal(g.players[0].hp,3);assert.equal(g.players[0].flags.flipped,true)
})
test('钟会自立或马岱潜袭令上限降到零时直接死亡，桃不能恢复没有的上限',()=>{
  const g=setup('钟会',2)
  Object.assign(g.players[2],{hp:1,maxHp:1})
  give(g,1,'桃');go(g,{k:'fameAwake',seat:2});pick(g,'draw')
  assert.equal(g.players[2].alive,false);assert.equal(g.players[2].maxHp,0)
  const h=setup('马岱');Object.assign(h.players[1],{hp:1,maxHp:1})
  const k=give(h,2,'杀','hand','梅花');makeTop(h,k);give(h,3,'桃')
  go(h,hit(0,1));pick(h,'invoke');assert.equal(h.players[1].alive,false)
})
test('韩当弓骑弃装备后再弃一张，解烦按他人攻击范围结算',()=>{
  const g=setup('韩当'),e=give(g,0,'八卦阵'),c=give(g,2,'杀');go(g,{k:'play',seat:0});pick(g,'skill:弓骑');choose(g,e);target(g,2);pick(g,'hand')
  assert.ok(g.discard.includes(c));assert.ok(canSlash(g,0,2))
  pick(g,'skill:解烦');target(g,0);pick(g,'draw');pick(g,'draw');assert.equal(g.players[0].hand.length,2)
})
test('步练师安恤的赠牌由牌多者决定，相等后回血；追忆排除凶手',()=>{
  const g=setup('步练师');g.players[0].hp=2;const c=give(g,1,'闪');give(g,1,'杀')
  go(g,{k:'play',seat:0});pick(g,'skill:安恤');target(g,1);target(g,2);assert.equal(g.decision?.seat,1);choose(g,c);pick(g,'heal');assert.equal(g.players[0].hp,3)
  g.players[0].alive=false;go(g,{k:'forestBurial',to:0,from:1});assert.ok(!ids(g).includes('target:1'));target(g,2);assert.equal(g.players[2].hand.length,4)
})
test('刘表自守限制对外用牌并按势力计算宗室；华雄的耀武依据红杀伤害来源',()=>{
  const g=setup('刘表');g.players[3].faction='群';const c=give(g,0,'杀');go(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,5);assert.equal(fireHandLimit(g,0),5);assert.ok(!cardOptions(g,0).some(o=>o.id==='card:'+c))
  const h=setup('华雄'),id=give(h,1,'杀','hand','红桃');go(h,{...hit(1,0),physicals:[id],card:id,black:false});pick(h,'draw');assert.equal(h.players[1].hand.length,2)
})

