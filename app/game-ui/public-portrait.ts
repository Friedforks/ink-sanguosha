import { kingdomHero } from '../../game/kingdoms-catalog'
import type { Player } from './types'

export function heroAsset(name:string) {
  return '/assets/heroes/' + Array.from(name.replace(/^(?:界|SP)/,''), c => c.codePointAt(0)!.toString(16)).join('-')
}

/** A public cut-in may use only a revealed general, even from the owner's private view. */
export function visibleActor(player:Pick<Player,'seat'|'hero'|'kingdom'|'faction'> | undefined, skill=''): {name:string; faction:string; portrait?:string} | undefined {
  if (!player) return
  const anonymous={name:(player.seat+1)+'号席',faction:''}
  if (player.kingdom) {
    const k=player.kingdom
    const exposed=[k.headShown && k.head,k.deputyShown && k.deputy].flatMap(name=>name ? kingdomHero(name) ?? [] : [])
    const hero=exposed.find(h=>h.skills.some(s=>s.name===skill)) ?? exposed[0]
    if (!hero) return anonymous
    return {name:hero.name,faction:hero.faction,portrait:hero.portrait>=0 ? heroAsset(hero.name)+'.webp' : undefined}
  }
  return player.hero ? {name:player.hero,faction:player.faction,portrait:heroAsset(player.hero)+'.webp'} : anonymous
}

