import { lazy, Suspense } from 'react'
import { DecisionActionBar } from '../../components/battle/DecisionActionBar'
import { KingdomDraft } from './kingdom-table'
import { BatchProgress, type CardBatch } from './multi-card-picker'
import { isRecast, optionCard } from './player-cards'
import { HarvestChoice } from './reveal-tray'
import { skillOwnsOption } from './skill-controls'
import type { Action, Decision, Player, Room } from './types'

const SkillChoices = lazy(() => import('../../components/battle/BottomCommandDeck')
  .then(module => ({ default:module.CommandDecisionControls })))

type Props = {
  room: Room
  player: Player
  decision: Decision
  batch: CardBatch | null
  seconds: number | null
  busy: boolean
  act: (id:string) => void
  run: Action
}

export function TableDecision({ room, player, decision, batch, seconds, busy, act, run }: Props) {
  const game = room.game!
  const hand = new Set(player.hand?.map(card => card.id))
  const ui = decision.skillUI
  const rejudge = ui?.mode === 'choose' && !!ui.revealed.length &&
    decision.options.some(option => option.id === 'pass' && option.label === '保留判定牌')
  const targets = decision.options.filter(option => option.targetSeat !== undefined)
  const others = batch ? [] : decision.options.filter(option => {
    if (option.targetSeat !== undefined) return false
    if (targets.length && isRecast(option)) return true
    if (option.id === 'longhun:闪' || rejudge && option.id === 'pass') return true
    const id = optionCard(option)
    return (id === undefined || !hand.has(id)) && !skillOwnsOption(decision, option)
  })
  const kingdomDraft = game.kingdomCandidates && decision.options[0]?.id.startsWith('kgHero:')
  const harvest = decision.prompt.startsWith('五谷丰登') && others.some(option => option.id.startsWith('pick:'))
  const grouped = harvest || others.length > 3
  const otherZones = batch?.meta.cards.some(card => !hand.has(card.id))
  const skills = batch ? otherZones || !!ui?.selected.length :
    ui && (ui.mode !== 'menu' || decision.options.some(option => !!option.skillName))
  const hasPanel = kingdomDraft || grouped || targets.length > 0 || skills
  const panelLabel = kingdomDraft ? '选择武将' : rejudge ? '改判选项' : harvest ? '选择亮牌' : ui?.mode === 'stargaze' ? '观星排牌' :
    otherZones ? '可选牌区' : targets.length ? '目标与选项' : ui?.mode === 'menu' && skills ? '发动技能' :
      ui?.name || '查看选项'
  const title = batch ? (ui?.name || decision.prompt.split(/[·：（(]/)[0].trim()) : decision.prompt
  function optionButtons(options:Decision['options']) {
    if (!options.length) return null
    return <div className="decision-options">{options.map(option =>
      <button key={option.id} type="button" data-target-choice={option.targetSeat !== undefined || undefined}
        disabled={busy} onClick={() => act(option.id)}>
        {harvest && option.id.startsWith('pick:')
          ? <HarvestChoice rows={game.reveals ?? []} id={option.id} label={option.label}/>
          : isRecast(option) && targets.length ? '重铸 · 摸一张牌'
          : option.id === 'longhun:闪' ? '龙魂 · 用梅花打出闪' : option.label}
      </button>)}</div>
  }
  const panel = hasPanel ? <>
    {kingdomDraft ? <KingdomDraft names={game.kingdomCandidates!} decision={decision} busy={busy} act={act}/> : <>
      {optionButtons(targets)}
      {grouped && optionButtons(others)}
      {skills && <Suspense fallback={<p role="status">正在载入操作…</p>}>
        <SkillChoices room={room} player={player} decision={rejudge ? { ...decision, options:decision.options.filter(option => option.id !== 'pass') } : decision}
          batch={batch} busy={busy} act={act} run={run}/>
      </Suspense>}
    </>}
  </> : undefined

  return <DecisionActionBar title={title} seconds={seconds} panelLabel={panelLabel} panel={panel}
    initiallyOpen={!!(kingdomDraft || grouped || otherZones || ui && ui.mode !== 'menu' && !rejudge && !targets.length && !batch)}>
    {batch && <BatchProgress batch={batch} hint={ui?.name === '龙魂' && batch.meta.min === 1 &&
      (batch.meta.cards[0]?.effectiveSuit ?? batch.meta.cards[0]?.suit) === '梅花'
      ? batch.meta.max === 1 ? '点一张梅花，打出龙魂闪。' : '一张梅花就能打出闪。选两张时，再从当前回合角色的牌中弃置一张（如有）。'
      : undefined}/>}
    {!grouped && !kingdomDraft && optionButtons(others)}
  </DecisionActionBar>
}

