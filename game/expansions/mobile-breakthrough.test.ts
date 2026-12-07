import assert from 'node:assert/strict'
import {test} from 'node:test'
import {canSlash,cardOptions,distance} from '../cards'
import {find,give,pick,play,run,table} from '../card-test-support'
import {getDecision,view} from '../engine'
import {fireHandLimit} from '../fire'
import {draw,remove,skill} from '../shared'
import type {Game} from '../types'
import {breakthroughOptions,handleBreakthrough} from './mobile-breakthrough'

function game(hero:string,seat=0,size=5){
  const g=table(size);g.ruleset='all';g.players[seat].hero=hero;return g
}
function ability(g:Game,name:string,seat=0){
  const o=breakthroughOptions(g,seat).find(o=>o.id==='skill:'+name)
  assert.ok(o,name);run(g,...o.next)
}
function top(g:Game,...names:string[]){
  const ids=names.map(n=>{const id=find(g,n);remove(g,id);return id})
  g.pile.push(...ids.toReversed());return ids
}
function card(g:Game,id:number){pick(g,'card:'+id)}
function useOn(g:Game,id:number,to:number,from=0){play(g,id,from);pick(g,'seat:'+to)}

test('153 界关羽 · 方块杀忽略距离，黑牌义绝封手、保留锁定技并增加红桃杀伤害',()=>{
  const g=game('界关羽');g.players[1].hero='界吕布'
  const diamond=give(g,0,'杀','hand','方块'), heart=give(g,0,'杀','hand','红桃'), black=give(g,1,'杀','hand','梅花')
  assert.ok(canSlash(g,0,2,[diamond]));ability(g,'义绝');card(g,diamond);pick(g,'target:1');card(g,black)
  assert.ok(skill(g,1,'无双'));assert.ok(!skill(g,1,'利驭'))
  assert.ok(!cardOptions(g,1).some(o=>o.id==='card:'+black));useOn(g,heart,1)
  assert.equal(g.players[1].hp,2)
})

test('154 界张飞 · 第二杀无距离；替身弃锦囊和马、得到被闪避的实体杀',()=>{
  const g=game('界张飞'), a=give(g,0,'杀'),b=give(g,0,'杀')
  assert.equal(canSlash(g,0,2,[a]),false);useOn(g,a,1);assert.ok(canSlash(g,0,2,[b]))
  const trick=give(g,0,'过河拆桥'), horse=give(g,0,'赤兔','equip'), dodge=give(g,0,'闪')
  run(g,{k:'btEndPlay',seat:0});pick(g,'invoke')
  assert.ok(g.discard.includes(trick)&&g.discard.includes(horse))
  g.active=1;g.turn={slashes:0};const enemy=give(g,1,'杀');useOn(g,enemy,0,1);card(g,dodge)
  assert.ok(g.players[0].hand.includes(enemy));assert.equal(g.players[0].hp,4)
})

test('155 界赵云 · 回合外用龙胆闪避，涯角把同类堆顶牌交给第三人',()=>{
  const g=game('界赵云',1),converted=give(g,1,'杀'),[reward]=top(g,'桃')
  useOn(g,give(g,0,'杀'),1);card(g,converted);pick(g,'invoke');pick(g,'target:2')
  assert.ok(g.players[2].hand.includes(reward));assert.equal(g.players[1].hp,4)
})

test('156 界马超 · 铁骑弃同花色后仍可出闪，非锁定技失效到本回合结束',()=>{
  const g=game('界马超');g.players[1].hero='界赵云'
  const cost=give(g,1,'桃','hand','红桃'), dodge=give(g,1,'闪');top(g,'桃')
  useOn(g,give(g,0,'杀'),1);pick(g,'invoke');card(g,cost);card(g,dodge)
  assert.equal(g.players[1].hp,4);assert.ok(!skill(g,1,'龙胆'));assert.ok(g.discard.includes(cost))
})

