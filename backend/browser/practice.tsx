import { Suspense, useEffect, useRef, useState } from 'react'
import { act, applyCardBatch, arrangeStargaze, getDecision, view, type Game } from '../../game/engine'
import { startPractice } from '../../game/practice/setup'
import { chooseHeuristicOption } from '../../game/practice/bot'
import { challengeAct, challengeResult, lessons, startChallenge, weekly, weekOf } from '../../game/practice/challenges'
import { isCompetitive, roleCounts, tableModes } from '../../game/room-rules'
import { humanDecision } from '../../game/skill-ui'
import { Modal } from '../../app/game-ui/dialog'
import { MotionPreferenceControl, MotionPreferenceProvider, useMotionPreference } from '../../app/game-ui/motion-preference'
import { RoleNotesProvider } from '../../app/game-ui/role-notes'
import { useShellBridge } from '../../app/game-ui/shell-context'
import { Battle } from '../../app/game-ui/table'
import type { Action, Dialog, Room } from '../../app/game-ui/types'
import { Icon } from '../../app/game-ui/visuals'
import { BattleSideDrawer } from '../../components/battle/BattleSideDrawer'
import { PlatformShell } from './platform-shell'
import '../../app/game-ui/site.css'
import '../../app/game-ui/ink-surface.css'
import './practice.css'

type Challenge = (typeof lessons)[number] | ReturnType<typeof weekly>
type Strategy = 'v16' | 'onnx' | 'heuristic'
const strategyLabels: Record<Strategy,string> = { v16:'墨阵 V16 Inverse', onnx:'ONNX 模型', heuristic:'启发式智囊' }
type Run = { game: Game; memoryKey?: object; challenge?: Challenge; week?: string; choices: string[]; mode: (typeof available)[number] }
type Entry = { handle: string; turns: number; hpLoss: number; actions: number }

const available = ['identity', 'standard', 'military8', 'kingdoms', 'duel1v1', 'team2v2', 'team3v3'] as const
const names = ['你', '长明', '夕照', '飞白', '行舟', '灵均', '青崖', '疏影']
const modeDescriptions: Record<(typeof available)[number], string> = {
  standard: '纯标准五人身份局，使用标准版与 EX 共 108 张牌。',
  identity: '五人身份局，含军争篇，包含主公、忠臣、反贼与内奸，适合日常节奏与身份推理练习。',
  military8: '完整八人军争篇，启用全武将池与 160 张军争牌堆，考验大局控场与联动。',
  kingdoms: '六人国战，双将暗置与势力协同，注重亮将时机与珠联璧合。',
  duel1v1: '双人对决单挑模式，紧凑节奏下检验单将强度与手牌精算。',
  team2v2: '双人组队对抗，强调二四号位联动与集火配合。',
  team3v3: '三人统帅阵列，前锋与主帅分工明确，侧重阵型推进。',
}

function readLessons(): string[] {
  try {
    return JSON.parse(localStorage.getItem('ink-practice-lessons-1') ?? '[]')
  } catch {
    return []
  }
}

