import { seatAt } from '../../game/seat-order'
/** Mode adapters for V16. Only the acting seat's projection enters scoring.
 * Team colors are recoded relative to a public commander for the historical
 * tactical heads. No synthetic opponents or hidden generals are added. */
import {getDecision,view,type Game} from '../../game/engine'
import {identityHero} from '../../game/catalog'
import {kingdomHero,isKingdomPair,isPerfectPair} from '../../game/kingdoms-catalog'
import type {RoleCounts} from '../../game/room-rules'
import type {DecisionView,DecisionOption} from '../../game/skill-ui'
import type {Board} from './v8-belief-features'
import type {InverseState} from './index'
import {adaptAction,adaptDraft,type V16Adapter} from './v16-adapter'
import {affinity,chooseAdapted,pause,resume,type V8Context} from './v8-core'
import {newActor} from './v13-keep'
import {Observer,utility} from './v16-inverse-features'
import {Update,balance} from './v16-inverse'
import {Ledger} from './v9-memory-features'
import {predictRoles} from './v10-mirror'
import {saveTerms,loadTerms} from './v10-density'
import {score} from './v9-draft'
import {buildHeroAttrVector} from './vocab'

const roles=['主公','忠臣','反贼','内奸'] as const
const oneHot=(role?:string)=>roles.map(r=>Number(r===role))
const highest=(opts:DecisionOption[],value:(o:DecisionOption)=>number)=>{
  let best=opts[0],high=-Infinity
  for(const o of opts){const v=value(o);if(v>high){high=v;best=o}}
  return best.id
}
function selection(b:Board,d:DecisionView){
  const {options,seat}=d,first=options[0].id,me=b.players[seat]
  const lord=b.players.find(p=>p.role==='主公')
  if(first.startsWith('unit:')){
    return highest(options,o=>{
      const i=Number(o.id.slice(5)),p=b.players[i]
      const power=(q:typeof p)=>q.alive&&!q.flipped?q.handCount+q.hp*.6+q.equip.length*.7:0
      const partner=b.players.find(q=>q.seat!==i&&q.role===p.role&&![1,4].includes(q.seat)&&!b.competition?.acted.includes(q.seat))
      return power(p)+([1,4].includes(i)?1:partner?power(partner)*.65:0)
    })
  }
  if(first.startsWith('draft:'))return 'draft:first'
  if(first.startsWith('opening:'))return options.find(o=>o.id==='opening:'+seat)?.id??first
  if(first.startsWith('faction:'))return highest(options,o=>b.players.filter(p=>p.seat!==seat&&
    (b.competition?p.role===me.role:p===lord)&&p.faction===o.id.slice(8)).length)
  if(!/^(hero|kgHero|pick-general):/.test(first))return
  const kg=b.mode==='kingdoms'
  const head=/为(.+)选择同势力副将/.exec(d.prompt)?.[1]
  const lineup=b.competition?.rosters[seat]?.lineup??[]
  const chief=b.mode==='team3v3'&&!lineup.length
  const role=lord?me.role!:(chief?'主公':b.mode==='duel1v1'?'内奸':'忠臣')
  const value=(name:string,id?:string)=>{
    const hero=kg?kingdomHero(name,b.edition):identityHero(name,b.edition,id)
    if(!hero)return 0
    const attr=buildHeroAttrVector(hero.hp,hero.skills,kg)
    const hp=hero.hp*(kg?2:1)
    const skillBonus=hero.skills.some(s=>s.description.includes('主公技'))&&role==='主公'?2:0
    const learned=score(role,name,lord?.hero??lineup[0]??'',lord?(seat-lord.seat+b.players.length)%b.players.length:1)
    const synergy=!!lineup.length&&identityHero(lineup[0],b.edition)?.faction===hero.faction
    return learned*3+hp*.67+attr.slice(0,14).reduce((a,x)=>a+x*.28,0)+skillBonus+Number(synergy)*.5+hero.skills.length*.25
  }
  return highest(options,o=>{
    // A blind duel slot exposes its index only.
    if(o.id.startsWith('pick-general:')&&o.label.startsWith('暗将'))return 1
    const name=kg?o.id.slice(7):o.label
    if(!kg)return value(name,o.heroId)
    if(head)return value(name)+Number(isPerfectPair(head,name))*2
    const mates=b.kingdomCandidates?.filter(m=>isKingdomPair(name,m))??[]
    return value(name)+Math.max(0,...mates.map(m=>value(m)*.82+Number(isPerfectPair(name,m))*2))
  })
}

