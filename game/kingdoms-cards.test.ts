import test from 'node:test'
import assert from 'node:assert/strict'
import { cardMeta } from './catalog'
import { attackRange, cardOptions, distance } from './cards'
import { give, pick, play, run, table } from './card-test-support'
import { isKingdomPair, isPerfectPair, kingdomDeck, kingdomHeroes } from './kingdoms-catalog'
import { describeCard, journal } from './match-memory'
import { kingdomActiveOptions, kingdomPhaseSkills } from './kingdoms-generals'
import { kingdomCanShow, showKingdom } from './kingdoms'
import { discard, skill } from './shared'
import { applyCardBatch, getDecision } from './engine'
import { humanDecision } from './skill-ui'
import { generalOptions } from './generals'
import { cardBatch } from './multi-cards'

export function nationalTable() {
  const g = table(5)
  g.mode = 'kingdoms'
  g.cards = kingdomDeck.map((card, id) => ({ ...card, id }))
  g.pile = g.cards.map(c => c.id)
  for (const [i, p] of g.players.entries()) {
    p.hand = []; p.equip = []; p.judge = []
    p.role = ['魏', '魏', '蜀', '吴', ''][i]
    p.faction = p.role
    p.kingdom = {head: '孙权', deputy: '甘宁', headShown: !!p.role, deputyShown: !!p.role}
  }
  return g
}

test('classic national war contains sixty unique generals, nineteen symmetric partnerships, and the complete independent deck', () => {
  assert.equal(kingdomHeroes.length, 60)
  assert.equal(new Set(kingdomHeroes.map(h => h.name)).size, 60)
  for (const faction of ['魏','蜀','吴','群']) assert.equal(kingdomHeroes.filter(h => h.faction === faction).length, 15)
  let pairs = 0
  for (const a of kingdomHeroes) for (const b of kingdomHeroes) {
    assert.equal(isKingdomPair(a.name, b.name), a !== b && a.faction === b.faction)
    assert.equal(isPerfectPair(a.name, b.name), isPerfectPair(b.name, a.name))
    if (isPerfectPair(a.name, b.name)) { pairs++; assert.ok(isKingdomPair(a.name, b.name)) }
  }
  assert.equal(pairs, 38)
  assert.equal(kingdomDeck.length, 108)
  for (const suit of ['黑桃','红桃','梅花','方块']) assert.equal(kingdomDeck.filter(c => c.suit === suit).length, 27)
  for (const c of kingdomDeck) assert.ok(cardMeta[c.name], c.name)
  assert.deepEqual(kingdomDeck.filter(c=>c.name==='兵粮寸断').map(c=>c.rank),[10,10])
  assert.equal(kingdomDeck.filter(c=>cardMeta[c.name].type==='基本').length,54)
  assert.equal(kingdomDeck.filter(c=>['锦囊','延时'].includes(cardMeta[c.name].type)).length,34)
})

test('diplomacy excludes concealed and friendly seats; both parts share one counter window', () => {
  const g = nationalTable(), gift = give(g, 0, '远交近攻'), counter = give(g, 2, '无懈可击')
  play(g, gift)
  assert.deepEqual(g.decision?.options.map(o=>o.id), ['seat:2','seat:3','cancel'])
  pick(g, 'seat:2'); pick(g, 'card:'+counter)
  assert.equal(g.players[0].hand.length, 0)
  assert.equal(g.players[2].hand.length, 0)
  const h=nationalTable()
  play(h,give(h,0,'远交近攻'));pick(h,'seat:3')
  assert.deepEqual([h.players[0].hand.length,h.players[3].hand.length],[3,1])
})

test('survey privately reads exactly one general or all hand cards and may be recast', () => {
  const g = nationalTable()
  g.players[4].name = g.players[3].name
  g.players[4].kingdom!.deputy = '邹氏'
  play(g, give(g,0,'知己知彼')); pick(g,'seat:4');pick(g,'deputy')
  assert.ok(g.decision?.privateToActor)
  assert.match(g.decision!.prompt,/邹氏/)
  assert.deepEqual(journal(g).rows.findLast(row=>row[1]==='look'),
    [0,'look',['邹氏'],'知己知彼 · '+g.players[4].name,{seat:4,slot:'deputy'}])
  assert.ok(!JSON.stringify(g.log).includes('邹氏'))
  pick(g,'ok')
  const c=give(g,0,'知己知彼'),opt=cardOptions(g,0).find(o=>o.id==='recast:'+c)!
  run(g,...opt.next)
  assert.equal(g.players[0].hand.length,1)
  assert.ok(g.discard.includes(c))
  const h=nationalTable(), secret=give(h,4,'闪')
  play(h,give(h,0,'知己知彼'));pick(h,'seat:4');pick(h,'hand')
  assert.deepEqual(journal(h).rows.findLast(row=>row[1]==='look'),
    [0,'look',[describeCard(h,secret)],'知己知彼 · '+h.players[4].name])
})

