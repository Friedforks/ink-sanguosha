import {heroesForRuleset,identityHero,team3v3Heroes} from './catalog'
import {arrival, mobileDuel, openingHand} from './expansions/frontier/duel'
import {duelHeroes} from './ranked-pool'
import {ask, discard, draw, log, opt, push, random, shuffled} from './shared'
import {closePlay} from './resolution'
import type {Game,Task} from './types'

type Decision = NonNullable<Game['decision']>
type Slot = {hero:string; heroId?:string; open:boolean; owner?:number}
export interface Competition {
  version:1
  first:number
  pool:Slot[]
  picks:string[][]
  lineup:string[][]
  fallen:string[][]
  pending:Record<number,Decision>
  intents?:Record<number,string>
  acted:number[]
  partner?:number
}
const commanders=[1,4]
const formation=(commander:number)=>[commander,commander-1,commander+1]
const opposing=(seat:number,duel:boolean)=>duel?1-seat:5-seat

export function startCompetition(g:Game) {
  const duel=g.mode==='duel1v1',pairs=g.mode==='team2v2'
  const first=duel?Math.floor(random(g)*2):pairs?0:1
  const c:Competition={version:1,first,pool:[],picks:g.players.map(()=>[]),lineup:g.players.map(()=>[]),fallen:g.players.map(()=>[]),pending:{},acted:[]}
  g.competition=c
  g.players.forEach((p,i)=>{
    const warm=duel?i!==first:pairs?i===0||i===3:i>=3
    p.role=warm?'暖色':'冷色'
  })
  const eligible=duel?duelHeroes(g.edition,g.poolRevision??1):pairs?heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1):team3v3Heroes(g.ruleset,g.edition,g.poolRevision??1)
  const names=shuffled(g,eligible.filter(h=>!g.seasonPool?.heroes.includes(h.name)).map(h=>h.name))
  if(pairs){
    g.players.forEach((_,i)=>c.picks[i]=names.slice(5*i,5*i+5))
    openLineups(g,[0,1,2,3])
  }else{
    if(!duel&&names.length<16)throw Error('统率三军需要至少十六名未禁用的武将')
    c.pool=names.slice(0,duel?10:16).map((hero,i)=>({
      hero,open:!duel||i<6,
      ...((!duel||mobileDuel(g))&&g.edition==='mobile'?{heroId:identityHero(hero,g.edition)?.heroId}:{}),
    }))
    if(duel)push(g,{k:'competitionPick',first:1-first})
    else ask(g,4,'暖色主帅 · 选择轮选先后',[opt('draft:first','我方先选',{k:'competitionPick',first:4}),opt('draft:second','对方先选',{k:'competitionPick',first:1})])
  }
}

