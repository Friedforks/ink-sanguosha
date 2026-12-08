'use client'
import { useState } from 'react'
import { relatedSkillTexts, type SkillContext, type SkillReference } from '../../game/skill-references'
import { InkSheet } from './ink-sheet'
import './skill-references.css'

export function SkillReferenceLinks({skills, context = {}, label = '关联技能'}: {
  skills: SkillReference[]; context?: SkillContext; label?: string
}) {
  const [path, setPath] = useState<SkillReference[]>([])
  const current = path.at(-1)
  if (!skills.length) return null
  const button = (skill: SkillReference) => (
    <button type="button" key={skill.name} aria-label={'查看' + skill.name + '技能说明'}
      onClick={() => setPath(prev => [...prev, skill])}>{skill.name}<span aria-hidden="true"> ›</span></button>
  )
  const children = current ? relatedSkillTexts(current.name, context) : []
  return <>
    <div className="skill-reference-links" aria-label={label}><small>{label}</small>{skills.map(button)}</div>
    {current && <InkSheet title={current.name + ' · 技能说明'} className="ink-dialog skill-reference-sheet"
      close={() => setPath([])}>
      <header><small>{[label, ...path.slice(0, -1).map(s => s.name)].join(' / ')}</small>
        <button type="button" aria-label="关闭技能说明" data-initial-focus onClick={() => setPath([])}>×</button>
      </header>
      <div aria-live="polite"><h2>{current.name}</h2><p>{current.description}</p></div>
      {children.length > 0 && <div className="skill-reference-links" aria-label="关联技能"><small>关联技能</small>{children.map(button)}</div>}
      {path.length > 1 && <button type="button" className="skill-reference-back" onClick={() => setPath(path.slice(0, -1))}>
        ‹ 返回{path[path.length - 2].name}</button>}
    </InkSheet>}
  </>
}

export function RelatedSkills({name, context}: {name: string; context?: SkillContext}) {
  return <SkillReferenceLinks skills={relatedSkillTexts(name, context)} context={context}/>
}
