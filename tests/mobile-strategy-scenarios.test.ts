import assert from 'node:assert/strict'
import test from 'node:test'
import { find, give, pick, play, run } from '../game/card-test-support'
import { attackRange } from '../game/cards'
import { toggleChain } from '../game/military'
import { getDecision, view } from '../game/engine'
import { describeCard } from '../game/match-memory'
import { skill } from '../game/shared'
import type { Game } from '../game/types'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import { board, card, contestCard, draft, options, reload, top } from './mobile-identity-fixture'

const start=(g:Game)=>run(g,{k:'playPhase',seat:1})
const has=(g:Game,id:string)=>options(g).some(o=>o.id===id)
function choose(g:Game,...tokens:string[]){
  for(const token of tokens)pick(g,token)
}
function checkHidden(g:Game,seat:number,key:string,id:number){
  checkCardOwnership(g)
  const detail=(viewer:number|null)=>view(g,viewer).players[seat].statuses?.find(s=>s.id===key)?.detail
  assert.ok(detail(seat)?.includes(describeCard(g,id)))
  for(const viewer of [null,0,3])assert.equal(detail(viewer)?.includes(describeCard(g,id)),false)
  const h=reload(g)
  h.stack=[];h.decision=null
  run(h,{k:'forestDeath',to:seat,from:null,direct:true})
  assert.equal(h.players[seat].alive,false)
  assert.ok(h.discard.includes(id))
  checkCardOwnership(h)
}

test('身份#80 傲才 · 回合外仅自己看顶两张，使用第二张闪保持原顶，放弃不可重看',()=>{
  const g=board(80)
  g.active=2
  const first=find(g,'桃'),second=find(g,'闪')
  top(g,first,second)
  play(g,give(g,2,'杀'),2)
  choose(g,'seat:1','skill:傲才')
  assert.equal(getDecision(g)?.seat,1)
  assert.ok(!has(g,card(first)))
  assert.equal(g.decision?.privateToActor,true)
  assert.deepEqual(g.decision?.skillContext?.revealed,[first,second])
  for(const viewer of [null,2])assert.ok(!view(g,viewer).reveals.some(r=>r.cards.some(c=>c.id===first||c.id===second)))
  const h=reload(g)
  pick(h,'pass')
  assert.ok(!has(h,'skill:傲才'))
  assert.deepEqual(h.pile.slice(-2),[second,first])
  pick(g,card(second))
  assert.equal(g.pile.at(-1),first)
  assert.equal(g.players[1].hp,3)
  assert.ok(g.discard.includes(second))
  checkCardOwnership(g)
})

test('身份#80 黩武 · 不能选择范围外或代价不足的目标，救回仍扣体力并禁用',()=>{
  const g=board(80)
  g.players[2].hp=1;g.players[3].hp=1
  const price=give(g,1,'闪'),peach=give(g,2,'桃')
  give(g,1,'杀')
  start(g)
  choose(g,'skill:黩武')
  assert.ok(!has(g,'target:0')&&!has(g,'target:3'))
  pick(g,'target:2')
  const h=reload(g)
  pick(h,'pass')
  assert.ok(h.players[1].hand.includes(price))
  pick(g,card(price))
  if(has(g,'skill:傲才'))pick(g,'pass')
  pick(g,card(peach))
  assert.equal(g.players[2].hp,1)
  assert.equal(g.players[1].hp,2)
  assert.ok(!has(g,'skill:黩武'))
  checkCardOwnership(g)
})

function curse(){
  const g=board(81),id=give(g,1,'杀','hand','黑桃')
  give(g,1,'闪')
  start(g)
  choose(g,'skill:咒缚',card(id),'target:2')
  assert.ok(!has(g,'skill:咒缚'))
  checkHidden(g,2,'zhoufu',id)
  g.stack=[];g.decision=null;g.active=2
  return {g,id}
}

