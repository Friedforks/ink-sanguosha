import test from 'node:test'
import assert from 'node:assert/strict'
import { arena,choose,ids,assign } from './frontier-north-fixture'
import { give,pick,play,run } from '../game/card-test-support'
import { attackRange,cardOptions } from '../game/cards'
import { addToEquip,canSwapEquipment,discard,moveToHand,remove } from '../game/shared'
import { closeSlot } from '../game/expansions/thunder'
import { view } from '../game/engine'
import { cartAt } from '../game/expansions/frontier/north/siege'
import { checkCardOwnership } from '../scripts/simulate-mobile'
import type { Game } from '../game/types'

function forge(g:Game,mode:string,to=1){
  run(g,{k:'playPhase',seat:0})
  choose(g,mode,'target:'+to)
  g.stack=[];g.decision=null
  assert.equal(attackRange(g,to),9)
  const c=cartAt(g,to)!
  assert.deepEqual(g.players[to].equip,[c.id])
  assert.equal(g.cards[c.id].suit,'无花色')
  assert.equal(g.cards[c.id].rank,0)
  checkCardOwnership(g)
  return c.id
}

test('身份#593 渠冲/大攻车·进击 · 取消不付费，持有者独占装备区，轮数加伤上限三，耐久耗尽即移出游戏',()=>{
  const g=arena(593)
  g.round=6
  const horse=give(g,1,'赤兔','equip')
  run(g,{k:'playPhase',seat:0})
  choose(g,'attack','pass')
  assert.equal(g.players[0].flags.northCrafts,undefined)
  g.decision=null;g.stack=[]
  const id=forge(g,'attack')
  assert.ok(g.discard.includes(horse))
  const armor=give(g,1,'八卦阵')
  g.active=1
  play(g,armor,1)
  assert.deepEqual(g.players[1].equip,[id])
  assert.ok(g.discard.includes(armor))
  assert.equal(cartAt(g,1)!.hp,2)
  g.players[2].hp=g.players[2].maxHp=6
  run(g,{k:'damage',from:1,to:2,n:1,name:'杀'})
  pick(g,'invoke')
  assert.equal(g.players[2].hp,2)
  assert.equal(cartAt(g,1)!.hp,1)
  assert.equal(view(g,3).players[1].statuses?.find(s=>s.id==='north-cart')?.value,1)
  moveToHand(g,4,id)
  assert.equal(cartAt(g,1),undefined)
  assert.ok(!g.players[4].hand.includes(id)&&!g.discard.includes(id))
  assert.deepEqual(g.players[0].flags.northRemoved,[id])
  checkCardOwnership(g)
})

test('身份#593 渠冲/大攻车·守御 · 由渠冲转交不掉耐久，先抵消伤害，超额部分正常扣血',()=>{
  const g=arena(593)
  const id=forge(g,'defense')
  run(g,{k:'playPhase',seat:0})
  assert.ok(!ids(g).includes('target:1'))
  pick(g,'target:2')
  assert.equal(cartAt(g,2)!.id,id)
  assert.equal(cartAt(g,2)!.hp,3)
  assert.equal(g.players[1].equip.length,0)
  g.stack=[];g.decision=null
  run(g,{k:'damage',from:1,to:2,n:2,name:'杀'})
  assert.equal(g.players[2].hp,4)
  assert.equal(cartAt(g,2)!.hp,1)
  run(g,{k:'damage',from:1,to:2,n:2,name:'杀'})
  assert.equal(g.players[2].hp,3)
  assert.equal(g.players[2].equip.length,0)
  assert.ok(g.players[0].flags.northRemoved.includes(id))
  checkCardOwnership(g)
})
test('身份#593 渠冲 · 重铸后每个回合移出弃牌堆装备，攒够费用后才能再造',()=>{
  const g=arena(593)
  const weapon=give(g,0,'青釭剑')
  run(g,{k:'playPhase',seat:0})
  choose(g,'pass','skill:渠冲','card:'+weapon)
  assert.equal(g.players[0].hand.length,1)
  assert.ok(g.discard.includes(weapon))
  const extra=give(g,2,'闪')
  discard(g,extra)
  g.decision=null;g.stack=[]
  run(g,{k:'nextTurn',seat:2})
  assert.equal(g.players[0].flags.northMetal,1)
  assert.deepEqual(g.players[0].flags.northRemoved,[weapon])
  assert.ok(g.discard.includes(extra))
  g.decision=null;g.stack=[];g.active=0;g.turn={slashes:0}
  g.players[0].flags.northCrafts=1
  run(g,{k:'playPhase',seat:0})
  assert.ok(!ids(g).includes('attack'))
  g.decision=null;g.stack=[]
  g.players[0].flags.northMetal=5
  forge(g,'defense')
  assert.equal(g.players[0].flags.northMetal,0)
  assert.equal(g.players[0].flags.northCrafts,2)
  checkCardOwnership(g)
})
test('身份#593 逊节 · 没有自己的车且来源体力更高才判定，红色减一点，黑色或已有车均不减',()=>{
  for(const suit of ['梅花','红桃']){
    const g=arena(593)
    const top=g.pile.find(i=>g.cards[i].suit===suit)!
    remove(g,top);g.pile.push(top)
    run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
    assert.equal(g.pile.at(-1),top)
    g.players[0].hp=3
    run(g,{k:'damage',from:1,to:0,n:1,name:'杀'})
    assert.ok(g.discard.includes(top))
    assert.equal(g.players[0].hp,suit==='红桃'?3:2)
    checkCardOwnership(g)
  }
  const g=arena(593)
  forge(g,'defense')
  g.players[0].hp=3
  const n=g.pile.length
  run(g,{k:'damage',from:2,to:0,n:1,name:'杀'})
  assert.equal(g.pile.length,n)
  assert.equal(g.players[0].hp,2)
  checkCardOwnership(g)
})
test('身份#593 大攻车·进击 · 不能当作黑色装备转换，顺手和拆牌只扣耐久，不能复制到其他牌区',()=>{
  const g=arena(593)
  assign(g,9,1)
  const id=forge(g,'attack')
  assert.ok(!cardOptions(g,1).some(o=>o.next.some(t=>t.costs?.includes(id))))
  play(g,give(g,0,'顺手牵羊'))
  pick(g,'seat:1')
  pick(g,ids(g).find(o=>o.endsWith(':'+id))!)
  assert.deepEqual(g.players[1].equip,[id])
  assert.ok(!g.players[0].hand.includes(id))
  assert.equal(cartAt(g,1)!.hp,1)
  discard(g,id)
  assert.equal(g.players[1].equip.length,0)
  assert.ok(!g.discard.includes(id))
  checkCardOwnership(g)
})

