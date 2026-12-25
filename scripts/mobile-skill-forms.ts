import type { HeroMode } from '../game/editions'

/** Exact catalogue exceptions only. The captured source always keeps the original slots.
 * https://www.sanguosha.cn/pc/hero-detail-429.html lists 镇庭 twice. 尽瘁 explicitly
 * removes the 背水 choice from the same skill, without introducing a second trigger.
 */
export function mobileSkillForms(
  source:{id:number; name:string; faction?:string}, mode:HeroMode, printed:readonly string[],
) {
  if(mode==='identity'&&source.id===429&&source.name==='蒋琬·改'&&source.faction==='蜀'&&
     printed.length===3&&printed[0]==='镇庭'&&printed[1]==='镇庭'&&printed[2]==='尽瘁'){
    return {
      names:['镇庭','尽瘁'],
      slots:[[0,1],[2]],
      note:'镇庭的两个印刷栏对应同一技能。尽瘁未令武将失去体力时，移除镇庭的背水选项。',
    }
  }
  return undefined
}