test('国战暗置庞统可重铸实体铁索保持暗置，也可明确亮将发动连环重铸一张梅花手牌',()=>{
  for(const slot of ['head','deputy'] as const){
    const g=nationalTable(),p=g.players[0]
    p.kingdom={head:slot==='head'?'庞统':'刘备',deputy:slot==='deputy'?'庞统':'刘备',headShown:false,deputyShown:false}
    p.role='';g.kingdomFirstReveal=true
    const club=give(g,0,'杀','hand','梅花'),chain=give(g,0,'铁索连环','hand','黑桃'),survey=give(g,0,'知己知彼')
    run(g,{k:'play',seat:0})
    const options=()=>humanDecision(g,getDecision(g)!).options
    const reveal='kg:'+slot+':'
    const recast=options().find(o=>o.id===reveal+'recast:'+club)
    assert.equal(recast?.skillName,'连环');assert.equal(recast?.cardId,club)
    assert.match(recast!.label,slot==='head'?/明置主将/:/明置副将/)
    assert.equal(options().find(o=>o.id===reveal+'lianhuan:'+club)?.cardId,club)
    assert.equal(options().find(o=>o.id==='recast:'+chain)?.skillName,undefined)
    assert.ok(options().some(o=>o.id==='recast:'+survey&&!o.skillName))
    assert.ok(options().some(o=>o.id===reveal+'recast:'+survey+':lianhuan'&&o.cardId===survey&&o.skillName==='连环'))
    pick(g,'recast:'+chain);assert.ok(!p.kingdom.headShown&&!p.kingdom.deputyShown)
    const before=p.hand.length
    pick(g,recast!.id);assert.equal(p.kingdom[slot==='head'?'headShown':'deputyShown'],true)
    assert.equal(p.hand.length,before);assert.ok(g.discard.includes(club))
    assert.ok(g.events?.some(e=>e.label==='连环'&&e.type==='skill'&&e.from===0))
  }
})

test('rest draws for every ally before anyone chooses two discards and accepts equipment as cost', () => {
  const g=nationalTable(), equip=give(g,0,'吴六剑','equip')
  give(g,1,'闪')
  play(g,give(g,0,'以逸待劳'))
  assert.equal(g.players[1].hand.length,3)
  assert.equal(g.players[2].hand.length,0)
  pick(g,'card:'+equip)
  pick(g,'card:'+g.players[0].hand[0])
  pick(g,'card:'+g.players[1].hand[0])
  pick(g,'card:'+g.players[1].hand[0])
  assert.equal(g.players[1].hand.length,1)
  assert.ok(g.discard.includes(equip))
})

test('a faction counter shields only its known side, with a single counter canceling the whole shield', () => {
  for(const reverse of [false,true]){
    const g=nationalTable(), shield=give(g,0,'无懈可击·国')
    const neg=reverse?give(g,1,'无懈可击'):null
    play(g,give(g,3,'万箭齐发'),3)
    // First affected seat in play order is the still-hidden player; save the counter for Wei.
    pick(g,'pass')
    if(reverse)pick(g,'pass')
    pick(g,'faction:'+shield)
    if(neg!==null)pick(g,'card:'+neg)
    assert.deepEqual(g.players.map(p=>p.hp),reverse?[3,3,3,4,3]:[4,4,3,4,3])
  }
})

test('sword aura uses publicly known faction and trident can hit the attacker, but cannot trigger recursively', () => {
  const g=nationalTable()
  give(g,0,'吴六剑','equip')
  assert.deepEqual([0,1,2,4].map(i=>attackRange(g,i)),[2,2,1,1])
  give(g,1,'三尖两刃刀','equip')
  assert.equal(attackRange(g,1),4)
  const cost=give(g,1,'闪')
  run(g,{k:'damage',from:1,to:2,n:1,name:'杀'})
  pick(g,'seat:1');pick(g,'card:'+cost)
  assert.deepEqual(g.players.map(p=>p.hp),[4,3,3,4,4])
  assert.equal(g.decision,null)
})

