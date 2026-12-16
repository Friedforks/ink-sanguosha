/** Official mobile identity ids with executable rules in mobile-breakthrough.ts. */
export const readyBreakthrough:number[] = [
  153,154,155,156,157,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,
]

// 铁骑 and 义绝 suppress ordinary skills, while locked and awakening skills remain available.
const locked=new Set([
  '影兵 天涛',
  '功獒 举义 威重 暗箭 奔袭',
  '自书 矢北',
  '伏骑 骄恣',
  '燃殇 执义 巨贾',
  '返乡 先辅 伏间 天翊',
  '逢亮 单骑 怒斩',
  '勤政 豹变',
  '马术 咆哮 无双 空城 奇才 救援 义从 诈降',
  '狂骨 红颜 祸首 巨象 肉林 崩坏 完杀 帷幕 凿险 志继 享乐 若愚 魂姿 断肠',
  '血裔 兵略 怀橘 掣政 寸目 鸿举 父荫 谦节 破势 庸肆',
  '武神 武魂 飞影 拜印 绝境 结营 止啼 狂暴 无谋 忍戒 龙怒 军略',
  '绝情 宗室 耀武 禁酒 自立 潜心 勤学 当先 成章 八阵 无言 智迟 千驹 矢志 诏缚',
].join(' ').split(' '))
export function isLockedIdentitySkill(hero:string,name:string,fengliang=false) {
  if(hero==='势魏延')return ['饮战','困奋','忠傲'].includes(name)
  if(hero==='界孙权'&&name==='救援')return false
  if(name==='困奋')return !fengliang
  if(name==='恩怨')return hero!=='界法正'
  if(name==='英姿')return hero==='界周瑜'
  if(name==='谦逊')return hero!=='界陆逊'
  return locked.has(name)
}