function PracticeTableView({
  run,
  tableRoom,
  board,
  outcome,
  working,
  usedModel,
  strategy,
  scoreState,
  dialog,
  setDialog,
  notice,
  setNotice,
  onReset,
  onRestart,
  onNextLesson,
  onSubmitWeekly,
  nextLesson,
  action,
  onReturnOnline,
  onlineCode,
}: {
  run: Run
  tableRoom: Room
  board: ReturnType<typeof view>
  outcome: 'win' | 'lose' | null
  working: boolean
  usedModel: boolean
  strategy: Strategy
  scoreState: string
  dialog: Dialog | null
  setDialog: (d: Dialog | null) => void
  notice: string
  setNotice: (s: string) => void
  onReset: () => void
  onRestart: () => void
  onNextLesson?: () => void
  onSubmitWeekly: () => void
  nextLesson?: (typeof lessons)[number]
  action: Action
  onReturnOnline?: () => void
  onlineCode?: string
}) {
  const { reduced } = useMotionPreference()
  const meName = tableRoom.me || '你'

  return (
    <RoleNotesProvider room={tableRoom}>
      <div className={'ink-app in-match practice-match' + (reduced ? ' reduce-motion' : '')}>
        <div className="main-col">
          <header className="topbar battle-hud practice-hud">
            <button type="button" className="hud-icon practice-back-btn" onClick={onReset} title="返回演武残局首页">
              <Icon name="back" size={16} />
              <span>返回演武场</span>
            </button>
            <span className="hud-match-name practice-badge">
              <span aria-hidden="true" className="hud-seal">
                演
              </span>
              <b>{run.challenge?.name ?? tableModes[run.mode]}</b>
              <small>{run.week ? '周赛残局' : run.challenge ? '五关教学' : `${board.players.length}人`}</small>
            </span>
            {run.challenge ? (
              <div className="practice-hud-goal" title={run.challenge.goal}>
                <span>破局目标</span>
                <strong>{run.challenge.goal}</strong>
              </div>
            ) : (
              <div className="hud-counters">
                <span>第 <b>{board.round}</b> 轮</span>
                <span>{board.phase}</span>
                <span>牌堆 <b>{board.deckCount}</b></span>
                {usedModel && strategy!=='heuristic' ? <span>{strategyLabels[strategy]} 本地推理</span> : <span>{working ? '对手思考中' : '本地演武'}</span>}
              </div>
            )}
            <div className="practice-hud-actions">
              <BattleSideDrawer game={board} />
              <div className="practice-hud-motion">
                <MotionPreferenceControl placement="table">
                  <Icon name="bolt" size={14} />
                </MotionPreferenceControl>
              </div>
              <button type="button" className="hud-icon" onClick={onRestart} title="重新开始本局演练">
                重开
              </button>
              {onReturnOnline && (
                <button type="button" className="hud-code practice-return-online" onClick={onReturnOnline}>
                  <Icon name="swords" size={13} />
                  回联机桌{onlineCode ? ` · ${onlineCode}` : ''}
                </button>
              )}
            </div>
          </header>

          <main className="main-content">
            {notice && (
              <div className="inline-error" role="status">
                {notice}
                <button type="button" aria-label="关闭提示" onClick={() => setNotice('')}>
                  <Icon name="close" size={15} />
                </button>
              </div>
            )}
            {run.challenge && outcome && (
              <section
                className={'practice-outcome-banner ' + (outcome === 'win' ? 'win' : 'lose')}
                role="status"
              >
                <div>
                  <strong>{outcome === 'win' ? '破阵成功！' : '试炼未成'}</strong>
                  <p>{run.challenge.goal}</p>
                  {scoreState && <small className="practice-score-state">{scoreState}</small>}
                </div>
                <div className="practice-outcome-actions">
                  <button type="button" className="btn paper compact" onClick={onRestart}>
                    再试一次
                  </button>
                  {run.week && outcome === 'win' && (
                    <button
                      type="button"
                      className="btn primary compact"
                      disabled={scoreState === '提交中'}
                      onClick={onSubmitWeekly}
                    >
                      提交本周成绩
                    </button>
                  )}
                  {!run.week && outcome === 'win' && nextLesson && onNextLesson && (
                    <button type="button" className="btn primary compact" onClick={onNextLesson}>
                      下一关：{nextLesson.name}
                    </button>
                  )}
                  <button type="button" className="btn compact" onClick={onReset}>
                    返回演武场
                  </button>
                </div>
              </section>
            )}
            <Suspense fallback={<div className="table-loading" role="status">正在载入演武牌桌…</div>}>
              <Battle
                room={tableRoom}
                run={action}
                open={setDialog}
                busy={false}
                copy={() => setNotice('单机演武模式无需邀请码。')}
                viewAs=""
                openReplay={() => setNotice('演武练习不上传云端回放，可点击「再来一局」继续演练。')}
              />
            </Suspense>
          </main>
        </div>

        {dialog && (
          <Modal
            key={dialog.type + '-' + dialog.index + '-' + dialog.op}
            data={dialog}
            nickname={meName}
            room={tableRoom}
            run={action}
            busy={false}
            error=""
            close={() => setDialog(null)}
          />
        )}
      </div>
    </RoleNotesProvider>
  )
}