test('乐进 can pay a basic card at another player’s end phase; target can discard equipment from hand or take damage',()=>{
  for(const pay of [true,false]){
    const g=nationalTable()
    g.players[1].kingdom!.head='乐进'
    const cost=give(g,1,'杀'), shield=give(g,0,'藤甲')
    run(g,{k:'endPhase',seat:0});pick(g,'card:'+cost)
    pick(g,pay?'card:'+shield:'damage')
    assert.equal(g.players[0].hp,pay?4:3)
    assert.equal(g.players[0].hand.includes(shield),!pay)
  }
})

test('甘夫人 compares discarded cards to current HP and 淑慎 gives only an ally one draw per recovered point',()=>{
  const g=nationalTable(), p=g.players[0]
  p.kingdom!.head='甘夫人';p.hp=2
  give(g,0,'杀');give(g,0,'闪')
  kingdomPhaseSkills(g,0,'prepare');run(g);pick(g,'invoke')
  assert.equal(p.hp,3)
  assert.deepEqual(g.decision?.options.map(o=>o.id),['target:1','pass'])
  pick(g,'target:1')
  assert.deepEqual([p.hand.length,g.players[1].hand.length],[0,1])
  give(g,0,'闪');kingdomPhaseSkills(g,0,'prepare');run(g);pick(g,'invoke')
  assert.equal(p.hp,3)
})

test('丁奉 fixes one directed distance per turn and an extra 杀 target must leave one adjacent target in the group',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='丁奉'
  const cost=give(g,0,'闪'), slash=give(g,0,'杀')
  assert.equal(distance(g,0,2),2)
  run(g,...kingdomActiveOptions(g,0).find(o=>o.id==='skill:奋迅')!.next);pick(g,'card:'+cost);pick(g,'target:2')
  assert.equal(distance(g,0,2),1);assert.equal(distance(g,2,0),2)
  assert.ok(!kingdomActiveOptions(g,0).some(o=>o.id==='skill:奋迅'))
  play(g,slash);pick(g,'seat:2');pick(g,'seat:1')
  assert.deepEqual([g.players[1].hp,g.players[2].hp],[3,3])
  const h=nationalTable();h.players[0].kingdom!.head='丁奉';give(h,0,'麒麟弓','equip')
  play(h,give(h,0,'杀'));pick(h,'seat:2')
  assert.ok(!h.decision!.options.some(o=>o.id==='seat:3'))
  assert.ok(h.decision!.options.some(o=>o.id==='seat:1'))
})

test('孔融 reduces damage from partially concealed attackers before vine armor; 礼让 distinguishes discards and recasts',()=>{
  const g=nationalTable();g.players[1].kingdom!.head='孔融';give(g,1,'藤甲','equip')
  g.players[0].kingdom!.deputyShown=false
  run(g,{k:'damage',from:0,to:1,n:1,nature:'fire',name:'火攻'})
  assert.equal(g.players[1].hp,4)
  const gift=give(g,1,'杀');discard(g,gift);run(g);pick(g,'target:2')
  assert.ok(g.players[2].hand.includes(gift))
  const recast=give(g,1,'知己知彼');run(g,{k:'kingdomRecast',seat:1,card:recast})
  assert.equal(g.decision,null);assert.ok(g.discard.includes(recast))
})

test('田丰 discards one opponent card after losing the last hand and handles both 随势 triggers',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='田丰'
  const last=give(g,0,'杀'), equip=give(g,3,'贯石斧','equip')
  discard(g,last);run(g);pick(g,'target:3');pick(g,'visible:'+equip)
  assert.ok(g.discard.includes(equip))
  g.players[2].hp=1
  run(g,{k:'damage',from:1,to:2,n:1,name:'测试伤害'})
  assert.equal(g.players[2].alive,false);assert.equal(g.players[0].hand.length,1)
  g.players[1].hp=1;run(g,{k:'loseHp',from:null,to:1,n:1})
  assert.equal(g.players[0].hp,3)
})

