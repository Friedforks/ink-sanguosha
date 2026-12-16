import assert from 'node:assert/strict'
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test, type TestContext} from 'node:test'

// The workflow bridge is deliberately plain ESM so it can also be invoked by
// Node directly. No .d.ts is needed for the runtime tests below.
import {
  approvalComment,
  createIssue,
  getIssue,
  issueScope,
  TASK_BODY,
  TASK_TITLE,
} from '../scripts/agent-workflow/github.mjs'

const REPO = 'Friedforks/ink-sanguosha'
const HOSTED_REPO = `github.com/${REPO}`
const OWNER = 'Friedforks'
const ISSUE_URL = (number: number) => `https://github.com/${REPO}/issues/${number}`

type User = {login: string; type: string}
type Comment = {
  id: number | string
  body: string
  user: User
  created_at?: string
  updated_at?: string
}
type Issue = {
  number: number
  title: string
  body: string | null
  state: string
  html_url?: string
  pull_request?: unknown
}

function fillerIssues(count: number, offset = 0): Issue[] {
  return Array.from({length: count}, (_, index) => ({
    number: offset + index + 1,
    title: `unrelated issue ${offset + index + 1}`,
    body: `unrelated body ${offset + index + 1}`,
    state: 'open',
  }))
}

class FakeGitHub {
  issues: Issue[]
  comments = new Map<number, Comment[]>()
  calls: string[][] = []
  nextNumber: number
  createOutput?: string
  failBefore?: Error
  failAfterCreate?: boolean
  failSingleReads = 0
  hideCreatedFromList = false
  hiddenFromList = new Set<number>()
  created = 0

  constructor(issues: Issue[] = []) {
    this.issues = [...issues]
    this.nextNumber = Math.max(0, ...issues.map(issue => issue.number)) + 1
  }

  run = async (args: string[]) => {
    this.calls.push([...args])
    if (this.failBefore) throw this.failBefore

    if (args[0] === 'issue' && args[1] === 'create') {
      if (this.failAfterCreate) throw new Error('connection reset after create')
      this.created++
      const number = this.nextNumber++
      this.issues.push({
        number,
        title: TASK_TITLE,
        body: TASK_BODY,
        state: 'open',
        html_url: ISSUE_URL(number),
      })
      if (this.hideCreatedFromList) this.hiddenFromList.add(number)
      return {stdout: this.createOutput ?? `${ISSUE_URL(number)}\n`}
    }

    assert.equal(args[0], 'api', `unexpected gh command: ${args.join(' ')}`)
    assert.ok(args.includes('--hostname') && args.includes('github.com'), 'API host must be pinned')
    assert.ok(args.includes('--method') && args.includes('GET'), 'only GET is allowed here')
    const endpoint = args.at(-1)
    assert.equal(typeof endpoint, 'string')

    const comments = /^repos\/([^/]+)\/([^/]+)\/issues\/(\d+)\/comments\?per_page=(\d+)&page=(\d+)$/.exec(endpoint!)
    if (comments) {
      const [, owner, repo, number, perPage, page] = comments
      assert.equal(`${owner}/${repo}`, REPO)
      const all = this.comments.get(Number(number)) ?? []
      const start = (Number(page) - 1) * Number(perPage)
      return {stdout: JSON.stringify(all.slice(start, start + Number(perPage)))}
    }

    const single = /^repos\/([^/]+)\/([^/]+)\/issues\/(\d+)$/.exec(endpoint!)
    if (single) {
      const [, owner, repo, number] = single
      assert.equal(`${owner}/${repo}`, REPO)
      if (this.failSingleReads > 0) {
        this.failSingleReads--
        throw new Error('gh: Not Found (HTTP 404)')
      }
      const found = this.issues.find(candidate => candidate.number === Number(number))
      if (!found) throw new Error('gh: Not Found (HTTP 404)')
      return {stdout: JSON.stringify(found)}
    }

    const list = /^repos\/([^/]+)\/([^/]+)\/issues\?state=all&sort=created&direction=asc&per_page=(\d+)&page=(\d+)$/.exec(endpoint!)
    if (list) {
      const [, owner, repo, perPage, page] = list
      assert.equal(`${owner}/${repo}`, REPO)
      const visible = this.issues.filter(candidate => !this.hiddenFromList.has(candidate.number))
      const start = (Number(page) - 1) * Number(perPage)
      return {stdout: JSON.stringify(visible.slice(start, start + Number(perPage)))}
    }

    throw new Error(`unexpected endpoint: ${endpoint}`)
  }

