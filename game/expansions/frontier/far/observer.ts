import type { Game, Player } from '../../../types'
import { push } from '../../../shared'
import { owns } from '../helpers'

// An engine operation, including a multi-card transfer, produces one observed
// change per zone. Snapshots are private replay data, never projected as cards.
const reserves=['stars','fields','windWounds','rong','kong','mobilePower','mobileScepter','mobileArmy',
  'mobileBrews','mobileGrain','mobileFeng','mobileKuangbi','mobileBooks','eastMemorial','eastBells']
function reserve(p:Player){
  const f=p.flags,ids:number[]=[]
  if(f.ren!=null)ids.push(f.ren)
  if(f.mobileBrush)ids.push(f.mobileBrush.card)
  if(f.zhoufu)ids.push(f.zhoufu.card)
  if(f.shefu)ids.push(...Object.values(f.shefu) as number[])
  for(const name of reserves)if(f[name])ids.push(...f[name])
  if(f.westPiles)for(const cards of Object.values(f.westPiles) as number[][])ids.push(...cards)
  return ids
}
export function observeChanges(g:Game){
  for(let s=0;s<g.players.length;s++){
    const p=g.players[s],f=p.flags
    if(!p.alive)continue
    if(p.heroId!=='mobile:identity:663'&&p.heroId!=='mobile:identity:670'&&p.heroId!=='mobile:identity:692'&&
       !f.avatarSkill&&!f.frSources&&!g.turn.grantedSources)continue
    if(owns(g,s,663,'良姻')){
      const old:number[][]|undefined=f.farReserves
      const now=f.farReserves=g.players.map(reserve)
      if(old)for(let i=0;i<now.length;i++){
        if(now[i].some(id=>!old[i]?.includes(id)))push(g,{k:'farAffinity',seat:s,gain:true})
        if(old[i]?.some(id=>!now[i].includes(id)&&g.players.some(q=>q.hand.includes(id))))push(g,{k:'farAffinity',seat:s,gain:false})
      }
    }else if(f.farReserves)delete f.farReserves
    if(owns(g,s,692,'陇骁')){
      const old:number[]|undefined=f.farVitals
      const now=f.farVitals=g.players.map(q=>q.maxHp)
      if(old)for(let i=0;i<now.length;i++)if(now[i]!==old[i])push(g,{k:'farVitalsChange',seat:s,to:i})
    }else if(f.farVitals)delete f.farVitals
    if(owns(g,s,670,'绮胄')){
      const old:number[]|undefined=f.farDelayed
      f.farDelayed=p.judge.slice()
      if(old&&p.judge.some(id=>!old.includes(id)))push(g,{k:'farArmReady',seat:s})
    }else if(f.farDelayed)delete f.farDelayed
  }
}
