import assert from 'node:assert/strict'
import test from 'node:test'
import { arena,assign,batch,choose,ids } from './frontier-north-fixture'
import { conserved,give,pick,play,run } from '../game/card-test-support'
import { discard,draw,moveToHand,red,remove,swapSeats } from '../game/shared'
import { view } from '../game/engine'
import { attackRange,targets } from '../game/cards'
import { pile,slash } from '../game/expansions/frontier/west/core'
import type { Game } from '../game/types'

function rank(g:Game,seat:number,n:number){
  const id=g.pile.find(id=>g.cards[id].rank===n)!
  moveToHand(g,seat,id)
  return id
}
test('身份#555 借兵 · 伤害后排除来源，随机拿到装备后亮出并立即使用',()=>{
  const g=arena(555)
  give(g,1,'杀')
  const armor=give(g,2,'八卦阵','equip')
  run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
  assert.deepEqual(ids(g),['target:2'])
  pick(g,'target:2')
  assert.ok(g.players[0].equip.includes(armor))
  assert.ok(g.reveals?.some(r=>r.title==='借兵'))
  conserved(g)
})
test('身份#555 扞难 · 拼点胜者造成伤害，同点不伤害',()=>{
  for(const tie of [false,true]){
    const g=arena(555)
    const a=rank(g,0,13),b=rank(g,1,tie?13:1)
    run(g,{k:'play',seat:0})
    choose(g,'skill:扞难','target:1','card:'+a,'card:'+b)
    assert.equal(g.players[1].hp,tie?4:3)
    assert.equal(g.players[0].hp,3)
    assert.ok(!ids(g).includes('skill:扞难'))
    conserved(g)
  }
})

test('身份#565 烈刃 · 杀指定后拼点，获胜可在结算结束后伤害原目标之外的一人',()=>{
  const g=arena(565)
  const a=rank(g,0,13),b=rank(g,1,1)
  play(g,give(g,0,'杀'))
  choose(g,'seat:1','invoke','card:'+a,'card:'+b)
  assert.equal(g.players[1].hp,3)
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2')
  assert.equal(g.players[2].hp,3)
  conserved(g)
})
test('身份#565 巨象 · 免疫并接收其他人用的南蛮，未用过时产生新实体，已用则不再产生',()=>{
  const g=arena(565)
  g.active=1
  const n=g.cards.length,card=give(g,1,'南蛮入侵')
  play(g,card,1)
  assert.ok(g.players[0].hand.includes(card))
  assert.equal(g.players[0].hp,4)
  g.active=0;g.turn={slashes:0}
  run(g,{k:'endPhase',seat:0})
  pick(g,'target:2')
  assert.ok(g.players[2].hand.includes(n))
  assert.equal(g.cards[n].name,'南蛮入侵')
  g.phase='出牌阶段'
  play(g,card)
  run(g,{k:'endPhase',seat:0})
  assert.equal(g.decision,null)
  assert.equal(g.cards.length,n+1)
  conserved(g)
})

test('身份#570 募讨/毅谋 · 火杀、雷杀加入分配，最后收牌者伤害上限二，近邻可补一杀',()=>{
  const g=arena(570)
  const a=give(g,2,'火杀'),b=give(g,2,'雷杀')
  give(g,4,'杀');give(g,4,'杀')
  run(g,{k:'play',seat:0})
  choose(g,'skill:募讨','target:2')
  assert.ok(g.players[3].hand.includes(a)||g.players[3].hand.includes(b))
  assert.equal(g.players[4].hp,2)
  pick(g,'attack')
  assert.equal(g.players[4].hand.length,4)
  assert.ok(g.players[4].hand.every(id=>slash(g.cards[id].name)))
  assert.ok(!ids(g).includes('skill:募讨'))
  conserved(g)
})
test('身份#570 募讨 · 换位后沿实际座次交杀并伤害最后一人',()=>{
  const g=arena(570,5,1),a=give(g,2,'杀')
  swapSeats(g,3,4)
  run(g,{k:'play',seat:1})
  choose(g,'skill:募讨','target:2')
  assert.ok(g.players[4].hand.includes(a))
  assert.equal(g.players[4].hp,3)
  assert.equal(g.players[3].hp,4)
  conserved(g)
})
test('身份#570 毅谋 · 受伤者可交出一张手牌再摸一张',()=>{
  const g=arena(570)
  const a=give(g,1,'闪')
  run(g,{k:'damage',from:3,to:1,n:1,name:'杀'})
  choose(g,'give','card:'+a,'target:3')
  assert.equal(g.players[1].hand.length,1)
  assert.ok(g.players[3].hand.includes(a))
  conserved(g)
})

