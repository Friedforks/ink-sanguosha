import assert from 'node:assert/strict'
import test from 'node:test'
import { arrangeStargaze, createGame, getDecision, view } from '../game/engine'
import { conserved, give, pick, play, run } from '../game/card-test-support'
import { attackRange, canSlash, distance } from '../game/cards'
import { isKingdomPair, kingdomHeroesForEdition } from '../game/kingdoms-catalog'
import { kingdomCanShow, kingdomSkills } from '../game/kingdoms'
import { discard, effectiveSuit, remove, skill } from '../game/shared'
import type { Game } from '../game/types'

const pool=kingdomHeroesForEdition('mobile')

// Keep the real deck, engine and turn stack. Isolate the tested slot by disabling
// unrelated slots, so e.g. a second on-damage ability cannot select the outcome.
function arena(id:number,hidden=false) {
  const g=createGame(['甲','乙','丙','丁','戊'],id,'all','random','kingdoms',0,undefined,'mobile')
  g.stack=[];g.decision=null;g.active=0;g.phase='出牌阶段';g.turn={slashes:0};g.kingdomFirstReveal=true
  const main=pool.find(h=>h.officialId===id)
  assert.ok(main)
  const taken=new Set<string>()
  for(const [i,p] of g.players.entries()){
    const faction=i===0?main.faction:['魏','蜀','吴','群'][i-1]
    const available=pool.filter(h=>h.faction===faction&&!taken.has(h.name))
    const head=i===0?main:available[0]
    const deputy=available.find(h=>h!==head)!
    assert.ok(isKingdomPair(head.name,deputy.name))
    taken.add(head.name);taken.add(deputy.name)
    p.kingdom={head:head.name,deputy:deputy.name,edition:'mobile',headShown:i!==0||!hidden,deputyShown:i!==0||!hidden}
    p.flags={kgBothRewarded:true,kgDisabledSlots:i===0?['deputy']:['head','deputy']}
    p.hero=head.name;p.gender=head.gender;p.role=p.faction=i===0&&hidden?'':head.faction
    p.hp=p.maxHp=Math.floor(head.hp+deputy.hp)
  }
  assert.equal(view(g,0).players[0].kingdom?.headId,'mobile:kingdoms:'+id)
  for (const s of main.skills) assert.equal(skill(g,0,s.name),!hidden,s.name)
  return g
}
const ids=(g:Game)=>getDecision(g)?.options.map(o=>o.id)??[]
const c=(card:number)=>'card:'+card
const use=(g:Game,...actions:string[])=>{for(const action of actions) pick(g,action)}
const start=(g:Game)=>run(g,{k:'play',seat:0})
const hit=(g:Game,from=1,to=0,n=1)=>run(g,{k:'damage',name:'杀',from,to,n})
function top(g:Game,suit:string){
  const id=g.pile.find(i=>g.cards[i].suit===suit)!
  assert.notEqual(id,undefined)
  remove(g,id);g.pile.push(id)
  return id
}
function rank(g:Game,seat:number,n:number){
  const id=g.pile.find(i=>Number(g.cards[i].rank)===n)!
  assert.notEqual(id,undefined)
  remove(g,id);g.players[seat].hand.push(id)
  return id
}

function asClassic(g:Game){
  g.edition='classic'
  for(const p of g.players)if(p.kingdom)p.kingdom.edition='classic'
  return g
}

test('国战#2 武圣 · 方块杀明置后可跨距离，红桃杀不行，经典版仍受限',()=>{
  for(const hidden of [true,false]){
    const g=arena(2,hidden)
    const diamond=give(g,0,'杀','hand','方块')
    const hp=g.players[2].hp
    assert.equal(distance(g,0,2),2)
    play(g,diamond)
    assert.equal(ids(g).includes('seat:2'),!hidden)
    pick(g,hidden?'kgRange:head:2':'seat:2')
    assert.equal(g.players[0].kingdom?.headShown,true)
    assert.equal(g.players[2].hp,hp-1)
    conserved(g)
  }
  for(const classic of [true,false]){
    const g=classic?asClassic(arena(2)):arena(2)
    play(g,give(g,0,'杀','hand',classic?'方块':'红桃'))
    assert.ok(!ids(g).includes('seat:2'))
    assert.ok(ids(g).includes('seat:1'))
    conserved(g)
  }
})

