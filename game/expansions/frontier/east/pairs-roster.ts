import type {FrontierPrint} from '../contract'

// Both official mode tabs carry these three prints. No hidden general, deputy or formation
// is needed in the identity text. Keep #323 distinct from the newer #423 including in replays.
export const pairs:FrontierPrint[]=[
  {id:318,entry:['群','田丰',3,'男',
    ['死谏','失去最后一张手牌时，可以从另一人手牌或装备中弃一张。'],
    ['随势','锁定技。其他人被与你同势力的伤害来源打入濒死时，摸一张。与你同势力的其他人阵亡时，失去一点体力。']]},
  {id:320,entry:['蜀','蒋琬费祎',3,'男',
    ['生息','本回合未造成伤害时，可在弃牌阶段开始时摸两张。'],
    ['守成','与你同势力的人在其回合外失去最后的手牌时，可让其摸一张。']]},
  {id:323,entry:['吴','陈武董袭·旧',4,'男',
    ['断绁','出牌阶段限一次。可令一位其他人进入连环状态，再将自己横置。'],
    ['奋命','结束阶段若处于连环状态，可从所有横置角色处各弃一张牌，包括自己。']]},
]
