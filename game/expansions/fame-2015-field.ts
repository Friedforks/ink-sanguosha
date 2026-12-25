import { distance, inAttackRange } from '../cards'
import { cardMeta } from '../catalog'
import { reveal } from '../reveals'
import { ask, discard, draw, emit, moveToHand, opt, order, push, random, red, remove, skill, skillSourceId } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseCards, chooseSeats, chooseZone, others } from './picks'
import { cardsOf, offeredCards } from './choices'

function available(g: Game, seat: number, name: string) {
  return g.active === seat && g.phase === '出牌阶段' && !g.turn.mobileUsed?.[name] && skill(g,seat,name)
}

function spend(g: Game, name: string) {
  const used = g.turn.mobileUsed ??= {}
  used[name] = true
}

export function fame2015FieldOptions(g: Game, seat: number): Option[] {
  const options: Option[] = []
  if (available(g,seat,'安国') && others(g,seat).some(i => g.players[i].equip.length))
    options.push(opt('skill:安国','安国 · 收回一件装备',{k:'fameAnguo',seat}))
  if (available(g,seat,'怀异') && g.players[seat].hand.length)
    options.push(opt('skill:怀异','怀异 · 公开所有手牌',{k:'fameHuaiyi',seat}))
  if (available(g,seat,'怃戎') && g.players[seat].hand.length && others(g,seat).some(i => g.players[i].hand.length))
    options.push(opt('skill:怃戎','怃戎 · 双方同时展示手牌',{k:'fameWurong',seat}))
  if (available(g,seat,'宴诛') && others(g,seat).some(i => cardsOf(g,i).length))
    options.push(opt('skill:宴诛','宴诛 · 令对方弃一张牌或交出全部装备',{k:'fameYanzhu',seat}))
  return options
}

function attackTargets(g: Game, seat: number) {
  return others(g,seat).filter(i => inAttackRange(g,seat,i)).length
}

/** Both damage windows consume the same once-per-turn opportunity. */
function yaoming(g: Game, t: Task, seat: number) {
  if (seat == null || g.turn.fameYaoming?.[seat] || !skill(g,seat,'邀名')) return false
  const count = g.players[seat].hand.length
  const options = others(g,seat).flatMap(to => {
    const player = g.players[to]
    if (player.hand.length === count) return []
    const effect = player.hand.length > count ? '随机弃去一张手牌' : '摸一张牌'
    return [opt('target:'+to,player.name+' · '+effect,{k:'fameYaoming',seat,to})]
  })
  if (!options.length) return false
  push(g,{...t,fame2015FieldChecked:t.k})
  ask(g,seat,'邀名 · 选择一名手牌数不同的角色',[...options,opt('pass','放弃发动')],{skill:'邀名'})
  return true
}

export function fame2015FieldTrigger(g: Game, t: Task) {
  if (t.fame2015FieldChecked === t.k) return false
  if (t.k === 'forestSourceDamage' && t.from === g.active && g.phase === '出牌阶段' && g.turn.fameJigongCounting)
    g.turn.fameJigong += t.n
  if (t.k === 'forestSourceDamage' || t.k === 'afterDamage')
    return yaoming(g,t,t.k === 'afterDamage' ? t.to : t.from)
  if (t.k !== 'damage' || t.from == null ||
    !g.players[t.to]?.alive || !skill(g,t.from,'倾袭')) return false
  if (skillSourceId(g,t.from,'倾袭') === 'mobile:identity:560') {
    // A declined hit can still propagate to another seat, creating a new window.
    if (t.from === t.to || t.jieQingxiCheckedTo === t.to || g.turn.jieQingxi?.[t.from]) return false
    const n = Math.max(1,4-distance(g,t.from,t.to))
    const damage = {...t,jieQingxiCheckedTo:t.to}
    ask(g,t.from,'倾袭 · 是否令'+g.players[t.to].name+'选择弃置'+n+'张手牌或多受一点伤害？',[
      opt('invoke','发动倾袭',{k:'fameQingxi',seat:t.from,to:t.to,damage,n,jie:true}),
      opt('pass','放弃发动',damage),
    ],{skill:'倾袭'})
    return true
  }
  if (t.name !== '杀' || t.chain || t.transferred) return false
  const weapon = g.players[t.from].equip.find(id => cardMeta[g.cards[id].name].type === '武器')
  if (weapon === undefined) return false
  const n = cardMeta[g.cards[weapon].name].range ?? 1
  const damage = {...t,fame2015FieldChecked:t.k}
  ask(g,t.from,'倾袭 · 是否令'+g.players[t.to].name+'弃置'+n+'张手牌并弃掉你的武器，否则伤害加一？',[
    opt('invoke','发动倾袭',{k:'fameQingxi',seat:t.from,to:t.to,damage,weapon,n}),
    opt('pass','放弃发动',damage),
  ],{skill:'倾袭'})
  return true
}