test('157 SP徐庶 · 受伤后造成伤害觉醒，荐言按类别取牌并限男性',()=>{
  const g=game('SP徐庶');g.players[0].hp=3;g.players[2].gender='女'
  run(g,{k:'damage',from:0,to:1,n:1,name:'测试'})
  assert.equal(g.players[0].maxHp,3);assert.ok(skill(g,0,'荐言'))
  const [skip,weapon]=top(g,'闪','青釭剑');ability(g,'荐言');pick(g,'choose:装备')
  assert.ok(!getDecision(g)?.options.some(o=>o.id==='target:2'));pick(g,'target:3')
  assert.ok(g.players[3].hand.includes(weapon));assert.ok(g.discard.includes(skip))
  assert.ok(!breakthroughOptions(g,0).some(o=>o.id==='skill:荐言'))
})

test('158 界甘宁 · 奋威保护多目标锦囊中的部分目标并消耗限定技能',()=>{
  const g=game('界甘宁',2);play(g,give(g,0,'南蛮入侵'));pick(g,'target:1');pick(g,'target:3');pick(g,'done')
  assert.deepEqual(g.players.map(p=>p.hp),[4,4,3,4,3]);assert.ok(g.players[2].flags.btFenwei)
  play(g,give(g,0,'南蛮入侵'));assert.equal(g.players[1].hp,3)
})

test('159 界吕蒙 · 勤学按游戏初始人数判断门槛且只觉醒一次',()=>{
  for(const [size,awakens] of [[5,false],[8,true]] as const){
    const g=game('界吕蒙',0,size);g.players[0].hp=1;for(let i=0;i<3;i++)give(g,0,'杀')
    handleBreakthrough(g,{k:'turnPreparation',seat:0});handleBreakthrough(g,{k:'turnPreparation',seat:0})
    assert.equal(skill(g,0,'攻心'),awakens);assert.equal(g.players[0].maxHp,awakens?3:4)
  }
})

test('160 界黄盖 · 苦肉须弃牌，诈降摸三、增加杀次数、远程红杀无法闪避',()=>{
  const g=game('界黄盖'),cost=give(g,0,'闪'),slash=give(g,0,'杀','hand','红桃'), dodge=give(g,2,'闪')
  ability(g,'苦肉');card(g,cost);assert.equal(g.players[0].hp,3);assert.equal(g.players[0].hand.length,4)
  assert.equal(g.turn.moreSlashes,1);assert.ok(!breakthroughOptions(g,0).some(o=>o.id==='skill:苦肉'))
  useOn(g,slash,2);assert.equal(g.players[2].hp,3);assert.ok(g.players[2].hand.includes(dodge))
})

test('161 界周瑜 · 英姿锁定与体力上限手牌限额；反间同时弃去同花色装备和手牌',()=>{
  const g=game('界周瑜');g.players[0].hp=1;run(g,{k:'drawPhase',seat:0})
  assert.equal(g.players[0].hand.length,3);assert.equal(fireHandLimit(g,0),4)
  const shown=give(g,0,'杀','hand','黑桃'),armor=give(g,1,'八卦阵','equip','黑桃'),keep=give(g,1,'桃')
  ability(g,'反间');card(g,shown);pick(g,'target:1');pick(g,'show')
  assert.ok(g.discard.includes(shown)&&g.discard.includes(armor));assert.deepEqual(g.players[1].hand,[keep])
})

test('162 界大乔 · 国色放置和移除乐不思蜀共享次数，各摸一张',()=>{
  for(const mode of ['place','remove']){
    const g=game('界大乔'),cost=give(g,0,'闪','hand','方块')
    if(mode==='place'){
      const o=cardOptions(g,0).find(o=>o.id==='guose:'+cost);assert.ok(o);run(g,...o.next);pick(g,'seat:1')
      assert.ok(g.players[1].judge.includes(cost))
    }else{
      const old=give(g,1,'乐不思蜀','judge');ability(g,'国色');card(g,cost);pick(g,'target:1')
      assert.ok(g.discard.includes(old)&&g.discard.includes(cost))
    }
    assert.equal(g.players[0].hand.length,1);give(g,0,'闪','hand','方块')
    assert.ok(!cardOptions(g,0).some(o=>o.id.startsWith('guose:')))
  }
})