function lineupChoice(g:Game,seat:number):Decision {
  const c=g.competition!,n=c.lineup[seat].length
  const title=g.mode==='duel1v1'?'安排第'+(n+1)+'名出场武将':g.mode==='team2v2'?'选择你的武将':'为'+['主帅','一侧前锋','另一侧前锋'][n]+'布阵'
  return {id:String(++g.counter),seat,prompt:title,privateToActor:true,
    options:c.picks[seat].filter(h=>!c.lineup[seat].includes(h)).map(hero=>opt('hero:'+hero,hero,{k:'competitionLineup',seat,hero}))}
}
function openLineups(g:Game,seats:number[]) {
  const c=g.competition!
  for(const seat of seats)c.pending[seat]=lineupChoice(g,seat)
  g.decision=Object.values(c.pending)[0]
}
export function seatDecision(g:Game,seat?:number|null) {
  return seat!=null&&g.competition?.pending[seat] || g.decision
}
function assignHero(g:Game,seat:number,hero:string) {
  const p=g.players[seat]
  // Pre-expansion saves store only the original name in picks and lineups.
  const mobileCommand=g.mode==='team3v3'&&g.edition==='mobile'||mobileDuel(g)
  const h=mobileCommand?identityHero(hero,g.edition,g.competition!.pool.find(s=>s.hero===hero)?.heroId)
    :heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).find(v=>v.name===hero)
  if(!h||h.name!==hero)throw Error('布阵武将版本无效')
  if(mobileCommand){p.heroId=h.heroId;p.edition=g.edition}
  p.hero=h.name;p.faction=h.faction;p.gender=h.gender;p.maxHp=h.hp+Number(g.mode==='team3v3'&&commanders.includes(seat))
  p.hp=p.maxHp-(h.name==='神甘宁'?3:0)
}
export function competitionTask(g:Game,t:Task):boolean {
  const c=g.competition
  if(!c)return false
  const duel=g.mode==='duel1v1'
  switch(t.k){
    case 'competitionPick': {
      const taken=c.pool.filter(s=>s.owner!==undefined).length
      if(taken===c.pool.length){openLineups(g,duel?[0,1]:commanders);return true}
      const seat=Math.floor((taken+1)/2)%2===0?t.first:opposing(t.first,duel)
      const options=c.pool.flatMap((s,idx)=>s.owner===undefined?[opt('pick-general:'+idx,s.open?s.hero:'暗将 '+(idx+1),{k:'competitionTake',first:t.first,idx,seat})]:[])
      ask(g,seat,'公共将池 · 轮选武将',options)
      return true
    }
    case 'competitionTake': {
      const slot=c.pool[t.idx]
      slot.owner=t.seat;c.picks[t.seat].push(slot.hero)
      log(g,g.players[t.seat].name+' 选取了'+(slot.open?slot.hero:'一张暗将')+'。')
      push(g,{k:'competitionPick',first:t.first})
      return true
    }
    case 'competitionLineup': {
      c.lineup[t.seat].push(t.hero)
      if(c.lineup[t.seat].length===(g.mode==='team2v2'?1:3))delete c.pending[t.seat]
      else c.pending[t.seat]=lineupChoice(g,t.seat)
      g.decision=Object.values(c.pending)[0]??null
      if(g.decision)return true
      for(const seat of g.mode==='team3v3'?commanders:g.players.map((_,i)=>i)){
        if(g.mode==='team3v3')formation(seat).forEach((i,n)=>assignHero(g,i,c.lineup[seat][n]))
        else assignHero(g,seat,c.lineup[seat][0])
      }
      g.phase='布阵完成'
      c.lineup=c.lineup.map(q=>duel?q.slice(1):[])
      const divine=g.players.flatMap((p,seat)=>p.faction==='神'||p.faction==='魔'?[{k:'divineFaction',seat}]:[])
      push(g,...divine,{k:'competitionOpening'})
      return true
    }
    case 'competitionOpening':
      if(g.mode==='team3v3')ask(g,1,'冷色主帅 · 哪一方先行动？',commanders.map(seat=>opt('opening:'+seat,g.players[seat].role+'先手',{k:'competitionFirstTurn',seat})))
      else push(g,{k:'competitionFirstTurn',seat:c.first})
      return true
    case 'competitionFirstTurn':
      c.first=t.seat;g.active=t.seat
      if(g.mode==='team3v3'){g.round=1;c.acted=[t.seat]}
      push(g,{k:'deal'},{k:'startTurn',seat:t.seat,...(g.mode==='team3v3'&&g.edition==='mobile'?{commandRound:true}:{})})
      return true
    case 'competitionResume':
      nextTeamTurn(g,t.previous)
      return true
    case 'competitionUnit': {
      c.partner=undefined
      if(!commanders.includes(t.seat)){
        c.partner=g.players.findIndex((p,i)=>p.alive&&i!==t.seat&&p.role===g.players[t.seat].role&&!commanders.includes(i)&&!c.acted.includes(i))
        if(c.partner<0)delete c.partner
      }
      c.acted.push(t.seat)
      push(g,{k:'startTurn',seat:t.seat,...(g.edition==='mobile'&&c.acted.length===1?{commandRound:true}:{})})
      return true
    }
    default:return false
  }
}
export function nextTeamTurn(g:Game,previous:number) {
  const c=g.competition!
  if(c.partner!==undefined){
    const seat=c.partner;delete c.partner
    if(g.players[seat].alive&&!c.acted.includes(seat)){c.acted.push(seat);push(g,{k:'startTurn',seat});return}
  }
  const living=g.players.flatMap((p,i)=>p.alive?[i]:[])
  let available=living.filter(i=>!c.acted.includes(i))
  if(!available.length){
    if(g.round>=120){g.winner='和局';return}
    g.round++;c.acted=[];available=living
    // 回天 expires before an order can be assigned to the returning general.
    // Resolve death and victory first, then recompute eligible living units.
    const expired=g.edition==='mobile'?living.filter(i=>g.players[i].flags.huitianUsed):[]
    if(expired.length){
      push(g,...expired.map(to=>({k:'forestDeath',to,from:null,direct:true})),{k:'competitionResume',previous})
      return
    }
  }
  const other=available.filter(i=>g.players[i].role!==g.players[previous].role)
  const choices=other.length?other:available
  if(choices.length===1){push(g,{k:'competitionUnit',seat:choices[0]});return}
  const chief=choices[0]<3?1:4
  ask(g,chief,'主帅 · 分配本方行动权',choices.map(i=>opt('unit:'+i,g.players[i].hero+'先行动',{k:'competitionUnit',seat:i})))
}
export function competitionWinner(g:Game,dead:number) {
  const c=g.competition!,side=g.players[dead].role
  if(g.mode==='duel1v1')c.fallen[dead].push(g.players[dead].hero)
  const lost=g.mode==='duel1v1'?!c.lineup[dead].length:g.mode==='team3v3'?commanders.includes(dead):!g.players.some(p=>p.alive&&p.role===side)
  if(lost)g.winner=(side==='暖色'?'冷色':'暖色')+'胜利'
}
export function competitionBurial(g:Game,dead:number,killer?:number) {
  const c=g.competition!,p=g.players[dead]
  if(g.mode==='duel1v1'){
    const next=c.lineup[dead].shift()
    if(!next)return
    if(g.active===dead){
      for(const id of [...g.table])discard(g,id)
      while(g.resolutionStack?.length)closePlay(g,g.resolutionStack.at(-1)!.id,true)
      g.stack=[];push(g,{k:'startTurn',seat:1-dead})
    }
    p.flags={};p.alive=true
    assignHero(g,dead,next)
    const n=openingHand(g,dead)
    draw(g,dead,n)
    log(g,p.name+' 换将，'+next+' 出场并摸'+(n===4?'四':n)+'张牌。')
    arrival(g,dead)
  }else if(g.mode==='team2v2'){
    const ally=g.players.findIndex(q=>q.role===p.role&&q.alive)
    if(ally>=0)draw(g,ally,1)
  }else if(killer!=null&&g.players[killer].alive&&p.role!==g.players[killer].role)draw(g,killer,3)
}
export function teammateHand(g:Game,viewer:number|null,target:number) {
  return !!g.competition&&g.mode!=='duel1v1'&&viewer!=null&&g.players[viewer]?.alive&&g.players[target].alive&&g.players[viewer].role===g.players[target].role
}
export function competitionView(g:Game,viewer:number|null,all:boolean) {
  const c=g.competition
  if(!c)return undefined
  const canSee=(seat:number)=>all||!!g.winner||viewer===seat||teammateHand(g,viewer,seat)
  return {version:c.version,first:c.first,acted:[...c.acted],
    pool:c.pool.map(s=>{
      const visible=s.open||all||g.winner||s.owner!==undefined&&canSee(s.owner)
      return {owner:s.owner,hero:visible?s.hero:null,...(visible&&s.heroId?{heroId:s.heroId}:{})}
    }),
    rosters:c.lineup.map((q,i)=>({remaining:g.phase==='选将'&&!canSee(i)?0:q.length,fallen:[...c.fallen[i]],...(canSee(i)?{lineup:[...q],picks:[...c.picks[i]],intent:g.phase==='选将'?c.intents?.[i]:undefined}:{})}))}
}