  get createCalls() {
    return this.calls.filter(([command, subcommand]) => command === 'issue' && subcommand === 'create')
  }

  get apiCalls() {
    return this.calls.filter(([command]) => command === 'api')
  }
}

function sandbox(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), 'ink-workflow-github-'))
  const stateDir = path.join(root, 'state')
  t.after(() => rmSync(root, {recursive: true, force: true}))
  return {root, stateDir}
}

function issue(number: number, overrides: Partial<Issue> = {}): Issue {
  return {
    number,
    title: TASK_TITLE,
    body: TASK_BODY,
    state: 'open',
    html_url: ISSUE_URL(number),
    ...overrides,
  }
}

function code(expected: string) {
  return (error: unknown) => {
    assert.equal((error as {code?: string}).code, expected)
    return true
  }
}

test('createIssue creates only the fixed synthetic issue and returns a bound approval token', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub()

  const result = await createIssue({runGh: github.run, stateDir})

  assert.equal(result.number, 1)
  assert.equal(result.url, ISSUE_URL(1))
  assert.equal(result.approval, approvalComment(1))
  assert.match(result.approval, /^approve [0-9a-f]{64}$/)
  assert.deepEqual(Object.keys(result), ['number', 'url', 'approval'])

  assert.equal(github.created, 1)
  assert.equal(github.createCalls.length, 1)
  assert.deepEqual(github.createCalls[0], [
    'issue', 'create',
    '--repo', HOSTED_REPO,
    '--title', TASK_TITLE,
    '--body', TASK_BODY,
  ])
  for (const args of github.apiCalls) {
    assert.equal(args[1], '--hostname')
    assert.equal(args[2], 'github.com')
    assert.equal(args[3], '--method')
    assert.equal(args[4], 'GET')
  }
  assert.equal(github.issues[0].title, TASK_TITLE)
  assert.equal(github.issues[0].body, TASK_BODY)
  assert.equal(existsSync(path.join(stateDir, 'create.lock')), false)
})

test('createIssue is idempotent for the single valid open synthetic issue', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub([issue(7)])

  const first = await createIssue({runGh: github.run, stateDir})
  const second = await createIssue({runGh: github.run, stateDir})

  assert.deepEqual(first, second)
  assert.equal(first.number, 7)
  assert.equal(github.created, 0)
  assert.equal(github.createCalls.length, 0)
})

test('createIssue retries the direct read when list visibility lags, and never POSTs twice', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub()
  github.hideCreatedFromList = true
  github.failSingleReads = 2
  const opts = {runGh: github.run, stateDir, readRetryDelayMs: 0}

  const first = await createIssue(opts)

  assert.deepEqual(first, {number: 1, url: ISSUE_URL(1), approval: approvalComment(1)})
  assert.equal(github.created, 1)
  assert.equal(github.createCalls.length, 1)
  assert.equal(github.apiCalls.filter(args => args.at(-1)?.includes('/issues/1')).length, 3)

  github.failSingleReads = 0
  const second = await createIssue(opts)
  assert.deepEqual(second, first)
  assert.equal(github.created, 1)
  assert.equal(github.createCalls.length, 1)
})

test('uncertain post-create verification reports the known URL and blocks a second POST', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub()
  github.hideCreatedFromList = true
  github.failSingleReads = 99
  const opts = {runGh: github.run, stateDir, readRetryDelayMs: 0}

  await assert.rejects(createIssue(opts), (error: unknown) => {
    assert.equal((error as {code?: string}).code, 'CREATE_UNCERTAIN')
    assert.equal((error as {number?: number}).number, 1)
    assert.equal((error as {url?: string}).url, ISSUE_URL(1))
    assert.match((error as Error).message, /known issue: .*\/issues\/1/)
    return true
  })
  assert.equal(github.created, 1)
  assert.equal(github.createCalls.length, 1)

  // GitHub becomes readable. The persisted number/URL means this is a read-only
  // recovery: the previous POST must not be repeated.
  github.failSingleReads = 0
  github.hiddenFromList.clear()
  const recovered = await createIssue(opts)
  assert.deepEqual(recovered, {number: 1, url: ISSUE_URL(1), approval: approvalComment(1)})
  assert.equal(github.created, 1)
  assert.equal(github.createCalls.length, 1)
})

