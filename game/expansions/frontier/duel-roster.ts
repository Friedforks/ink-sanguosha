import type { FrontierPrint } from './contract'

// The source catalogue labels these entries 身份. Only the duel mode uses its
// notions of a single opponent, an ordered reserve and deployment on replacement.
export const duelPrints:FrontierPrint[]=[
  {id:299,entry:['群','何进',4,'男',
    ['谋诛','每个出牌阶段一次，可令对手把一张手牌交给你。若交牌后他的手牌数少于你，他选择视为对你使用杀或决斗。'],
    ['延祸','你阵亡时，可以依次弃置对手的牌，张数为你当时手牌与装备的总数。']]},
  {id:300,entry:['魏','牛金',4,'男',
    ['挫锐','锁定技。登场时的起始手牌改为两张加上你方待命武将数。跳过登场后的第一个判定阶段。'],
    ['裂围','锁定技。你击杀对手的一名武将后，摸三张牌。']]},
  {id:301,entry:['群','韩遂',4,'男',
    ['逆乱','对手进入结束阶段时，若其体力高于你，或本回合用杀指定过你，可把一张黑色手牌或装备当杀对其使用。'],
    ['骁袭','登场时，可以视为对对手使用一张杀。']]},
]
export const duelOnly=(id?:number)=>duelPrints.some(p=>p.id===id)
export const duelGuides:Readonly<Record<number,readonly number[]>>={299:[38],300:[37],301:[38,50]}