test('国战#2 武圣 · 暗将可明置以红装备转普通杀，装备支付后移入弃牌堆',()=>{
  const g=arena(2,true)
  const weapon=give(g,0,'贯石斧','equip','方块')
  const hp=g.players[2].hp
  start(g)
  assert.ok(!ids(g).includes('wusheng:'+weapon))
  use(g,'kg:head:wusheng:'+weapon,'seat:2')
  assert.ok(g.discard.includes(weapon))
  assert.equal(g.players[2].hp,hp-1)
  assert.equal(g.players[0].kingdom?.headShown,true)
  conserved(g)
})

test('国战#7 集智/奇才 · 对远位使用实体兵粮寸断时可摸一张，旧版延时锦囊不触发',()=>{
  for(const classic of [false,true]){
    const g=classic?asClassic(arena(7)):arena(7)
    const delay=give(g,0,'兵粮寸断')
    const reward=g.pile.at(-1)!
    assert.equal(distance(g,0,2),2)
    play(g,delay)
    pick(g,'seat:2')
    if(!classic)pick(g,'invoke')
    assert.deepEqual(g.players[0].hand,classic?[]:[reward])
    assert.deepEqual(g.players[2].judge,[delay])
    assert.equal(getDecision(g),null)
    conserved(g)
  }
})

test('国战#7 集智 · 暗将可选择明置发动，转化与虚拟锦囊均不触发',()=>{
  const g=arena(7,true)
  const delay=give(g,0,'乐不思蜀')
  play(g,delay)
  pick(g,'seat:1')
  assert.equal(g.decision?.privateToActor,true)
  const declined=structuredClone(g)
  pick(declined,'pass')
  assert.equal(declined.players[0].kingdom?.headShown,false)
  assert.equal(declined.players[0].hand.length,0)
  use(g,'head','invoke')
  assert.equal(g.players[0].hand.length,1)
  assert.equal(g.players[0].kingdom?.headShown,true)
  const virtual=arena(7)
  run(virtual,{k:'cardCommit',from:0,name:'决斗',costs:[],chosen:[1]})
  assert.equal(getDecision(virtual),null)
  assert.equal(virtual.players[0].hand.length,0)
  conserved(virtual)
  const h=arena(7)
  h.players[0].kingdom!.deputy='庞统'
  h.players[0].flags.kgDisabledSlots=[]
  const club=give(h,0,'杀','hand','梅花')
  start(h)
  use(h,'lianhuan:'+club,'seat:1','seat:2','end')
  assert.ok(h.players[1].flags.chained&&h.players[2].flags.chained)
  assert.equal(h.players[0].hand.length,0)
  conserved(h)
})

test('国战#19 裸衣 · 摸两张后才弃一张，杀决斗增伤，火攻与传导伤害不额外加成',()=>{
  for(const task of [{name:'杀'},{name:'决斗'},{name:'火攻'},{name:'杀',chain:true}]){
    const g=arena(19)
    const hp=g.players[1].hp
    run(g,{k:'drawPhase',seat:0})
    assert.equal(g.players[0].hand.length,2)
    const pay=g.players[0].hand[0]
    pick(g,c(pay))
    assert.ok(g.discard.includes(pay))
    assert.equal(g.players[0].hand.length,1)
    run(g,{k:'damage',from:0,to:1,n:1,...task})
    assert.equal(g.players[1].hp,hp-((task.name==='火攻'||task.chain)?1:2))
    conserved(g)
  }
})

test('国战#19 裸衣 · 暗置拒绝后保留摸牌，发动可弃装备，旧版摸牌前少摸一张',()=>{
  const g=arena(19,true)
  const pay=give(g,0,'青釭剑','equip')
  run(g,{k:'drawPhase',seat:0})
  assert.equal(g.players[0].hand.length,2)
  const declined=structuredClone(g)
  pick(declined,'pass')
  assert.equal(declined.players[0].kingdom?.headShown,false)
  assert.equal(declined.players[0].hand.length,2)
  assert.ok(!declined.turn.luoyi)
  pick(g,c(pay))
  assert.equal(g.players[0].kingdom?.headShown,true)
  assert.ok(g.discard.includes(pay))
  assert.ok(g.turn.luoyi)
  conserved(g)
  const old=asClassic(arena(19))
  run(old,{k:'drawPhase',seat:0})
  assert.equal(old.players[0].hand.length,0)
  pick(old,'invoke')
  assert.equal(old.players[0].hand.length,1)
  conserved(old)
})

