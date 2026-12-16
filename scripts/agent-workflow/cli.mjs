import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {createIssue, getIssue} from './github.mjs'
import {callRole} from './provider.mjs'
import {runIssue} from './pipeline.mjs'

const root = fileURLToPath(new URL('../../.agents/workflow/', import.meta.url))
const print = value => console.log(JSON.stringify(value, null, 2))
const help = 'npm run agent:workflow -- doctor | create | status <issue> | run <issue> | watch <issue>'
async function cli([command, id, ...rest]) {
  if (!command || command === '--help') return console.log(help)
  if (rest.length || (['doctor', 'create'].includes(command) && id !== undefined)) throw new Error(help)
  if (command === 'doctor') {
    let failures = 0
    for (const role of ['main', 'code', 'review']) {
      try {
        const {model, text} = await callRole(role, 'Synthetic connectivity check. Reply exactly ROUTE_OK.')
        if (text.trim() !== 'ROUTE_OK') throw new Error('Unexpected synthetic marker')
        print({role, model, status: 'ok'})
      } catch (error) {
        failures++
        print({role, status: 'failed', reason: error.message})
      }
    }
    if (failures) process.exitCode = 1
    return
  }
  if (command === 'create') return print(await createIssue())
  const number = Number(id)
  if (!['status', 'run', 'watch'].includes(command) || !/^[1-9]\d*$/.test(id ?? '') || !Number.isSafeInteger(number)) throw new Error(help)
  if (command === 'status') return print(await getIssue(number))
  const deadline = Date.now() + 10 * 60_000
  do {
    const result = await runIssue(number, {getIssue, callRole, root})
    if (result.status !== 'waiting') return print(result)
    if (command !== 'watch' || Date.now() >= deadline) {
      print(result)
      process.exitCode = 2 // Waiting for the human is not end-to-end success.
      return
    }
    console.log(`等待人工审批：${result.url}，评论内容：${result.approval}`)
    await delay(30_000)
  } while (true)
}
cli(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