test('a failed POST attempt is adopted read-only and never retried', async t => {
  const {stateDir} = sandbox(t)
  let posted = false
  let visible = false
  let created = 0
  const calls: string[][] = []
  const run = async (args: string[]) => {
    calls.push([...args])
    if (args[0] === 'issue' && args[1] === 'create') {
      created++
      posted = true
      throw new Error('connection reset while reading the response')
    }
    if (args[0] === 'api' && args.at(-1)?.includes('issues?state=all')) {
      return {stdout: JSON.stringify(posted && visible ? [issue(1)] : [])}
    }
    if (args[0] === 'api' && args.at(-1)?.endsWith('/issues/1')) {
      return {stdout: JSON.stringify(issue(1))}
    }
    throw new Error(`unexpected call: ${args.join(' ')}`)
  }
  const opts = {runGh: run, stateDir, readRetryDelayMs: 0}

  await assert.rejects(createIssue(opts), code('GH_FAILED'))
  assert.equal(created, 1)

  await assert.rejects(createIssue(opts), code('CREATE_UNCERTAIN_PENDING'))
  assert.equal(created, 1)

  visible = true
  const adopted = await createIssue(opts)
  assert.deepEqual(adopted, {number: 1, url: ISSUE_URL(1), approval: approvalComment(1)})
  assert.equal(created, 1)
  assert.equal(calls.filter(([command, subcommand]) => command === 'issue' && subcommand === 'create').length, 1)
})

test('a persisted issue that later closes or is edited is rejected without a POST', async t => {
  for (const change of [
    {name: 'closed', mutate: (record: Issue) => { record.state = 'closed' }, expected: 'ISSUE_NOT_OPEN'},
    {name: 'edited', mutate: (record: Issue) => { record.body = 'edited after publication' }, expected: 'ISSUE_MODIFIED'},
  ]) {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub([issue(9)])
    const opts = {runGh: github.run, stateDir, readRetryDelayMs: 0}

    await createIssue(opts)
    change.mutate(github.issues[0])
    await assert.rejects(createIssue(opts), code(change.expected), change.name)
    assert.equal(github.created, 0, change.name)
    assert.equal(github.createCalls.length, 0, change.name)
  }
})

test('createIssue includes closed synthetic issues in the duplicate search and fails closed', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub([
    ...fillerIssues(100),
    issue(123, {state: 'closed'}),
  ])

  await assert.rejects(createIssue({runGh: github.run, stateDir}), code('ISSUE_NOT_OPEN'))
  assert.equal(github.created, 0)
  assert.equal(github.createCalls.length, 0)
  // The closed issue sits on page 2; both pages had to be read.
  assert.ok(github.apiCalls.filter(args => args.at(-1)?.includes('state=all')).length >= 2)
})

test('createIssue rejects edited, pull request, ambiguous, and malformed existing issues', async t => {
  const cases: {name: string; issues: Issue[]; expected: string}[] = [
    {
      name: 'edited body',
      issues: [issue(4, {body: TASK_BODY + ' extra'})],
      expected: 'ISSUE_MODIFIED',
    },
    {
      name: 'edited title',
      issues: [issue(5, {title: TASK_TITLE + '!'})],
      expected: 'ISSUE_MODIFIED',
    },
    {
      name: 'pull request',
      issues: [issue(6, {pull_request: {url: 'https://api.github.com/repos/x/y/pulls/6'}})],
      expected: 'ISSUE_IS_PULL_REQUEST',
    },
    {
      name: 'duplicate synthetic issues',
      issues: [issue(8), issue(9)],
      expected: 'ISSUE_AMBIGUOUS',
    },
  ]

  for (const item of cases) {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub(item.issues)
    await assert.rejects(createIssue({runGh: github.run, stateDir}), code(item.expected), item.name)
    assert.equal(github.created, 0, item.name)
  }
})

test('createIssue fails closed on the local exclusive lock without touching GitHub', async t => {
  const {stateDir} = sandbox(t)
  mkdirSync(stateDir, {recursive: true})
  writeFileSync(path.join(stateDir, 'create.lock'), 'another-process\n')
  const github = new FakeGitHub()

  await assert.rejects(createIssue({runGh: github.run, stateDir}), code('CREATE_LOCKED'))
  assert.deepEqual(github.calls, [])
})