test('国战#1 仁德 · 分批赠出第二张时回复，本阶段第三张不重复回复',()=>{
  const g=arena(1),p=g.players[0],cards=[give(g,0,'闪'),give(g,0,'桃'),give(g,0,'杀')]
  p.hp=p.maxHp-2
  start(g)
  for(const [index,card] of cards.entries()){
    use(g,'skill:仁德',c(card),'target:'+(index+1))
    assert.equal(p.hp,p.maxHp-2+Number(index>=1))
    assert.deepEqual(g.players[index+1].hand,[card])
  }
  conserved(g)
})

test('国战#3 咆哮 · 连续出两张杀，两次均造成伤害',()=>{
  const g=arena(3),a=give(g,0,'杀'),b=give(g,0,'杀'),hp=g.players[1].hp
  start(g)
  use(g,c(a),'seat:1',c(b),'seat:1')
  assert.equal(g.turn.slashes,2)
  assert.equal(g.players[1].hp,hp-2)
  conserved(g)
})

test('国战#4 观星 · 明置后可分置顶底，拒绝重复牌并保留原决定',()=>{
  const g=arena(4),cards=g.pile.slice(-5).reverse()
  run(g,{k:'stargazeOffer',seat:0})
  pick(g,'invoke')
  const id=getDecision(g)!.id
  assert.equal(ids(g).filter(o=>o.startsWith('top:')).length,5)
  assert.equal(arrangeStargaze(g,0,id,{top:[cards[0],...cards.slice(0,4)],bottom:[]}),false)
  assert.ok(arrangeStargaze(g,0,id,{top:[cards[1],cards[0]],bottom:cards.slice(2)}))
  assert.deepEqual(g.pile.slice(-2),cards.slice(0,2))
  assert.deepEqual(new Set(g.pile.slice(0,3)),new Set(cards.slice(2)))
  conserved(g)
})

function mounted(id:number){
  const g=arena(id,true)
  assert.equal(distance(g,0,2),2)
  play(g,give(g,0,'杀'))
  assert.ok(!ids(g).includes('seat:2'))
  const hp=g.players[2].hp
  pick(g,'kgRange:head:2')
  assert.equal(distance(g,0,2),1)
  assert.equal(distance(g,2,0),2)
  assert.equal(g.players[2].hp,hp-1)
  assert.equal(view(g,null).players[0].kingdom?.headId,'mobile:kingdoms:'+id)
  assert.equal(view(g,null).players[0].kingdom?.deputyId,undefined)
  conserved(g)
}
test('国战#6 马术 · 暗置马超仅在承诺远目标时明置',()=>mounted(6))
test('国战#39 马术 · 庞德的距离修正只改变出击方向',()=>mounted(39))

test('国战#8 制衡 · 可弃超过体力上限的牌，装备与手牌一同结算且不能重用',()=>{
  const g=arena(8),n=g.players[0].maxHp
  const costs=[give(g,0,'赤兔','equip'),...Array.from({length:n},()=>give(g,0,'杀'))]
  start(g);pick(g,'skill:制衡')
  for(const id of costs)pick(g,c(id))
  assert.equal(g.players[0].hand.length,n+1)
  assert.ok(costs.every(id=>g.discard.includes(id)))
  assert.ok(!ids(g).includes('skill:制衡'))
  conserved(g)
})

test('国战#13 国色/流离 · 方块置入判定区，弃牌转移杀且不允许回指使用者',()=>{
  const g=arena(13),diamond=give(g,0,'闪','hand','方块')
  start(g)
  use(g,'guose:'+diamond,'seat:2','end')
  assert.deepEqual(g.players[2].judge,[diamond])
  assert.equal(view(g,null).players[2].judge[0].name,'乐不思蜀')
  const cost=give(g,0,'桃'),hp=g.players[4].hp
  g.active=1;g.turn={slashes:0}
  play(g,give(g,1,'杀'),1)
  use(g,'seat:0','liuli:'+cost)
  assert.ok(!ids(g).includes('seat:1'))
  pick(g,'seat:4')
  assert.equal(g.players[4].hp,hp-1)
  assert.ok(g.discard.includes(cost))
  assert.equal(g.players[0].hp,g.players[0].maxHp)
  conserved(g)
})