test('纪灵 treats tied comparison as lost and a win can attack the opponent’s friend without using the turn quota',()=>{
  for(const won of [false,true]){
    const g=nationalTable();g.players[0].kingdom!.head='纪灵'
    const mine=give(g,0,'杀'), theirs=give(g,2,'杀')
    g.cards[mine].rank=won?13:7;g.cards[theirs].rank=7
    g.players[3].role=g.players[2].role
    run(g,{k:'playPhase',seat:0});pick(g,'target:2');pick(g,'card:'+mine);pick(g,'card:'+theirs)
    if(won){pick(g,'target:3');assert.equal(g.players[3].hp,3);assert.equal(g.turn.slashes,0)}
    else {assert.equal(g.turn.kingdomEndPlay,true);assert.equal(g.decision,null)}
  }
})

test('邹氏 reveals in play, blocks other reveals, conceals chosen general, and second reveal grants no repeat reward',()=>{
  const g=nationalTable(),zou=g.players[0],target=g.players[1]
  zou.kingdom={head:'邹氏',deputy:'潘凤',headShown:false,deputyShown:false};zou.role=''
  g.kingdomFirstReveal=true
  target.kingdom={head:'刘备',deputy:'甘夫人',headShown:true,deputyShown:true};target.flags.kgBothRewarded=true
  const eq=give(g,0,'吴六剑')
  run(g,{k:'play',seat:0});pick(g,'huoshui:head')
  assert.equal(kingdomCanShow(g,1),false)
  pick(g,'skill:倾城');pick(g,'card:'+eq);pick(g,'target:1');pick(g,'deputy')
  assert.equal(target.kingdom.deputyShown,false);assert.equal(skill(g,1,'神智'),false)
  pick(g,'end');g.active=1
  showKingdom(g,1,['deputy']);run(g)
  assert.equal(target.kingdom.deputyShown,true);assert.equal(g.decision,null)
})

test('马腾 includes self in the limited draw and heals for a tied smallest living faction, including the lone careerist',()=>{
  const g=nationalTable(),p=g.players[0];p.kingdom!.head='马腾';p.hp=2
  p.role='野心家·1号';g.players[1].role='野心家·2号'
  assert.equal(distance(g,0,2),1)
  run(g,...kingdomActiveOptions(g,0).find(o=>o.id==='skill:雄异')!.next)
  assert.deepEqual([p.hand.length,g.players[1].hand.length,p.hp],[3,0,3])
  assert.ok(!kingdomActiveOptions(g,0).some(o=>o.id==='skill:雄异'))
})

test('潘凤 moves equipment only to an empty slot, may discard an occupied type, and cannot loot chained damage',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='潘凤'
  give(g,0,'吴六剑','equip')
  const enemyWeapon=give(g,1,'麒麟弓','equip'), armor=give(g,1,'藤甲','equip')
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.ok(!g.decision!.options.some(o=>o.id==='equip:'+enemyWeapon))
  pick(g,'equip:'+armor)
  assert.ok(g.players[0].equip.includes(armor))
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀',chain:true})
  assert.equal(g.decision,null)
  run(g,{k:'damage',from:0,to:1,n:1,name:'杀'});pick(g,'discard:'+enemyWeapon)
  assert.ok(g.discard.includes(enemyWeapon))
})

test('郭嘉 privately assigns both cards before they enter any hand, allowing either one or two recipients',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='郭嘉'
  run(g,{k:'yiji',seat:0});pick(g,'invoke')
  const [a,b]=g.decision!.skillContext!.revealed!
  assert.ok(g.decision!.privateToActor)
  assert.equal(g.players[0].hand.length,0)
  assert.ok(g.table.includes(a)&&g.table.includes(b))
  pick(g,'card:'+a);pick(g,'target:1');pick(g,'card:'+b);pick(g,'target:0')
  assert.deepEqual(g.players[0].hand,[b]);assert.deepEqual(g.players[1].hand,[a])
  assert.ok(!g.events?.some(e=>e.type==='draw'))
})

test('甄姬 reserves previous black judgments until 洛神 ends and cannot spend them for a repeat judgment',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='甄姬'
  const first=g.pile.find(i=>g.cards[i].suit==='黑桃')!,second=g.pile.find(i=>g.cards[i].suit==='红桃')!
  g.pile=g.pile.filter(i=>i!==first&&i!==second);g.pile.push(second,first)
  run(g,{k:'luoshen',seat:0});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,0);assert.deepEqual(g.players[0].flags.kgLuoshenReserve,[first])
  pick(g,'invoke')
  assert.deepEqual(g.players[0].hand,[first]);assert.equal(g.players[0].flags.kgLuoshenReserve,undefined)
  assert.ok(g.discard.includes(second))
})