test('createIssue fails closed on gh errors and unverifiable creation without retrying', async t => {
  {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub()
    github.failBefore = new Error('network down')
    await assert.rejects(createIssue({runGh: github.run, stateDir}), code('GH_FAILED'))
    assert.equal(github.created, 0)
  }

  {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub()
    github.createOutput = 'https://github.com/somewhere/else/issues/1\n'
    await assert.rejects(createIssue({runGh: github.run, stateDir}), code('CREATE_UNCERTAIN'))
    assert.equal(github.created, 1)
    assert.equal(github.createCalls.length, 1)
  }

  {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub()
    let posted = false
    github.run = (async (args: string[]) => {
      github.calls.push([...args])
      if (args[0] === 'issue' && args[1] === 'create') {
        github.created++
        posted = true
        return {stdout: `${ISSUE_URL(1)}\n`}
      }
      if (!posted) return {stdout: '[]'}
      throw new Error('temporary read failure')
    })
    await assert.rejects(
      createIssue({runGh: github.run, stateDir, readRetryDelayMs: 0}),
      (error: unknown) => {
        assert.equal((error as {code?: string}).code, 'CREATE_UNCERTAIN')
        assert.equal((error as {url?: string}).url, ISSUE_URL(1))
        assert.match((error as Error).message, /known issue: https:\/\/github\.com\/Friedforks\/ink-sanguosha\/issues\/1/)
        return true
      },
    )
    assert.equal(github.createCalls.length, 1)
  }
})

test('createIssue reaches a bounded pagination failure instead of creating blindly', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub(fillerIssues(100 * 20))

  await assert.rejects(createIssue({runGh: github.run, stateDir}), code('PAGINATION_LIMIT'))
  assert.equal(github.createCalls.length, 0)
  assert.equal(github.apiCalls.filter(args => args.at(-1)?.includes('state=all')).length, 20)
})

test('getIssue accepts only an exact owner User approval comment and exposes no issue content', async t => {
  const {stateDir} = sandbox(t)
  const number = 12
  const approval = approvalComment(number)
  const github = new FakeGitHub([issue(number)])
  const filler = Array.from({length: 100}, (_, index) => ({
    id: 1000 + index,
    body: `ordinary comment ${index}`,
    user: {login: 'someone', type: 'User'},
  }))
  github.comments.set(number, [
    {id: 50, body: approval, user: {login: OWNER, type: 'Bot'}},
    {id: 51, body: approval, user: {login: 'mallory', type: 'User'}},
    {id: 52, body: approval + ' please', user: {login: OWNER, type: 'User'}},
    ...filler,
    {
      id: 9001,
      body: approval,
      user: {login: OWNER, type: 'User'},
      created_at: '2026-01-02T03:04:05Z',
      updated_at: '2026-01-02T03:04:05Z',
    },
  ])

  const result = await getIssue(number, {runGh: github.run, stateDir})

  assert.deepEqual(Object.keys(result), [
    'number', 'url', 'approval', 'approved', 'scope', 'approvalId',
  ])
  assert.equal(result.number, number)
  assert.equal(result.url, ISSUE_URL(number))
  assert.equal(result.approval, approval)
  assert.equal(result.approved, true)
  assert.equal(result.approvalId, 9001)
  assert.equal(result.scope, issueScope(number))
  assert.match(result.scope, /^[0-9a-f]{64}$/)
  assert.equal('title' in result, false)
  assert.equal('body' in result, false)
  assert.equal('comments' in result, false)
  assert.ok(github.apiCalls.some(args => args.at(-1)?.includes('/comments') && args.at(-1)?.endsWith('page=2')))
})

test('getIssue ignores edited comments and returns the latest exact unedited approval', async t => {
  const {stateDir} = sandbox(t)
  const number = 19
  const approval = approvalComment(number)
  const github = new FakeGitHub([issue(number)])
  github.comments.set(number, [
    {
      id: 10,
      body: approval,
      user: {login: OWNER, type: 'User'},
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 20,
      body: approval,
      user: {login: OWNER, type: 'User'},
      created_at: '2026-01-03T00:00:00Z',
      updated_at: '2026-01-04T00:00:00Z',
    },
    {
      id: 11,
      body: approval,
      user: {login: OWNER, type: 'User'},
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    },
    {
      id: 12,
      body: approval,
      user: {login: OWNER, type: 'User'},
      updated_at: '2026-01-02T00:00:00Z',
    },
  ])

  const first = await getIssue(number, {runGh: github.run, stateDir})
  assert.equal(first.approved, true)
  assert.equal(first.approvalId, 11)

  // A failed run does not consume the old approval: a fresh later comment gets
  // the new, latest approvalId.
  github.comments.get(number)!.push({
    id: 30,
    body: approval,
    user: {login: OWNER, type: 'User'},
    created_at: '2026-01-05T00:00:00Z',
    updated_at: '2026-01-05T00:00:00Z',
  })
  const second = await getIssue(number, {runGh: github.run, stateDir})
  assert.equal(second.approved, true)
  assert.equal(second.approvalId, 30)
})