test('国战#15 奸雄 · 真实杀结算后仍保留取得的实体牌',()=>{
  const g=arena(15),slash=give(g,1,'杀')
  g.active=1
  play(g,slash,1);use(g,'seat:0','invoke')
  assert.deepEqual(g.players[0].hand,[slash])
  assert.ok(!g.discard.includes(slash))
  conserved(g)
})

test('国战#16 反馈/鬼才 · 盲取手牌用于改判，旧判定牌退出',()=>{
  const g=arena(16),taken=give(g,1,'杀')
  hit(g);pick(g,'hand')
  assert.deepEqual(g.players[0].hand,[taken])
  const orig=top(g,'红桃')
  run(g,{k:'judge',seat:1,then:{k:'message',text:'判定完成'}})
  pick(g,c(taken))
  assert.ok(g.discard.includes(orig)&&g.discard.includes(taken))
  assert.equal(g.reveals?.at(-1)?.cards[0].id,taken)
  conserved(g)
})

test('国战#17 刚烈 · 红桃无事，非红桃缺少两手牌时承受反伤',()=>{
  for(const suit of ['红桃','梅花']){
    const g=arena(17),hp=g.players[1].hp
    top(g,suit);hit(g);pick(g,'invoke')
    if(suit==='梅花')pick(g,'damage')
    assert.equal(g.players[1].hp,hp-Number(suit==='梅花'))
    conserved(g)
  }
})

test('国战#18 突袭 · 替代摸牌且不能对同一个人取两次',()=>{
  const g=arena(18),a=give(g,1,'闪'),b=give(g,2,'桃'),n=g.pile.length
  run(g,{k:'drawPhase',seat:0})
  use(g,ids(g).includes('raid')?'raid':'invoke','target:1')
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2')
  assert.deepEqual(new Set(g.players[0].hand),new Set([a,b]))
  assert.equal(g.pile.length,n)
  conserved(g)
})

test('国战#20 天妒/遗计 · 收判定牌，受伤分配两牌之前仅本人可见',()=>{
  const g=arena(20),judge=top(g,'黑桃')
  run(g,{k:'judge',seat:0,then:{k:'message',text:'判定完成'}})
  pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(judge))
  hit(g);pick(g,'invoke')
  assert.ok(g.decision?.privateToActor)
  const [a,b]=g.decision!.skillContext!.revealed!
  use(g,c(a),'target:2')
  assert.deepEqual(g.players[2].hand,[a])
  assert.equal(view(g,null).players[2].hand,undefined)
  use(g,c(b),'target:3')
  assert.deepEqual(g.players[2].hand,[a])
  assert.deepEqual(g.players[3].hand,[b])
  conserved(g)
})

test('国战#21 洛神/倾国 · 洛神黑牌即时入手，可直接转为闪，红牌不可用',()=>{
  const g=arena(21),black=top(g,'梅花'),red=give(g,0,'桃')
  run(g,{k:'luoshen',seat:0})
  pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(black))
  pick(g,'pass')
  run(g,{k:'response',seat:0,name:'闪',success:[{k:'draw',seat:2,n:1}],failure:[]})
  assert.ok(!ids(g).includes(c(red)))
  pick(g,c(black))
  assert.equal(g.players[2].hand.length,1)
  assert.deepEqual(g.players[0].hand,[red])
  conserved(g)
})

test('国战#22 急救 · 回合外把红牌当桃救起濒死者',()=>{
  const g=arena(22),cost=give(g,0,'闪','hand','方块')
  g.active=2;g.players[1].hp=1
  hit(g,2,1)
  pick(g,c(cost))
  assert.ok(g.players[1].alive)
  assert.equal(g.players[1].hp,1)
  assert.ok(g.discard.includes(cost))
  conserved(g)
})