test('黄月英 only draws for printed tricks and 孙尚香 receives one 枭姬 for simultaneous equipment loss',()=>{
  const g=nationalTable();g.players[0].kingdom!.head='黄月英'
  const printed=give(g,0,'无中生有')
  play(g,printed);pick(g,'invoke');assert.equal(g.players[0].hand.length,3)
  const converted=give(g,0,'闪')
  run(g,{k:'cardCommit',name:'无中生有',from:0,costs:[converted],chosen:[],conversion:'测试转换'})
  assert.equal(g.decision,null);assert.equal(g.players[0].hand.length,5)
  const h=nationalTable();h.players[0].kingdom!.head='孙尚香'
  const a=give(h,0,'的卢','equip'),b=give(h,0,'八卦阵','equip')
  run(h,{k:'discard',cards:[a,b]})
  pick(h,'invoke');assert.equal(h.decision,null);assert.equal(h.players[0].hand.length,2)
})

test('周瑜和鲁肃的两项摸牌技能可叠加，张辽和许褚可在替代与少摸之间选择',()=>{
  for(const [choice,count] of [['both',5],['haoshi',4],['yingzi',3],['pass',2]] as const){
    const g=nationalTable(),p=g.players[0]
    p.kingdom!.head='周瑜';p.kingdom!.deputy='鲁肃'
    run(g,{k:'drawPhase',seat:0});pick(g,choice)
    assert.equal(p.hand.length,count)
  }
  for(const choice of ['raid','luoyi','pass']){
    const g=nationalTable(),p=g.players[0],loot=give(g,1,'闪')
    p.kingdom!.head='张辽';p.kingdom!.deputy='许褚'
    run(g,{k:'drawPhase',seat:0});pick(g,choice)
    if(choice==='raid'){pick(g,'target:1');assert.deepEqual(p.hand,[loot])}
    else {assert.equal(p.hand.length,choice==='luoyi'?1:2);assert.equal(!!g.turn.luoyi,choice==='luoyi')}
  }
})

test('仁德分批累计三张仅回复一次，制衡多选与服务端均按体力上限限张',()=>{
  const g=nationalTable(),p=g.players[0];p.kingdom!.head='刘备';p.hp=1
  const cards=['闪','闪','闪','杀'].map(name=>give(g,0,name))
  const giveNext=(ids:number[],target:number)=>{
    run(g,...generalOptions(g,0).find(o=>o.id==='skill:仁德')!.next)
    pick(g,'card:'+ids[0]);for(const id of ids.slice(1))pick(g,'add:'+id)
    pick(g,'target:'+target)
  }
  giveNext(cards.slice(0,2),1);assert.equal(p.hp,1)
  giveNext([cards[2]],2);assert.equal(p.hp,2)
  giveNext([cards[3]],3);assert.equal(p.hp,2)
  const h=nationalTable();h.players[0].maxHp=3;h.players[0].hp=1
  const pool=[give(h,0,'的卢','equip'),...['闪','闪','杀'].map(name=>give(h,0,name))]
  run(h,...generalOptions(h,0).find(o=>o.id==='skill:制衡')!.next)
  assert.equal(cardBatch(h)!.ui.max,3)
  assert.equal(applyCardBatch(h,0,h.decision!.id,pool),null)
  const done=applyCardBatch(h,0,h.decision!.id,pool.slice(0,3))!
  assert.ok(pool.slice(0,3).every(id=>done.discard.includes(id)))
  assert.equal(done.players[0].hand.length,4)
  assert.ok(!generalOptions(done,0).some(o=>o.id==='skill:制衡'))
})