export default function Practice() {
  const bridge = useShellBridge()
  const [run, setRun] = useState<Run | null>(null),
    [version, update] = useState(0)
  const [edition, setEdition] = useState<'classic' | 'mobile'>('mobile')
  const [mode, setMode] = useState<(typeof available)[number]>('identity'),
    [selectedStrategy, setStrategy] = useState<Strategy>('v16'),
    [fallback, setFallback] = useState(false)
  const strategy: Strategy = run && fallback ? 'heuristic' : selectedStrategy
  const [working, setWorking] = useState(false),
    [usedModel, setUsedModel] = useState(false),
    [notice, setNotice] = useState(''),
    [done, setDone] = useState(readLessons)
  const [ranking, setRanking] = useState<Entry[]>([]),
    [scoreState, setScoreState] = useState(''),
    [dialog, setDialog] = useState<Dialog | null>(null)
  const still = useRef(0),
    week = weekOf(),
    puzzle = weekly(week)

  // Invalidate in-flight inference and posted scores when the player starts another board.
  function reset(next: Run | null) {
    still.current++
    setWorking(false)
    setUsedModel(false)
    setFallback(false)
    setScoreState('')
    setNotice('')
    setDialog(null)
    setRun(next)
    update((v) => v + 1)
  }

  function playLocal() {
    const playerNames = [bridge?.authUser?.handle || '你', ...names.slice(1)]
    reset({ game: startPractice(playerNames, mode, edition), choices: [], memoryKey: {}, mode })
  }

  function lesson(challenge: Challenge, weeklyWeek?: string) {
    reset({
      game: startChallenge(challenge.id),
      choices: [],
      challenge,
      week: weeklyWeek,
      mode: 'identity',
    })
  }

  function refreshRanking() {
    fetch('/api/practice/weekly', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ entries: Entry[] }>) : null))
      .then((r) => setRanking(r?.entries ?? []))
      .catch(() => setRanking([]))
  }
  useEffect(refreshRanking, [])

  const outcome = run?.challenge ? challengeResult(run.game, run.challenge.id) : null
  const playing = run?.game,
    own = playing && getDecision(playing, 0),
    isMine = own?.seat === 0

  useEffect(() => {
    if (!run || run.challenge || run.game.winner || isMine) return
    let cancelled = false
    const controller = new AbortController()
    const serial = still.current,
      game = run.game
    const timer = setTimeout(async () => {
      const d = getDecision(game)
      if (!d) return
      setWorking(true)
      try {
        let choice: string
        if (strategy !== 'heuristic') {
          try {
            choice = strategy === 'v16'
              ? (await import('./practice-inverse')).inverseChoice(game,run.memoryKey)
              : await (await import('./practice-inference')).neuralChoice(game,controller.signal)
            if (!cancelled) setUsedModel(true)
          } catch {
            if (cancelled) return
            setFallback(true)
            setNotice(strategyLabels[strategy]+' 暂不可用，已使用启发式策略继续。')
            choice = chooseHeuristicOption(game)
          }
        } else choice = chooseHeuristicOption(game)
        if (cancelled || serial !== still.current) return
        act(game, d.seat, d.id, choice)
        update((n) => n + 1)
      } catch {
        if (!cancelled) setNotice('机器人行动失败，可点击「重开」或返回演武场。')
      } finally {
        if (!cancelled) setWorking(false)
      }
    }, 150)
    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [run, version, strategy, isMine])

  const tableAction: Action = async (op, fields = {}) => {
    if (op === 'rematch') {
      if (run?.challenge) lesson(run.challenge, run.week)
      else playLocal()
      return true
    }
    if (op === 'leave' || op === 'close') {
      reset(null)
      return true
    }
    if (op !== 'act') return true
    if (!run || !own || !isMine || outcome) return false
    const decisionId = String(fields.decisionId ?? own.id)
    const optionId = String(fields.optionId ?? '')
    try {
      if (optionId === 'cards-batch') {
        let ids: unknown = fields.cardIds
        if (typeof ids === 'string') ids = JSON.parse(ids)
        const updated = applyCardBatch(run.game, 0, decisionId, ids)
        if (!updated) {
          setNotice('选牌已失效或不符合本次要求。')
          return false
        }
        setRun((cur) => (cur ? { ...cur, game: updated } : cur))
        update((n) => n + 1)
        return true
      }
      if (optionId === 'stargaze-layout') {
        const layout = typeof fields.layout === 'string' ? JSON.parse(fields.layout) : fields.layout
        if (!arrangeStargaze(run.game, 0, decisionId, layout)) {
          setNotice('观星牌序已失效。')
          return false
        }
        update((n) => n + 1)
        return true
      }
      if (run.challenge) {
        challengeAct(run.game, run.challenge.id, optionId)
        run.choices.push(optionId)
        if (!run.week && challengeResult(run.game, run.challenge.id) === 'win') {
          const completed = [...new Set([...done, run.challenge.id])]
          setDone(completed)
          try {
            localStorage.setItem('ink-practice-lessons-1', JSON.stringify(completed))
          } catch {}
        }
      } else {
        act(run.game, 0, decisionId, optionId)
      }
      setNotice('')
      update((n) => n + 1)
      return true
    } catch {
      setNotice('操作已失效，请重新选择。')
      return false
    }
  }

  async function submit() {
    if (!run?.week) return
    const serial = still.current
    setScoreState('提交中')
    try {
      const response = await fetch('/api/practice/weekly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ week: run.week, choices: run.choices }),
      })
      const result = (await response.json()) as { error?: string }
      if (serial !== still.current) return
      setScoreState(response.ok ? '成绩已验证，已保留个人最佳' : result.error || '提交失败')
      if (response.ok) refreshRanking()
    } catch {
      if (serial === still.current) setScoreState('暂时无法连接排行榜。')
    }
  }

  const board = playing ? view(playing, 0) : null
  const meName = bridge?.authUser?.handle || '你'

  if (run && board) {
    const modeVal = run.game.mode === 'identity' && run.game.edition === 'mobile' && run.game.poolRevision === 2
      ? run.game.mode : board.mode ?? run.mode
    const tableRoom: Room = {
      code: run.week ? 'WEEK' : run.challenge ? 'DEMO' : 'SOLO',
      matchNumber: version,
      size: board.players.length,
      mode: modeVal,
      edition:board.edition,
      roleCounts: modeVal === 'kingdoms' || isCompetitive(modeVal) ? undefined : roleCounts(board.players.length),
      draftMode: board.draftMode ?? 'random',
      agentVision: 'seat',
      ruleset: board.ruleset ?? 'standard',
      host: true,
      me: meName,
      phase: !run.challenge && board.winner ? 'ended' : 'playing',
      pureAI: false,
      paused: null,
      notice: notice || undefined,
      blockedSeat: null,
      decisionDeadline: null,
      serverNow: 0,
      seats: board.players.map((p, idx) => ({
        index: idx,
        kind: idx === 0 ? 'human' : 'model',
        name: idx === 0 ? meName : p.name,
        ownerName: meName,
        mine: idx === 0,
        ...(idx > 0 ? { model: run.challenge ? '教学策略' : strategyLabels[strategy] } : {}),
      })),
      game: board.mode === modeVal ? board : { ...board, mode: modeVal },
      pendingSeat: own ? own.seat : null,
      modelPending: !!own && own.seat !== 0,
      decision: !outcome && own && isMine ? humanDecision(run.game, own) : null,
    }

    const lessonIdx = run.challenge && !run.week ? lessons.findIndex((l) => l.id === run.challenge!.id) : -1
    const nextLesson = lessonIdx >= 0 && lessonIdx + 1 < lessons.length ? lessons[lessonIdx + 1] : undefined

    return (
      <MotionPreferenceProvider>
        <PracticeTableView
          run={run}
          tableRoom={tableRoom}
          board={board}
          outcome={outcome}
          working={working}
          usedModel={usedModel}
          strategy={strategy}
          scoreState={scoreState}
          dialog={dialog}
          setDialog={setDialog}
          notice={notice}
          setNotice={setNotice}
          onReset={() => reset(null)}
          onRestart={() => (run.challenge ? lesson(run.challenge, run.week) : playLocal())}
          onNextLesson={nextLesson ? () => lesson(nextLesson) : undefined}
          onSubmitWeekly={() => void submit()}
          nextLesson={nextLesson}
          action={tableAction}
          onReturnOnline={bridge?.activeRoom ? bridge.returnToRoom : undefined}
          onlineCode={bridge?.activeRoom?.code}
        />
      </MotionPreferenceProvider>
    )
  }

  const pct = Math.round((done.length / 5) * 100)
  const nextLessonIdx = lessons.findIndex((l) => !done.includes(l.id))
  return (
    <PlatformShell
      active="practice"
      section="演武残局"
      eyebrow="兵法演武 · 单机对弈、五关试炼与周赛"
      title="演武残局"
      subtitle="自由点兵练手、闯五关教学或冲击本周残局破阵榜，全模式直入实景牌桌。"
      edition="单机演武 · 实景牌桌"
    >
      <div className="arena-grid">
        <section className="arena-poster">
          <div className="poster-band cinnabar">
            <div>
              <span className="poster-kicker">点兵演练</span>
              <h2>自由对局</h2>
            </div>
            <span className="game-tag gold">本机对弈</span>
          </div>
          <div className="poster-body">
            <div className="practice-field-group">
              <span className="practice-field-label">战阵玩法</span>
              <div className="practice-modes">
                {available.map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                    {tableModes[m]}
                  </button>
                ))}
              </div>
            </div>
            <div className="practice-field-group">
              <span className="practice-field-label">武将版本</span>
              {mode === 'team2v2' ? (
                <span>经典版 · 欢乐成双固定将池</span>
              ) : (
                <div className="practice-ai practice-editions" role="group" aria-label="武将版本">
                  <button type="button" aria-pressed={edition === 'mobile'} onClick={() => setEdition('mobile')}>
                    <span>移动版</span>
                    <small>{mode === 'duel1v1' ? '含单挑专属' : mode === 'kingdoms' ? '国战双将' : '全将池'}</small>
                  </button>
                  <button type="button" aria-pressed={edition === 'classic'} onClick={() => setEdition('classic')}>
                    <span>经典版</span>
                    <small>{mode === 'military8' ? '全将池' : mode === 'kingdoms' ? '国战双将' : mode === 'duel1v1' ? '单挑将池' : '标准将'}</small>
                  </button>
                </div>
              )}
            </div>
            <div className="practice-field-group">
              <span className="practice-field-label">敌阵智囊</span>
              <div className="practice-ai">
                <button type="button" aria-pressed={strategy==='v16'} onClick={() => setStrategy('v16')}>
                  <span>墨阵 V16 Inverse</span>
                  <small>默认 · 每席独立 · 本机推理</small>
                </button>
                <button type="button" aria-pressed={strategy==='heuristic'} onClick={() => setStrategy('heuristic')}>
                  <span>启发式策略</span>
                  <small>规则树 · 稳定</small>
                </button>
                <button type="button" aria-pressed={strategy==='onnx'} onClick={() => setStrategy('onnx')}>
                  <span>已训练 ONNX 模型</span>
                  <small>兼容旧版 · 按需加载</small>
                </button>
              </div>
            </div>
            <div className="practice-mode-desc">
              <small>战阵简述</small>
              <p>{modeDescriptions[mode]}</p>
            </div>
          </div>
          <div className="poster-foot">
            <button className="practice-primary" onClick={playLocal}>
              开始练习
            </button>
          </div>
        </section>

        <section className="arena-poster">
          <div className="poster-band jade">
            <div>
              <span className="poster-kicker">新手试炼</span>
              <h2>五关教学 · {done.length} / 5</h2>
            </div>
            <span className="game-tag jade">{pct}%</span>
          </div>
          <div className="poster-body">
            <div className="practice-progress" aria-label={`教学进度 ${pct}%`}>
              <i style={{ width: pct + '%' }} />
            </div>
            <div className="practice-lesson-list">
              {lessons.map((l, i) => {
                const isDone = done.includes(l.id)
                const pillCls = isDone ? 'lesson-pill done' : i === nextLessonIdx ? 'lesson-pill next' : 'lesson-pill'
                return (
                  <button className="practice-row" onClick={() => lesson(l)} key={l.id}>
                    <span>
                      {i + 1}　{l.name}
                    </span>
                    <span className={pillCls} aria-hidden="true">
                      {isDone ? '已破' : '挑战'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="poster-foot-note">
            <span>通关五道情景题熟悉墨阵基本法度</span>
            <b>{done.length} / 5</b>
          </div>
        </section>

        <section className="arena-poster">
          <div className="poster-band gold">
            <div>
              <span className="poster-kicker">每周残局擂台</span>
              <h2>{puzzle.name}</h2>
            </div>
            <span className="game-tag gold">{week}</span>
          </div>
          <div className="poster-body">
            <div className="practice-goal-box">
              <div className="practice-goal-label">
                <i aria-hidden="true" />
                破局条件
              </div>
              <p>{puzzle.goal}</p>
            </div>
            <div className="practice-field-group">
              <div className="practice-rank-head">
                <h3>本周通关榜</h3>
                <span className="game-muted">{ranking.length ? `共 ${ranking.length} 席` : '擂台待破'}</span>
              </div>
              {ranking.length ? (
                <div className="practice-rank-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>侠客</th>
                        <th className="num">回合</th>
                        <th className="num">失血</th>
                        <th className="num">步数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((r, i) => (
                        <tr key={i}>
                          <td>
                            {i + 1}. {r.handle}
                          </td>
                          <td className="num">{r.turns}</td>
                          <td className="num">{r.hpLoss}</td>
                          <td className="num">{r.actions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="game-muted">尚无已验证的破局成绩，等待第一位破阵者。</p>
              )}
            </div>
          </div>
          <div className="poster-foot">
            <button className="practice-primary" onClick={() => lesson(puzzle, week)}>
              开始挑战
            </button>
          </div>
        </section>
      </div>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
    </PlatformShell>
  )
}