/** Use the same public half-table rule as the engine when the observer has
 * not shown a general. Other concealed seats stay unknown. */
function perspective(b:Board,s:number){
  // The tactical heads predate mobile editions. Supply skills from visible
  // print IDs and visible slots only, preserving projected skill suppression.
  b={...b,players:b.players.map(p=>{
    const prints=p.kingdom?[p.kingdom.head,p.kingdom.deputy].map(name=>name?kingdomHero(name,b.edition):undefined):
      [identityHero(p.hero,b.edition,p.heroId)]
    const skills=prints.flatMap(h=>h?.skills.map(x=>x.name)??[])
    return skills.length?{...p,extraSkills:[...new Set([...(p.extraSkills??[]),...skills])]}:p
  })}
  if(b.roleCounts)return b
  const me=b.players[s],kg=b.mode==='kingdoms'
  const leader=b.mode==='team3v3'?(s<3?1:4):s
  const known=(p:typeof me)=>!kg||p.kingdom?.headShown||p.kingdom?.deputyShown?p.role:undefined
  const f=kingdomHero(me.kingdom?.head??'',b.edition)?.faction
  const team=known(me)??(f&&b.players.filter(p=>known(p)===f).length+1<=b.players.length/2?f:'野心家')
  const players=b.players.map(p=>{
    const side=known(p)
    const ally=p.seat===s||(!team?.startsWith('野心家')&&side===team)
    const role=p.seat===leader?'主公':ally?'忠臣':side?'反贼':undefined
    return {...p,role}
  })
  const roleCounts:RoleCounts={主公:1,忠臣:0,反贼:0,内奸:0}
  for(const p of players)if(p.role==='忠臣'||p.role==='反贼')roleCounts[p.role]++
  return {...b,players,roleCounts}
}

function inferMode(b:Board,s:number,state:InverseState,identity:boolean){
  const ps=b.players,lord=ps.findIndex(p=>p.role==='主公')
  const ledger=Ledger.restore(state.ledger)
  loadTerms(ledger,s,state.terms)
  const history=Observer.restore(ledger,state.observer)
  const adjust=Update.restore(state.adjust)
  const ids=ps.filter(p=>!p.role&&p.alive).map(p=>p.seat)
  const q=ps.map(p=>oneHot(p.role))
  const quotas=roles.slice(1).map(r=>b.roleCounts![r]-ps.filter(p=>p.role===r).length)
  const prior=identity?affinity(b,s,lord,q):ps.map(p=>p.role==='反贼'?-1:p.role?1:-.12)
  if(identity&&ps.length===8){
    // The native mirror network was trained on the eight-seat layout.
    const graph=predictRoles(b,s,ledger)
    for(const i of ids)q[i]=graph[i]
  }else if(identity&&ids.length){
    const mass=ids.map(i=>q[i].slice(1))
    balance(mass,quotas)
    ids.forEach((i,j)=>q[i]=[0,...mass[j]])
  }else if(!identity){
    for(const i of ids)q[i]=[0,.34,.56,.1]
  }
  const {shots}=history.observe(b,s,q)
  const posterior=adjust.update(q,shots,ids,b,identity?quotas:null)
  const evidence=adjust.save()
  const court=utility(b,s,prior,posterior)
  const actor=ps[s].role
  const rel=ps.map((p,i)=>{
    if(i===s)return 1
    if(!p.alive)return 0
    const [king,loyal,rebel,spy]=posterior[i]
    if(!identity){
      if(king||p.role==='忠臣')return 1
      // The learned likelihood of hostile intent adjusts threat priority, never
      // the known team. We retain the sign of every revealed affiliation.
      const a=evidence.state[i]
      const threat=Math.tanh((a[1]-a[0])*.35+a[24]*.06)
      if(p.role==='反贼')return -1-.20*threat-(b.mode==='team3v3'&&[1,4].includes(i)?.52:0)
      return Math.max(-.72,Math.min(.4,court[i]-.16*threat))
    }
    if(actor==='反贼')return rebel-loyal-king-.35*spy
    if(actor==='内奸'){
      if(king)return ps.filter(p=>p.alive).length===2?-1:1
      const enemyStrong=ps.reduce((n,t)=>n+Number(t.alive)*(posterior[t.seat][2]-posterior[t.seat][1]),0)>1
      return enemyStrong?-rebel+.08*loyal:-loyal+.05*rebel
    }
    return court[i]
  })
  return {rel,tracking:{observer:history.save(),adjust:evidence,ledger:ledger.save(),terms:saveTerms(ledger)}}
}

