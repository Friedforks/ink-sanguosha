// Fixed, minimal GitHub bridge for the synthetic workflow issue.
//
// Safety model:
// - Only one fixed repository and one fixed synthetic task are addressable.
// - The only mutating gh command is `issue create`; this module never comments,
//   approves, labels, closes, pushes, or opens pull requests on the user's behalf.
// - The repository owner's approval must be an exact comment on an OPEN, unmodified
//   synthetic issue. A SHA-256 scope binds the normalized task content, repository,
//   and issue number.
// - GitHub is read through the gh CLI with an explicit host, repository, timeout,
//   and bounded pagination. Reads never return the real issue body or comments.
// - Creation is serialized with a local exclusive lock and fails closed on any
//   ambiguity. Tests may inject a gh runner; production always uses the real gh.

import {spawn} from 'node:child_process'
import {createHash, randomUUID} from 'node:crypto'
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export const REPO_OWNER = 'Friedforks'
export const REPO_NAME = 'ink-sanguosha'
export const REPO = `${REPO_OWNER}/${REPO_NAME}`
export const REPO_HOST = 'github.com'
export const TASK_TITLE = 'implement clamp percentage x to [0,100] incl decimals, no game source'
export const TASK_BODY = TASK_TITLE
export const TASK_URL = `https://${REPO_HOST}/${REPO}`

const API_REPO = `repos/${REPO}`
const ISSUE_PAGE_SIZE = 100
const COMMENT_PAGE_SIZE = 100
const MAX_ISSUE_PAGES = 20
const MAX_COMMENT_PAGES = 10
const READ_ATTEMPTS = 3
const READ_RETRY_DELAY_MS = 150
const DEFAULT_TIMEOUT_MS = 15_000
const MAX_OUTPUT_BYTES = 1024 * 1024
const SCOPE_VERSION = 1
const PUBLISHED_STATE_FILE = 'published-issue.json'
const CREATE_ATTEMPT_FILE = 'create-attempt.json'
const PUBLISHED_STATE_VERSION = 1
const DEFINITIVE_READ_ERRORS = new Set([
  'INVALID_ISSUE',
  'ISSUE_NUMBER_MISMATCH',
  'ISSUE_IS_PULL_REQUEST',
  'ISSUE_NOT_OPEN',
  'ISSUE_MODIFIED',
  'PAGINATION_LIMIT',
])
const EXPECTED_TITLE = normalizeIssueText(TASK_TITLE)
const EXPECTED_BODY = normalizeIssueText(TASK_BODY)
const DEFAULT_STATE_DIR = fileURLToPath(new URL('../../.agents/workflow/', import.meta.url))

export class WorkflowGithubError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'WorkflowGithubError'
    this.code = code
  }
}

function fail(code, message, options) {
  throw new WorkflowGithubError(code, message, options)
}

/**
 * Normalize text before hashing or comparing it. This only removes transport
 * noise (CRLF and outer whitespace) and applies Unicode NFC; it never collapses
 * meaningful interior content.
 */
export function normalizeIssueText(value) {
  if (typeof value !== 'string') return null
  return value.replace(/\r\n?/g, '\n').normalize('NFC').trim()
}

export function parseIssueNumber(value) {
  if (typeof value === 'number') {
    if (Number.isSafeInteger(value) && value > 0) return value
  } else if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
    const parsed = Number(value)
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed
  }
  fail('INVALID_ISSUE_NUMBER', 'issue number must be a positive integer')
}

export function issueScope(number) {
  const issueNumber = parseIssueNumber(number)
  const canonical = JSON.stringify({
    version: SCOPE_VERSION,
    host: REPO_HOST,
    repo: REPO,
    number: issueNumber,
    title: EXPECTED_TITLE,
    body: EXPECTED_BODY,
  })
  return createHash('sha256').update(canonical, 'utf8').digest('hex')
}

export function approvalComment(number) {
  return `approve ${issueScope(number)}`
}

export function issueUrl(number) {
  return `${TASK_URL}/issues/${parseIssueNumber(number)}`
}