test('国战#23 无双 · 一闪仍受伤，两闪才抵消同一张杀',()=>{
  for(const two of [true,false]){
    const g=arena(23),hp=g.players[1].hp,a=give(g,1,'闪'),b=two?give(g,1,'闪'):undefined
    play(g,give(g,0,'杀'));use(g,'seat:1',c(a))
    if(b!==undefined)pick(g,c(b))
    assert.equal(g.players[1].hp,hp-Number(!two))
    assert.equal(g.players[1].hand.length,0)
    conserved(g)
  }
})

test('国战#24 闭月/离间 · 弃一牌使两男性决斗，结束阶段再摸一牌',()=>{
  const g=arena(24),cost=give(g,0,'闪'),hp=g.players[1].hp
  assert.equal(g.players[1].gender,'男');assert.equal(g.players[2].gender,'男')
  start(g);use(g,'skill:离间',c(cost),'target:1','target:2','end')
  assert.equal(g.players[1].hp,hp-1)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.from===2&&e.to===1))
  run(g,{k:'endPhase',seat:0});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,1)
  conserved(g)
})

test('国战#25 枭姬/结姻 · 失去两件装备可两次摸牌，弃两张手牌治疗自己和受伤男性',()=>{
  const h=arena(25)
  const costs=[give(h,0,'青釭剑','equip'),give(h,0,'八卦阵','equip')]
  run(h,{k:'discard',cards:costs})
  use(h,'invoke','invoke')
  assert.equal(h.players[0].hand.length,4)
  conserved(h)
  const g=arena(25),a=give(g,0,'闪'),b=give(g,0,'杀')
  g.players[0].hp--;g.players[1].hp--
  start(g);use(g,'skill:结姻',c(a),c(b))
  assert.ok(!ids(g).includes('target:2'))
  pick(g,'target:1')
  for(const i of [0,1])assert.equal(g.players[i].hp,g.players[i].maxHp)
  assert.ok(g.discard.includes(a)&&g.discard.includes(b))
  conserved(g)
})

test('国战#30 红颜 · 黑桃手牌与本人的黑桃判定转红桃，已装备的黑桃武器保持原花色',()=>{
  const g=arena(30),weapon=give(g,0,'青釭剑','equip'),black=give(g,0,'杀','hand','黑桃')
  assert.equal(effectiveSuit(g,0,black),'红桃')
  assert.equal(effectiveSuit(g,0,weapon),'黑桃')
  const delay=give(g,0,'乐不思蜀','judge'),judge=top(g,'黑桃')
  run(g,{k:'delayed',seat:0,card:delay})
  assert.ok(!g.turn.skipPlay)
  assert.ok(g.discard.includes(judge)&&g.discard.includes(delay))
  conserved(g)
})

test('国战#32 雷击/鬼道 · 出闪后的判定可以黑色装备改成黑桃，收走原判定牌',()=>{
  const g=arena(32),dodge=give(g,0,'闪'),black=give(g,0,'青釭剑','equip','黑桃')
  const old=top(g,'红桃'),hp=g.players[1].hp
  run(g,{k:'response',seat:0,name:'闪',success:[],failure:[]})
  use(g,c(dodge),'target:1',c(black))
  assert.ok(g.players[0].hand.includes(old))
  assert.ok(g.discard.includes(black))
  assert.equal(g.players[1].hp,hp-2)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.nature==='thunder'&&e.from===0&&e.to===1))
  conserved(g)
})

test('国战#35 驱虎/节命 · 拼点胜后伤害归较强者，受两点伤害可分别补牌',()=>{
  const g=arena(35),a=rank(g,0,12),b=rank(g,1,3),hp=g.players[2].hp
  g.players[0].hp=2
  start(g);use(g,'skill:驱虎','target:1',c(a),c(b),'target:2')
  assert.equal(g.players[2].hp,hp-1)
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.from===1&&e.to===2))
  const h=arena(35)
  h.players[3].maxHp=7
  hit(h,1,0,2);use(h,'target:3','target:0')
  assert.equal(h.players[3].hand.length,5)
  assert.equal(h.players[0].hand.length,h.players[0].maxHp)
  conserved(g);conserved(h)
})