test('身份#81 咒缚 · 判定消耗咒但不动牌堆，移除时不扣血，回合结束失去一点',()=>{
  const {g,id}=curse(),first=g.pile.at(-1)
  run(g,{k:'judge',seat:2,then:{k:'message',text:'结束'}})
  assert.equal(g.players[2].flags.zhoufu,undefined)
  assert.ok(g.discard.includes(id))
  assert.equal(g.pile.at(-1),first)
  assert.equal(g.players[2].hp,4)
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})

test('身份#81 影兵 · 同色不同花色不计，第二次同花色触发后移除咒',()=>{
  const {g,id}=curse()
  const n=g.players[1].hand.length
  play(g,give(g,2,'诸葛连弩','hand','梅花'),2)
  assert.equal(g.players[1].hand.length,n)
  play(g,give(g,2,'青釭剑'),2)
  assert.equal(g.players[1].hand.length,n+1)
  assert.equal(g.players[2].flags.zhoufu.count,1)
  play(g,give(g,2,'丈八蛇矛'),2)
  assert.equal(g.players[1].hand.length,n+2)
  assert.ok(g.discard.includes(id))
  assert.equal(g.players[2].flags.zhoufu,undefined)
  checkCardOwnership(g)
})

test('身份#133 绝策 · 结束时只能选择没有手牌的其他人',()=>{
  const g=board(133)
  give(g,3,'闪')
  run(g,{k:'endPhase',seat:1})
  assert.ok(!has(g,'target:3')&&!has(g,'target:1'))
  pick(g,'target:2')
  assert.equal(g.players[2].hp,3)
  checkCardOwnership(g)
})

test('身份#133 灭计 · 黑锦囊置顶，目标自行弃一锦囊或两张非锦囊，第二张不可混选',()=>{
  const g=board(133)
  const black=give(g,1,'过河拆桥','hand','黑桃'),red=give(g,1,'无中生有')
  const trick=give(g,2,'决斗'),first=give(g,2,'杀'),second=give(g,2,'仁王盾','equip')
  start(g);pick(g,'skill:灭计')
  assert.ok(!has(g,card(red)))
  choose(g,card(black),'target:2')
  assert.equal(g.pile.at(-1),black)
  assert.equal(getDecision(g)?.seat,2)
  const h=reload(g)
  pick(h,card(trick))
  assert.deepEqual(h.players[2].hand,[first])
  assert.deepEqual(h.players[2].equip,[second])
  pick(g,card(first))
  assert.ok(!has(g,card(trick)))
  pick(g,card(second))
  assert.deepEqual(g.players[2].hand,[trick])
  assert.ok(!has(g,'skill:灭计'))
  checkCardOwnership(g)
})

test('身份#133 焚城 · 取消保留限定技，多弃提高下家代价，受伤后下一家可只弃一张',()=>{
  const g=board(133,1,{3:2})
  const a=give(g,2,'杀'),b=give(g,2,'闪'),c=give(g,4,'杀')
  give(g,3,'杀');give(g,3,'闪')
  start(g)
  choose(g,'skill:焚城','pass','skill:焚城','invoke')
  assert.equal(getDecision(g)?.seat,2)
  choose(g,card(a),card(b))
  assert.equal(g.players[3].hp,2)
  assert.equal(g.players[3].hand.length,2)
  assert.equal(getDecision(g)?.seat,4)
  pick(g,card(c))
  assert.ok(g.discard.includes(c))
  assert.ok(!has(g,'skill:焚城'))
  checkCardOwnership(g)
})

test('身份#91 设伏 · 扣牌及记录限自己可见，回合外消耗伏兵取消火杀，也可以保留',()=>{
  const g=board(91)
  const cost=give(g,1,'闪')
  run(g,{k:'endPhase',seat:1})
  choose(g,card(cost),'name:杀')
  checkHidden(g,1,'shefu',cost)
  assert.equal(g.players[1].flags.shefu.杀,cost)
  g.stack=[];g.decision=null;g.active=2;g.phase='出牌阶段'
  play(g,give(g,2,'火杀'),2)
  pick(g,'seat:1')
  assert.equal(getDecision(g)?.seat,1)
  const h=reload(g)
  pick(h,'pass')
  assert.equal(h.players[1].flags.shefu.杀,cost)
  assert.equal(h.players[1].hp,2)
  pick(g,'invoke')
  assert.ok(g.discard.includes(cost))
  assert.equal(g.players[1].hp,3)
  checkCardOwnership(g)
})