test('铁索传导独立询问暗小乔，黑桃经红颜转移伤害，承伤者摸已损体力张数',()=>{
  const g=nationalTable(),q=g.players[2],heart=give(g,2,'杀','hand','黑桃')
  g.kingdomFirstReveal=true
  q.kingdom={head:'小乔',deputy:'黄盖',headShown:false,deputyShown:false}
  q.role=q.faction=''
  g.players[1].flags.chained=true;q.flags.chained=true
  const attacker=g.players[0];attacker.hp=3
  attacker.kingdom={head:'魏延',deputy:'黄忠',headShown:false,deputyShown:false}
  run(g,{k:'damage',to:1,from:0,n:1,nature:'fire',name:'火攻'})
  assert.equal(g.decision?.seat,0);pick(g,'pass')
  assert.equal(g.decision?.seat,2);assert.equal(g.decision?.privateToActor,true)
  pick(g,'card:'+heart);assert.equal(q.kingdom.headShown,false);pick(g,'target:3')
  assert.ok(g.discard.includes(heart))
  assert.deepEqual([g.players[1].hp,q.hp,g.players[3].hp,g.players[3].hand.length],[3,4,3,1])
})

test('暗周泰可用不屈避免进入濒死，零体力不能发动苦肉',()=>{
  const g=nationalTable(),p=g.players[1];g.kingdomFirstReveal=true;p.hp=1
  p.kingdom={head:'周泰',deputy:'黄盖',headShown:false,deputyShown:true}
  p.flags.kgBothRewarded=true
  run(g,{k:'loseHp',to:1,n:1});assert.equal(g.decision?.privateToActor,true)
  pick(g,'invoke')
  assert.ok(p.alive);assert.equal(p.hp,0);assert.equal(p.flags.windWounds.length,1)
  assert.ok(!g.events?.some(e=>e.type==='dying'))
  assert.ok(!generalOptions(g,1).some(o=>o.id==='skill:苦肉'))
})

test('暗贾诩在濒死时可明置完杀，其他人的桃只在拒绝明置时可使用',()=>{
  for(const invoke of [true,false]){
    const g=nationalTable(),p=g.players[0],victim=g.players[2],peach=give(g,1,'桃')
    g.kingdomFirstReveal=true;victim.hp=1
    p.kingdom={head:'贾诩',deputy:'吕布',headShown:false,deputyShown:false}
    run(g,{k:'damage',to:2,from:0,n:1,name:'决斗'})
    assert.equal(g.decision?.seat,0);assert.equal(g.decision?.privateToActor,true)
    pick(g,invoke?'head':'pass')
    if(!invoke){assert.equal(g.decision?.seat,1);pick(g,'card:'+peach)}
    assert.equal(victim.alive,!invoke);assert.equal(g.players[1].hand.includes(peach),invoke)
  }
})

test('行殇与断肠按回合行动顺序在奖惩前触发，凶手暗将名始终不公开',()=>{
  for(const active of [0,2]){
    const g=nationalTable(),killer=g.players[0],victim=g.players[2],loot=give(g,2,'杀')
    g.active=active;g.kingdomFirstReveal=true
    killer.kingdom={head:'曹丕',deputy:'张辽',headShown:false,deputyShown:false}
    victim.kingdom={head:'蔡文姬',deputy:'吕布',headShown:false,deputyShown:false}
    killer.role=killer.faction=victim.role=victim.faction='';victim.hp=1
    run(g,{k:'damage',to:2,from:0,n:1,name:'决斗'})
    if(active===0){
      assert.equal(victim.alive,false);assert.equal(g.decision?.privateToActor,true)
      pick(g,'invoke');assert.ok(killer.hand.includes(loot))
    }
    assert.equal(g.decision?.seat,2);assert.match(g.decision!.prompt,/断肠/)
    assert.ok(!JSON.stringify(g.decision?.options.map(o=>o.label)).includes('张辽'))
    pick(g,'head')
    assert.deepEqual(killer.flags.kgDisabledSlots,['head'])
    assert.equal(skill(g,0,'行殇'),false);assert.equal(killer.kingdom!.deputyShown,false)
    if(active===2)assert.ok(g.discard.includes(loot))
  }
})

test('两项受伤后技能可任选先后，暗置时选副将先发动，另一技能可保留',()=>{
  for(const hidden of [true,false]){
    const g=nationalTable(),p=g.players[1];g.kingdomFirstReveal=true
    p.kingdom={head:'司马懿',deputy:'郭嘉',headShown:!hidden,deputyShown:!hidden}
    p.flags.kgBothRewarded=true
    const loot=give(g,0,'杀')
    run(g,{k:'afterDamage',to:1,from:0,n:1})
    assert.equal(!!g.decision?.privateToActor,hidden)
    pick(g,hidden?'deputy':'skill:遗计');assert.match(g.decision!.prompt,/遗计/);pick(g,'pass')
    if(hidden){pick(g,'pass');assert.equal(p.kingdom!.headShown,false)}
    else{pick(g,'hand');assert.ok(p.hand.includes(loot))}
  }
})

