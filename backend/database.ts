// The game store uses this subset of D1 on both Workers and the Go backend.
// Bound statements stay immutable until run, or until the entire batch commits.
type Value = string | number | boolean | null
type Operation = 'first' | 'all' | 'run' | 'batch'
type Statement = {sql: string; args: Value[]}
type Result = {results?: Record<string, unknown>[]; meta: {changes: number}}

import { AsyncLocalStorage } from 'node:async_hooks'
export const roomWriter = new AsyncLocalStorage<{code:string; fence:string} | undefined>()

export function backendDatabase(origin: URL, token: string): D1Database {
  const url = new URL('/internal/db', origin)
  async function execute(mode: Operation, statements: Statement[]) {
    const writer = roomWriter.getStore()
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(writer ? {'X-Ink-Room':writer.code,'X-Ink-Fence':writer.fence} : {})},
      body: JSON.stringify({mode, statements}),
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('Game database unavailable')
    }
    return (await response.json() as {results: Result[]}).results
  }

  class Prepared implements Statement {
    constructor(readonly sql: string, readonly args: Value[] = []) {}
    bind(...args: Value[]) { return new Prepared(this.sql, args) }
    async run() { return (await execute('run', [this]))[0] }
    async first() { return (await execute('first', [this]))[0].results?.[0] ?? null }
    async all() { return {results: (await execute('all', [this]))[0].results ?? []} }
  }
  // Workers supplies D1's ambient type. The methods above cover the game
  // store, including the replay and chat statement batches.
  return {
    prepare: (sql: string) => new Prepared(sql),
    batch: (statements: Prepared[]) => execute('batch', statements),
  } as unknown as D1Database
}