test('国战#36 连环/涅槃 · 梅花双连，濒死清空旧牌区后重置体力与状态',()=>{
  const g=arena(36),club=give(g,0,'杀','hand','梅花')
  start(g);use(g,'lianhuan:'+club,'seat:1','seat:2','end')
  assert.ok(g.players[1].flags.chained&&g.players[2].flags.chained)
  const p=g.players[0],old=[give(g,0,'杀'),give(g,0,'绝影','equip'),give(g,0,'乐不思蜀','judge')]
  p.flags.flipped=p.flags.chained=true
  hit(g,1,0,p.hp)
  pick(g,'skill:涅槃')
  assert.equal(p.hp,3);assert.equal(p.hand.length,3)
  assert.ok(old.every(id=>g.discard.includes(id)))
  assert.ok(!p.flags.flipped&&!p.flags.chained&&p.flags.nirvanaUsed)
  conserved(g)
})

test('国战#37 八阵/火计/看破 · 无甲用判定抵杀，黑手牌作无懈，红手牌火攻',()=>{
  const g=arena(37)
  top(g,'红桃')
  run(g,{k:'response',seat:0,name:'闪',success:[{k:'draw',seat:3,n:1}],failure:[]})
  pick(g,'skill:八阵')
  assert.equal(g.players[3].hand.length,1)
  const black=give(g,0,'杀','hand','黑桃')
  run(g,{k:'response',seat:0,name:'无懈可击',success:[{k:'draw',seat:4,n:1}],failure:[]})
  pick(g,c(black))
  assert.ok(g.discard.includes(black));assert.equal(g.players[4].hand.length,1)
  const red=give(g,0,'桃','hand','红桃'),pay=give(g,0,'闪','hand','方块'),shown=give(g,1,'闪','hand','方块')
  const hp=g.players[1].hp
  start(g);use(g,'huoji:'+red,'seat:1',c(shown),c(pay))
  assert.equal(g.players[1].hp,hp-1)
  assert.ok(g.players[1].hand.includes(shown))
  assert.ok(g.events?.some(e=>e.type==='damage'&&e.nature==='fire'))
  conserved(g)
})

test('国战#38 天义 · 拼点获胜可跨距离多选目标再出一次杀，平局则不能主动出杀',()=>{
  for(const won of [false,true]){
    const g=arena(38),a=rank(g,0,won?12:6),b=rank(g,1,6)
    const first=give(g,0,'杀'),second=give(g,0,'杀')
    assert.equal(canSlash(g,0,2),false)
    start(g);use(g,'skill:天义','target:1',c(a),c(b))
    if(won){
      assert.equal(canSlash(g,0,2),true)
      assert.equal(attackRange(g,0),1)
      use(g,c(first),'seat:2','seat:3',c(second),'seat:2','confirm')
      assert.equal(g.players[2].hp,g.players[2].maxHp-2)
      assert.equal(g.players[3].hp,g.players[3].maxHp-1)
      assert.ok(g.turn.tianyiBonusUsed)
    }else{
      assert.ok(!ids(g).includes(c(first))&&!ids(g).includes(c(second)))
    }
    conserved(g)
  }
})

test('国战#40 双雄 · 替代摸牌并获得判定牌，只有异色手牌能转决斗',()=>{
  const g=arena(40),black=give(g,0,'杀','hand','黑桃'),red=top(g,'红桃')
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  assert.deepEqual(g.players[0].hand,[black,red])
  start(g)
  assert.ok(!ids(g).includes('shuangxiong:'+red))
  const hp=g.players[1].hp
  use(g,'shuangxiong:'+black,'seat:1')
  assert.equal(g.players[1].hp,hp-1)
  conserved(g)
})

test('国战#44 英魂 · 两种摸弃分支均按损失体力计，判定区不可弃',()=>{
  for(const branch of ['draw-many','discard-many']){
    const g=arena(44),p=g.players[0],item=give(g,1,'绝影','equip'),delay=give(g,1,'闪电','judge')
    p.hp=p.maxHp-2
    run(g,{k:'forestSoul',seat:0})
    use(g,'target:1',branch)
    assert.ok(!ids(g).includes(c(delay)))
    pick(g,c(item))
    if(branch==='discard-many')pick(g,c(g.players[1].hand[0]))
    assert.equal(g.players[1].hand.length,branch==='discard-many'?0:2)
    assert.deepEqual(g.players[1].judge,[delay])
    conserved(g)
  }
})

