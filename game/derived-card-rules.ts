import type { cardMeta } from './catalog'

export const militaryRules: typeof cardMeta = {
  火攻: {
    type: '锦囊',
    description: '目标展示一张手牌，使用者可弃一张同花色手牌造成1点火焰伤害。',
  },
  铁索连环: {
    type: '锦囊',
    description: '分别改变一至两名角色的连环状态。也可重铸并摸一张牌。',
  },
  兵粮寸断: { type: '延时', description: '判定结果非梅花时跳过摸牌阶段。' },
  酒: {
    type: '基本',
    description:
      '出牌阶段限一次，使本回合下一张杀的伤害加一；自己濒死时可使用并回复1点体力。',
  },
}
