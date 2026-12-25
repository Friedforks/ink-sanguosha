/** Scoring is shared with paired evaluation. The original V16 decision and
 * all legality, visibility and repeat handling stay with the game adapter. */
import type { TableMode } from '../../game/room-rules'
import type { DecisionView } from '../../game/skill-ui'
import { actFeatureNames, actRows, draftFeatureNames, draftRows, type MobileRow } from './mobile-features'
import { responseMenu, type V16Adapter } from './v16-adapter'
import type { Board } from './v8-belief-features'
import type { V8Context } from './v8-core'

type Bias = Readonly<Record<string, number>>
type Linear = { w: readonly number[], margin: number }
export type LinearBias = Linear & { tags: Bias, skills: Bias }
const contexts = ['play', 'target', 'choice'] as const
type ActionContext = { version: 1, heads: Record<typeof contexts[number], LinearBias> }
type ModeWeights = {
  draft: Linear & { h: Bias, role: Readonly<Record<string, Bias>> }
  act: LinearBias & { context?: ActionContext }
}
export type MobileWeights = {
  version: 1
  run: string
  draftFeatures: readonly string[]
  actFeatures: readonly string[]
  modes: Partial<Record<TableMode, ModeWeights>>
}

const index = Object.fromEntries(actFeatureNames.map((name, i) => [name, i])) as Record<typeof actFeatureNames[number], number>
function sameSchema(keys: readonly string[], expected: readonly string[]) {
  return keys.length === expected.length && keys.every((k, i) => k === expected[i])
}
function valid(model: Linear, size: number) {
  return model.w.length === size && model.w.every(Number.isFinite) && Number.isFinite(model.margin) && model.margin >= 0
}

function exactKeys(value: unknown, names: readonly string[]) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name))
}

function validContext(context: ActionContext) {
  const bias = (map: Bias) => !!map && typeof map === 'object' && !Array.isArray(map) && Object.values(map).every(Number.isFinite)
  return exactKeys(context, ['version', 'heads']) && context.version === 1 && exactKeys(context.heads, contexts) &&
    contexts.every(key => {
      const head = context.heads[key]
      return exactKeys(head, ['w', 'margin', 'tags', 'skills']) && Array.isArray(head.w) &&
        valid(head, actFeatureNames.length) && Object.keys(head.w).length === head.w.length && bias(head.tags) && bias(head.skills)
    })
}

function validate(weights: MobileWeights) {
  if (weights.version !== 1 || !weights.run || !sameSchema(weights.draftFeatures, draftFeatureNames) ||
      !sameSchema(weights.actFeatures, actFeatureNames)) throw Error('V16 incremental feature schema mismatch')
  for (const [mode, { draft, act }] of Object.entries(weights.modes)) {
    if (act.context !== undefined && !validContext(act.context)) throw Error('Invalid V16 context weights for ' + mode)
    const terms = [draft.h, ...Object.values(draft.role), act.tags, act.skills]
    if (!valid(draft, draftFeatureNames.length) || !valid(act, actFeatureNames.length) ||
        terms.some(values => !Object.values(values).every(Number.isFinite))) {
      throw Error('Invalid V16 incremental weights for ' + mode)
    }
  }
}

export function guardDraft(b: Board, d: DecisionView, oldId: string, rows = draftRows(b, d, oldId)) {
  return b.phase !== '选将' || rows.length < 2 || !rows.some(r => r.id === oldId)
}

/** Do not reopen committed choices, undo the original emergency response,
 * change a reveal or act on a repeated prompt. */
export function guardAction(c: V8Context, oldId: string, rows = actRows(c, oldId)) {
  const { b, d } = c
  const me = b.players[d.seat]
  if (!me?.alive || me.hp <= 0 || c.repeats > 1 || rows.length < 2) return true
  const old = rows.find(r => r.id === oldId)
  if (!old || old.x[index.response] || old.x[index.rescue] || old.x[index.counter] || responseMenu(d)) return true
  if (b.players.some(p => p.alive && p.hp <= 0)) return true
  if (d.skillUI?.mode === 'stargaze' || d.skillUI?.selected.length || d.skillUI?.selectedSeats.length) return true
  if (/^(?:是否救 |是否无懈|是否为 |响应|请打出|决斗：向)|濒死|明置|观星|已选 [1-9]|选择结算方向/.test(d.prompt)) return true
  return d.options.some(o => /^(?:confirm|done|keep|both|head|deputy|direction|unit|opening|draft|faction|kgRange)(?:$|:)/.test(o.id))
}

/** Candidate guard; never remove the baseline, even on forced menus. */
export function allowAction(c: V8Context, oldId: string, row: MobileRow) {
  if (row.id === oldId) return true
  const x = row.x
  if (x[index.used] || x[index.unsafeCost] || x[index.friendlyFire] || x[index.helpEnemy] ||
      x[index.blockedSlash] || x[index.reveal] || c.used.has(row.id)) return false
  if (x[index.targetMenu] && x[index.pass] || x[index.end]) return false
  if (x[index.critical] && ((x[index.lastPeach] && !x[index.heal]) || x[index.lastDodge])) return false
  return true
}

function choose(rows: MobileRow[], oldId: string, model: Linear, bias: (r: MobileRow) => number) {
  let baseline = -Infinity, best = -Infinity, id = oldId
  for (const row of rows) {
    let score = 0
    for (let i = 0; i < model.w.length; i++) score += row.x[i] * model.w[i]
    score += bias(row)
    if (!Number.isFinite(score)) return oldId
    if (row.id === oldId) baseline = score
    if (score > best) {
      best = score
      id = row.id
    }
  }
  return Number.isFinite(baseline) && best > baseline + model.margin ? id : oldId
}

const read = (map: Bias | undefined, key: string) => map && Object.hasOwn(map, key) ? map[key] : 0

/** A missing mode leaves its original V16 branch untouched, so evaluation
 * can load one candidate at a time. Production checks the full mode set. */
export function makeAdapter(weights: MobileWeights): Required<V16Adapter> {
  validate(weights)
  return {
    draft(b, d, oldId) {
      const model = weights.modes[b.mode]?.draft
      if (!model) return oldId
      const rows = draftRows(b, d, oldId)
      if (guardDraft(b, d, oldId, rows)) return oldId
      const role = b.players[d.seat].role
      const byRole = role && Object.hasOwn(model.role, role) ? model.role[role] : undefined
      return choose(rows, oldId, model, r => read(model.h, r.hero) + read(byRole, r.hero))
    },
    act(c, oldId) {
      const model = weights.modes[c.b.mode]?.act
      if (!model) return oldId
      const rows = actRows(c, oldId)
      if (guardAction(c, oldId, rows)) return oldId
      let eligible = rows.filter(r => allowAction(c, oldId, r))
      let head: LinearBias = model
      if (model.context) {
        // A card's value as a play does not imply its value as a payment.
        // Keep recast and optional costs on the same side of the decision
        // as the baseline, including when that baseline is a skill.
        const menu = rows[0].x
        if (menu[index.discard]) return oldId
        const kind = menu[index.play] ? 'play' : menu[index.targetMenu] ? 'target' : 'choice'
        const locked = ({ x }: MobileRow) => x[index.recast] || (kind === 'choice' && (x[index.cost] || x[index.payEquip]))
        const old = eligible.find(r => r.id === oldId)
        if (!old || locked(old)) return oldId
        eligible = eligible.filter(r => !locked(r))
        head = model.context.heads[kind]
      }
      return choose(eligible, oldId, head,
        r => read(head.tags, r.tag) + read(head.skills, r.hero + '|' + r.tag))
    },
  }
}