test('国战#46 巨象/烈刃 · 免疫并收南蛮，杀伤害后拼点得装备',()=>{
  const g=arena(46),nan=give(g,1,'南蛮入侵')
  g.active=1;play(g,nan,1)
  assert.ok(g.players[0].hand.includes(nan))
  assert.equal(g.players[0].hp,g.players[0].maxHp)
  const h=arena(46),a=rank(h,0,13),b=rank(h,1,2),item=give(h,1,'绝影','equip')
  hit(h,0,1)
  use(h,'invoke',c(a),c(b),'equip:'+item)
  assert.deepEqual(h.players[0].hand,[item])
  conserved(g);conserved(h)
})

test('国战#47 祸首/再起 · 免疫南蛮并承担伤害来源，红桃回血而其他牌归手',()=>{
  const g=arena(47),nan=give(g,1,'南蛮入侵')
  g.active=1;play(g,nan,1)
  assert.equal(g.players[0].hp,g.players[0].maxHp)
  assert.deepEqual(g.events?.filter(e=>e.type==='damage').map(e=>e.from),[0,0,0])
  const h=arena(47),a=top(h,'黑桃'),b=top(h,'红桃'),p=h.players[0]
  p.hp=p.maxHp-2
  run(h,{k:'drawPhase',seat:0});pick(h,'invoke')
  assert.equal(p.hp,p.maxHp-1)
  assert.deepEqual(p.hand,[a])
  assert.ok(h.discard.includes(b))
  conserved(g);conserved(h)
})

test('国战#48 完杀/乱武 · 第三人不得救援，未出杀者各失一点体力',()=>{
  const g=arena(48),peach=give(g,2,'桃')
  g.players[1].hp=1
  hit(g,0,1)
  assert.ok(!g.players[1].alive)
  assert.ok(g.players[2].hand.includes(peach))
  const h=arena(48)
  start(h);pick(h,'skill:乱武')
  for(let i=1;i<5;i++)pick(h,'pass')
  assert.ok(h.players.slice(1).every(p=>p.hp===p.maxHp-1))
  assert.ok(!ids(h).includes('skill:乱武'))
  conserved(g);conserved(h)
})

test('国战#49 好施/缔盟 · 赠半手给最少者，再按手牌差额支付交换代价',()=>{
  const g=arena(49)
  give(g,0,'杀');give(g,0,'杀')
  const kept=[give(g,2,'闪'),give(g,2,'桃')]
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  assert.ok(!ids(g).includes('target:2'))
  pick(g,'target:1')
  const sent=g.players[0].hand.slice(0,3)
  for(const id of sent)pick(g,c(id))
  assert.deepEqual(g.players[1].hand,sent)
  const cost=g.players[0].hand[0]
  start(g);use(g,'skill:缔盟','target:1','target:2',c(cost))
  assert.deepEqual(g.players[1].hand,kept)
  assert.deepEqual(g.players[2].hand,sent)
  assert.ok(g.discard.includes(cost))
  conserved(g)
})

test('国战#50 巧变 · 暗置时可以拒绝，支付后跳过摸牌并从两人取牌',()=>{
  for(const accept of [true,false]){
    const g=arena(50,true),a=give(g,1,'杀'),b=give(g,2,'闪'),pay=give(g,0,'杀')
    const n=g.pile.length
    run(g,{k:'drawPhase',seat:0})
    assert.ok(g.decision?.privateToActor)
    if(accept)use(g,'qiaobian:'+pay,'target:1','target:2')
    else pick(g,'pass')
    assert.equal(g.players[0].kingdom?.headShown,accept)
    assert.equal(g.discard.includes(pay),accept)
    assert.equal(g.pile.length,accept?n:n-2)
    if(accept)assert.deepEqual(new Set(g.players[0].hand),new Set([a,b]))
    conserved(g)
  }
})

test('国战#53 享乐/放权 · 拒付基本牌的杀无效，跳过出牌付手牌安排额外回合',()=>{
  const g=arena(53),hp=g.players[0].hp
  g.active=1
  play(g,give(g,1,'杀'),1);pick(g,'seat:0')
  assert.equal(g.players[0].hp,hp)
  const h=arena(53),cost=give(h,0,'闪')
  run(h,{k:'playPhase',seat:0});pick(h,'fangquan')
  assert.equal(h.decision,null)
  run(h,{k:'endPhase',seat:0});use(h,c(cost),'target:3')
  assert.equal(h.turn.extraTo,3)
  assert.ok(h.discard.includes(cost))
  conserved(g);conserved(h)
})

