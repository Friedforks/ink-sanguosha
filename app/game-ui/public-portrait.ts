import { kingdomHero } from '../../game/kingdoms-catalog'
import type { Player } from './types'

const ink221 = new Set([
  '伏完','何太后','兀突骨','关平','凌操','刘焉','刘繇','SP孙尚香','吴懿','周仓',
  '周鲂','夏侯霸','孙登','张宝','张翼','戏志才','曹冲','曹婴','曹洪','李丰',
  '李傕','李儒','李通','杨修','樊稠','沙摩柯','沮授','满宠','潘璋马忠','留赞',
  '神郭嘉','秦宓','程昱','糜竺','臧霸','蔡邕','诸葛恪','诸葛瑾','诸葛诞','郭淮',
  '陈群','陈震','顾雍','马云騄','马忠','马良','马钧','骆统','麹义',
])

function portraitName(name:string) {
  name=name.replace(/·/g,'').replace(/^国战(?=关羽$|黄月英$|许褚$)/,'')
  if(name==='SP孙尚香'||name==='界孙权')return name
  return name==='仲帝袁术'?'袁术':name.replace(/^(?:界|SP)/,'')
}
export function heroAsset(name:string) {
  return '/assets/heroes/' + Array.from(portraitName(name), c => c.codePointAt(0)!.toString(16)).join('-')
}

export const heroImage = (name: string) => heroAsset(name) + '.webp' + (ink221.has(portraitName(name))?'?v=ink221':'')

/** A public cut-in may use only a revealed general, even from the owner's private view. */
export function visibleActor(player:Pick<Player,'seat'|'hero'|'kingdom'|'faction'> | undefined, skill=''): {name:string; faction:string; portrait?:string} | undefined {
  if (!player) return
  const anonymous={name:(player.seat+1)+'号席',faction:''}
  if (player.kingdom) {
    const k=player.kingdom
    const exposed=[k.headShown && k.head,k.deputyShown && k.deputy].flatMap(name=>name ? kingdomHero(name,k.edition) ?? [] : [])
    const hero=exposed.find(h=>h.skills.some(s=>s.name===skill)) ?? exposed[0]
    if (!hero) return anonymous
    return {name:hero.name,faction:hero.faction,portrait:hero.portrait>=0 ? heroImage(hero.name) : undefined}
  }
  return player.hero ? {name:player.hero,faction:player.faction,portrait:heroImage(player.hero)} : anonymous
}