test('身份#593 大攻车·守御 · 鬼道、鬼才、缓释只列合法替换牌，替换判定不损耗车',()=>{
  for(const hero of [32,165,84]){
    const g=arena(593)
    assign(g,hero,1)
    const id=forge(g,'defense')
    const judgment={k:'judge',seat:2,then:{k:'draw',seat:4,n:1}}
    run(g,judgment)
    assert.equal(g.decision,null)
    const black=give(g,1,'杀','hand','黑桃')
    const prev=g.pile.at(-1)!
    run(g,judgment)
    if(hero===84)pick(g,'invoke')
    assert.ok(!ids(g).includes('card:'+id))
    pick(g,'card:'+black)
    assert.ok(g.discard.includes(black))
    assert.ok(hero===32?g.players[1].hand.includes(prev):g.discard.includes(prev))
    assert.equal(cartAt(g,1)!.hp,3)
    assert.deepEqual(g.players[1].equip,[id])
    checkCardOwnership(g)
  }
})

test('身份#593 大攻车·进击 · 旧存档滞留的无效改判使用原判定牌且只结算一次',()=>{
  for(const k of ['replaceJudge','windReplaceJudge']){
    const g=arena(593)
    const card=forge(g,'attack')
    const prev=g.pile.pop()!;g.table.push(prev)
    run(g,{k,seat:1,card,prev,next:{k:'rejudge',judges:[],seat:2,card,then:{k:'draw',seat:4,n:1}}})
    assert.deepEqual(g.players[1].equip,[card])
    assert.ok(g.discard.includes(prev))
    assert.equal(g.players[4].hand.length,1)
    assert.equal(cartAt(g,1)!.hp,2)
    checkCardOwnership(g)
  }
})

test('身份#593 大攻车·进击 · 破军和征荣可指定车，只扣耐久，混合扣置仅保存真实移出的手牌',()=>{
  for(const hero of [356,108,339]){
    const g=arena(593)
    assign(g,hero,2)
    const card=forge(g,'attack')
    const other=hero===356?give(g,1,'闪'):undefined
    run(g,{k:hero===339?'tRong':'fameRaid',seat:2,to:1,remaining:2})
    const slot=ids(g).find(id=>id.endsWith(':'+card))
    assert.ok(slot,hero+' 应能指定大攻车')
    pick(g,slot)
    if(other!=null)pick(g,'hand')
    assert.deepEqual(g.players[1].flags.mobileArmy??[],other==null?[]:[other])
    assert.deepEqual(g.players[2].flags.rong??[],[])
    assert.deepEqual(g.players[1].equip,[card])
    assert.equal(cartAt(g,1)!.hp,1)
    checkCardOwnership(g)
  }
})

