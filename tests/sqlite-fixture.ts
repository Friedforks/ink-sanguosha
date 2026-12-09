import {readdirSync,readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

export function sqliteFixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON')
  const migrations=new URL('../drizzle/',import.meta.url)
  for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL(file,migrations),'utf8'))
  class Statement{
    args:(number|string)[]=[]
    constructor(readonly sql:string){}
    bind(...args:(number|string)[]){this.args=args;return this}
    execute(){const result=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:result.changes}}}
    async run(){return this.execute()}
    async first(){return sqlite.prepare(this.sql).get(...this.args)}
    async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
  }
  const database={prepare:(sql:string)=>new Statement(sql),async batch(stmts:Statement[]){
    sqlite.exec('BEGIN')
    try{const result=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return result}catch(err){sqlite.exec('ROLLBACK');throw err}
  }}
  return {sqlite,database:database as unknown as D1Database}
}
