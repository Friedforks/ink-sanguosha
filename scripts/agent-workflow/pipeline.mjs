import {appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Only this synthetic problem can leave the machine. Never insert issue bodies or repo files in prompts.
const task = 'Clamp a finite percentage x to [0, 100], preserving fractions inside the range.'
const syntax = 'JSON expression grammar: an expression is "x", a finite JSON number, or an array ["min" or "max", expression, expression]. No JavaScript, no markdown.'
const golden = [-120, -0.25, 0, 0.125, 49.75, 100, 100.5, 350]

export function interpret(expr, x, depth = 0) {
  if (depth > 8 || !Number.isFinite(x)) throw new Error('Invalid expression input or depth')
  if (expr === 'x') return x
  if (Number.isFinite(expr)) return expr
  if (!Array.isArray(expr) || expr.length !== 3 || !['min', 'max'].includes(expr[0])) throw new Error('Invalid expression instruction')
  const a = interpret(expr[1], x, depth + 1), b = interpret(expr[2], x, depth + 1)
  return expr[0] === 'min' ? Math.min(a, b) : Math.max(a, b)
}

function verify(expr, inputs) {
  return inputs.every(x => interpret(expr, x) === (x < 0 ? 0 : x > 100 ? 100 : x))
}

function jsonText(text) {
  const match = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(text.trim())
  return JSON.parse(match ? match[1] : text)
}

export async function runIssue(number, {getIssue, callRole, root}) {
  const issue = await getIssue(number)
  if (!Number.isSafeInteger(number) || number < 1 || Number(issue.number) !== number || !/^[0-9a-f]{64}$/.test(issue.scope)) throw new Error('Invalid issue scope')
  if (!issue.approved) return {status: 'waiting', url: issue.url, approval: issue.approval}
  if (!/^[1-9]\d{0,19}$/.test(String(issue.approvalId))) throw new Error('Missing approval evidence')
  const dir = join(root, `issue-${number}`, issue.scope)
  mkdirSync(dir, {recursive: true})
  const done = join(dir, 'verified.json'), lock = join(dir, 'running.lock')
  if (existsSync(done)) return JSON.parse(readFileSync(done, 'utf8'))
  mkdirSync(lock) // Exclusive across processes, including different approvals for this scope.
  const attempt = join(dir, `approval-${issue.approvalId}`)
  const log = event => appendFileSync(join(attempt, 'events.jsonl'), JSON.stringify({at: new Date().toISOString(), ...event}) + '\n')
  const models = []
  let started = false, stage = 'approval'
  try {
    if (existsSync(done)) return JSON.parse(readFileSync(done, 'utf8'))
    if (existsSync(attempt)) throw new Error('This approval was already used; inspect its audit before providing a new approval.')
    mkdirSync(attempt)
    started = true
    log({stage, issue: number, approvalId: issue.approvalId, scope: issue.scope})
    const recheck = async () => {
      const latest = await getIssue(number)
      if (!latest.approved || latest.scope !== issue.scope || String(latest.approvalId) !== String(issue.approvalId)) throw new Error('Issue scope or human approval changed')
    }
    const ask = async (role, prompt) => {
      stage = role
      const {text, model} = await callRole(role, prompt)
      if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('Missing or excessive stage output')
      models.push({role, model})
      log({stage, model})
      return text.trim()
    }
    const plan = await ask('main', `${task} Give a one-sentence implementation plan and acceptance criterion (under 220 characters).`)
    const spec = await ask('documentation', `${task} The planner says: ${plan}\nSummarize the boundary and fraction cases for the coder in one sentence, under 220 characters.`)
    await recheck()
    const expr = jsonText(await ask('code', `${task}\nPlan: ${plan}\nSpecification: ${spec}\n${syntax} Return only the JSON expression.`))
    interpret(expr, 0) // Reject anything outside the small language before forwarding or storing.
    const program = JSON.stringify(expr)
    writeFileSync(join(attempt, 'program.json'), program + '\n', {flag: 'wx'})
    const review = await ask('review', `${task}\n${syntax}\nCandidate: ${program}\nDoes it satisfy the specification for all finite x? Reply exactly PASS or BLOCK.`)
    if (review !== 'PASS') throw new Error('Review did not pass')
    const inputs = jsonText(await ask('tester', `${task}\nCandidate: ${program}\nReturn only a JSON array of 4 to 8 finite numeric test inputs, including one below 0, one above 100 and one interior fraction.`))
    if (!Array.isArray(inputs) || inputs.length < 4 || inputs.length > 8 || !inputs.every(Number.isFinite) || !inputs.some(x => x < 0) || !inputs.some(x => x > 100) || !inputs.some(x => x > 0 && x < 100 && !Number.isInteger(x))) throw new Error('Tester did not cover all required cases')
    stage = 'verify'
    const cases = [...new Set([...golden, ...inputs])]
    if (verify('x', golden) || !verify(expr, cases)) throw new Error('Local acceptance tests failed')
    log({stage, baseline: 'failed', candidate: 'passed', cases})
    await ask('main', `${task}\nCandidate: ${program}. Independent review passed. The trusted local interpreter verified ${cases.length} cases. Summarize the result in one short sentence.`)
    stage = 'final-approval'
    await recheck()
    const result = {status: 'verified', issue: number, url: issue.url, scope: issue.scope, approvalId: issue.approvalId, models, cases: cases.length, artifact: join(attempt, 'program.json')}
    writeFileSync(done, JSON.stringify(result, null, 2) + '\n', {flag: 'wx'})
    return result
  } catch (error) {
    if (started) log({stage, status: 'failed'})
    throw error
  } finally {
    rmdirSync(lock)
  }
}
