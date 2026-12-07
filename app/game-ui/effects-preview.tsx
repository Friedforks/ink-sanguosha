import { useLayoutEffect, useRef, useState } from 'react'
import { heroes } from '../../game/catalog'
import { EventFlights, useBattleMotion } from './event-flights'
import { InkSheet } from './ink-sheet'
import { MotionPreferenceControl } from './motion-preference'
import { useTableGeometry } from './table-geometry'
import type { TableFrame } from './table-motion'
import { Icon, Portrait } from './visuals'
import './round-table.css'
import './table-motion.css'
import './effects-preview.css'

const cards = ['杀','火杀','雷杀','南蛮入侵'] as const
type PreviewCard = typeof cards[number]
type Step = {frame: TableFrame & {duration:number}; caption: string}
const actors = ['关羽','赵云','周瑜','吕蒙'].map(name => heroes.find(hero => hero.name === name)!)

// All preview inputs are examples of public table events. No room, session or private cards are needed.
function script(card: PreviewCard): Step[] {
  const group = card === '南蛮入侵'
  const targets = group ? [1,2,3] : [1]
  const steps:Step[] = []
  const add = (event:Omit<TableFrame,'seq'>, caption:string) => {
    steps.push({frame:{...event,seq:steps.length+1,playId:1,duration:1100},caption})
  }
  add({type:'card',from:0,to:group?undefined:1,targets,label:card,stage:'start'},
    group ? '关羽对其他三名武将使用南蛮入侵' : '关羽对赵云使用'+card)
  if (group) {
    for (const [key,seat] of targets.entries()) {
      const name = actors[seat].name
      add({type:'status',stage:'target',label:card,from:0,to:seat,targetKey:key},'轮到'+name+'响应南蛮入侵')
      if (seat !== 2) add({type:'card',stage:'response',label:'杀',from:seat,to:seat,targetKey:key},name+'打出杀，响应南蛮入侵')
      else add({type:'damage',label:'伤害',from:0,to:seat,amount:1},name+'受到 1 点伤害')
    }
  } else if (card === '杀') {
    add({type:'card',stage:'response',label:'闪',from:1,to:1,targetKey:0},'赵云打出闪，抵消这张杀')
  } else {
    const fire = card === '火杀'
    add({type:'damage',nature:fire?'fire':'thunder',label:'伤害',from:0,to:1,amount:1},
      '赵云受到 1 点'+(fire?'火焰':'雷电')+'伤害')
  }
  return steps
}

const scripts = {杀:script('杀'),火杀:script('火杀'),雷杀:script('雷杀'),南蛮入侵:script('南蛮入侵')}