test('163 界陆逊 · 谦逊扣置两张后连营可选两人；回合结束归还',()=>{
  const g=game('界陆逊',1),one=give(g,1,'桃'),two=give(g,1,'闪')
  useOn(g,give(g,0,'顺手牵羊'),1);pick(g,'invoke');pick(g,'target:2');pick(g,'target:3')
  assert.deepEqual(g.players[1].hand,[]);assert.deepEqual(g.players[1].flags.btHidden,[one,two])
  assert.equal(g.players[2].hand.length,1);assert.equal(g.players[3].hand.length,1)
  handleBreakthrough(g,{k:'nextTurn',seat:0});assert.deepEqual(g.players[1].hand,[one,two])
})

test('164 界曹操 · 无实体伤害奸雄仍能摸一，杀伤害可同时获得杀并摸一',()=>{
  const g=game('界曹操',1);run(g,{k:'damage',to:1,n:1,name:'天灾'});pick(g,'invoke')
  assert.equal(g.players[1].hand.length,1);const sha=give(g,0,'杀');useOn(g,sha,1)
  if(getDecision(g)?.options.some(o=>o.id==='pass')&&!getDecision(g)?.prompt.includes('奸雄'))pick(g,'pass')
  pick(g,'invoke');assert.ok(g.players[1].hand.includes(sha));assert.equal(g.players[1].hand.length,3)
})

test('165 界司马懿 · 两点伤害反馈两次；鬼才可用装备替换判定牌',()=>{
  const g=game('界司马懿',1),a=give(g,0,'杀'),b=give(g,0,'桃');run(g,{k:'damage',from:0,to:1,n:2,name:'测试'})
  pick(g,'hand');pick(g,'hand');assert.deepEqual(new Set(g.players[1].hand),new Set([a,b]))
  const equip=give(g,1,'八卦阵','equip');run(g,{k:'judge',seat:0,then:{k:'draw',seat:0,n:0}});card(g,equip)
  assert.ok(g.discard.includes(equip));assert.ok(!g.players[1].equip.length)
})

test('166 界夏侯惇 · 红色刚烈回击；清俭将本次所得私存并交给他人',()=>{
  const g=game('界夏侯惇',1);top(g,'桃');run(g,{k:'damage',from:0,to:1,n:1,name:'测试'});pick(g,'invoke')
  assert.equal(g.players[0].hp,3);const [id]=top(g,'桃');draw(g,1,1);run(g)
  card(g,id);assert.deepEqual(g.players[1].flags.btReserve,[id]);assert.deepEqual(g.players[1].hand,[])
  run(g,{k:'btDistribute',seat:1});card(g,id);pick(g,'target:3');assert.ok(g.players[3].hand.includes(id))
})

test('167 界张辽 · 选一人突袭保留一次正常摸牌；可以完全放弃',()=>{
  for(const take of [true,false]){
    const g=game('界张辽'),victim=give(g,1,'杀');run(g,{k:'drawPhase',seat:0})
    if(take)pick(g,'target:1');else pick(g,'done')
    assert.equal(g.players[0].hand.length,2);assert.equal(g.players[0].hand.includes(victim),take)
  }
})

test('168 界许褚 · 裸衣仅取得基本、武器和决斗；伤害加成在下回合开始前有效',()=>{
  const g=game('界许褚'),[basic,trick,weapon]=top(g,'杀','过河拆桥','青釭剑')
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke');assert.deepEqual(g.players[0].hand,[basic,weapon]);assert.ok(g.discard.includes(trick))
  run(g,{k:'damage',from:0,to:1,n:1,name:'决斗'});assert.equal(g.players[1].hp,2)
  handleBreakthrough(g,{k:'startTurn',seat:0});run(g,{k:'damage',from:0,to:1,n:1,name:'杀'})
  assert.equal(g.players[1].hp,1)
})

test('169 界郭嘉 · 遗计可交出原本的手牌且可只给一张',()=>{
  const g=game('界郭嘉',1),old=give(g,1,'闪');run(g,{k:'damage',from:0,to:1,n:1,name:'测试'});pick(g,'invoke')
  card(g,old);pick(g,'target:2');pick(g,'pass');assert.ok(g.players[2].hand.includes(old));assert.equal(g.players[1].hand.length,2)
})