test('身份#91 贲育 · 追平最多五张，弃牌反击严格多于来源手牌数',()=>{
  for(const n of [2,3,6]){
    const g=board(91)
    const own=['杀','闪','桃'].map(name=>give(g,1,name))
    for(let i=0;i<n;i++)give(g,2,'杀')
    run(g,{k:'damage',from:2,to:1,name:'决斗',n:1})
    assert.equal(has(g,'strike'),n===2)
    assert.equal(has(g,'draw'),n===6)
    if(n===2){
      choose(g,'strike',...own.map(card))
      assert.equal(g.players[2].hp,3)
      assert.equal(g.players[1].hand.length,0)
    }
    if(n===6){
      pick(g,'draw')
      assert.equal(g.players[1].hand.length,5)
    }
    checkCardOwnership(g)
  }
})

test('身份#230 谏征 · 置顶后取消黑杀，红杀改为自己受击',()=>{
  for(const suit of ['黑桃','方块']){
    const g=board(230,1,{3:2})
    const topCard=give(g,1,'闪')
    g.active=2
    play(g,give(g,2,'杀','hand',suit),2)
    choose(g,'seat:3',card(topCard))
    assert.equal(g.pile.at(-1),topCard)
    assert.equal(g.players[1].hp,suit==='黑桃'?3:2)
    assert.equal(g.players[3].hp,4)
    checkCardOwnership(g)
  }
})

test('身份#230 专对/天辩 · 双向拼点，红桃顶牌作十三点，攻方禁闪，守方免伤',()=>{
  for(const from of [1,2]){
    const g=board(230)
    g.active=from
    const mine=give(g,1,'杀'),other=contestCard(g,2,12),dodge=give(g,2,'闪')
    const heart=find(g,'桃','红桃')
    top(g,heart)
    play(g,give(g,from,'杀'),from)
    choose(g,'seat:'+(3-from),'invoke','top')
    assert.equal(getDecision(g)?.seat,2)
    pick(g,card(other))
    assert.ok(g.players[1].hand.includes(mine))
    assert.ok(g.players[2].hand.includes(dodge))
    assert.ok(g.discard.includes(heart))
    assert.equal(g.players[2].hp,from===1?3:4)
    assert.equal(g.players[1].hp,3)
    assert.equal(getDecision(g),null)
    checkCardOwnership(g)
  }
})

test('身份#65 良助/返乡 · 仅受益者自己出牌阶段询问，自己摸一或放弃不满足觉醒',()=>{
  for(const choice of ['self','other','pass']){
    const g=board(65)
    const p=g.players[1],target=g.players[2]
    target.hp=1
    run(g,{k:'heal',from:2,to:2,n:1})
    assert.equal(getDecision(g),null)
    g.active=2
    play(g,give(g,2,'桃'),2)
    assert.equal(getDecision(g)?.seat,1)
    pick(g,choice)
    assert.equal(target.hand.length,choice==='other'?2:0)
    assert.equal(p.hand.length,choice==='self'?1:0)
    run(g,{k:'startTurn',seat:1})
    assert.equal(p.maxHp,choice==='other'?4:3)
    assert.equal(p.hp,p.maxHp)
    assert.equal(skill(g,1,'枭姬'),choice==='other')
    assert.equal(skill(g,1,'良助'),choice!=='other')
    checkCardOwnership(g)
  }
})