export default function EffectsPreview({close}:{close:()=>void}) {
  const [card,setCard] = useState<PreviewCard>('火杀')
  const [run,setRun] = useState(0)
  const [index,setIndex] = useState(0)
  const [paused,setPaused] = useState(false)
  const [visible,setVisible] = useState(false)
  const [started,setStarted] = useState(false)
  const clock = useRef({beat:'',remaining:0})
  const {stageRef,geometry} = useTableGeometry('effects-preview')
  const reduced = useBattleMotion(stageRef)
  const previousReduced = useRef(reduced)
  const steps = scripts[card]
  const ready = geometry !== null
  const done = index >= steps.length
  const {frame,caption} = steps[Math.min(index,steps.length-1)]
  const duration = done ? 1500 : frame.duration
  const beat = run+'-'+index
  useLayoutEffect(()=>{
    if (previousReduced.current === reduced) return
    previousReduced.current = reduced
    // Show the selected card in the newly chosen mode, including from a paused preview.
    setPaused(false)
    setIndex(0)
    setRun(n=>n+1)
  },[reduced])
  useLayoutEffect(()=>{
    const change = () => {
      setVisible(!document.hidden)
      if (!document.hidden) setStarted(true)
    }
    change()
    document.addEventListener('visibilitychange',change)
    return ()=>document.removeEventListener('visibilitychange',change)
  },[])
  useLayoutEffect(()=>{
    if (clock.current.beat!==beat) clock.current = {beat,remaining:duration}
    if (!ready || !visible || paused || (done && reduced)) return
    const countdown = clock.current
    const start = performance.now()
    const timer = setTimeout(()=>setIndex(i=>done?0:i+1),countdown.remaining)
    return ()=>{
      clearTimeout(timer)
      countdown.remaining = Math.max(0,countdown.remaining-(performance.now()-start))
    }
  },[beat,duration,ready,done,paused,reduced,visible])
  useLayoutEffect(()=>{
    const stage = stageRef.current
    if (!stage || !started || (!paused && visible)) return
    const held = new Set<Animation>()
    const elapsed = Math.max(0,duration-clock.current.remaining)
    const freeze = (late:boolean) => {
      for (const animation of stage.getAnimations({subtree:true})) {
        if (animation.playState!=='running' || held.has(animation)) continue
        animation.pause()
        // Motion can replace a CSS flight after its lazy import resolves during this pause.
        if (late) animation.currentTime = elapsed
        held.add(animation)
      }
    }
    freeze(false)
    const observer = new MutationObserver(()=>freeze(true))
    observer.observe(stage,{subtree:true,childList:true,attributes:true,attributeFilter:['style']})
    return ()=>{
      observer.disconnect()
      for (const animation of held) if (animation.playState==='paused') animation.play()
    }
  },[stageRef,beat,duration,started,visible,paused])
  function play(selected:PreviewCard) {
    setCard(selected)
    setPaused(false)
    setIndex(0)
    setRun(n=>n+1)
  }
  const targetSeats = frame.targets ?? (frame.to === undefined ? [] : [frame.to])
  const active = frame.stage === 'response' ? '应答' : frame.stage === 'target' ? '待响应' : frame.type === 'damage' ? '受击' : '目标'
  return <InkSheet title="对局特效试看" className="effects-preview" close={close}>
    <header className="preview-heading">
      <h2>对局特效试看</h2>
      <button type="button" className="icon-btn" onClick={close} aria-label="关闭特效试看" data-initial-focus><Icon name="close"/></button>
    </header>
    <div className="preview-choices" role="group" aria-label="选择演示牌">
      {cards.map(name=><button type="button" key={name} aria-pressed={card===name} onClick={()=>play(name)}>{name}</button>)}
    </div>
    <div className="round-stage preview-arena" ref={stageRef} data-preview-card={card} data-preview-step={index}>
      <div aria-hidden="true" className="table-rim"><div className="table-felt"><div className="felt-rule"/></div></div>
      <div className="preview-card-name">{card}</div>
      {actors.map((hero,seat)=>{
        const target = targetSeats.includes(seat)
        const source = seat===frame.from && frame.stage==='start'
        const damage = steps.slice(0,index+1).filter(s=>s.frame.type==='damage' && s.frame.to===seat).length
        return <div key={seat} className="round-seat preview-seat" data-seat={seat} data-target={target||undefined} data-source={source||undefined}>
          <div className="preview-seat-frame"><Portrait index={hero.portrait}/><strong>{hero.name}</strong></div>
          <span className="preview-health" data-hand-anchor={seat}><Icon name="heart" size={12}/>{hero.hp-damage}/{hero.hp}</span>
          {(source||target) && <span className="preview-seat-label">{source?'出牌':active}</span>}
        </div>
      })}
      {!done && started && geometry && <EventFlights key={run+'-'+frame.seq} event={frame} geometry={geometry} reduced={reduced} local/>}
    </div>
    <MotionPreferenceControl placement="preview"/>
    <footer className="preview-bottom">
      <div className="preview-caption" role="status" aria-atomic="true">
        <span>{paused ? '已暂停' : done ? (reduced ? '演示结束' : '即将重播') : '对局演示'}</span><strong>{caption}</strong>
      </div>
      <div className="preview-controls">
        {!reduced && <button type="button" className="btn compact" onClick={()=>setPaused(value=>!value)}>{paused?'继续':'暂停'}</button>}
        <button type="button" className="btn compact" onClick={()=>play(card)}><Icon name="play" size={15}/>重播</button>
      </div>
    </footer>
  </InkSheet>
}