test('getIssue reports approved=false when no exact unedited owner User comment exists', async t => {
  const {stateDir} = sandbox(t)
  const number = 21
  const approval = approvalComment(number)
  const github = new FakeGitHub([issue(number)])
  github.comments.set(number, [
    {id: 1, body: approval, user: {login: OWNER, type: 'Bot'}},
    {id: 2, body: approval, user: {login: 'fork-user', type: 'User'}},
    {id: 3, body: approval.toLowerCase(), user: {login: OWNER, type: 'User'}},
    {id: 4, body: `${approval}\n`, user: {login: OWNER, type: 'User'}},
    {id: 5, body: approval, user: {login: OWNER, type: 'User'}},
    {
      id: 6,
      body: approval,
      user: {login: OWNER, type: 'User'},
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    },
  ])

  const result = await getIssue(number, {runGh: github.run, stateDir})

  assert.equal(result.approved, false)
  assert.equal(Object.hasOwn(result, 'approvalId'), false)
  assert.equal(result.scope, issueScope(number))
})

test('getIssue rejects closed, edited, pull request, and ordinary issues', async t => {
  const cases: {name: string; issue: Issue; expected: string}[] = [
    {name: 'closed', issue: issue(31, {state: 'closed'}), expected: 'ISSUE_NOT_OPEN'},
    {name: 'edited title', issue: issue(32, {title: 'fix the game'}), expected: 'ISSUE_MODIFIED'},
    {name: 'edited body', issue: issue(33, {body: 'no game source'}), expected: 'ISSUE_MODIFIED'},
    {
      name: 'pull request',
      issue: issue(34, {pull_request: {url: 'https://api.github.com/repos/x/y/pulls/34'}}),
      expected: 'ISSUE_IS_PULL_REQUEST',
    },
    {name: 'ordinary feedback issue', issue: issue(35, {title: 'bug report', body: 'it broke'}), expected: 'ISSUE_MODIFIED'},
  ]

  for (const item of cases) {
    const {stateDir} = sandbox(t)
    const github = new FakeGitHub([item.issue])
    await assert.rejects(getIssue(item.issue.number, {runGh: github.run, stateDir}), code(item.expected), item.name)
    assert.equal(
      github.apiCalls.some(args => args.at(-1)?.includes('/comments')),
      false,
      `${item.name} must not read comments`,
    )
  }
})

test('getIssue validates numbers and fails closed on ambiguous approval ids', async t => {
  const {stateDir} = sandbox(t)
  const github = new FakeGitHub()
  for (const value of [0, -1, 1.5, '01', '1.0', '', 'abc']) {
    await assert.rejects(getIssue(value as never, {runGh: github.run, stateDir}), code('INVALID_ISSUE_NUMBER'))
  }
  assert.deepEqual(github.calls, [])

  const number = 44
  const fake = new FakeGitHub([issue(number)])
  fake.comments.set(number, [{
    id: 'not-a-number',
    body: approvalComment(number),
    user: {login: OWNER, type: 'User'},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }])
  await assert.rejects(getIssue(number, {runGh: fake.run, stateDir}), code('INVALID_APPROVAL_ID'))
})

test('getIssue has bounded comment pagination', async t => {
  const {stateDir} = sandbox(t)
  const number = 55
  const github = new FakeGitHub([issue(number)])
  github.comments.set(number, Array.from({length: 1000}, (_, index) => ({
    id: index + 1,
    body: `ordinary ${index}`,
    user: {login: 'someone', type: 'User'},
  })))

  await assert.rejects(getIssue(number, {runGh: github.run, stateDir}), code('PAGINATION_LIMIT'))
})

test('approval scope is stable, SHA-256-shaped, and bound to repo and issue number', () => {
  assert.equal(issueScope(7), issueScope('7'))
  assert.notEqual(issueScope(7), issueScope(8))
  assert.match(issueScope(7), /^[0-9a-f]{64}$/)
  assert.equal(approvalComment(7), `approve ${issueScope(7)}`)
})

test('gh failures are redacted and never include injected secrets', async t => {
  const {stateDir} = sandbox(t)
  const secret = 'ghp_thisisnotarealtokenbutlookslikethis123456'
  const github = new FakeGitHub()
  github.failBefore = new Error(`authentication failed for Bearer ${secret}`)

  await assert.rejects(
    createIssue({runGh: github.run, stateDir}),
    (error: unknown) => {
      const message = (error as Error).message
      assert.equal((error as {code?: string}).code, 'GH_FAILED')
      assert.equal(message.includes(secret), false)
      assert.match(message, /REDACTED|authentication failed/)
      return true
    },
  )
  assert.equal(github.created, 0)
})