test('身份#215 先辅 · 开局必须指定他人，受伤后存活才传递，回复按实际值',()=>{
  const g=draft({1:215})
  assert.equal(getDecision(g)?.seat,1)
  assert.ok(!has(g,'target:1')&&!has(g,'pass'))
  pick(g,'target:2')
  assert.equal(g.players[1].flags.xianfu,2)
  g.decision=null;g.stack=[]
  for(const player of g.players)g.pile.push(...player.hand.splice(0))
  const h=reload(g)
  h.players[2].hp=1
  run(h,{k:'damage',from:null,to:2,n:1,name:'决斗'})
  assert.equal(h.players[2].alive,false)
  assert.equal(h.players[1].hp,3)
  run(g,{k:'damage',from:3,to:2,n:2,name:'决斗'})
  choose(g,'pass','pass')
  assert.equal(g.players[1].hp,1)
  run(g,{k:'heal',from:2,to:2,n:1})
  assert.equal(g.players[1].hp,2)
  checkCardOwnership(g)
})

test('身份#215 天妒/筹策 · 红色判定自己收牌，先辅对象摸二，黑色判定弃他人装备',()=>{
  const g=board(215)
  g.players[1].flags.xianfu=2
  const red=find(g,'桃'),black=find(g,'杀','黑桃'),equip=give(g,3,'仁王盾','equip')
  top(g,red)
  run(g,{k:'damage',from:null,to:1,n:2,name:'决斗'})
  choose(g,'yes','invoke','target:2')
  assert.deepEqual(g.players[1].hand,[red])
  assert.equal(g.players[2].hand.length,2)
  top(g,black)
  choose(g,'yes','pass','target:3',card(equip))
  assert.ok(g.discard.includes(black)&&g.discard.includes(equip))
  checkCardOwnership(g)
})

function forge(base:string,expected:string,hand=false){
  const g=board(258)
  const id=give(g,1,base,hand?'hand':'equip')
  const before={...g.cards[id]}
  start(g)
  choose(g,'skill:精械',card(id))
  assert.deepEqual(g.cards[id],{...before,name:expected})
  assert.ok(g.players[1][hand?'hand':'equip'].includes(id))
  assert.ok(!has(g,'skill:精械'))
  checkCardOwnership(g)
  g.stack=[];g.decision=null
  return g
}

test('身份#258 精械 · 原手牌升级弩后装备，距离三并能连续出杀',()=>{
  const g=forge('诸葛连弩','元戎精械弩',true)
  play(g,g.players[1].hand[0],1)
  assert.equal(attackRange(g,1),3)
  for(let i=0;i<2;i++){
    play(g,give(g,1,'杀'),1)
    pick(g,'seat:2')
  }
  assert.equal(g.players[2].hp,2)
  checkCardOwnership(g)
})

