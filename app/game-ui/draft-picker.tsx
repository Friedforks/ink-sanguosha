import { useState } from 'react'
import {heroInEdition,type GodZhaoyunEdition} from '../../game/god-zhaoyun-version'
import { expansionNames, heroes, type Pack } from '../../game/catalog'
import { roleCounts, roles, type RoleCounts } from '../../game/room-rules'
import type { Decision } from './types'
import { heroAsset, Portrait } from './visuals'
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

const packLabel = (pack: Pack) =>
  pack === 'standard' ? '标准' : expansionNames[pack] + '包'
const heroesByName = new Map(heroes.map(h => [h.name, h]))

export function DraftPicker({
  decision,
  free,
  godZhaoyunEdition,
  seconds,
  busy,
  confirm, ally, onPreview,
}: {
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
  const [selected, setSelected] = useState(free ? '' : decision.options[0]?.id.slice(5) ?? '')
  const candidates = decision.options.flatMap(o => {
    const hero = o.id.startsWith('hero:') ? heroesByName.get(o.id.slice(5)) : undefined
    return hero ? [heroInEdition(hero,godZhaoyunEdition)] : []
  })
  const terms = query.trim().split(/\s+/).filter(Boolean)
  const matches = candidates.filter((h) => {
    if (pack && pack !== h.pack) return false
    const text = [
      h.name,
      h.faction,
      packLabel(h.pack),
      ...h.skills.map((s) => s.name),
    ].join(' ')
    return terms.every((q) => text.includes(q))
  })
  const hero = matches.find(h => h.name === selected)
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
          <p>{free ? '主公先选，依座次锁定。确认后的武将全桌可见，每将限一席。' : '点选本席候选武将查看技能，确认后出战。'}</p>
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
              {Object.entries(expansionNames).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}包
                </option>
              ))}
            </select>
          </div>}
          <div className="draft-total" role="status">
            {matches.length} 位可选武将
          </div>
          <div className="draft-results">
            {matches.map((h) => (
              <button
                type="button"
                key={h.name}
                className="draft-general"
                data-faction={h.faction}
                aria-label={'查看' + h.name}
                aria-pressed={selected === h.name}
                onClick={() => {setSelected(h.name);onPreview?.(h.name)}}
              >
                <img
                  src={heroAsset(h.name) + '.webp'}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span>
                  <strong>{h.name}</strong>
                  <small>
                    {h.faction} · {packLabel(h.pack)}
                  </small>
                </span>
              </button>
            ))}
            {!matches.length && (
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
                <Portrait index={hero.portrait} />
                <div>
                  <small>
                    {hero.faction} · {packLabel(hero.pack)} · {hero.hp} 体力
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
            <p className="draft-hint">点击武将查看技能，再确认出战。</p>
          )}
          <button
            className="btn primary draft-confirm"
            disabled={busy || !hero}
            onClick={() => hero && confirm('hero:' + hero.name)}
          >
            {hero ? '确认选择' + hero.name : '确认选择'}
          </button>
        </aside>
      </div>
    </section>
  )
}
