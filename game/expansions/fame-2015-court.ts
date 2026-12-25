import { cardMeta } from '../catalog'
import { canSlash, playable } from '../cards'
import { ask, discard, draw, effectiveSuit, emit, label, opt, order, push, red, remove, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf } from './choices'
import { jileiLocked } from './mobile-council'
import { chooseSeats, others } from './picks'

const basicName = (name:string) => name==='火杀'||name==='雷杀' ? '杀' : name

export function rememberBasic(g: Game, seat: number, name: string) {
  name = basicName(name)
  if (cardMeta[name]?.type !== '基本' || g.edition !== 'mobile' && !skill(g,seat,'活墨')) return
  const bySeat = g.turn.fameBasics ??= {}
  const used: string[] = bySeat[seat] ??= []
  if (!used.includes(name)) used.push(name)
}

export function fame2015CardSteps(g: Game, t: Task, playId: number, targets: number[]): Task[] {
  const {from,name,costs} = t
  rememberBasic(g,from,name)
  if (t.conversion === '战绝') {
    const duels = g.turn.fameDuels ??= {}
    duels[playId] = []
  }
  if (g.phase !== '出牌阶段' || from !== g.active || g.turn.famePhaseDamaged ||
    costs.length !== 1 || effectiveSuit(g,from,costs[0]) !== '黑桃') return []
  const affected = name === '借刀杀人' ? targets.slice(0,1) : targets
  return others(g,from).filter(seat=>skill(g,seat,'佐定')).map(seat=>({k:'fameZuoding',seat,targets:affected}))
}

export function fame2015Damage(g: Game, t: Task) {
  if (g.phase==='出牌阶段' && g.edition==='mobile') g.turn.famePhaseDamaged = true
  const hurt: number[] | undefined = g.turn.fameDuels?.[t.playId]
  if (hurt && t.name==='决斗' && !hurt.includes(t.to)) hurt.push(t.to)
}

function cardsFor(g:Game, seat:number, req?:Task) {
  const handBlocked = g.turn.xiongluanTo===seat || g.turn.btOath?.[seat]!==undefined
  return cardsOf(g,seat).filter(id => !handBlocked || !g.players[seat].hand.includes(id))
    .filter(id => req?.useSlashTo===undefined || canSlash(g,seat,req.useSlashTo,[id]))
}

function inkChoices(g:Game, seat:number, req?:Task): string[] {
  if (req && (req.assist || req.respondOnly || req.name==='杀' && !req.success.some((s:Task)=>s.k==='cardFollowSlash'))) return []
  const used: string[] = g.turn.fameBasics?.[seat] ?? []
  const slash = ['杀','火杀','雷杀']
  const names = !req ? [...slash,'桃','酒'] : req.name==='杀' ? slash :
    [req.name,...(req.name==='桃' && req.dyingSeat===seat ? ['酒'] : [])]
  return names.filter(name => cardMeta[basicName(name)]?.type==='基本' && !used.includes(basicName(name)) &&
    (name!=='酒' || !skill(g,seat,'禁酒')) && !!g.cards.some(c=>c.name===name))
}

function inkCosts(g:Game, seat:number, name:string, req?:Task) {
  return cardsFor(g,seat,req).filter(id => !jileiLocked(g,seat,id) && !red(g,id,seat) && cardMeta[g.cards[id].name]?.type !== '基本' &&
    (req || playable(g,seat,name,[id])))
}

function shu(g:Game, seat:number) {
  return order(g,g.active).filter(i=>i!==seat && g.players[i].faction==='蜀')
}

export function fame2015CourtOptions(g: Game, seat: number, req?: Task): Option[] {
  const out: Option[]=[]
  const hand=g.players[seat].hand
  if (!req && hand.length && !g.turn.fameZhanjueLocked && skill(g,seat,'战绝') && playable(g,seat,'决斗',hand))
    out.push(opt('skill:战绝','战绝 · 全部手牌作为决斗',{k:'cardSelect',from:seat,name:'决斗',conversion:'战绝',costs:[...hand],chosen:[]}))
  if ((!req || req.name==='杀' && !req.noLord && !req.fameQinwangTried) && skill(g,seat,'勤王') && shu(g,seat).length &&
    cardsFor(g,seat,req).some(id=>req || playable(g,seat,'杀',[id])))
    out.push(opt('skill:勤王','勤王 · 弃一张牌请蜀将代出杀',{k:'fameQinwang',seat,req}))
  if (skill(g,seat,'活墨')) {
    const names=inkChoices(g,seat,req).filter(name=>inkCosts(g,seat,name,req).length)
    if (names.length) out.push(opt('skill:活墨','活墨 · 黑色非基本牌置顶转化',{k:'fameHuomo',seat,names,req}))
  }
  return out
}