test('身份#583 刚烈 · 记录多名伤害者，复仇两人，本局不能再次选中',()=>{
  const g=arena(583)
  run(g,{k:'damage',from:1,to:0,n:1,name:'杀'},{k:'damage',from:2,to:0,n:1,name:'火攻'},{k:'playPhase',seat:0})
  choose(g,'skill:刚烈','target:1','target:2')
  assert.deepEqual(g.players.slice(0,3).map(p=>p.hp),[2,2,2])
  pick(g,'end')
  run(g,{k:'playPhase',seat:0})
  assert.ok(!ids(g).includes('skill:刚烈'))
  conserved(g)
})
test('身份#583 清俭 · 正常使用后弃置不收，非使用弃牌按体力封顶，出牌结束分配',()=>{
  const g=arena(583)
  g.players[0].hp=2
  const used=give(g,0,'杀')
  play(g,used)
  pick(g,'seat:1')
  assert.ok(g.discard.includes(used))
  const a=give(g,2,'闪'),b=give(g,2,'桃')
  discard(g,a);discard(g,b)
  assert.deepEqual(pile(g,0,'清俭'),[a])
  assert.ok(g.discard.includes(b))
  run(g,{k:'play',seat:0})
  choose(g,'end','card:'+a,'target:3')
  assert.ok(g.players[3].hand.includes(a))
  conserved(g)
})

test('身份#583 清俭 · 良姻弃回原牌或其他牌都不补入本次分配，重连后继续原批次',()=>{
  const g=arena(583)
  g.turns=1
  assign(g,663,1)
  const a=give(g,2,'闪'),b=give(g,2,'桃'),c=give(g,2,'杀')
  discard(g,a);discard(g,b)
  run(g,{k:'play',seat:0})
  choose(g,'end','card:'+a,'target:3')
  assert.equal(g.decision?.seat,1)
  assert.match(g.decision!.prompt,/良姻/)
  const resumed:Game=JSON.parse(JSON.stringify(g))
  choose(resumed,'target:3','card:'+a,'target:2')
  assert.deepEqual(pile(resumed,0,'清俭'),[b,a])
  assert.deepEqual(ids(resumed),['card:'+b])
  choose(resumed,'card:'+b,'target:3','target:2','card:'+c,'target:1')
  assert.deepEqual(pile(resumed,0,'清俭'),[a,c])
  assert.deepEqual(ids(resumed),[])
  assert.ok(resumed.players[3].hand.includes(b))
  run(resumed,{k:'play',seat:0})
  pick(resumed,'end')
  assert.deepEqual(ids(resumed),['card:'+a,'card:'+c])
  choose(resumed,'card:'+c,'target:4','pass','card:'+a,'target:3','pass')
  assert.deepEqual(pile(resumed,0,'清俭'),[])
  assert.ok(resumed.players[4].hand.includes(c)&&resumed.players[3].hand.includes(a))
  conserved(resumed)
})

test('身份#589 弓骑 · 扩展射程，弃黑牌后远处目标无法用红色实体闪',()=>{
  const g=arena(589,8)
  assert.equal(attackRange(g,0),5)
  const cost=give(g,0,'杀','hand','黑桃'),a=give(g,0,'杀'),b=give(g,4,'闪')
  run(g,{k:'playPhase',seat:0})
  choose(g,'card:'+cost,'card:'+a,'seat:4')
  assert.equal(g.players[4].hp,3)
  assert.ok(g.players[4].hand.includes(b))
  conserved(g)
})
test('身份#589 解烦 · 背水让范围内角色弃牌并摸足数，击杀恢复',()=>{
  const g=arena(589)
  give(g,1,'闪')
  run(g,{k:'play',seat:0})
  choose(g,'skill:解烦','target:2','both')
  assert.equal(g.players[1].hand.length,0)
  assert.equal(g.players[2].hand.length,3)
  pick(g,'end')
  run(g,{k:'playPhase',seat:0})
  assert.ok(!ids(g).includes('skill:解烦'))
  pick(g,'end')
  g.players[3].hp=1
  run(g,{k:'damage',from:0,to:3,n:1,name:'杀'},{k:'playPhase',seat:0})
  while(ids(g).includes('pass')&&g.decision?.seat!==0)pick(g,'pass')
  if(g.decision?.skillContext?.skill==='弓骑')pick(g,'pass')
  assert.equal(g.players[3].alive,false)
  assert.ok(ids(g).includes('skill:解烦'))
  conserved(g)
})

test('身份#607 精策 · 三张牌分别置于三六九位，预测命中依次摸一二三张，重连保留暗选',()=>{
  const g=arena(607)
  const top=g.pile.slice(-3).reverse()
  run(g,{k:'turnPreparation',seat:0})
  assert.deepEqual(pile(g,0,'精策'),top)
  pick(g,'end')
  for(const id of top){
    assert.equal(g.decision?.privateToActor,true)
    choose(g,'card:'+id,'target:2')
  }
  // The next character has already drawn two cards.
  assert.deepEqual([g.pile.at(-1),g.pile.at(-4),g.pile.at(-7)],top)
  pick(g,'end')
  assert.equal(g.players[0].hand.length,3)
  pick(g,'end')
  assert.equal(g.players[0].hand.length,3)
  conserved(g)
})

