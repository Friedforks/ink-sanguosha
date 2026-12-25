import assert from 'node:assert/strict'
import { test } from 'node:test'
import { table, run, give, pick, play } from './card-test-support'
import { getDecision, view } from './engine'
import { heroes, heroesForRuleset, identityHero } from './catalog'
import { fireHandLimit } from './fire'
import { cardOptions, canSlash } from './cards'
import { skill } from './shared'
import { toggleChain } from './military'
import { disabled } from './expansions/thunder'
import { collectCamp, recoverEquipment } from './expansions/thunder-gods'
function setup(name: string) {
  const g = table()
  g.ruleset = 'expansion'
  g.round = 1
  const h = heroes.find((h) => h.name === name)!
  Object.assign(g.players[0], {
    hero: name,
    hp: h.hp,
    maxHp: h.hp,
    faction: h.faction,
  })
  return g
}
const keys = (g: ReturnType<typeof setup>) =>
  getDecision(g)?.options.map((o) => o.id) ?? []
test('雷·郝昭，两次镇骨分别读取当前手牌，超量由目标自己选择弃牌', () => {
  const g = setup('郝昭')
  give(g, 0, '杀')
  run(g, { k: 'tZheng', seat: 0 })
  pick(g, 'target:1')
  run(g, { k: 'tBalancePending', seat: 0, turnSeat: 0 })
  assert.equal(g.players[1].hand.length, 1)
  give(g, 1, '闪')
  give(g, 1, '桃')
  run(g, { k: 'tBalancePending', seat: 0, turnSeat: 1 })
  assert.equal(g.decision?.seat, 1)
  pick(g, keys(g)[0])
  pick(g, keys(g)[0])
  assert.equal(g.players[1].hand.length, 1)
  assert.deepEqual(g.players[0].flags.zhengPending, [])
})
test('雷·毌丘俭，伤后征荣不公开暗牌；觉醒、荣牌交换和清侧', () => {
  const g = setup('毌丘俭'),
    p = g.players[0]
  give(g, 1, '杀')
  run(g, { k: 'damage', from: 0, to: 1, n: 1 })
  pick(g, 'hand')
  assert.equal(p.flags.rong.length, 1)
  assert.ok(!('rong' in view(g, null).players[0]))
  p.flags.rong.push(g.pile.pop()!, g.pile.pop()!)
  g.players[4].alive = false
  run(g, { k: 'tAwakenRong', seat: 0 })
  pick(g, 'pass')
  assert.equal(p.maxHp, 3)
  const id = give(g, 1, '青釭剑', 'equip')
  run(g, { k: 'tQing', seat: 0 })
  pick(g, 'card:' + p.flags.rong[0])
  pick(g, 'target:1')
  pick(g, 'card:' + id)
  assert.equal(p.flags.rong.length, 2)
  assert.ok(g.discard.includes(id))
})
test('雷·陈到首牌跨距离，往烈封闪及后续出牌，普通使用恢复常规距离', () => {
  const g = setup('陈到'),
    a = give(g, 0, '杀')
  give(g, 2, '闪')
  give(g, 0, '无中生有')
  assert.ok(canSlash(g, 0, 2, [a]))
  play(g, a)
  pick(g, 'seat:2')
  pick(g, 'invoke')
  assert.equal(g.players[2].hp, 3)
  assert.equal(cardOptions(g, 0).length, 0)
  const h = setup('陈到')
  const b = give(h, 0, '无中生有')
  play(h, b)
  pick(h, 'pass')
  assert.equal(canSlash(h, 0, 2), false)
})
test('雷·诸葛瞻，罪论每牌区限一次、父荫在无防具时禁止指定', () => {
  const g = setup('诸葛瞻')
  give(g, 1, '杀')
  give(g, 1, '青釭剑', 'equip')
  run(g, { k: 'tZonePick', seat: 0 })
  pick(g, 'target:1')
  pick(g, 'hand')
  assert.equal(g.turn.zuiHand, true)
  run(g, { k: 'tZonePick', seat: 0 })
  pick(g, 'target:1')
  assert.ok(!keys(g).includes('hand'))
  pick(g, keys(g)[0])
  give(g, 1, '杀')
  assert.equal(canSlash(g, 1, 0), false)
  give(g, 0, '八卦阵', 'equip')
  assert.equal(canSlash(g, 1, 0), true)
})
test('雷·周妃，箜声按区域取回手牌、安装装备；良姻仅在条件成立时出现', () => {
  const g = setup('周妃'),
    a = give(g, 0, '杀'),
    b = give(g, 0, '青釭剑')
  give(g, 1, '闪')
  run(g, { k: 'tStore', seat: 0 })
  pick(g, 'card:' + a)
  pick(g, 'card:' + b)
  pick(g, 'target:1')
  assert.equal(g.players[1].hand.length, 2)
  run(g, { k: 'tUnstore', seat: 0 })
  assert.ok(g.players[0].hand.includes(a))
  assert.ok(g.players[0].equip.includes(b))
  assert.equal(g.players[0].flags.kong.length, 0)
})
test('雷·陆抗，谦节拒绝横置与延时牌；决堰废栏，并能觉醒后重铸', () => {
  const g = setup('陆抗')
  toggleChain(g, 0)
  assert.ok(!g.players[0].flags.chained)
  const delay = give(g, 1, '乐不思蜀')
  play(g, delay, 1)
  assert.ok(!keys(g).includes('seat:0'))
  pick(g, 'cancel')
  give(g, 0, '八卦阵', 'equip')
  run(g, { k: 'tRemoveSlot', seat: 0 })
  pick(g, 'slot:防具')
  assert.ok(disabled(g, 0, '防具'))
  assert.equal(g.players[0].equip.length, 0)
  assert.equal(fireHandLimit(g, 0), 7)
  g.players[0].hp = 1
  run(g, { k: 'startTurn', seat: 0 })
  assert.equal(g.players[0].flags.poshi, true)
  assert.equal(g.players[0].maxHp, 3)
})
test('雷·张绣，雄乱永久废区，只能对指定目标无视次数与距离；从谏给装备摸两张', () => {
  const g = setup('张绣')
  give(g, 0, '八卦阵', 'equip')
  give(g, 0, '乐不思蜀', 'judge')
  const a = give(g, 0, '杀')
  give(g, 2, '闪')
  g.turn.slashes = 1
  run(g, { k: 'tPickXiong', seat: 0 })
  pick(g, 'target:2')
  assert.equal(g.players[0].equip.length + g.players[0].judge.length, 0)
  play(g, a)
  assert.deepEqual(
    keys(g).filter((k) => k.startsWith('seat:')),
    ['seat:2'],
  )
  pick(g, 'seat:2')
  assert.equal(g.players[2].hp, 3)
  const eq = give(g, 0, '仁王盾')
  run(g, { k: 'tAdvise', seat: 0, targets: [1] })
  pick(g, 'target:1')
  pick(g, 'card:' + eq)
  assert.ok(g.players[1].hand.includes(eq))
  assert.equal(g.players[0].hand.length, 2)
})
test('身份#346 庸肆/伪帝 · 按势力摸牌，按伤害改上限，同一群将至多获赠一次', () => {
  const g = setup('袁术')
  const mobile = process.env.INK_TEST_PRINT === 'mobile'
  if (mobile) {
    const print = identityHero('仲帝袁术', 'mobile', 'mobile:identity:346')!
    assert.equal(print.name, '仲帝袁术')
    assert.equal(print.hp, 4)
    const yuan=heroesForRuleset('all','mobile').filter(h=>h.officialId===151)
    assert.equal(yuan.length,1)
    assert.equal(yuan[0].name,'袁术')
    assert.equal(identityHero('袁术','mobile')?.heroId,'mobile:identity:151')
    assert.deepEqual(yuan[0].skills.map(s=>s.name),['妄尊','同疾'])
    assert.deepEqual(print.skills.map(s=>s.name),['庸肆','伪帝'])
    assert.notEqual(print.heroId,yuan[0].heroId)
    g.edition = 'mobile'
    Object.assign(g.players[0], {hero:print.name, heroId:print.heroId})
  }
  g.players[1].faction = '群'
  g.players[2].faction = '蜀'
  run(g, { k: 'drawPhase', seat: 0 })
  assert.equal(g.players[0].hand.length, 3)
  g.turn.enteredPlay = true
  g.turn.dealtDuringPlay = 2
  g.players[0].hp = 3
  run(g, { k: 'discardPhase', seat: 0 })
  assert.equal(fireHandLimit(g, 0), 1)
  pick(g, keys(g)[0])
  pick(g, 'target:1')
  assert.equal(g.players[1].hand.length, 1)
  pick(g, keys(g)[0])
  assert.equal(g.players[0].hand.length, 1)
})
test('雷·神甘宁，魄袭四种花色的物理弃牌与隐私，营的交接和返还', () => {
  const g = setup('神甘宁'),
    ids = [
      give(g, 1, '杀', 'hand', '红桃'),
      give(g, 1, '闪', 'hand', '方块'),
      give(g, 1, '杀', 'hand', '黑桃'),
      give(g, 1, '杀', 'hand', '梅花'),
    ]
  run(g, { k: 'tgPoxi', seat: 0, seats: [1] })
  pick(g, 'target:1')
  assert.ok(g.decision?.privateToActor)
  for (const id of ids) pick(g, 'card:' + id)
  assert.equal(g.players[0].maxHp, 5)
  assert.ok(ids.every((i) => g.discard.includes(i)))
  g.players[0].flags.campOwner = 0
  run(g, { k: 'tgCamp', seat: 0 })
  pick(g, 'target:1')
  const gift = give(g, 1, '桃')
  assert.equal(fireHandLimit(g, 1), 5)
  collectCamp(g, 1)
  assert.equal(g.players[0].flags.campOwner, 0)
  assert.ok(g.players[0].hand.includes(gift))
})
test('雷·神张辽，夺锐保留原角色但禁用技能，下轮恢复；止啼在范围内生效并恢复栏位', () => {
  const g = setup('神张辽')
  g.players[1].hero = '孙权'
  g.turns = 2
  run(g, { k: 'damage', from: 0, to: 1, n: 1 })
  pick(g, 'steal:制衡')
  pick(g, 'slot:武器')
  assert.ok(skill(g, 0, '制衡'))
  assert.equal(skill(g, 1, '制衡'), false)
  assert.ok(disabled(g, 0, '武器'))
  assert.equal(fireHandLimit(g, 1), 2)
  recoverEquipment(g, 0, 1)
  run(g)
  pick(g, 'slot:武器')
  assert.ok(!disabled(g, 0, '武器'))
})
