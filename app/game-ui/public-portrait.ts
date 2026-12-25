import { heroes, mobileDuelHeroes, team3v3Heroes, type Hero } from '../../game/catalog'
import { portraitSeal } from './portrait-seal'
import { kingdomHero, kingdomHeroes, kingdomHeroesForEdition } from '../../game/kingdoms-catalog'
import { portraitFiles } from '../../lib/portrait-files.mjs'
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
const assetRoot = '/assets/heroes/'
function portraitStem(alias:string) {
  return Array.from(alias, c => c.codePointAt(0)!.toString(16)).join('-')
}
export function heroAsset(name:string) {
  return assetRoot + portraitStem(portraitName(name))
}

// Keep persisted numbers intact. Different prints can share a painting, but
// skill and version lookups still belong to the game catalogues.
type PortraitInfo = Pick<Hero, 'name' | 'faction' | 'portrait'>
const byIndex = new Map<number,PortraitInfo>()
const byName = new Map<string,PortraitInfo>()
for (const h of [...heroes, ...team3v3Heroes('all','mobile'), ...mobileDuelHeroes,
  ...kingdomHeroes, ...kingdomHeroesForEdition('mobile')]) {
  const name = h.name.replace(/·/g,'')
  if (!byIndex.has(h.portrait)) byIndex.set(h.portrait,h)
  if (!byName.has(name)) byName.set(name,h)
}
export function portraitByIndex(index:number) { return byIndex.get(index) }
export function portraitByName(name='') {
  return byName.get(name.replace(/·/g,'')) ?? byName.get(portraitName(name))
}

export function createPortraitResolver(files:readonly string[]) {
  const painted = new Set(files)
  return (name:string,faction?:string) => {
    const alias=portraitName(name)
    const file=portraitStem(alias)+'.webp'
    if(painted.has(file))return assetRoot+file+(ink221.has(alias)?'?v=ink221':'')
    return portraitSeal(name,faction??portraitByName(name)?.faction??'将')
  }
}
declare const __INK_PORTRAIT_FILES__: string[] | undefined
export const heroImage = createPortraitResolver(typeof __INK_PORTRAIT_FILES__ === 'undefined'
  ? portraitFiles() : __INK_PORTRAIT_FILES__)

/** Public views must not recover hidden members from a composite name or a print ID. */
export function portraitNames(player:Pick<Player,'hero'|'kingdom'>, privateView=false):string[] {
  const k=player.kingdom
  if (!k) return player.hero ? [player.hero] : []
  return [(privateView||k.headShown) && k.head,(privateView||k.deputyShown) && k.deputy]
    .filter((name): name is string => !!name)
}

/** A public cut-in may use only a revealed general, even from the owner's private view. */
export function visibleActor(player:Pick<Player,'seat'|'hero'|'kingdom'|'faction'> | undefined, skill=''): {name:string; faction:string; portrait?:string} | undefined {
  if (!player) return
  const anonymous={name:(player.seat+1)+'号席',faction:''}
  if (player.kingdom) {
    const k=player.kingdom
    const exposed=portraitNames(player).flatMap(name=>kingdomHero(name,k.edition) ?? [])
    const hero=exposed.find(h=>h.skills.some(s=>s.name===skill)) ?? exposed[0]
    if (!hero) return anonymous
    return {name:hero.name,faction:hero.faction,portrait:hero.portrait>=0 ? heroImage(hero.name,hero.faction) : undefined}
  }
  return player.hero ? {name:player.hero,faction:player.faction,portrait:heroImage(player.hero,player.faction)} : anonymous
}