test('普通近处目标存在时可继续暗置，玩家也可为远目标明置马术、奇才或断粮',()=>{
  for(const [hero,name] of [['马超','杀'],['黄月英','顺手牵羊'],['徐晃','兵粮寸断']]){
    const g=nationalTable(),p=g.players[0];g.kingdomFirstReveal=true
    p.kingdom={head:hero,deputy:hero==='徐晃'?'曹仁':'张飞',headShown:false,deputyShown:false}
    give(g,1,'闪');give(g,2,'闪')
    play(g,give(g,0,name))
    assert.ok(g.decision?.options.some(o=>o.id==='seat:1'))
    assert.ok(!g.decision?.options.some(o=>o.id==='seat:2'))
    assert.equal(p.kingdom.headShown,false)
    pick(g,'kgRange:head:2')
    assert.equal(p.kingdom.headShown,true)
    assert.ok(g.resolutionStack?.some(r=>r.targets.some(s=>s.seat===2))||g.lastResolution?.targets.some(s=>s.seat===2))
  }
})

test('暗小乔可在选牌或选目标时拒绝天香，合法代价与目标都确定后才明置',()=>{
  for(const stop of ['no-heart','card','target','commit']){
    const g=nationalTable(),p=g.players[1];g.kingdomFirstReveal=true
    p.kingdom={head:'小乔',deputy:'黄盖',headShown:false,deputyShown:true};p.flags.kgBothRewarded=true
    const heart=give(g,1,'杀','hand',stop==='no-heart'?'梅花':'黑桃')
    run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
    if(stop!=='no-heart'){
      assert.ok(g.decision?.privateToActor)
      if(stop==='card')pick(g,'pass')
      else {
        pick(g,'card:'+heart);assert.ok(g.decision?.privateToActor);assert.equal(p.kingdom.headShown,false)
        pick(g,stop==='commit'?'target:2':'pass')
      }
    }
    assert.equal(p.kingdom.headShown,stop==='commit')
    assert.equal(p.hand.includes(heart),stop!=='commit')
    assert.equal(p.hp,stop==='commit'?4:3)
    assert.equal(g.players[2].hp,stop==='commit'?3:4)
  }
})

test('不屈翻出同点后仍可用桃移创，去重可活，最后一创移去后体力为一',()=>{
  for(const second of ['pass','heal']){
    const g=nationalTable(),p=g.players[1],peach=give(g,0,'桃'),next=give(g,2,'桃')
    p.kingdom={head:'周泰',deputy:'黄盖',headShown:true,deputyShown:true};p.hp=0
    const wound=g.pile.shift()!,repeat=g.pile.find(i=>g.cards[i].rank===g.cards[wound].rank)!
    p.flags.windWounds=[wound];g.pile=g.pile.filter(i=>i!==repeat);g.pile.push(repeat)
    run(g,{k:'damage',from:3,to:1,n:1,name:'杀'});pick(g,'invoke');pick(g,'card:'+peach)
    pick(g,'card:'+wound)
    assert.equal(p.hp,0);assert.deepEqual(p.flags.windWounds,[repeat]);assert.equal(g.decision?.seat,2)
    pick(g,second==='heal'?'card:'+next:'pass')
    assert.ok(p.alive);assert.equal(p.hp,second==='heal'?1:0);assert.equal(p.flags.windWounds.length,second==='heal'?0:1)
  }
})

test('暗周瑜鲁肃选择正常摸牌保留双暗，同时发动才同时明置并摸五张',()=>{
  for(const option of ['pass','both']){
    const g=nationalTable(),p=g.players[0];g.kingdomFirstReveal=true;p.flags.kgBothRewarded=true
    p.kingdom={head:'周瑜',deputy:'鲁肃',headShown:false,deputyShown:false}
    run(g,{k:'drawPhase',seat:0});assert.ok(g.decision?.privateToActor);pick(g,option)
    assert.equal(p.kingdom.headShown,option==='both');assert.equal(p.kingdom.deputyShown,option==='both')
    assert.equal(p.hand.length,option==='both'?5:2)
  }
})