test('身份#593 大攻车·守御 · 活墨不能以车响应，来牌拆除仍可点选车',()=>{
  const g=arena(593)
  assign(g,187,1)
  const id=forge(g,'defense')
  run(g,{k:'response',seat:1,name:'闪',success:[],failure:[],prompt:'响应'})
  assert.ok(!ids(g).includes('skill:活墨'))
  if(g.decision)pick(g,'pass')
  play(g,give(g,0,'过河拆桥','hand','红桃'))
  pick(g,'seat:1')
  pick(g,ids(g).find(o=>o.endsWith(':'+id))!)
  assert.equal(cartAt(g,1)!.hp,2)
  assert.deepEqual(g.players[1].equip,[id])
  checkCardOwnership(g)
})

test('身份#593 大攻车·守御 · 推锋、表召、箜声、兴学、通博均仅提供可实际移出的牌',()=>{
  for(const [hero,k] of [[206,'mobileTuifeng'],[350,'eastMemorial'],[342,'tStore'],[191,'fameXingxueChoose'],[445,'eastStudyPlace'],[232,'mobileTongbo']] as const){
    const g=arena(593)
    assign(g,hero,1)
    const id=forge(g,'defense')
    const other=give(g,1,'闪')
    const book=g.pile.pop()!;g.players[1].flags.mobileBooks=[book]
    run(g,{k,seat:1,seats:[1]})
    if(hero===232)pick(g,'yes')
    assert.ok(!ids(g).includes('card:'+id),k)
    pick(g,'card:'+other)
    if(hero===232)pick(g,'card:'+book)
    assert.equal(cartAt(g,1)!.hp,3)
    assert.deepEqual(g.players[1].equip,[id])
    checkCardOwnership(g)
  }
})

test('身份#593 大攻车·守御 · 摧阵废栏与减伤各耗一次耐久，旧车留场，转出后拒绝重新置入',()=>{
  const g=arena(593)
  assign(g,636,1)
  const id=forge(g,'defense',2)
  g.active=1;g.turn={slashes:0}
  for(let i=0;i<4;i++)give(g,2,'杀')
  play(g,give(g,1,'杀'),1)
  choose(g,'seat:2','invoke')
  assert.ok(g.players[2].flags.closedSlots.includes('武器'))
  assert.deepEqual(g.players[2].equip,[id])
  assert.equal(cartAt(g,2)?.hp,1)
  assert.equal(g.players[2].hp,4)
  g.active=0;g.turn={slashes:0};g.decision=null;g.stack=[]
  run(g,{k:'playPhase',seat:0})
  pick(g,'target:3')
  assert.deepEqual(g.players[2].equip,[])
  assert.equal(cartAt(g,3)?.hp,1)
  g.decision=null;g.stack=[]
  run(g,{k:'playPhase',seat:0})
  assert.ok(ids(g).includes('target:1'))
  assert.ok(!ids(g).includes('target:2'))
  checkCardOwnership(g)
})

test('身份#593 大攻车·进击 · 徐氏自己问卦也不能将车置底，正常牌仍可交换',()=>{
  const g=arena(593)
  assign(g,227,1)
  const id=forge(g,'attack')
  g.active=1;g.turn={slashes:0}
  run(g,{k:'westDivinePut',seat:1,to:1,card:id})
  assert.ok(!g.pile.includes(id))
  const other=give(g,1,'闪')
  run(g,{k:'play',seat:1})
  pick(g,'skill:问卦')
  assert.ok(!ids(g).includes('card:'+id))
  choose(g,'card:'+other,'bottom')
  assert.equal(g.pile[0],other)
  assert.equal(cartAt(g,1)?.hp,2)
  checkCardOwnership(g)
})

test('身份#649 陷坚 · 移动期间按安装时的槽位检查，目标栏位废除时还原实体杀并弃置',()=>{
  const g=arena(649)
  const slash=give(g,0,'杀')
  play(g,slash)
  choose(g,'seat:1','place','slot:防具')
  assert.equal(g.cards[slash].name,'陷坚·防具')
  closeSlot(g,2,'防具')
  assert.equal(canSwapEquipment(g,1,2),false)
  remove(g,slash)
  assert.equal(g.cards[slash].name,'杀')
  assert.deepEqual(addToEquip(g,2,slash),[])
  assert.deepEqual(g.players[2].equip,[])
  assert.ok(g.discard.includes(slash))
  assert.equal(g.turn.farTrapMoving?.[slash],undefined)
  assert.equal(g.players[1].flags.farTraps?.[slash],undefined)
  assert.equal(g.players[2].flags.farTraps?.[slash],undefined)
  run(g)
  checkCardOwnership(g)
})
