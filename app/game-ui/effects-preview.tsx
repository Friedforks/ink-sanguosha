import { useLayoutEffect, useRef, useState } from 'react'
import { heroes } from '../../game/catalog'
import { BattleCanvas } from '../../components/battle/BattleCanvas'
import type { PixiState } from '../../engine/PixiEngineHost'
import { useCombatDirector } from './hooks/use-combat-director'
import { heroAsset } from './public-portrait'
import { InkSheet } from './ink-sheet'
import { MotionPreferenceControl, useMotionPreference } from './motion-preference'
import { useTableGeometry } from './table-geometry'
import type { TableFrame } from './table-motion'
import { Icon, Portrait } from './visuals'
import './round-table.css'
import './table-motion.css'
import './effects-preview.css'

const cards = ['杀','火杀','雷杀','南蛮入侵','万箭齐发','技能横幅','铁索传火','铁索传雷','濒死与阵亡'] as const
type PreviewCard = typeof cards[number]
type Step = {frame: TableFrame & {duration:number}; caption: string}
const actors = ['关羽','赵云','周瑜','吕蒙'].map(name => heroes.find(hero => hero.name === name)!)

// All preview inputs are examples of public table events. No room, session or private cards are needed.
function script(card: PreviewCard): Step[] {
  const group = card === '南蛮入侵' || card === '万箭齐发'
  const targets = group ? [1,2,3] : [1]
  const steps:Step[] = []
  const add = (event:Omit<TableFrame,'seq'>, caption:string) => {
    steps.push({frame:{...event,seq:steps.length+1,playId:1,duration:1100},caption})
  }
  if (card==='技能横幅') {
    add({type:'skill',from:0,to:1,label:'武圣'},'关羽发动武圣，将一张红色牌当杀使用')
    add({type:'card',stage:'start',from:0,to:1,targets:[1],label:'杀'},'关羽使用武圣转化的杀，目标是赵云')
    return steps
  }
  if (card==='铁索传火' || card==='铁索传雷') {
    const fire=card==='铁索传火', nature=fire?'fire':'thunder', element=fire?'火焰':'雷电'
    add({type:'card',stage:'start',from:0,to:1,targets:[1],label:fire?'火杀':'雷杀'},'关羽攻击横置的赵云')
    add({type:'damage',from:0,to:1,nature,amount:1,label:'伤害'},'赵云受到 1 点'+element+'伤害')
    for (const seat of [2,3]) add({type:'damage',from:0,to:seat,chainOrigin:1,nature,amount:1,label:'伤害'},
      '铁索传导至'+actors[seat].name+'，受到 1 点'+element+'伤害')
    return steps
  }
  if (card==='濒死与阵亡') {
    add({type:'damage',from:0,to:1,label:'重伤',amount:2},'赵云受到 2 点伤害，体力降至零')
    add({type:'dying',to:1,label:'濒死'},'赵云进入濒死，等待其他角色救援')
    add({type:'death',to:1,label:'阵亡'},'无人救援，赵云阵亡')
    return steps
  }
  add({type:'card',from:0,to:group?undefined:1,targets,label:card,stage:'start'},
    group ? '关羽对其他三名武将使用'+card : '关羽对赵云使用'+card)
  if (group) {
    for (const [key,seat] of targets.entries()) {
      const name = actors[seat].name
      add({type:'status',stage:'target',label:card,from:0,to:seat,targetKey:key},'轮到'+name+'响应'+card)
      if (seat !== 2) add({type:'card',stage:'response',label:card==='南蛮入侵'?'杀':'闪',from:seat,to:seat,targetKey:key},name+'打出'+(card==='南蛮入侵'?'杀':'闪')+'，响应'+card)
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

const scripts = new Map(cards.map(name=>[name,script(name)]))

function scheduleBeat(clock:{remaining:number}, next:()=>void) {
  const start=performance.now()
  const timer=window.setTimeout(next,clock.remaining)
  return ()=>{
    window.clearTimeout(timer)
    clock.remaining=Math.max(0,clock.remaining-(performance.now()-start))
  }
}

export default function EffectsPreview({close}:{close:()=>void}) {
  const [card,setCard] = useState<PreviewCard>('火杀')
  const [run,setRun] = useState(0)
  const [index,setIndex] = useState(0)
  const [paused,setPaused] = useState(false)
  const [visible,setVisible] = useState(false)
  const [started,setStarted] = useState(false)
  const clock = useRef({beat:'',remaining:0})
  const {stageRef,geometry} = useTableGeometry('effects-preview')
  const {reduced} = useMotionPreference()
  const [renderer,setRenderer] = useState<PixiState>('loading')
  const previousReduced = useRef(reduced)
  const steps = scripts.get(card)!
  const ready = !!geometry && renderer!=='loading' && renderer!=='lost'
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
    return scheduleBeat(clock.current,()=>setIndex(i=>done?0:i+1))
  },[beat,duration,ready,done,paused,reduced,visible])
  const actor=frame.from==null ? undefined : actors[frame.from]
  const director=useCombatDirector({scope:'preview/'+run,frame:!done && started ? frame : null,
    actor:actor ? {name:actor.name,faction:actor.faction,portrait:heroAsset(actor.name)+'.webp'} : undefined})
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
      <BattleCanvas currentSeat={frame.from} arrows={[]} reduced={reduced}
        chainedSeats={card.startsWith('铁索') ? [1,2,3] : []} onHostChange={director}
        paused={paused || !visible} onStateChange={setRenderer}/>
      <div className="preview-card-name" data-center-stage>{card}</div>
      {actors.map((hero,seat)=>{
        const target = targetSeats.includes(seat)
        const source = seat===frame.from && frame.stage==='start'
        const damage = steps.slice(0,index+1).reduce((sum,s)=>sum+(s.frame.type==='damage' && s.frame.to===seat ? s.frame.amount??1 : 0),0)
        const hp=card==='濒死与阵亡' && seat===1 ? Math.max(0,2-damage) : hero.hp-damage
        return <div key={seat} className="round-seat preview-seat" data-seat={seat} data-target={target||undefined} data-source={source||undefined} data-dead={card==='濒死与阵亡' && seat===1 && index>=2 || undefined}>
          <div className="preview-seat-frame"><Portrait index={hero.portrait}/><strong>{hero.name}</strong></div>
          <span className="preview-health" data-hand-anchor={seat}><Icon name="heart" size={12}/>{hp}/{hero.hp}</span>
          {(source||target) && <span className="preview-seat-label">{source?'出牌':active}</span>}
        </div>
      })}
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
