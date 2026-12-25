import { useState, useRef, useEffect, type RefObject } from 'react'
import {heroInEdition,type GodZhaoyunEdition} from '../../game/god-zhaoyun-version'
import {duelOnly} from '../../game/expansions/frontier/duel-roster'
import { expansionNamesFor, identityHero, packName, type Pack } from '../../game/catalog'
import { roleCounts, roles, type RoleCounts } from '../../game/room-rules'
import type { Decision } from './types'
import { heroImage, Portrait } from './visuals'
import { Timer } from './round-table'
import { RelatedSkills } from './skill-references'
import './draft-picker.css'

export function IdentityComposition({
  size,
  counts,
}: {
  size: number
  counts?: RoleCounts
}) {
  const numbers = counts ?? roleCounts(size)
  return (
    <div className="identity-composition" aria-label="全桌身份构成">
      <strong>全桌身份</strong>
      {roles.map((role) => (
        <span key={role}>
          {role} <b>{numbers[role]}</b>
        </span>
      ))}
    </div>
  )
}

const packLabel = (pack: Pack,edition?:'classic'|'mobile') =>
  pack === 'standard' ? '标准' : pack==='fame2015'&&edition==='mobile'?'一将成名2015':packName(pack) + '包'
// The scroll container keeps a stable height while only visible rows (+ two on
// either edge) own images and controls. ResizeObserver also covers orientation.
function useDraftWindow(ref:RefObject<HTMLDivElement|null>,count:number,filter:string){
  const [page,setPage]=useState({first:0,end:36,top:0,bottom:0})
  useEffect(()=>{
    const node=ref.current
    if(!node||count<=36)return
    node.scrollTop=0
    function measure(){
      if(!node)return
      const style=getComputedStyle(node.firstElementChild!)
      const cols=style.gridTemplateColumns.split(' ').length
      const step=parseFloat(style.gridAutoRows)+parseFloat(style.rowGap)
      if(!step||!cols)return
      const first=Math.max(0,Math.floor(node.scrollTop/step)-2)
      const end=Math.min(Math.ceil(count/cols),Math.ceil((node.scrollTop+node.clientHeight)/step)+2)
      setPage({first:first*cols,end:end*cols,top:first*step,bottom:Math.max(0,(Math.ceil(count/cols)-end)*step)})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(node)
    node.addEventListener('scroll',measure,{passive:true})
    measure()
    return ()=>{observer.disconnect();node.removeEventListener('scroll',measure)}
  },[ref,count,filter])
  return count<=36?{first:0,end:count,top:0,bottom:0}:page
}

export function DraftPicker({
  decision,
  free,
  godZhaoyunEdition,
  seconds,
  busy,
  confirm, ally, onPreview, duel,
}: {
  duel?: boolean
  decision: Decision
  free: boolean
  godZhaoyunEdition?: GodZhaoyunEdition
  seconds: number | null
  busy: boolean
  ally?:{name:string;picks?:string[];intent?:string;lineup?:string[]}
  onPreview?:(name:string)=>void
  confirm: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [pack, setPack] = useState('')
  const [selected, setSelected] = useState(free ? '' : decision.options[0]?.id ?? '')
  const publicPick=decision.options[0]?.id.startsWith('pick-general:')
  const hidden=duel&&publicPick?decision.options.filter(o=>!o.heroId):[]
  const blind=hidden.find(o=>o.id===selected)
  const candidates = decision.options.flatMap(o => {
    const hero = o.id.startsWith('hero:') ? identityHero(o.id.slice(5),undefined,o.heroId)
      : publicPick&&o.heroId ? identityHero(o.label,undefined,o.heroId) : undefined
    return hero ? [{...heroInEdition(hero,godZhaoyunEdition),choice:o.id}] : []
  })
  const terms = query.trim().split(/\s+/).filter(Boolean)
  const matches = candidates.filter((h) => {
    if (pack && pack !== h.pack) return false
    const text = [
      h.name,
      h.officialId===253?'蒯越蒯良':'',
      h.faction,
      duelOnly(h.officialId)?'单挑专属':h.heroId?.startsWith('mobile:kingdoms:')?'国战明将':packLabel(h.pack,h.edition),
      ...h.skills.map((s) => s.name),
    ].join(' ')
    return terms.every((q) => text.includes(q))
  })
  const scroll=useRef<HTMLDivElement>(null)
  const grid=useDraftWindow(scroll,matches.length,pack+'|'+query)
  const hero = matches.find(h => h.choice === selected)
  function search(value: string) {
    setQuery(value)
    setSelected('')
  }
  function filter(value: string) {
    setPack(value)
    setSelected('')
  }
  return (
    <section className="draft-picker" aria-label={free ? '全武将自由选将' : '本席候选武将'}>
      <header className="draft-heading">
        <div>
          <h2>{decision.prompt}</h2>
          <p>{duel?(publicPick?'双方轮选，每人取五张。暗将只有选到后才会向你揭示。':'私下安排首发和两名替补。'):publicPick?'主帅轮流选将。各取八将后，私下安排主帅和两名前锋。':free ? '主公先选，依座次锁定。确认后的武将全桌可见，每将限一席。' : '点选本席候选武将查看技能，确认后出战。'}</p>
        </div>
        {ally&&<p>队友 {ally.name} · {ally.lineup?.[0]?'已选 '+ally.lineup[0]:ally.intent?'预选 '+ally.intent:'尚在选将'}<br/>候选 {ally.picks?.join('、')}</p>}
        <Timer seconds={seconds} />
      </header>
      <div className="draft-body">
        <div className="draft-catalog">
          {free && <div className="draft-filters">
            <input
              type="search"
              aria-label="搜索可选武将"
              placeholder="搜索武将、技能或势力"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="筛选可选武将包"
              value={pack}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">全部武将包</option>
              <option value="standard">标准</option>
              {Object.entries(expansionNamesFor(candidates[0]?.edition)).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}包
                </option>
              ))}
            </select>
          </div>}
          <div className="draft-total" role="status">
            {matches.length+hidden.length} 位可选武将
          </div>
          <div className="draft-results" ref={scroll}>
            <div className="draft-window" style={{paddingTop:grid.top,paddingBottom:grid.bottom}}>
            {hidden.map(o=><button key={o.id} type="button" className="draft-general" aria-pressed={selected===o.id} onClick={()=>setSelected(o.id)}>
              <span aria-hidden="true" className="draft-sealed">墨</span><span><strong>{o.label}</strong><small>选取后仅自己可见</small></span>
            </button>)}
            {matches.slice(grid.first,grid.end).map((h) => (
              <button
                type="button"
                key={h.heroId??h.name}
                className="draft-general"
                data-faction={h.faction}
                aria-label={'查看' + h.name}
                aria-pressed={selected === h.choice}
                onClick={() => {setSelected(h.choice);onPreview?.(h.name)}}
              >
                <img
                  src={heroImage(h.name,h.faction)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span>
                  <strong>{h.name}</strong>
                  <small>
                    {h.faction} · {duelOnly(h.officialId)?'单挑专属':h.heroId?.startsWith('mobile:kingdoms:')?'国战明将':packLabel(h.pack,h.edition)}
                  </small>
                </span>
              </button>
            ))}
            </div>
            {!matches.length && !hidden.length && (
              <p>
                没有匹配的可选武将。
                <button
                  type="button"
                  onClick={() => {
                    search('')
                    filter('')
                  }}
                >
                  清除筛选
                </button>
              </p>
            )}
          </div>
        </div>
        <aside className="draft-preview" aria-label="待确认的武将" data-faction={hero?.faction}>
          {hero ? (
            <>
              <div className="draft-portrait">
                <Portrait index={hero.portrait} style={{backgroundPosition:'50% 14%'}} />
                <div>
                  <small>
                    {hero.faction} · {duelOnly(hero.officialId)?'单挑专属':hero.heroId?.startsWith('mobile:kingdoms:')?'国战明将':packLabel(hero.pack,hero.edition)} · {hero.hp} 体力
                  </small>
                  <h3>{hero.name}</h3>
                </div>
              </div>
              <div className="draft-skills">
                {hero.skills.map((s) => (
                  <div key={s.name}>
                    <p><strong>{s.name}</strong>{s.description}</p>
                    <RelatedSkills name={s.name} context={{heroName:hero.name,edition:godZhaoyunEdition}}/>
                  </div>
                ))}
              </div>
              {hero.faction === '神' && (
                <p className="draft-faction">锁定后选择本局势力。</p>
              )}
            </>
          ) : (
            <p className="draft-hint">{blind?blind.label+' · 选择该暗将后，仅你能查看其身份与技能。':'点击武将查看技能，再确认出战。'}</p>
          )}
          <button
            className="btn primary draft-confirm"
            disabled={busy || !(hero||blind)}
            onClick={() => hero?confirm(hero.choice):blind&&confirm(blind.id)}
          >
            {hero ? '确认选择' + hero.name : blind?'确认选择'+blind.label:'确认选择'}
          </button>
        </aside>
      </div>
    </section>
  )
}