const relief=/仁德|遗计|节命|明策|好施|补益|青囊|结姻|直谏|涯角|举荐|颂威|慷忾|援护|给牌|弘援|资援|应援|法恩|遗礼|先辅|输粮|良助|抚蛮|明鉴|恢复体力|回复体力/
const hostile=/杀|决斗|过河拆桥|顺手牵羊|乐不思蜀|兵粮寸断|火攻|火计|雷击|迷弦|血契|突袭|挑衅|戡难|镇军|反间|双刃|黩武|狼袭|强袭|造成伤害/
function tactical(c:V8Context,proposed:string,identity:boolean){
  const {b,d,rel}=c,options=d.options
  if(b.mode==='team3v3'&&options[0].id.startsWith('direction:')){
    const benefit=/桃园结义|五谷丰登/.test(d.prompt)
    return highest(options,o=>{
      const step=o.id==='direction:0'?1:-1,n=b.players.length
      let weight=1,total=0
      for(let i=1;i<n;i++){
        const p=b.players[seatAt(b,d.seat,step*i)]
        if(!p.alive)continue
        total+=weight*rel[p.seat]*(p.hp<=1?1.5:1)
        weight*=.65
      }
      return benefit?total:-total
    })
  }
  const pass=options.find(o=>['pass','cancel','done','keep'].includes(o.id))
  if(d.prompt.startsWith('是否救 ')&&pass){
    const dying=b.players.find(p=>p.alive&&p.hp<=0&&d.prompt.startsWith('是否救 '+p.name+'（'))
    if(dying){
      if(rel[dying.seat]<=0)return pass.id
      if(!identity||dying.seat===d.seat)return options.find(o=>o!==pass)?.id??pass.id
    }
  }
  if(b.mode==='kingdoms'&&options.some(o=>o.id==='both')&&d.prompt.includes('明置'))return 'both'
  const targets=options.filter(o=>o.targetSeat!=null)
  const support=relief.test(d.prompt)
  if(targets.length&&(support||hostile.test(d.prompt))){
    const compatible=targets.filter(o=>support?rel[o.targetSeat!]>.05:rel[o.targetSeat!]<0)
    if(!compatible.length)return pass?.id??proposed
    if(compatible.some(o=>o.id===proposed)&&identity)return proposed
    return highest(compatible,o=>{
      const i=o.targetSeat!,t=b.players[i]
      return (support?1:-1)*rel[i]*14+(t.hp<=1?4:0)+(t.handCount===0?1:0)+Number(proposed===o.id)
    })
  }
  return proposed
}

export function chooseMode(g:Game,saved?:InverseState,adapter?:V16Adapter):{id:string,state:InverseState}{
  const menu=getDecision(g)
  if(!menu?.options.length||g.winner)throw Error('Expected a live decision')
  const s=menu.seat
  if(saved&&(saved.version!==16||saved.seat!==s))throw Error('Invalid V16 state for seat')
  const state=saved??{version:16 as const,seat:s}
  if(menu.options.length===1)return {id:menu.options[0].id,state}
  const visible=view(g,s,false)
  // A temporarily renamed military card (e.g. 陷坚) can fail the old
  // deck-based save detector. Only the incremental adapter needs the
  // authoritative mode of a new mobile identity room.
  const effectiveMode=g.edition==='mobile'&&g.poolRevision===2&&g.mode==='identity'?g.mode:undefined
  const selected=selection(visible,menu)
  if(selected&&menu.options.some(o=>o.id===selected))return {id:adaptDraft(adapter,visible,menu,selected,effectiveMode),state}
  const b=perspective(visible,s)
  const d={...menu,options:menu.options.map(o=>{
    const match=/^kgRange:(?:head|deputy):(\d+)$/.exec(o.id)
    return match?{...o,targetSeat:Number(match[1])}:o
  })}
  const identity=!!visible.roleCounts
  const {rel,tracking}=inferMode(b,s,state,identity)
  const actor=newActor('redirect')
  resume(g,s,state.menu)
  const id=chooseAdapted(g,c=>adaptAction(adapter,c,tactical(c,actor.pick(c),identity),g.decision?.skillContext,effectiveMode),undefined,{b,d,prior:rel})
  if(!d.options.some(o=>o.id===id))throw Error('Invalid V16 mode decision')
  return {id,state:{version:16,seat:s,menu:pause(g,s),...tracking}}
}