test('国战#55 直谏/固政 · 为他人安装装备摸牌，弃牌阶段返还一张并拿走其余弃牌',()=>{
  const g=arena(55),item=give(g,0,'赤兔')
  start(g);use(g,'skill:直谏',c(item),'target:2','end')
  assert.deepEqual(g.players[2].equip,[item])
  assert.equal(g.players[0].hand.length,1)
  g.active=1;g.players[1].hp=1
  const a=give(g,1,'杀'),b=give(g,1,'闪')
  give(g,1,'桃')
  run(g,{k:'discardPhase',seat:1})
  use(g,c(a),c(b),c(a),'take')
  assert.ok(g.players[1].hand.includes(a))
  assert.ok(g.players[0].hand.includes(b))
  conserved(g)
})

test('国战#57 悲歌/断肠 · 黑桃翻面伤害来源，断肠清除两槽能力并保留暗将隐私',()=>{
  const g=arena(57),pay=give(g,0,'闪')
  top(g,'黑桃');hit(g,1,2);pick(g,c(pay))
  assert.equal(g.players[1].flags.flipped,true)
  const p=g.players[1]
  delete p.flags.kgDisabledSlots
  p.kingdom!.deputyShown=false
  assert.ok(kingdomSkills(p,false).length)
  run(g,{k:'kgSever',seat:0,to:1})
  assert.deepEqual(kingdomSkills(p,false),[])
  assert.equal(view(g,null).players[1].kingdom?.deputyId,undefined)
  conserved(g)
})

test('国战#82 骁果 · 弃装备时乐进补牌，否则目标受伤，断点恢复仅执行一次',()=>{
  for(const pay of [true,false]){
    const g=arena(82),basic=give(g,0,'闪'),item=give(g,1,'藤甲'),hp=g.players[1].hp
    g.active=1
    run(g,{k:'endPhase',seat:1})
    pick(g,c(basic))
    const restored:Game=JSON.parse(JSON.stringify(g))
    for(const live of [g,restored]){
      pick(live,pay?c(item):'damage')
      assert.equal(live.players[1].hp,hp-Number(!pay))
      assert.equal(live.players[0].hand.length,Number(pay))
      assert.equal(live.discard.includes(item),pay)
      assert.ok(live.discard.includes(basic))
      conserved(live)
    }
    assert.equal(JSON.stringify(g),JSON.stringify(restored))
  }
})

test('国战#316 名士/礼让 · 对方尚有暗将减伤，可赠弃置牌而重铸不触发',()=>{
  const g=arena(316),p=g.players[0]
  g.players[1].kingdom!.deputyShown=false
  hit(g)
  assert.equal(p.hp,p.maxHp)
  hit(g,1,0,2)
  assert.equal(p.hp,p.maxHp-1)
  const gift=give(g,0,'杀')
  discard(g,gift);run(g);pick(g,'target:2')
  assert.deepEqual(g.players[2].hand,[gift])
  const old=give(g,0,'知己知彼')
  run(g,{k:'kingdomRecast',seat:0,card:old})
  assert.ok(g.discard.includes(old));assert.equal(g.decision,null)
  conserved(g)
})

test('国战#319 祸水/倾城 · 明置邹氏限制明置，用黑装备连续暗置两个不同目标',()=>{
  const g=arena(319,true),pay=give(g,0,'藤甲','equip','梅花'),red=give(g,0,'桃')
  start(g);pick(g,'huoshui:head')
  assert.equal(kingdomCanShow(g,1),false)
  pick(g,'skill:倾城')
  assert.ok(!ids(g).includes(c(red)))
  use(g,c(pay),'target:1','head')
  assert.ok(!ids(g).includes('target:1'))
  use(g,'target:2','deputy','end')
  assert.equal(view(g,null).players[1].kingdom?.head,null)
  assert.equal(view(g,null).players[2].kingdom?.deputy,null)
  assert.equal(g.discard.filter(id=>id===pay).length,1)
  g.active=1
  assert.equal(kingdomCanShow(g,1),true)
  conserved(g)
})