test('170 李典 · 恂恂私看四张、指定顶底顺序；忘隙双方各摸一',()=>{
  const g=game('李典'),[a,b,c,d]=top(g,'杀','闪','桃','八卦阵')
  run(g,{k:'drawPhase',seat:0});pick(g,'invoke')
  assert.ok(!JSON.stringify(view(g,1)).includes('恂恂 · 选择'))
  card(g,c);card(g,a);card(g,d);card(g,b)
  assert.deepEqual(g.players[0].hand,[c,a]);assert.deepEqual(g.pile.slice(0,2),[b,d])
  run(g,{k:'damage',from:1,to:0,n:1,name:'测试'});pick(g,'invoke')
  assert.equal(g.players[0].hand.length,3);assert.equal(g.players[1].hand.length,1)
})

test('171 界华佗 · 红牌可续青囊，同一角色不得重复，黑牌结束本轮发动',()=>{
  const g=game('界华佗'),red=give(g,0,'桃'),black=give(g,0,'杀','hand','黑桃');g.players[1].hp=g.players[2].hp=2
  ability(g,'青囊');card(g,red);pick(g,'target:1');ability(g,'青囊');card(g,black)
  assert.ok(!getDecision(g)?.options.some(o=>o.id==='target:1'));pick(g,'target:2')
  assert.equal(g.players[1].hp,3);assert.equal(g.players[2].hp,3);give(g,0,'桃');assert.ok(!breakthroughOptions(g,0).some(o=>o.id==='skill:青囊'))
})

test('172 界吕布 · 利驭取得装备后由受害者指定第三人进行决斗',()=>{
  const g=game('界吕布'),blade=give(g,1,'青釭剑','equip')
  useOn(g,give(g,0,'杀'),1);card(g,blade);assert.equal(getDecision(g)?.seat,1)
  pick(g,'target:2');assert.ok(g.players[0].hand.includes(blade));assert.equal(g.players[2].hp,3)
})

test('173 公孙瓒 · 义从双向距离按体力切换；趫猛收取被黑杀者的坐骑',()=>{
  const g=game('公孙瓒');assert.equal(distance(g,0,2),1);g.players[0].hp=2;assert.equal(distance(g,2,0),3)
  const mount=give(g,1,'赤兔','equip');useOn(g,give(g,0,'杀','hand','黑桃'),1);card(g,mount)
  assert.ok(g.players[0].hand.includes(mount));assert.ok(!g.players[1].equip.length)
})

test('义绝红牌分支可选择回复，铁骑保留红颜、狂骨并封住武圣',()=>{
  const g=game('界关羽'),cost=give(g,0,'杀'),red=give(g,1,'桃');g.players[1].hp=2
  ability(g,'义绝');card(g,cost);pick(g,'target:1');card(g,red);pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(red));assert.equal(g.players[1].hp,3)
  const h=game('界马超');h.players[1].hero='小乔';h.players[2].hero='魏延';h.players[3].hero='界关羽';h.turn.btSilenced={1:true,2:true,3:true}
  assert.ok(skill(h,1,'红颜'));assert.ok(skill(h,2,'狂骨'));assert.equal(skill(h,1,'天香'),false);assert.equal(skill(h,3,'武圣'),false)
})

test('SP徐庶诛害只对本回合曾造成伤害者开放，使用自己的实体杀并可被闪避',()=>{
  const g=game('SP徐庶',1),sha=give(g,1,'杀'),dodge=give(g,0,'闪')
  run(g,{k:'endPhase',seat:0});assert.equal(getDecision(g),null)
  run(g,{k:'damage',from:0,to:3,n:1,name:'测试'},{k:'endPhase',seat:0})
  assert.match(getDecision(g)!.prompt,/诛害/);card(g,sha);card(g,dodge)
  assert.equal(g.players[0].hp,4);assert.ok(g.discard.includes(sha))
})

