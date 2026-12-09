import assert from 'node:assert/strict'
import test from 'node:test'
import { heroes } from '../game/catalog'
import { acquiredSkillText, seatHero } from '../game/seat-skills'
import { offeredSkillText, relatedSkillTexts } from '../game/skill-references'

test('拜印、极略的两层关联与受授者的技能一致，使用标准制衡', () => {
  const [jilue] = relatedSkillTexts('拜印', {heroName:'神司马懿'})
  assert.deepEqual(jilue, seatHero({hero:'神司马懿',extraSkills:['极略']})!.skills.at(-1))
  const options = relatedSkillTexts(jilue.name)
  assert.deepEqual(options.map(s => s.name), ['鬼才','放逐','集智','制衡','完杀'])
  const balance = heroes.find(h => h.name === '孙权')!.skills.find(s => s.name === '制衡')
  assert.deepEqual(options.find(s => s.name === '制衡'), balance)
})

test('不同来源的觉醒、临时技能和升级使用各自的牌文', () => {
  for (const [parent, children] of Object.entries({
    凿险:['急袭'], 志继:['观星'], 若愚:['激将'], 魂姿:['英姿','英魂'], 新生:['化身'],
    无前:['无双'], 鸿举:['清侧'], 决堰:['集智'], 破势:['怀柔'], 自立:['排异'],
    父魂:['武圣','咆哮'], 勤学:['攻心'], 潜心:['荐言'],
  })) {
    const references = relatedSkillTexts(parent)
    assert.deepEqual(references.map(s => s.name), children)
    assert.ok(references.every(s => s.description !== '此技能由本局效果获得。'))
  }
  const jie = heroes.find(h => h.name === '界曹植')!.skills.find(s => s.name === '酒诗')
  assert.deepEqual(relatedSkillTexts('成章', {heroName:'界曹植'}), [jie])
  assert.deepEqual(relatedSkillTexts('成章', {kingdoms:true}), [])
  assert.deepEqual(relatedSkillTexts('空城'), [])
})

test('只解析已提供的化身、夺锐选项，和取得后展示同版文字', () => {
  assert.deepEqual(offeredSkillText('avatar:司马懿:鬼才'), acquiredSkillText('鬼才'))
  assert.deepEqual(offeredSkillText('steal:制衡'), acquiredSkillText('制衡'))
  assert.deepEqual(offeredSkillText('avatar:神赵云:龙魂','mountain'), acquiredSkillText('龙魂','mountain'))
  for (const id of ['pass', 'steal:不存在', 'avatar:司马懿:龙胆', 'hero:夏侯惇']) {
    assert.equal(offeredSkillText(id), undefined)
  }
})