test('已有创时拒绝再次不屈，补足新失体力所用的桃不会移去原有的创',()=>{
  const g=nationalTable(),p=g.players[1],peach=give(g,0,'桃')
  p.kingdom={head:'周泰',deputy:'黄盖',headShown:true,deputyShown:true};p.hp=0
  const wound=g.pile.shift()!;p.flags.windWounds=[wound]
  run(g,{k:'damage',from:3,to:1,n:1,name:'杀'});pick(g,'pass');pick(g,'card:'+peach)
  assert.ok(p.alive);assert.equal(p.hp,0);assert.deepEqual(p.flags.windWounds,[wound])
})

test('暗将骁果、淑慎仅在存在合法支付和同势力目标时询问，放弃保留暗置',()=>{
  const g=nationalTable(),p=g.players[1];g.kingdomFirstReveal=true
  p.kingdom={head:'乐进',deputy:'张辽',headShown:false,deputyShown:false};p.role=p.faction=''
  run(g,{k:'kgGeneral',seat:1,name:'骁果',to:0});assert.equal(g.decision?.id,undefined)
  const cost=give(g,1,'杀')
  run(g,{k:'kgGeneral',seat:1,name:'骁果',to:0});assert.ok(g.decision?.privateToActor);pick(g,'pass')
  assert.equal(p.kingdom.headShown,false);assert.ok(p.hand.includes(cost))
  run(g,{k:'kgGeneral',seat:1,name:'骁果',to:0});pick(g,'card:'+cost);assert.ok(p.kingdom.headShown)
  const h=nationalTable(),q=h.players[4]
  q.kingdom={head:'甘夫人',deputy:'张飞',headShown:false,deputyShown:false}
  h.players[0].role='蜀'
  run(h,{k:'kgGeneral',seat:4,name:'淑慎'});assert.equal(h.decision?.id,undefined)
  h.players[0].role='魏'
  run(h,{k:'kgGeneral',seat:4,name:'淑慎'});assert.ok(h.decision?.privateToActor)
  pick(h,'pass');assert.equal(q.kingdom.headShown,false)
})

test('暗张郃只有可弃的手牌才会收到巧变询问，选中代价才明置并跳过阶段',()=>{
  for(const action of ['empty','pass','pay']){
    const g=nationalTable(),p=g.players[0];g.kingdomFirstReveal=true;p.flags.kgBothRewarded=true
    p.kingdom={head:'张郃',deputy:'曹操',headShown:false,deputyShown:true}
    const cost=action==='empty'?null:give(g,0,'杀')
    run(g,{k:'drawPhase',seat:0})
    if(cost!==null){
      assert.ok(g.decision?.privateToActor);assert.equal(p.kingdom.headShown,false)
      pick(g,action==='pay'?'qiaobian:'+cost:'pass')
      assert.equal(g.discard.includes(cost),action==='pay')
    }
    assert.equal(p.kingdom.headShown,action==='pay')
    assert.equal(p.hand.length,action==='pay'?0:action==='pass'?3:2)
  }
})

test('暗夏侯渊神速一选目标才明置，神速二先私选装备再指定目标，也可保留装备',()=>{
  for(const second of [false,true])for(const action of second?['empty','pass','target-pass','use']:['pass','use']){
    const g=nationalTable(),p=g.players[0];g.kingdomFirstReveal=true;p.flags.kgBothRewarded=true
    p.kingdom={head:'夏侯渊',deputy:'曹操',headShown:false,deputyShown:true}
    const equip=second&&action!=='empty'?give(g,0,'八卦阵','equip'):null
    run(g,{k:second?'playPhase':'judgmentPhase',seat:0})
    if(action!=='empty'){
      assert.ok(g.decision?.privateToActor);assert.equal(p.kingdom.headShown,false)
      if(second&&action!=='pass'){
        pick(g,'card:'+equip);assert.ok(g.decision?.privateToActor)
        assert.equal(p.kingdom.headShown,false);assert.ok(p.equip.includes(equip!))
      }
      pick(g,action==='use'?'target:2':'pass')
    }
    assert.equal(p.kingdom.headShown,action==='use');assert.equal(g.players[2].hp,action==='use'?3:4)
    if(equip!==null)assert.equal(p.equip.includes(equip),action!=='use')
    if(second)assert.equal(!!g.turn.enteredPlay,action!=='use')
    else assert.equal(!!g.turn.skipDraw,action==='use')
  }
})
