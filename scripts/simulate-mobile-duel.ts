/** Reproducible single-combat gate. Only public options and each player's own reserve guide drafting. */
import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { engineFingerprint } from '../backend/rule-journal'
import { mobileDuelHeroes } from '../game/catalog'
import { act, createGame, getDecision } from '../game/engine'
import { chooseInverse, type InverseState } from '../server/inverse'
import { checkCardOwnership } from './simulate-mobile'

const {values}=parseArgs({options:{seed:{type:'string'},write:{type:'boolean'},games:{type:'string'}}})
const seed=Number(values.seed??811100),minimum=Number(values.games??80)
if(!Number.isSafeInteger(seed)||!Number.isSafeInteger(minimum)||minimum<1)throw Error('种子或局数无效')
if(values.write&&(values.seed||minimum<80))throw Error('正式记录使用固定种子，至少八十局')
const rows=mobileDuelHeroes.map(h=>({name:h.name,heroId:h.heroId!,games:0,seats:[0,0],positions:[0,0,0],
  skillEvents:Object.fromEntries(h.skills.map(s=>[s.name,0])),roles:{} as Record<string,number>,example:undefined as number|undefined}))
const details=[] as {seed:number;steps:number;winner:string;turns:number;deployed:string[][]}[]
let decisions=0,reloads=0
for(let i=0;i<minimum;i++){
  const key=seed+i
  try {
    let g=createGame(['甲','乙'],key,'standard','random','duel1v1',0,undefined,'mobile')
    const memory:Record<number,InverseState>={}
    let last=0,steps=0
    const deployed:string[][]=[[],[]],counts=new Uint8Array(g.cards.length)
    while(!g.winner){
      assert.ok(++steps<6000,'单局决策数超过上限')
      const d=getDecision(g)
      assert.ok(d?.options.length,'对局未结束却没有合法动作')
      if(steps%47===0){
        g=JSON.parse(JSON.stringify(g));assert.deepEqual(getDecision(g),d);reloads++
      }
      const policy=chooseInverse(g,memory[d.seat])
      memory[d.seat]=policy.state
      assert.ok(d.options.some(o=>o.id===policy.id));assert.equal(policy.state.version,16)
      // Every second game encourages a new print only during the visible draft.
      // All decisions after drafting, including death and deployment windows, use V16.
      const hint=key%2===0&&g.phase==='选将'?d.options.find(o=>o.heroId===rows[Math.floor(key/2)%3].heroId):undefined
      act(g,d.seat,d.id,hint?.id??policy.id)
      for(const [s,p] of g.players.entries())if(p.heroId&&deployed[s].at(-1)!==p.heroId)deployed[s].push(p.heroId)
      checkCardOwnership(g,counts)
      for(const e of g.events??[])if(e.seq>last){
        last=e.seq
        if(e.type!=='skill'||e.from==null)continue
        const src=rows.find(r=>deployed[e.from!].includes(r.heroId)&&Object.hasOwn(r.skillEvents,e.label))
        if(src)src.skillEvents[e.label]++
      }
    }
    for(const [s,lineup] of deployed.entries()){
      assert.ok(lineup.length>=1&&lineup.length<=3)
      for(const [pos,id] of lineup.entries()){
        const row=rows.find(r=>r.heroId===id)
        if(!row)continue
        row.games++;row.seats[s]++;row.positions[pos]++;row.example??=key
        const role=g.players[s].role;row.roles[role]=(row.roles[role]??0)+1
      }
    }
    details.push({seed:key,steps,turns:g.turns,winner:g.winner,deployed})
    decisions+=steps
  } catch(error){throw Error('单挑失败。复现命令 node --import tsx scripts/simulate-mobile-duel.ts --seed '+key+' --games 1',{cause:error})}
}
const report={engineFingerprint,mode:'duel1v1',edition:'mobile',policy:'V16',seed,completed:details.length,decisions,reloads,rows,details}
console.log(JSON.stringify({...report,details:undefined}))
if(values.write){
  for(const row of rows)assert.ok(row.games>=10&&row.seats.every(Boolean),row.name+' 出场不足十局或缺少一席')
  writeFileSync('docs/expansions/mobile-duel-simulation.json',JSON.stringify(report,null,2)+'\n')
}

