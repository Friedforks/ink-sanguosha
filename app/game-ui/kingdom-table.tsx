import { kingdomHero } from '../../game/kingdoms-catalog'
import type { Decision, Player } from './types'
import { Portrait } from './visuals'
import './kingdom-table.css'

export function KingdomPair({pair,motionPriority}:{pair:NonNullable<Player['kingdom']>;motionPriority?:import('./portrait-priority').PortraitPriority}) {
  return <span className="kingdom-pair">{(['head','deputy'] as const).map(slot=>{
    const hero=pair[slot]?kingdomHero(pair[slot]!):undefined
    const visible=slot==='head'?pair.headShown:pair.deputyShown
    return <span key={slot} className={'kingdom-half'+(visible?' revealed':' hidden-slot')}
      aria-label={(slot==='head'?'主将':'副将')+' · '+(hero?.name??'未知')+(visible?'已明置':'暗置')}>
      {hero&&hero.portrait>=0?<Portrait index={hero.portrait} motionPriority={slot==='head'||!pair.head?motionPriority:undefined}/>:<b>{hero?.name.slice(-1)??'隐'}</b>}
      <small>{slot==='head'?'主':'副'}{visible?'明':'暗'}</small>
    </span>
  })}</span>
}

export function KingdomDraft({names,decision,busy,act}:{names:string[];decision:Decision;busy:boolean;act:(id:string)=>void}) {
  return <div className="kingdom-draft">{names.map(name=>{
    const h=kingdomHero(name)!
    const choice=decision.options.find(o=>o.id==='kgHero:'+name)
    return <article key={name} data-kingdom-candidate={name} className={'kingdom-draft-card'+(choice?'':' unavailable')}>
      <header>{h.portrait>=0&&<Portrait index={h.portrait}/>}<div><small>{h.faction} · {h.hp} 阴阳鱼</small><strong>{h.name}</strong></div></header>
      <details><summary>{h.skills.map(s=>s.name).join('、')}</summary>{h.skills.map(s=><p key={s.name}><b>{s.name}</b>　{s.description}</p>)}</details>
      <button type="button" disabled={!choice||busy} aria-label={'选择'+name} onClick={()=>choice&&act(choice.id)}>
        {choice?(decision.prompt.includes('副将')?'选作副将':'选作主将'):'不可配对'}
      </button>
    </article>
  })}</div>
}
