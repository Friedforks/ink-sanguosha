/**
 * Repeat the deterministic suites with the mobile print fixtures. Only explicit
 * test-to-skill bindings are evidence. Merely drawing a general is not evidence.
 */
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {engineFingerprint} from '../backend/rule-journal'
import {catalogueSkills} from '../game/skill-references'
import {mobileHeroes,mobileDuelHeroes} from '../game/catalog'
import {kingdomHeroesForEdition} from '../game/kingdoms-catalog'
import type {HeroMode} from '../game/editions'

const {values}=parseArgs({options:{go:{type:'boolean'},write:{type:'boolean'},strict:{type:'boolean'}}})
const suites=[
  ...readdirSync('tests').filter(name=>/^frontier-.*\.test\.ts$/.test(name)).sort().map(name=>'tests/'+name),
  'game/hero-suite.test.ts',
  'game/fire-forest.test.ts',
  'game/fire-forest-gods.test.ts',
  'game/wind.test.ts',
  'game/expansions/mountain-shadow.test.ts',
  'game/expansions/mountain-gods.test.ts',
  'game/shadow-gods.test.ts',
  'game/thunder.test.ts',
  'game/expansions/identity-mobile.test.ts',
  'game/expansions/limit-fame-support.test.ts',
  'game/expansions/limit-fame-warriors.test.ts',
  'game/expansions/mobile-breakthrough.test.ts',
  'game/expansions/mobile-dragon.test.ts',
  'game/expansions/fame-2015-live.test.ts',
  'tests/mobile-prints.test.ts',
  'game/expansions/fame-2015.test.ts',
  'tests/mobile-kingdom-scenarios.test.ts',
  'tests/mobile-identity-scenarios.test.ts',
  'tests/mobile-support-scenarios.test.ts',
  'tests/mobile-court-scenarios.test.ts',
  'tests/mobile-frontier-scenarios.test.ts',
  'tests/ink-nine-a.test.ts', 'tests/ink-nine-b.test.ts', 'tests/ink-nine-c.test.ts',
  'tests/mobile-strategy-scenarios.test.ts',
]
const bindings:Record<string,string[]>=JSON.parse(readFileSync('scripts/mobile-scenarios.json','utf8'))
if(values.go){
  suites.push('backend/self-host.test.mjs')
  bindings['mobile free draft, 明鉴 WebSocket reconnect, private hands and completed rule replay']=['185 明鉴']
}
const result=spawnSync(process.execPath,['--import','tsx','--test','--test-reporter=tap',...suites],{
  encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true,env:{...process.env,INK_TEST_PRINT:'mobile'},
})
if(result.status!==0||result.error) {
  console.error(result.stdout,result.stderr,result.error)
  throw Error('定向测试失败。保留原有验收记录。')
}
const passed=new Set([...result.stdout.matchAll(/^ok \d+ - (.+)$/gm)].map(m=>m[1].trim().replaceAll('\\#','#')))
if(!passed.size||/^# (?:skipped|cancelled|todo) [1-9]/m.test(result.stdout))throw Error('测试未全部执行')
for(const title of passed){
  const match=/^(身份|单挑|国战)#(\d+|notice-\d+-[a-z]+) ([^ ]+) · /.exec(title)
  if(match)bindings[title]=[(match[1]==='国战'?'kg':'')+match[2]+' '+match[3].replaceAll('/',' ')]
}
const pools={identity:[...mobileHeroes,...mobileDuelHeroes],kingdoms:kingdomHeroesForEdition('mobile')}
type Check={id:number|string;mode:HeroMode;skill:string;kind:'engine'|'room';passed:boolean;tests:string[]}
const checks=new Map<string,Check>()
for(const [title,refs] of Object.entries(bindings)){
  if(!passed.has(title))throw Error('验收场景未运行或已重命名 '+title)
  for(const ref of refs){
    const [owner,...names]=ref.split(' ')
    const mode=owner.startsWith('kg')?'kingdoms':'identity'
    const keyPart=owner.replace(/^kg/,'')
    const id=keyPart.startsWith('notice-')?keyPart:Number(keyPart)
    const hero=pools[mode].find(h=>typeof id==='string'?mode==='kingdoms'&&h.heroId==='mobile:kingdoms:'+id:h.officialId===id)
    const kind=title.startsWith('mobile free draft')?'room':'engine'
    for(const skill of names){
      if(!hero||!catalogueSkills(hero).some(s=>s.name===skill))throw Error('无对应印次 '+ref)
      const key=mode+'-'+id+'-'+skill+'-'+kind
      const c:Check=checks.get(key)??{mode,id,skill,kind,passed:true,tests:[]}
      if(!c.tests.includes(title))c.tests.push(title)
      checks.set(key,c)
    }
  }
}
const uncovered:string[]=[]
for(const mode of ['identity','kingdoms'] as const){
  for(const h of pools[mode])for(const s of catalogueSkills(h)){
    const key=h.officialId??('noticeKey' in h?h.noticeKey:undefined)
    if(!key||!checks.has([mode,key,s.name,'engine'].join('-')))uncovered.push(h.heroId+' '+s.name)
  }
}
console.log({passed:passed.size,engineSkills:[...checks.values()].filter(c=>c.kind==='engine').length,uncovered})
if(values.strict&&uncovered.length)throw Error('仍有开放技能缺少定向断言')
if(values.write){
  if(!values.go)throw Error('写入报告须同时运行 --go，以免覆盖联机证据')
  writeFileSync('docs/expansions/mobile-checks.json',JSON.stringify({
    engineFingerprint,suites,passed:passed.size,checks:[...checks.values()],uncovered
  },null,2)+'\n')
}