test('界甘宁在五谷亮牌前选保护对象；借刀第二次选人不会触发奋威',()=>{
  const g=game('界甘宁',1);play(g,give(g,0,'五谷丰登'))
  assert.match(getDecision(g)!.prompt,/奋威/);assert.ok(!g.reveals?.some(r=>r.title==='五谷丰登'&&r.cards.length===5))
  const h=game('界甘宁',3),weapon=give(h,1,'青釭剑','equip');play(h,give(h,0,'借刀杀人'));pick(h,'seat:1');pick(h,'seat:2')
  assert.equal(getDecision(h),null);assert.ok(h.players[0].hand.includes(weapon));assert.ok(!h.players[3].flags.btFenwei)
})

test('界黄盖出牌阶段外失体力仅摸三；丈八用黑红混合的杀可以被闪',()=>{
  const g=game('界黄盖',1);run(g,{k:'loseHp',to:1,n:1});assert.equal(g.players[1].hand.length,3);assert.equal(g.turn.moreSlashes,undefined)
  const h=game('界黄盖'), red=give(h,0,'桃'),black=give(h,0,'杀','hand','黑桃'),dodge=give(h,1,'闪')
  h.turn.btSurrender=true;run(h,{k:'slash',from:0,to:1,name:'杀',physicals:[red,black],black:false})
  card(h,dodge);assert.equal(h.players[1].hp,4)
})

test('界郭嘉天妒可获得最终判定牌；界夏侯惇黑色刚烈可弃伤害来源的装备',()=>{
  const g=game('界郭嘉'),[result]=top(g,'闪');run(g,{k:'judge',seat:0,then:{k:'draw',seat:0,n:0}});pick(g,'invoke')
  assert.ok(g.players[0].hand.includes(result));assert.ok(!g.discard.includes(result))
  const h=game('界夏侯惇',1),target=give(h,0,'赤兔','equip');top(h,'南蛮入侵');run(h,{k:'damage',from:0,to:1,n:1,name:'测试'})
  pick(h,'invoke');card(h,target);assert.ok(h.discard.includes(target));assert.equal(h.players[0].hp,4)
})

test('界陆逊的扣牌只向旁观者公开数量，顺手生效前已经空手',()=>{
  const g=game('界陆逊',1),a=give(g,1,'闪'),b=give(g,1,'桃')
  useOn(g,give(g,0,'顺手牵羊'),1);pick(g,'invoke');pick(g,'pass')
  assert.deepEqual(g.players[0].hand,[]);assert.deepEqual(view(g,0).players[1].skillState,['谦逊 · 2 张'])
  assert.ok(view(g,1).players[1].skillState?.[0].includes(g.cards[a].name)&&view(g,1).players[1].skillState?.[0].includes(g.cards[b].name))
})

test('界张飞只有闪避的杀归替身，受伤的杀进入弃牌堆',()=>{
  const g=game('界张飞',1);g.players[1].flags.btSubstitute=true;const first=give(g,0,'杀');useOn(g,first,1)
  assert.ok(g.discard.includes(first));assert.ok(!g.players[1].hand.includes(first))
  handleBreakthrough(g,{k:'startTurn',seat:1});assert.ok(!g.players[1].flags.btSubstitute)
})

test('界许褚亮出的三张牌都无法获得时继续正常摸牌',()=>{
  const g=game('界许褚'),ids=top(g,'八卦阵','乐不思蜀','无中生有')
  run(g,{k:'drawPhase',seat:0})
  assert.equal(getDecision(g),null);assert.ok(ids.every(id=>g.discard.includes(id)))
  assert.equal(g.players[0].hand.length,2);assert.ok(!g.players[0].flags.btNaked)
})

test('界吕蒙只剩一点体力上限时仍按勤学觉醒，体力上限归零后阵亡',()=>{
  const g=game('界吕蒙',1);g.players[1].maxHp=g.players[1].hp=1
  for(let n=0;n<4;n++)give(g,1,'杀')
  run(g,{k:'turnPreparation',seat:1});assert.equal(g.players[1].maxHp,0);assert.equal(g.players[1].alive,false)
})