function optionsOf(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function stateDirOf(options) {
  return path.resolve(options.stateDir || DEFAULT_STATE_DIR)
}

function acquireCreateLock(directory) {
  const lockPath = path.join(directory, 'create.lock')
  const token = randomUUID()
  let fd
  try {
    mkdirSync(directory, {recursive: true, mode: 0o700})
    fd = openSync(lockPath, 'wx', 0o600)
    writeSync(fd, `${token}\n`, null, 'utf8')
  } catch (error) {
    if (fd !== undefined) {
      try { closeSync(fd) } catch {}
    }
    if (error && error.code === 'EEXIST') {
      fail('CREATE_LOCKED', 'another createIssue call holds the local exclusive lock')
    }
    fail('CREATE_LOCK_UNAVAILABLE', 'could not establish the local exclusive lock', {cause: error})
  }
  try { closeSync(fd) } catch {}

  return () => {
    try {
      if (readFileSync(lockPath, 'utf8').trim() === token) unlinkSync(lockPath)
    } catch {
      // Releasing is best effort. A lingering lock makes the next call fail closed.
    }
  }
}

function retryDelay(options) {
  return Number.isSafeInteger(options.readRetryDelayMs) && options.readRetryDelayMs >= 0
    ? options.readRetryDelayMs
    : READ_RETRY_DELAY_MS
}

async function withReadRetries(operation, options) {
  let lastError
  for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
    try {
      return await operation()
    } catch (error) {
      if (error instanceof WorkflowGithubError && DEFINITIVE_READ_ERRORS.has(error.code)) throw error
      lastError = error
      if (attempt < READ_ATTEMPTS) {
        const wait = retryDelay(options)
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
      }
    }
  }
  throw lastError
}

function publishedStatePath(directory) {
  return path.join(directory, PUBLISHED_STATE_FILE)
}