test('身份#258 精械 · 四件新防具分别处理梅花判闪、红桃杀、连环、伤害上限和离场',()=>{
  const a=forge('八卦阵','先天八卦阵')
  a.active=2
  play(a,give(a,2,'杀'),2)
  top(a,find(a,'杀','梅花'))
  choose(a,'seat:1','armor')
  assert.equal(a.players[1].hp,3)
  const b=forge('仁王盾','仁王金刚盾')
  b.active=2
  play(b,give(b,2,'杀','hand','红桃'),2)
  pick(b,'seat:1')
  assert.equal(b.players[1].hp,3)
  const c=forge('藤甲','桐油百韧甲')
  toggleChain(c,1)
  assert.ok(!c.players[1].flags.chained)
  run(c,{k:'damage',from:2,to:1,n:1,nature:'fire',name:'火攻'})
  assert.equal(c.players[1].hp,1)
  const d=forge('白银狮子','照月狮子盔')
  run(d,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  assert.equal(d.players[1].hp,2)
  play(d,give(d,1,'藤甲'),1)
  assert.equal(d.players[1].hp,3)
  assert.equal(d.players[1].hand.length,2)
  for(const g of [a,b,c,d])checkCardOwnership(g)
})

test('身份#258 精械 · 负体力濒死重铸防具回复至一，不可重铸武器',()=>{
  const g=board(258)
  g.players[1].hp=1
  const armor=give(g,1,'藤甲'),bow=give(g,1,'诸葛连弩')
  run(g,{k:'damage',from:2,to:1,n:2,name:'决斗'})
  assert.ok(!has(g,card(bow)))
  pick(g,card(armor))
  assert.equal(g.players[1].hp,1)
  assert.equal(g.players[1].hand.length,2)
  assert.ok(g.discard.includes(armor))
  checkCardOwnership(g)
})

test('身份#258 巧思 · 中途重连后赢牌一致，等量转交或弃置后不能再发动',()=>{
  const g=board(258)
  start(g)
  choose(g,'skill:巧思','water:trick')
  const h=reload(g)
  for(const game of [g,h])choose(game,'water:trick','water:basic')
  const ids=[...g.players[1].hand]
  assert.equal(ids.length,2)
  assert.deepEqual(h.players[1].hand,ids)
  choose(g,'target:2',...ids.map(card))
  choose(h,'discard',...ids.map(card))
  assert.deepEqual(g.players[2].hand,ids)
  assert.ok(ids.every(id=>h.discard.includes(id)))
  assert.ok(!has(g,'skill:巧思'))
  checkCardOwnership(g)
  checkCardOwnership(h)
})

test('身份#288 凌人 · 四种命中数逐档加伤、摸牌、授技，下一回合开始失去临时技能',()=>{
  for(const [guess,hits] of [[6,0],[7,1],[3,2],[1,3]]){
    const g=board(288)
    give(g,2,'杀')
    play(g,give(g,1,'杀'),1)
    choose(g,'seat:2','target:2')
    assert.equal(getDecision(g)?.seat,1)
    assert.equal(view(g,1).players[2].hand,undefined)
    assert.equal(options(g).length,8)
    pick(g,'guess:'+guess)
    assert.equal(g.players[2].hp,hits?2:3)
    assert.equal(g.players[1].hand.length,hits>=2?2:0)
    for(const name of ['奸雄','行殇'])assert.equal(skill(g,1,name),hits===3)
    run(g,{k:'startTurn',seat:1})
    for(const name of ['奸雄','行殇'])assert.equal(skill(g,1,name),false)
    checkCardOwnership(g)
  }
})

test('身份#288 伏间 · 有空手角色不触发，全有牌时只有本人查看全场最少数量',()=>{
  const g=board(288)
  for(const [seat] of g.players.entries())if(seat!==1){
    give(g,seat,'杀')
    give(g,seat,'闪')
  }
  const h=reload(g)
  run(h,{k:'endPhase',seat:1})
  assert.equal(getDecision(h),null)
  give(g,1,'杀')
  const before=view(g,null).reveals
  run(g,{k:'endPhase',seat:1})
  assert.equal(getDecision(g)?.seat,1)
  assert.equal(g.decision?.privateToActor,true)
  const context=g.decision!.skillContext!
  const chosen=context.selectedSeats![0]
  assert.notEqual(chosen,1)
  assert.equal(context.revealed!.length,1)
  assert.ok(g.players[chosen].hand.includes(context.revealed![0]))
  assert.deepEqual(view(g,null).reveals,before)
  pick(g,'done')
  checkCardOwnership(g)
})

test('身份#336 慧识 · 重复花色终止判定，交出全部牌，受赠人手牌最多再减一上限',()=>{
  const g=board(336)
  const ids=[find(g,'桃','红桃'),find(g,'杀','黑桃'),find(g,'闪','红桃')]
  top(g,...ids)
  start(g)
  choose(g,'skill:慧识','again')
  checkCardOwnership(g)
  const h=reload(g)
  choose(h,'stop','pass')
  assert.equal(h.players[1].maxHp,4)
  assert.ok(ids.slice(0,2).every(id=>h.discard.includes(id)))
  pick(g,'again')
  assert.ok(!has(g,'again'))
  assert.equal(g.players[1].maxHp,5)
  pick(g,'target:2')
  assert.deepEqual(g.players[2].hand,ids)
  assert.equal(g.players[1].maxHp,4)
  assert.ok(!has(g,'skill:慧识'))
  checkCardOwnership(g)
  checkCardOwnership(h)
})

test('身份#336 天翊 · 存活角色均受伤才觉醒，佐幸出牌时令来源付费，取消与来源失效',()=>{
  const g=board(336,1,{3:2})
  for(const seat of [1,2,3,4])run(g,{k:'damage',to:seat,from:null,n:1,name:'决斗'})
  const h=reload(g)
  run(h,{k:'startTurn',seat:1})
  assert.equal(h.players[1].maxHp,3)
  run(g,{k:'damage',to:0,from:null,n:1,name:'决斗'})
  run(g,{k:'startTurn',seat:1})
  assert.equal(g.players[1].maxHp,5)
  assert.equal(g.players[1].hp,3)
  pick(g,'target:2')
  assert.equal(skill(g,2,'佐幸'),true)
  assert.equal(g.players[2].flags.zuoxingFrom,1)
  g.stack=[];g.decision=null
  for(const alive of [false,true]){
    const blocked=reload(g)
    if(alive)blocked.players[1].hp=blocked.players[1].maxHp=1
    else run(blocked,{k:'forestDeath',from:null,to:1,direct:true})
    run(blocked,{k:'startTurn',seat:2})
    assert.ok(!has(blocked,'skill:佐幸'))
  }
  run(g,{k:'startTurn',seat:2})
  assert.equal(g.players[1].maxHp,5)
  const before=g.players[2].hand.length
  choose(g,'skill:佐幸','pass','skill:佐幸')
  assert.equal(g.players[1].maxHp,5)
  assert.ok(!has(g,'trick:乐不思蜀'))
  pick(g,'trick:无中生有')
  assert.equal(g.players[1].maxHp,4)
  assert.equal(g.players[2].maxHp,4)
  assert.equal(g.players[2].hand.length,before+2)
  assert.ok(!has(g,'skill:佐幸'))
  checkCardOwnership(g)
})

test('身份#336 辉逝 · 上限等于人数时仅标记觉醒，下次准备才触发；低于人数摸四并支付',()=>{
  for(const max of [2,4,5]){
    const g=board(336)
    const p=g.players[1]
    p.maxHp=max;p.hp=Math.min(max,3)
    start(g)
    choose(g,'skill:辉逝','pass','skill:辉逝','target:1')
    if(max===5){
      pick(g,'awaken:天翊')
      assert.ok(!p.flags.tianyiAwake)
      assert.equal(p.maxHp,3)
      assert.ok(!has(g,'skill:辉逝'))
      g.stack=[];g.decision=null
      run(g,{k:'startTurn',seat:1})
      assert.equal(p.flags.tianyiAwake,true)
      assert.equal(p.maxHp,5)
    }else if(max===4){
      assert.equal(p.hand.length,4)
      assert.equal(p.maxHp,2)
      assert.ok(!has(g,'skill:辉逝'))
    }else assert.equal(p.alive,false)
    checkCardOwnership(g)
  }
})

test('身份#336 辉逝 · 跨扩展授予觉醒仅由神郭嘉选择，目标准备时无原有资源也生效',()=>{
  const cases=[
    [339,'鸿举','hongju'],[90,'举义','juyi'],[54,'魂姿','魂姿'],[51,'凿险','凿险'],[146,'拜印','拜印'],
  ] as const
  for(const [id,name,flag] of cases){
    const g=board(336,1,{2:id})
    const p=g.players[2]
    g.players[1].maxHp=5
    start(g)
    choose(g,'skill:辉逝','target:2')
    assert.equal(getDecision(g)?.seat,1,name)
    pick(g,'awaken:'+name)
    assert.ok(!p.flags[flag],name)
    assert.equal(p.flags.huishiReady,name)
    assert.equal(g.players[1].maxHp,3)
    g.stack=[];g.decision=null
    run(g,{k:'startTurn',seat:2})
    assert.equal(p.flags[flag],true,name)
    checkCardOwnership(g)
  }
})