function cancel(req?: Task) {
  return opt('cancel','取消选择',...(req ? [req] : []))
}

function qinwangRequest(g:Game, t:Task) {
  const {seat,req,to} = t
  const queue = (t.queue as number[]).filter(i=>g.players[i].alive)
  if (!queue.length) {
    if (req) push(g,{...req,fameQinwangTried:true})
    return
  }
  const ally=queue[0]
  const success:Task[] = req?.success ?? [{k:'lordSlash',seat,to}]
  push(g,{k:'response',seat:ally,name:'杀',noLord:true,assist:'勤王',
    prompt:'勤王 · 是否为'+g.players[seat].name+'打出一张杀并摸一张牌？',
    playId:req?.playId,targetKey:req?.targetKey,
    success:[{k:'draw',seat:ally,n:1},...success],failure:[{...t,queue:queue.slice(1)}]})
}

export function handleFame2015Court(g:Game,t:Task):boolean {
  const {seat,card,req,name} = t
  switch (t.k) {
    case 'fameZuoding': {
      const targets = (t.targets as number[]).filter(i=>g.players[i].alive)
      if (targets.length && skill(g,seat,'佐定')) chooseSeats(g,seat,'佐定',targets,{k:'fameZuodingDraw',seat})
      break
    }
    case 'fameZuodingDraw':
      emit(g,{type:'skill',from:seat,to:t.to,label:'佐定'})
      draw(g,t.to,1)
      break
    case 'fameHuomo': {
      const names: string[] = t.names
      if (names.length===1) push(g,{k:'fameHuomoCost',seat,name:names[0],req})
      else ask(g,seat,'活墨 · 选择需要使用的基本牌',[
        ...names.map(n=>opt('basic:'+n,n,{k:'fameHuomoCost',seat,name:n,req})),cancel(req),
      ],{skill:'活墨'})
      break
    }
    case 'fameHuomoCost':
      ask(g,seat,'活墨 · 将一张牌置于牌堆顶，视为使用'+name,[
        ...inkCosts(g,seat,name,req).map(id=>opt('card:'+id,label(g,id),req ?
          {k:'fameHuomoPay',seat,card:id,next:{k:'payResponse',ids:[],req:{...req,name:basicName(name)},skill:'活墨',
            soulNature:name==='火杀'?'fire':name==='雷杀'?'thunder':undefined}} :
          {k:'cardSelect',from:seat,name,conversion:'活墨',costs:[id],chosen:[]})),
        cancel(req),
      ],{skill:'活墨'})
      break
    case 'cardCommit':
      if (t.conversion!=='活墨' || !t.costs.length) return false
      push(g,{k:'fameHuomoPay',seat:t.from,card:t.costs[0],next:{...t,costs:[]}})
      break
    case 'fameHuomoPay':
      if (skill(g,seat,'活墨') && cardsOf(g,seat).includes(card) && !jileiLocked(g,seat,card) && remove(g,card)!==false) {
        push(g,t.next)
        g.pile.push(card)
      }
      break
    case 'fameZhanjueEnd': {
      const hurt: number[] | undefined = g.turn.fameDuels?.[t.playId]
      if (!hurt) break
      delete g.turn.fameDuels[t.playId]
      for (const who of [seat,...hurt]) {
        if (!g.players[who].alive) continue
        const n = draw(g,who,1).length
        if (who===seat) g.turn.fameZhanjueCount = (g.turn.fameZhanjueCount ?? 0) + n
      }
      if (g.turn.fameZhanjueCount>=2) g.turn.fameZhanjueLocked=true
      break
    }
    case 'fameQinwang':
      ask(g,seat,'勤王 · 选择一张牌作为代价',[
        ...cardsFor(g,seat,req).filter(id=>req || playable(g,seat,'杀',[id]))
          .map(id=>opt('card:'+id,label(g,id),{k:req?'fameQinwangPay':'fameQinwangTarget',seat,card:id,req})),
        cancel(req),
      ],{skill:'勤王'})
      break
    case 'fameQinwangTarget':
      chooseSeats(g,seat,'勤王',others(g,seat).filter(to=>canSlash(g,seat,to,[card])),{k:'fameQinwangPay',seat,card})
      break
    case 'fameQinwangPay':
      if (!cardsOf(g,seat).includes(card) || !skill(g,seat,'勤王')) break
      emit(g,{type:'skill',from:seat,to:t.to,label:'勤王'})
      push(g,{k:'fameQinwangAsk',seat,to:t.to,req,queue:shu(g,seat)})
      discard(g,card)
      break
    case 'fameQinwangAsk':
      qinwangRequest(g,t)
      break
    default: return false
  }
  return true
}