function huaiyiTargets(g: Game, seat: number, n: number, taken: number[]) {
  const options = others(g,seat).filter(to => {
    const p = g.players[to]
    return !taken.includes(to) && (p.hand.length || p.equip.length)
  }).map(to => opt('target:'+to,g.players[to].name+' · '+g.players[to].hero,{k:'fameHuaiyiZone',seat,to,n,taken}))
  const finish: Task[] = taken.length > 1 ? [{k:'loseHp',to:seat,n:1,name:'怀异'}] : []
  if (taken.length >= n || !options.length || !g.players[seat].alive) {
    push(g,...finish)
    return
  }
  options.push(opt('done',taken.length > 1 ? '结束并失去一点体力' : '结束获得',...finish))
  ask(g,seat,'怀异 · 选择其他角色（已获得 '+taken.length+' / '+n+' 张）',options,{skill:'怀异',selectedSeats:taken})
}

function xingxue(g: Game, seat: number, targets: number[]) {
  const p = g.players[seat]
  if (!skill(g,seat,'兴学')) return
  const limit = p.flags.fameXingxue ? p.maxHp : p.hp
  const remaining = order(g,seat).filter(i => !targets.includes(i))
  const done: Task = {k:'fameXingxueUse',seat,targets}
  if (targets.length >= limit || !remaining.length) {
    if (targets.length) push(g,done)
    return
  }
  const options = remaining.map(to => opt('target:'+to,g.players[to].name+' · '+g.players[to].hero,
    {k:'fameXingxue',seat,targets:[...targets,to]}))
  if (targets.length) options.push(opt('done','确定选择',done))
  options.push(opt('pass','放弃发动'))
  ask(g,seat,'兴学 · 已选择 '+targets.length+' / '+limit+' 人',options,{skill:'兴学',selectedSeats:targets})
}

function shifei(g: Game, seat: number, req: Task) {
  const living = order(g,g.active)
  const max = Math.max(...living.map(i => g.players[i].hand.length))
  const leaders = living.filter(i => g.players[i].hand.length === max)
  if (!max || (leaders.length === 1 && leaders[0] === g.active)) {
    push(g,{...req,fameShifeiTried:true})
    return
  }
  chooseSeats(g,seat,'饰非',leaders,{k:'fameShifeiZone',seat,req},false)
}

function shownName(g: Game, seat: number, card: number) {
  const name = g.cards[card].name
  if (name==='火杀' || name==='雷杀' || (name==='闪' && g.players[seat].hp===1 && skill(g,seat,'矢志'))) return '杀'
  return name
}