function readPublishedState(directory) {
  let raw
  try {
    raw = readFileSync(publishedStatePath(directory), 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    fail('STATE_UNAVAILABLE', 'could not read the local published-issue record', {cause: error})
  }

  let state
  try {
    state = JSON.parse(raw)
  } catch {
    fail('STATE_CORRUPT', 'the local published-issue record is not valid JSON')
  }
  if (
    !state ||
    typeof state !== 'object' ||
    Array.isArray(state) ||
    state.version !== PUBLISHED_STATE_VERSION ||
    state.host !== REPO_HOST ||
    state.repo !== REPO ||
    typeof state.url !== 'string'
  ) {
    fail('STATE_CORRUPT', 'the local published-issue record is invalid')
  }

  let number
  try {
    number = parseIssueNumber(state.number)
  } catch {
    fail('STATE_CORRUPT', 'the local published-issue record has an invalid issue number')
  }
  if (state.url !== issueUrl(number)) {
    fail('STATE_CORRUPT', 'the local published-issue record has an invalid issue URL')
  }
  return {number, url: state.url}
}

function persistPublishedState(directory, known) {
  const file = publishedStatePath(directory)
  const existing = readPublishedState(directory)
  if (existing !== null) {
    if (existing.number === known.number && existing.url === known.url) return
    fail('STATE_CONFLICT', 'the local published-issue record points at a different issue')
  }

  const body = `${JSON.stringify({
    version: PUBLISHED_STATE_VERSION,
    host: REPO_HOST,
    repo: REPO,
    number: known.number,
    url: known.url,
  })}\n`
  const temporary = path.join(directory, `.published-${process.pid}-${randomUUID()}.tmp`)
  try {
    mkdirSync(directory, {recursive: true, mode: 0o700})
    writeFileSync(temporary, body, {encoding: 'utf8', mode: 0o600})
    renameSync(temporary, file)
  } catch (error) {
    try { unlinkSync(temporary) } catch {}
    const detail = new WorkflowGithubError(
      'STATE_UNAVAILABLE',
      `could not persist the local published-issue record; known issue: ${known.url}`,
      {cause: error},
    )
    detail.number = known.number
    detail.url = known.url
    throw detail
  }
}

function createAttemptPath(directory) {
  return path.join(directory, CREATE_ATTEMPT_FILE)
}

function hasCreateAttempt(directory) {
  try {
    readFileSync(createAttemptPath(directory), 'utf8')
    return true
  } catch (error) {
    if (error && error.code === 'ENOENT') return false
    fail('STATE_UNAVAILABLE', 'could not inspect the local create-attempt record', {cause: error})
  }
}

function markCreateAttempt(directory) {
  try {
    mkdirSync(directory, {recursive: true, mode: 0o700})
    writeFileSync(
      createAttemptPath(directory),
      `${JSON.stringify({
        version: PUBLISHED_STATE_VERSION,
        host: REPO_HOST,
        repo: REPO,
        nonce: randomUUID(),
      })}\n`,
      {encoding: 'utf8', mode: 0o600, flag: 'wx'},
    )
  } catch (error) {
    fail('STATE_UNAVAILABLE', 'could not record the local create attempt', {cause: error})
  }
}

function clearCreateAttempt(directory) {
  try {
    unlinkSync(createAttemptPath(directory))
  } catch {
    // A published-issue record remains authoritative, so a stale attempt marker
    // can only make future calls more conservative.
  }
}

function uncertain(code, message, known) {
  const error = new WorkflowGithubError(code, `${message}; known issue: ${known.url}`)
  error.number = known.number
  error.url = known.url
  return error
}

function attachKnown(error, known) {
  if (error instanceof Error && error.number === undefined) error.number = known.number
  if (error instanceof Error && error.url === undefined) error.url = known.url
  return error
}

function redact(value) {
  return String(value)
    .replace(/github_pat_[A-Za-z0-9_]{20,}/g, '[REDACTED]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 600)
}

function ghFailure(stderr) {
  const detail = redact(stderr || '').trim()
  fail('GH_FAILED', detail ? `gh command failed: ${detail}` : 'gh command failed')
}

function defaultRunGh(args, settings) {
  const timeoutMs = settings && Number.isSafeInteger(settings.timeoutMs) && settings.timeoutMs > 0
    ? settings.timeoutMs
    : DEFAULT_TIMEOUT_MS
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn('gh', args, {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      reject(new WorkflowGithubError('GH_SPAWN_FAILED', 'could not start gh', {cause: error}))
      return
    }

    let stdout = ''
    let stderr = ''
    let settled = false
    let timer
    let stdoutBytes = 0
    let stderrBytes = 0

    const finish = (fn, value) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      fn(value)
    }
    const stop = (error) => {
      try { child.kill('SIGKILL') } catch {}
      finish(reject, error)
    }

    timer = setTimeout(() => {
      stop(new WorkflowGithubError('GH_TIMEOUT', `gh timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdoutBytes += Buffer.byteLength(chunk)
      if (stdoutBytes > MAX_OUTPUT_BYTES) {
        stop(new WorkflowGithubError('GH_OUTPUT_LIMIT', 'gh output exceeded the safety limit'))
        return
      }
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderrBytes += Buffer.byteLength(chunk)
      if (stderrBytes <= MAX_OUTPUT_BYTES) stderr += chunk
    })
    child.on('error', (error) => {
      finish(reject, new WorkflowGithubError('GH_SPAWN_FAILED', 'could not run gh', {cause: error}))
    })
    child.on('close', (code, signal) => {
      if (code === 0) {
        finish(resolve, stdout)
      } else {
        const suffix = signal ? ` (signal ${signal})` : ''
        finish(reject, new WorkflowGithubError(
          'GH_FAILED',
          redact(stderr).trim() || `gh exited with code ${code ?? 'unknown'}${suffix}`,
        ))
      }
    })
  })
}

async function runGh(args, options) {
  const timeoutMs = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_TIMEOUT_MS
  const runner = typeof options.runGh === 'function' ? options.runGh : defaultRunGh
  let output
  try {
    output = await runner(args, {timeoutMs})
  } catch (error) {
    if (error instanceof WorkflowGithubError) throw error
    ghFailure(error instanceof Error ? error.message : String(error))
  }
  if (typeof output === 'string') return output
  if (output && typeof output.stdout === 'string') return output.stdout
  fail('GH_INVALID_OUTPUT', 'gh runner returned no usable stdout')
}

function parseJson(raw, label) {
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    fail('GH_INVALID_JSON', `gh returned invalid JSON for ${label}`)
  }
  return value
}

async function apiGet(endpoint, options) {
  const raw = await runGh(
    ['api', '--hostname', REPO_HOST, '--method', 'GET', endpoint],
    options,
  )
  return parseJson(raw, 'GitHub API response')
}

function validateSyntheticIssue(issue, expectedNumber) {
  if (!issue || typeof issue !== 'object' || Array.isArray(issue)) {
    fail('INVALID_ISSUE', 'GitHub returned an invalid issue payload')
  }

  let number
  try {
    number = parseIssueNumber(issue.number)
  } catch {
    fail('INVALID_ISSUE', 'GitHub returned an issue without a valid number')
  }
  if (expectedNumber !== undefined && number !== expectedNumber) {
    fail('ISSUE_NUMBER_MISMATCH', 'GitHub returned a different issue number')
  }

  if (issue.pull_request !== undefined && issue.pull_request !== null) {
    fail('ISSUE_IS_PULL_REQUEST', 'the requested issue is a pull request')
  }
  if (typeof issue.state !== 'string' || issue.state.toUpperCase() !== 'OPEN') {
    fail('ISSUE_NOT_OPEN', 'the synthetic issue is not open')
  }

  const title = normalizeIssueText(issue.title)
  const body = normalizeIssueText(issue.body)
  if (title !== EXPECTED_TITLE || body !== EXPECTED_BODY) {
    fail('ISSUE_MODIFIED', 'the issue does not exactly match the fixed synthetic task')
  }

  const url = issueUrl(number)
  if (typeof issue.html_url === 'string' && issue.html_url !== url) {
    fail('ISSUE_MODIFIED', 'the issue URL does not match the fixed repository and number')
  }
  return {number, url}
}

function isSyntheticCandidate(issue) {
  if (!issue || typeof issue !== 'object' || Array.isArray(issue)) return false
  return normalizeIssueText(issue.title) === EXPECTED_TITLE ||
    normalizeIssueText(issue.body) === EXPECTED_BODY
}

async function listAllIssues(options) {
  const issues = []
  for (let page = 1; page <= MAX_ISSUE_PAGES; page++) {
    const endpoint = `${API_REPO}/issues?state=all&sort=created&direction=asc` +
      `&per_page=${ISSUE_PAGE_SIZE}&page=${page}`
    const payload = await apiGet(endpoint, options)
    if (!Array.isArray(payload)) fail('GH_INVALID_PAYLOAD', 'GitHub returned an invalid issue list')
    if (payload.length > ISSUE_PAGE_SIZE) {
      fail('GH_INVALID_PAYLOAD', 'GitHub returned an oversized issue page')
    }
    issues.push(...payload)
    if (payload.length < ISSUE_PAGE_SIZE) return issues
    if (page === MAX_ISSUE_PAGES) {
      fail('PAGINATION_LIMIT', 'issue pagination reached the safety limit; refusing to guess')
    }
  }
  fail('PAGINATION_LIMIT', 'issue pagination reached the safety limit; refusing to guess')
}

async function fetchIssue(number, options) {
  const payload = await apiGet(`${API_REPO}/issues/${number}`, options)
  return validateSyntheticIssue(payload, number)
}

function parseCreatedIssueUrl(stdout) {
  const output = String(stdout).trim()
  const match = /^https:\/\/github\.com\/Friedforks\/ink-sanguosha\/issues\/([1-9][0-9]*)$/.exec(output)
  if (!match) {
    fail('CREATE_UNCERTAIN', 'gh issue create did not return one unambiguous synthetic issue URL')
  }
  const number = parseIssueNumber(match[1])
  return {number, url: issueUrl(number)}
}

async function adoptCreateAttempt(directory, options) {
  const issues = await withReadRetries(() => listAllIssues(options), options)
  const matches = issues.filter(isSyntheticCandidate)
  if (matches.length > 1) {
    fail('ISSUE_AMBIGUOUS', 'a prior create attempt is now ambiguous; refusing to create again')
  }
  if (matches.length === 0) {
    throw new WorkflowGithubError(
      'CREATE_UNCERTAIN_PENDING',
      'a prior gh issue create may have succeeded but no issue URL is known yet; refusing to POST again',
    )
  }
  const adopted = validateSyntheticIssue(matches[0])
  persistPublishedState(directory, adopted)
  clearCreateAttempt(directory)
  return adopted
}

async function verifyKnownIssue(known, options) {
  try {
    return await withReadRetries(() => fetchIssue(known.number, options), options)
  } catch (error) {
    const definitive = error instanceof WorkflowGithubError && DEFINITIVE_READ_ERRORS.has(error.code)
    if (definitive) throw attachKnown(error, known)

    // The direct endpoint can briefly lag after creation. A list read is an
    // independent read-only check and may already expose the same issue.
    let issues = null
    try {
      issues = await withReadRetries(() => listAllIssues(options), options)
    } catch {
      // Fall through to a known-URL uncertainty below.
    }
    if (issues !== null) {
      const matches = issues.filter(isSyntheticCandidate)
      if (matches.length > 1) {
        throw uncertain('ISSUE_AMBIGUOUS', 'more than one synthetic issue is visible', known)
      }
      if (matches.length === 1) {
        let found
        try {
          found = validateSyntheticIssue(matches[0])
        } catch (validationError) {
          throw attachKnown(validationError, known)
        }
        if (found.number === known.number) return found
        throw uncertain('ISSUE_AMBIGUOUS', 'a different synthetic issue is visible', known)
      }
    }
    throw uncertain('CREATE_UNCERTAIN', 'the created issue could not be read back yet', known)
  }
}

async function assertNoOtherSyntheticIssue(known, options) {
  let issues
  try {
    issues = await withReadRetries(() => listAllIssues(options), options)
  } catch {
    // A direct read already verified this issue. A missing list row must not turn
    // a known successful creation into a false failure.
    return
  }
  const matches = issues.filter(isSyntheticCandidate)
  if (matches.length > 1) {
    throw uncertain('ISSUE_AMBIGUOUS', 'more than one synthetic issue is visible', known)
  }
  if (matches.length === 1) {
    let found
    try {
      found = validateSyntheticIssue(matches[0])
    } catch (validationError) {
      throw attachKnown(validationError, known)
    }
    if (found.number !== known.number) {
      throw uncertain('ISSUE_AMBIGUOUS', 'a different synthetic issue is visible', known)
    }
  }
  // Zero matches means GitHub's list read is lagging the direct issue read.
}

function approvalTimestamp(comment) {
  if (!comment || typeof comment !== 'object' || Array.isArray(comment)) return null
  const created = comment.created_at
  const updated = comment.updated_at
  if (typeof created !== 'string' || typeof updated !== 'string') return null
  if (created === '' || created !== updated) return null
  const timestamp = Date.parse(created)
  // GitHub always emits ISO timestamps. If a fixture or future response uses a
  // different but equal string, retain the unedited equality guarantee and use
  // comment id as the ordering fallback.
  return Number.isFinite(timestamp) ? timestamp : 0
}

function parseApprovalId(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
    const parsed = Number(value)
    if (Number.isSafeInteger(parsed) && parsed > 0) return value
  }
  fail('INVALID_APPROVAL_ID', 'the owner approval comment has no valid GitHub comment id')
}

function isOwnerApproval(comment, approval) {
  if (approvalTimestamp(comment) === null) return false
  const user = comment.user
  if (!user || typeof user !== 'object' || Array.isArray(user)) return false
  if (user.login !== REPO_OWNER) return false
  if (user.type !== 'User') return false
  if (typeof user.login === 'string' && /\[bot\]$/i.test(user.login)) return false
  return typeof comment.body === 'string' && comment.body === approval
}

async function findApproval(number, approval, options) {
  let latest = null
  for (let page = 1; page <= MAX_COMMENT_PAGES; page++) {
    const endpoint = `${API_REPO}/issues/${number}/comments` +
      `?per_page=${COMMENT_PAGE_SIZE}&page=${page}`
    const payload = await apiGet(endpoint, options)
    if (!Array.isArray(payload)) fail('GH_INVALID_PAYLOAD', 'GitHub returned an invalid comment list')
    if (payload.length > COMMENT_PAGE_SIZE) {
      fail('GH_INVALID_PAYLOAD', 'GitHub returned an oversized comment page')
    }
    for (const comment of payload) {
      if (!isOwnerApproval(comment, approval)) continue
      const id = parseApprovalId(comment.id)
      const at = approvalTimestamp(comment)
      if (at === null) continue
      const numericId = Number(id)
      if (
        latest === null ||
        at > latest.at ||
        (at === latest.at && numericId > latest.numericId)
      ) {
        latest = {id, at, numericId}
      }
    }
    if (payload.length < COMMENT_PAGE_SIZE) return latest?.id ?? null
    if (page === MAX_COMMENT_PAGES) {
      fail('PAGINATION_LIMIT', 'comment pagination reached the safety limit; refusing to guess')
    }
  }
  return latest?.id ?? null
}

/**
 * Create the fixed synthetic issue, or return the single already-existing exact
 * synthetic issue. Closed, edited, ambiguous, concurrent, or otherwise uncertain
 * states fail closed. This only ever runs `gh issue create` plus read commands.
 */
export async function createIssue(options) {
  const opts = optionsOf(options)
  const directory = stateDirOf(opts)
  const release = acquireCreateLock(directory)
  try {
    // Once an issue has been published, this record is the single source of
    // truth. We may only read it back; we must never POST a second issue even if
    // GitHub reads are temporarily incomplete.
    const published = readPublishedState(directory)
    if (published !== null) {
      clearCreateAttempt(directory)
      const verified = await verifyKnownIssue(published, opts)
      await assertNoOtherSyntheticIssue(verified, opts)
      return {
        number: verified.number,
        url: verified.url,
        approval: approvalComment(verified.number),
      }
    }

    if (hasCreateAttempt(directory)) {
      const adopted = await adoptCreateAttempt(directory, opts)
      return {
        number: adopted.number,
        url: adopted.url,
        approval: approvalComment(adopted.number),
      }
    }

    const before = await withReadRetries(() => listAllIssues(opts), opts)
    const candidates = before.filter(isSyntheticCandidate)
    if (candidates.length > 1) {
      fail('ISSUE_AMBIGUOUS', 'more than one synthetic issue exists; refusing to choose or create')
    }
    if (candidates.length === 1) {
      const existing = validateSyntheticIssue(candidates[0])
      persistPublishedState(directory, existing)
      return {
        number: existing.number,
        url: existing.url,
        approval: approvalComment(existing.number),
      }
    }

    markCreateAttempt(directory)
    const stdout = await runGh(
      [
        'issue', 'create',
        '--repo', `${REPO_HOST}/${REPO}`,
        '--title', TASK_TITLE,
        '--body', TASK_BODY,
      ],
      opts,
    )
    const created = parseCreatedIssueUrl(stdout)

    // Persist before any verification read. If a later read is uncertain, the
    // caller still gets the known URL and the next invocation can only re-read.
    persistPublishedState(directory, created)
    clearCreateAttempt(directory)
    const verified = await verifyKnownIssue(created, opts)
    await assertNoOtherSyntheticIssue(verified, opts)
    return {
      number: verified.number,
      url: verified.url,
      approval: approvalComment(verified.number),
    }
  } finally {
    release()
  }
}

/**
 * Read the fixed synthetic issue and look for an exact approval comment written
 * by the real GitHub owner. The result contains only workflow metadata; the real
 * issue body and comment text never flow back to the caller/model.
 *
 * @returns {Promise<{number:number,url:string,approval:string,approved:boolean,scope:string,approvalId:(number|string|undefined)}>}
 */
export async function getIssue(number, options) {
  const opts = optionsOf(options)
  const requested = parseIssueNumber(number)
  const issue = await fetchIssue(requested, opts)
  const scope = issueScope(requested)
  const approval = approvalComment(requested)
  const approvalId = await findApproval(requested, approval, opts)
  const result = {
    number: issue.number,
    url: issue.url,
    approval,
    approved: approvalId !== null,
    scope,
  }
  if (approvalId !== null) result.approvalId = approvalId
  return result
}
