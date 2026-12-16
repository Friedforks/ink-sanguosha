import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test, type TestContext} from 'node:test'
import {interpret, runIssue} from '../scripts/agent-workflow/pipeline.mjs'

function setup(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), 'ink-pipeline-'))
  t.after(() => rmSync(root, {recursive: true, force: true}))
  const issue = {number: 5, approved: true, scope: 'a'.repeat(64), approvalId: '15', approval: '/approve example', url: 'https://example.invalid/5'}
  const replies: Record<string, string> = {main: 'Check boundaries', documentation: 'Preserve interior fractions', code: '["max",0,["min",100,"x"]]', review: 'PASS', tester: '[-3,0.5,100,101]'}
  const calls: string[] = []
  const deps = {root, getIssue: async () => ({...issue}), callRole: async (role: string) => {calls.push(role); return {text: replies[role], model: `fixture-${role}`}}}
  return {issue, replies, calls, deps}
}

test('未批准时不会启动任何模型；合成产物须实际通过独立测试才记为完成', async t => {
  const {issue, calls, deps} = setup(t)
  issue.approved = false
  assert.equal((await runIssue(5, deps)).status, 'waiting')
  assert.deepEqual(calls, [])
  issue.approved = true
  const result = await runIssue(5, deps)
  assert.equal(result.status, 'verified')
  assert.deepEqual(calls, ['main', 'documentation', 'code', 'review', 'tester', 'main'])
  assert.equal(interpret(JSON.parse(readFileSync(result.artifact, 'utf8')), 173), 100)
  assert.deepEqual(await runIssue(5, deps), result)
  assert.equal(calls.length, 6, '重复运行不得重复计费')
})

test('评审通过不能代替测试：错误的候选会失败且同一审批不能重跑', async t => {
  const {replies, deps, calls} = setup(t)
  replies.code = '"x"'
  await assert.rejects(runIssue(5, deps), /acceptance tests failed/)
  await assert.rejects(runIssue(5, deps), /already used/)
  assert.equal(calls.length, 5)
})

test('编写代码前若 Issue 范围变化则中止', async t => {
  const {issue, deps, calls} = setup(t)
  let reads = 0
  deps.getIssue = async () => ({...issue, scope: (++reads === 1 ? 'a' : 'b').repeat(64)})
  await assert.rejects(runIssue(5, deps), /approval changed/)
  assert.deepEqual(calls, ['main', 'documentation'])
})

test('表达式仅支持数字、输入与有界深度的 min/max，不运行任意代码', () => {
  for (const value of ['process.exit()', {op: 'shell'}, ['eval', 'x', 0], ['min', 'x']]) assert.throws(() => interpret(value, 0))
  let deep: unknown = 'x'
  for (let i = 0; i < 10; i++) deep = ['min', deep, 10]
  assert.throws(() => interpret(deep, 0), /depth/)
})