export function handleFame2015Field(g: Game, t: Task): boolean {
  const {seat,to,card} = t
  switch (t.k) {
    case 'fameAnguo':
      chooseSeats(g,seat,'安国',others(g,seat).filter(i => g.players[i].equip.length),{k:'fameAnguoPick',seat})
      break
    case 'fameAnguoPick':
      chooseZone(g,seat,to,'安国',{k:'fameAnguoReturn',seat},'e',true)
      break
    case 'fameAnguoReturn': {
      if (!available(g,seat,'安国') || seat === to || !g.players[to]?.alive || !g.players[to].equip.includes(card)) break
      spend(g,'安国')
      const before = attackTargets(g,to)
      emit(g,{type:'skill',from:seat,to,label:'安国'})
      reveal(g,'pick','安国',[card],{seat:to,note:'收回装备'})
      moveToHand(g,to,card)
      if (attackTargets(g,to) < before) draw(g,seat,1)
      break
    }
    case 'fameYaoming': {
      if (g.turn.fameYaoming?.[seat] || !skill(g,seat,'邀名') || !g.players[to]?.alive) break
      const hand = g.players[to].hand
      const diff = hand.length - g.players[seat].hand.length
      if (!diff) break
      const used = g.turn.fameYaoming ??= {}
      used[seat] = true
      emit(g,{type:'skill',from:seat,to,label:'邀名'})
      if (diff > 0) discard(g,hand[Math.floor(random(g)*hand.length)])
      else draw(g,to,1)
      break
    }
    case 'fameQingxi': {
      const {damage,n,weapon} = t
      if (t.jie) {
        const used = g.turn.jieQingxi ??= {}
        used[seat] = true
      }
      emit(g,{type:'skill',from:seat,to,label:'倾袭'})
      const bonus = {...damage,n:Number(damage.n ?? 1)+1}
      if (t.jie && damage.windAmount != null) bonus.windAmount = damage.windAmount + 1
      if (g.players[to].hand.length < n) {
        push(g,bonus)
        break
      }
      const cost: Task[] = [{k:'packDiscard',seat:to,n,handOnly:true,name:'倾袭'}]
      if (!t.jie) cost.push({k:'fameQingxiWeapon',seat,weapon})
      ask(g,to,t.jie?'倾袭 · 选择如何承受此次伤害':'倾袭 · 选择如何承受这张杀',[
        opt('discard','弃掉'+n+'张手牌'+(t.jie?'':'和对方的'+g.cards[weapon].name),...cost,damage),
        opt('damage','伤害加一',bonus),
      ],{skill:'倾袭'})
      break
    }
    case 'fameQingxiWeapon':
      if (g.players[seat].equip.includes(t.weapon)) discard(g,t.weapon)
      break
    case 'fameHuaiyi': {
      const hand = g.players[seat].hand
      if (!available(g,seat,'怀异') || !hand.length) break
      spend(g,'怀异')
      emit(g,{type:'skill',from:seat,label:'怀异'})
      reveal(g,'show','怀异',hand,{seat,note:'展示全部手牌'})
      const reds = hand.filter(id => red(g,id,seat)).length
      if (reds && reds < hand.length) ask(g,seat,'怀异 · 选择弃置哪一种颜色',[
        opt('red','红色 '+reds+' 张',{k:'fameHuaiyiPay',seat,isRed:true}),
        opt('black','黑色 '+(hand.length-reds)+' 张',{k:'fameHuaiyiPay',seat,isRed:false}),
      ],{skill:'怀异',revealed:[...hand]})
      break
    }
    case 'fameHuaiyiPay': {
      const costs = g.players[seat].hand.filter(id => red(g,id,seat) === t.isRed)
      push(g,{k:'fameHuaiyiNext',seat,n:costs.length,taken:[]})
      for (const id of costs) discard(g,id)
      break
    }
    case 'fameHuaiyiNext':
      huaiyiTargets(g,seat,t.n,t.taken)
      break
    case 'fameHuaiyiZone':
      chooseZone(g,seat,to,'怀异',{...t,k:'fameHuaiyiTake'},'he')
      break
    case 'fameHuaiyiTake': {
      if (!g.players[seat].alive || t.taken.includes(to)) break
      const owner = g.players[to]
      if (!owner.hand.includes(card) && !owner.equip.includes(card)) break
      emit(g,{type:'skill',from:seat,to,label:'怀异'})
      push(g,{k:'fameHuaiyiNext',seat,n:t.n,taken:[...t.taken,to]})
      moveToHand(g,seat,card)
      break
    }
    case 'fameWurong':
      chooseSeats(g,seat,'怃戎',others(g,seat).filter(i => g.players[i].hand.length),{k:'fameWurongOwn',seat})
      break
    case 'fameWurongOwn':
      chooseCards(g,seat,'怃戎',g.players[seat].hand,{k:'fameWurongOther',seat,to})
      break
    case 'fameWurongOther':
      if (!available(g,seat,'怃戎') || !g.players[seat].hand.includes(card) || !g.players[to]?.hand.length) break
      spend(g,'怃戎')
      emit(g,{type:'skill',from:seat,to,label:'怃戎'})
      // Only the private continuation carries the first player's choice.
      chooseCards(g,to,'怃戎',g.players[to].hand,{k:'fameWurongShow',seat,to,own:card},false)
      break
    case 'fameWurongShow': {
      const {own} = t
      if (!g.players[seat].hand.includes(own) || !g.players[to].hand.includes(card)) break
      reveal(g,'show','怃戎',[own,card],{seat,captions:[g.players[seat].name,g.players[to].name]})
      const slash = shownName(g,seat,own) === '杀'
      const dodge = shownName(g,to,card) === '闪'
      if (slash === dodge) break
      push(g,slash ? {k:'damage',name:'怃戎',from:seat,to,n:1} : {k:'fameWurongGain',seat,to})
      discard(g,own)
      break
    }
    case 'fameWurongGain':
      if (g.players[seat].alive && g.players[to].alive)
        chooseZone(g,seat,to,'怃戎',{k:'fameWurongTake',seat},'he')
      break
    case 'fameWurongTake':
      if (g.players[seat].alive && cardsOf(g,to).includes(card)) moveToHand(g,seat,card)
      break
    case 'fameJigong':
      ask(g,seat,'急攻 · 摸两张牌，本回合以本阶段伤害点数为手牌上限？',[
        opt('invoke','发动急攻',{k:'fameJigongUse',seat}),opt('pass','放弃发动'),
      ],{skill:'急攻'})
      break
    case 'fameJigongUse':
      g.turn.fameJigong = 0
      g.turn.fameJigongCounting = true
      emit(g,{type:'skill',from:seat,label:'急攻'})
      draw(g,seat,2)
      break
    case 'fameShifei':
      emit(g,{type:'skill',from:seat,to:g.active,label:'饰非'})
      push(g,{k:'draw',seat:g.active,n:1},{...t,k:'fameShifeiCheck'})
      break
    case 'fameShifeiCheck':
      shifei(g,seat,t.req)
      break
    case 'fameShifeiZone': {
      const next = {...t,k:'fameShifeiPay'}
      if (seat === to) chooseCards(g,seat,'饰非',cardsOf(g,seat),next,false)
      else chooseZone(g,seat,to,'饰非',next,'he')
      break
    }
    case 'fameShifeiPay':
      push(g,{k:'discard',card},{k:'payResponse',req:t.req,ids:[]})
      break
    case 'fameYanzhu':
      chooseSeats(g,seat,'宴诛',others(g,seat).filter(i => cardsOf(g,i).length),{k:'fameYanzhuAsk',seat})
      break
    case 'fameYanzhuAsk': {
      if (!available(g,seat,'宴诛') || !cardsOf(g,to).length) break
      spend(g,'宴诛')
      emit(g,{type:'skill',from:seat,to,label:'宴诛'})
      const options = [opt('discard','弃一张牌',{k:'packDiscard',seat:to,name:'宴诛',n:1})]
      if (g.players[to].equip.length) options.push(opt('give','交出全部装备，令对方的兴学升级',{k:'fameYanzhuGive',seat,to}))
      if (options.length === 1) push(g,...options[0].next)
      else ask(g,to,'宴诛 · 选择如何处理牌',options,{skill:'宴诛'})
      break
    }
    case 'fameYanzhuGive': {
      const equipment = [...g.players[to].equip]
      if (!equipment.length) break
      for (const id of equipment) moveToHand(g,seat,id)
      g.players[seat].flags.fameXingxue = true
      emit(g,{type:'status',from:seat,to:seat,label:'失去宴诛，兴学升至二级'})
      break
    }
    case 'fameXingxue':
      xingxue(g,seat,t.targets)
      break
    case 'fameXingxueUse':
      push(g,...order(g,seat).filter(i => t.targets.includes(i)).map(i => ({k:'fameXingxueDraw',seat,to:i})))
      break
    case 'fameXingxueDraw':
      if (!g.players[to].alive) break
      emit(g,{type:'skill',from:seat,to,label:'兴学'})
      push(g,{k:'draw',seat:to,n:1},{k:'fameXingxueChoose',seat:to})
      break
    case 'fameXingxueChoose':
      if (g.players[seat].alive) chooseCards(g,seat,'兴学',offeredCards(g,seat),{k:'fameXingxueTop',seat},false)
      break
    case 'fameXingxueTop':
      if (offeredCards(g,seat).includes(card)&&remove(g,card)!==false) {
        g.pile.push(card)
      }
      break
    default: return false
  }
  return true
}
