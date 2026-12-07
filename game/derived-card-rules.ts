import type { CardInfo } from './catalog'

/** Play-phase declarations for 荀攸's 奇策. Target legality is checked against the current table. */
export const qiceTricks: readonly string[] = [
  '决斗','过河拆桥','顺手牵羊','借刀杀人','无中生有','南蛮入侵',
  '万箭齐发','桃园结义','五谷丰登','火攻','铁索连环',
]

export const militaryRules: Record<string, CardInfo> = {
  火杀: {type:'基本', description:'与普通杀共用出杀次数，命中时造成火焰伤害。'},
  雷杀: {type:'基本', description:'与普通杀共用出杀次数，命中时造成雷电伤害。'},
  古锭刀: {type:'武器',range:2, description:'杀对目标造成伤害时，若其没有手牌，伤害增加1点。'},
  朱雀羽扇: {type:'武器',range:4, description:'使用普通杀时可将其改为火杀。'},
  藤甲: {type:'防具', description:'使普通杀、南蛮入侵和万箭齐发对你无效。受到的火焰伤害增加1点。'},
  白银狮子: {type:'防具', description:'每次受到的伤害最多为1点。失去装备区的白银狮子后回复1点体力。'},
  骅骝: {type:'+1马', description:'其他角色计算到你的距离时增加1。'},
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