test('身份#646 定镇/攸业 · 被限制者本轮不能以锦囊指定来源，未造成伤害的回合结束存蓄，伤害后分出',()=>{
  const g=arena(646)
  g.active=1
  run(g,{k:'turnPreparation',seat:1})
  choose(g,'target:1','done','limit')
  const trick=give(g,1,'决斗')
  assert.ok(!targets(g,1,'决斗',[trick]).includes(0))
  pick(g,'end')
  const saved=pile(g,0,'蓄')[0]
  assert.ok(saved!=null)
  const h=structuredClone(g)
  h.stack=[];h.decision=null
  run(h,{k:'damage',from:0,to:1,n:1,name:'杀'})
  choose(h,'card:'+saved,'target:3')
  assert.ok(h.players[3].hand.includes(saved))
  h.round++
  assert.ok(targets(h,1,'决斗',[trick]).includes(0))
  conserved(h)
})

test('身份#665 伺锋 · 本人也看不到扣置牌，异色用牌后弃手牌，回合末收取剩余两张',()=>{
  const g=arena(665)
  const a=give(g,1,'杀','hand','黑桃'),b=give(g,1,'闪')
  const redCard=g.pile.find(id=>red(g,id))!
  remove(g,redCard);g.pile.push(redCard)
  const cards=g.pile.slice(-3).reverse()
  run(g,{k:'endPhase',seat:0})
  pick(g,'invoke')
  for(const id of cards)choose(g,'card:'+id,'target:1')
  const detail=view(g,1).players[1].statuses?.find(s=>s.label==='伺锋')?.detail
  assert.ok(detail&&!detail.includes(g.cards[redCard].name))
  g.active=1;g.phase='出牌阶段'
  play(g,a,1)
  pick(g,'seat:2')
  assert.ok(g.discard.includes(b))
  assert.ok(g.discard.includes(redCard))
  run(g,{k:'nextTurn',seat:1})
  pick(g,'take')
  assert.ok(cards.slice(1).every(id=>g.players[0].hand.includes(id)))
  conserved(g)
})

test('身份#671 奇制/进趋 · 蓄力消耗后每用牌私看并弃一张，两次用牌可充能，结束按曾有最高点摸牌',()=>{
  const g=arena(671)
  const a=give(g,0,'酒'),b=give(g,0,'杀')
  run(g,{k:'play',seat:0})
  choose(g,'skill:奇制','target:1')
  assert.equal(g.players[0].flags.shiCharge,0)
  assert.equal(g.players[1].hand.length,2)
  pick(g,'card:'+a)
  assert.equal(g.decision?.privateToActor,true)
  pick(g,'card:'+g.players[1].hand[0])
  choose(g,'card:'+b,'seat:1','card:'+g.players[1].hand[0],'target:0')
  assert.equal(g.players[0].flags.shiCharge,1)
  assert.equal(g.players[1].hand.length,0)
  pick(g,'skill:奇制')
  assert.ok(!ids(g).includes('target:1'))
  choose(g,'target:2','end')
  run(g,{k:'endPhase',seat:0})
  assert.equal(g.players[0].hand.length,1)
  conserved(g)
})
test('身份#673 法恩/定品 · 上张由自己使用，可先摸；下位用牌须弃，最多失牌者获得两张',()=>{
  const g=arena(673)
  const a=give(g,0,'酒'),b=give(g,0,'杀'),d=give(g,1,'闪'),cost=give(g,1,'杀')
  play(g,a)
  play(g,b)
  choose(g,'seat:1','draw')
  assert.equal(g.players[0].hand.length,1)
  pick(g,'card:'+d)
  assert.ok(g.discard.includes(cost))
  if(ids(g).includes('pass'))pick(g,'pass')
  run(g,{k:'nextTurn',seat:0})
  assert.ok(!ids(g).includes('target:2'))
  pick(g,'target:0')
  assert.equal(g.players[0].hand.length,3)
  conserved(g)
})
test('身份#675 秉德 · 每个花色单独计数，一致可连用但不得重复花色',()=>{
  const g=arena(675)
  const played=give(g,0,'杀','hand','黑桃'),a=give(g,0,'杀','hand','黑桃'),b=give(g,0,'闪')
  run(g,{k:'play',seat:0})
  choose(g,'card:'+played,'seat:1','skill:秉德','card:'+a,'suit:黑桃')
  assert.equal(g.players[0].hand.length,2)
  choose(g,'skill:秉德','card:'+b)
  assert.ok(!ids(g).includes('suit:黑桃'))
  pick(g,'suit:梅花')
  assert.ok(!ids(g).includes('skill:秉德'))
  conserved(g)
})
test('身份#675 清滔 · 跳过摸牌阶段或拒绝时结束阶段可重铸，酒与普通杀给牌数不同',()=>{
  for(const name of ['酒','杀']){
    const g=arena(675)
    const a=give(g,0,name)
    g.turn.skipDraw=name==='酒'
    run(g,{k:'drawPhase',seat:0},{k:'endPhase',seat:0})
    if(!g.turn.skipDraw)pick(g,'pass')
    const before=g.players[0].hand.length
    pick(g,'card:'+a)
    assert.equal(g.players[0].hand.length,before+Number(name==='酒'))
    assert.ok(g.discard.includes(a))
    conserved(g)
  }
})
