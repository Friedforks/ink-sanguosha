export type Edition = 'classic' | 'mobile'
export type HeroMode = 'identity' | 'kingdoms'
export type Print = { heroId?: string; edition?: Edition; officialId?: number }
export type PrintedSkill = { name:string; description:string; skillId?:string }

export const ruleVersion = (edition: Edition) => edition === 'mobile' ? 'mobile-1' : 'classic-1'
export const mobileId = (mode: HeroMode, id:number) => 'mobile:'+mode+':'+id

/** Bare strings on old saves have no edition. Never infer it from a display name. */
export function printHero<T extends {skills:PrintedSkill[]}>(base:T, mode:HeroMode, id:number):T & Print {
  const heroId=mobileId(mode,id)
  return {...base, heroId, officialId:id, edition:'mobile',
    skills:base.skills.map(s=>({...s,skillId:heroId+':'+s.name}))}
}

// Classic art numbers are fixed by the saved-replay and practice vocabulary contracts.
export function classicPrint<T extends {portrait:number;skills:PrintedSkill[]}>(h:T,mode:HeroMode):T & Print {
  const heroId='classic:'+mode+':'+h.portrait
  return {...h,edition:'classic',heroId,skills:h.skills.map(s=>({...s,skillId:heroId+':'+s.name}))}
}

export const baseIds: Readonly<Record<string, number>> = {
  曹操:15,司马懿:16,夏侯惇:17,张辽:18,许褚:19,郭嘉:20,甄姬:21,刘备:1,关羽:2,张飞:3,诸葛亮:4,赵云:5,马超:6,
  黄月英:7,孙权:8,甘宁:9,吕蒙:10,黄盖:11,周瑜:12,大乔:13,陆逊:14,孙尚香:25,华佗:22,吕布:23,貂蝉:24,
  典韦:34,荀彧:35,太史慈:38,袁绍:41,颜良文丑:40,庞德:39,卧龙诸葛亮:37,庞统:36,夏侯渊:28,曹仁:29,
  黄忠:26,魏延:27,小乔:30,周泰:31,张角:32,于吉:33,曹丕:43,徐晃:42,孟获:47,祝融:46,孙坚:44,鲁肃:49,
  董卓:45,贾诩:48,张郃:50,邓艾:51,姜维:52,刘禅:53,孙策:54,张昭张纮:55,蔡文姬:57,左慈:56,王基:204,
  蒯良蒯越:253,严颜:249,王平:250,陆绩:251,孙亮:252,许攸:254,卢植:255,郝昭:345,毌丘俭:339,陈到:340,
  诸葛瞻:341,周妃:342,陆抗:343,张绣:344,神关羽:139,神吕蒙:140,神周瑜:141,神诸葛亮:142,神吕布:144,
  神曹操:143,神司马懿:146,神赵云:145,神刘备:271,神陆逊:272,神张辽:347,神甘宁:348,
}
export const xiaoguoText='其他角色进入结束阶段时，你可弃一张基本牌。对方若弃一张装备牌，你摸一张牌，否则你对其造成一点伤害。'
