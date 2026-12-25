import { addToEquip } from './shared'
import { cardMeta } from './catalog'
import { canSurvey } from './expansions/frontier/kingdom/formation'
import { canExchange } from './expansions/frontier/kingdom/court'
import { canSlash } from './cards'
import { chooseCard, chooseSeat, cardsOf } from './expansions/choices'
import { bindKingdomDeclaration, hiddenKingdomSlot, kingdomCanShow, kingdomSideOnShow, kingdomSkills } from './kingdoms'
import { kingdomHero } from './kingdoms-catalog'
import { rememberLook } from './match-memory'
import { kingdomAlly, knownSide } from './kingdoms-cards'
import { addToHand, ask, discard, draw, emit, label, log, moveToHand, opt, order, nextSeat, push, red, remove, skill, takeTop } from './shared'
import type { Game, Option, Task } from './types'

const equipment = (g: Game, seat: number) => cardsOf(g, seat).filter(id =>
  ['武器','防具','+1马','-1马'].includes(cardMeta[g.cards[id].name].type))
const qingchengCards=(g:Game,seat:number)=>g.edition==='mobile'
  ?cardsOf(g,seat).filter(id=>!red(g,id,seat)):equipment(g,seat)
const others = (g: Game, seat: number) => order(g,nextSeat(g,seat)).filter(i => i !== seat)
const paired = (g: Game, i: number) => g.players[i].kingdom?.headShown && g.players[i].kingdom?.deputyShown && !g.players[i].flags.kgRemovedSlots?.length
const canContest = (g: Game, seat: number) => others(g, seat).filter(i => g.players[i].hand.length && !skill(g,i,'谦节'))

export function hasPrinted(g: Game, seat: number, name: string) {
  const p = g.players[seat]
  return !!p?.alive && !!p.kingdom && kingdomSkills(p, false).some(s => s.name === name)
}

export function scheduleKingdomSkill(g: Game, seat: number, name: string, other: Record<string, unknown> = {}) {
  if (!g.players[seat]?.kingdom && g.edition==='mobile' && ['神智','淑慎','骁果','狂斧','双刃'].includes(name)) {
    if (skill(g,seat,name)) push(g,{k:'kgGeneral',seat,name,...other})
    return
  }
  if (!hasPrinted(g, seat, name)) return
  if(name==='随势')push(g,{k:'kgTriggerWindow',seat,skills:[name]},{k:'kgGeneral',seat,name,...other})
  else push(g,{k:'kgGeneral',seat,name,...other})
}

export function kingdomPhaseSkills(g: Game, seat: number, phase: 'prepare' | 'play' | 'end') {
  if (g.mode !== 'kingdoms' && g.edition!=='mobile') return
  if (phase==='play'&&g.mode==='kingdoms'&&g.edition==='mobile') scheduleKingdomSkill(g,seat,'奋迅')
  if(phase==='play'&&g.players[seat].kingdom&&g.edition==='mobile'){
    delete g.turn.kg24Fan
    delete g.turn.kg24Recipients
    delete g.turn.kg24GiftCount
    for(const i of others(g,seat).reverse())if(hasPrinted(g,i,'鸩毒')&&g.players[i].hand.length)
      push(g,{k:'kg24Poison',seat:i,to:seat})
  }
  if (phase === 'prepare' && g.players[seat].hand.length) scheduleKingdomSkill(g, seat, '神智')
  if (phase === 'play' && g.players[seat].hand.length && canContest(g,seat).length) scheduleKingdomSkill(g, seat, '双刃')
  if (phase === 'end') for (const i of others(g, seat).reverse()) {
    if (g.players[i].hand.some(id => cardMeta[g.cards[id].name].type === '基本')) scheduleKingdomSkill(g, i, '骁果', { to: seat })
  }
}

export function kingdomDyingSkills(g: Game, victim: number, source: number | null, death: boolean, actor?: number) {
  if (g.mode !== 'kingdoms' || !death && source == null) return
  const who = death ? victim : source!
  for (const seat of actor===undefined ? order(g, g.active).reverse() : [actor]) {
    if (seat === victim || !hasPrinted(g, seat, '随势')) continue
    const hidden=hiddenKingdomSlot(g,seat,'随势')
    const mySide = hidden?kingdomSideOnShow(g,seat,hidden):knownSide(g,seat)
    if (seat !== who && (!mySide || mySide!==knownSide(g,who))) continue
    scheduleKingdomSkill(g, seat, '随势', { who, death })
  }
}

export function kingdomPairedDraw(g: Game, seat: number) {
  const p=g.players[seat]
  if(!p.kingdom)return false
  const options:Option[]=[]
  let privateChoice=false
  const can=(s:string)=>skill(g,seat,s)||!!hiddenKingdomSlot(g,seat,s)
  function add(names:string[],choice:Option){
    const slots=names.map(s=>hiddenKingdomSlot(g,seat,s)).filter((v):v is 'head'|'deputy'=>v!==undefined)
    if(slots.length){
      choice.next.unshift({k:'kgShow',seat,slots})
      choice.label='明置'+slots.map(s=>s==='head'?'主将':'副将').join('和')+' · '+choice.label
      privateChoice=true
    }
    options.push(choice)
  }
  if(g.edition==='mobile'&&skill(g,seat,'英姿')){
    emit(g,{type:'skill',from:seat,label:'英姿'})
    const three={k:'draw',seat,n:3}
    if(can('好施')){
      add(['好施'],opt('invoke','发动好施，共摸五张牌',{k:'forestCharity',seat,extra:1}))
      ask(g,seat,'英姿 · 是否同时发动好施？',[...options,opt('pass','只摸三张牌',three)])
      if(privateChoice)g.decision!.privateToActor=true
    }else push(g,three)
    return true
  }
  if(g.edition!=='mobile'&&can('英姿')&&can('好施'))add(['英姿','好施'],opt('both','英姿与好施 · 摸五张牌',{k:'skillEvent',seat,name:'英姿'},{k:'forestCharity',seat,extra:1}))
  if(can('好施'))add(['好施'],opt('haoshi','好施 · 额外摸两张牌',{k:'forestCharity',seat}))
  if(g.edition!=='mobile'&&can('英姿'))add(['英姿'],opt('yingzi','英姿 · 额外摸一张牌',{k:'drawSkill',seat,luoyi:false}))
  if(can('突袭')&&others(g,seat).some(i=>g.players[i].hand.length))add(['突袭'],opt('raid','突袭 · 获得其他角色的手牌',{k:'raidPick',seat,picks:[]}))
  if(g.edition!=='mobile'&&can('裸衣'))add(['裸衣'],opt('luoyi','裸衣 · 少摸一张牌',{k:'drawSkill',seat,luoyi:true}))
  if(can('再起')&&p.hp<p.maxHp)add(['再起'],opt('rise','再起 · 展示牌堆顶牌',{k:'forestRise',seat}))
  if(can('双雄'))add(['双雄'],opt('double','双雄 · 判定并获得判定牌',{k:'skillEvent',seat,name:'双雄'},{k:'judge',seat,then:{k:'fireDoubleResult',seat}}))
  if(!options.length)return false
  if(options.length===1)options[0].id='invoke'
  ask(g,seat,'摸牌阶段 · 选择发动的技能',[...options,opt('pass','正常摸两张牌',{k:'draw',seat,n:2})])
  if(privateChoice)g.decision!.privateToActor=true
  return true
}

export function kingdomActiveOptions(g: Game, seat: number) {
  const p = g.players[seat], options: Option[] = []
  if (!p.kingdom && g.edition!=='mobile') return options
  if (!(p.kingdom&&g.edition==='mobile') && skill(g,seat,'奋迅') && cardsOf(g,seat).length && g.turn.fenxunTo === undefined)
    options.push(opt('skill:奋迅','奋迅 · 弃牌，令至一名角色的距离为1',{k:'kgFenxun',seat}))
  if (!p.kingdom) return options
  if(g.edition==='mobile'&&skill(g,seat,'反间')&&!g.turn.kg24Fan&&p.hand.length&&others(g,seat).length)
    options.push(opt('skill:反间','反间 · 明送一张手牌，令其弃置同花色牌或失去体力',{k:'kg24Fan',seat}))
  if(g.edition==='mobile'&&skill(g,seat,'甘露')&&!g.turn.kg24Sweet&&order(g,seat).some(i=>canExchange(g,seat,i).length))
    options.push(opt('skill:甘露','甘露 · 交换两人的装备',{k:'kg24Sweet',seat}))
  if (g.edition==='mobile'&&skill(g,seat,'断绁')&&!g.turn.kg24Link&&others(g,seat).some(i=>!g.players[i].flags.chained))
    options.push(opt('skill:断绁','断绁 · 横置一名角色和自己',{k:'kg24Duanxie',seat}))
  if (g.edition==='mobile'&&skill(g,seat,'存嗣'))
    options.push(opt('skill:存嗣','存嗣 · 移除糜夫人并授予勇决',{k:'kg24Cunsi',seat}))
  if (g.edition==='mobile'&&skill(g,seat,'尚义')&&!g.turn.kgSurvey&&p.hand.length&&canSurvey(g,seat).length)
    options.push(opt('skill:尚义','尚义 · 互看手牌或查看暗将',{k:'kg24Shangyi',seat}))
  if (skill(g,seat,'雄异') && !p.flags.kingdomXiongyi)
    options.push(opt('skill:雄异','雄异 · 同势力各摸三张',{k:'kgXiongyi',seat}))
  if (skill(g,seat,'倾城') && qingchengCards(g,seat).length && others(g,seat).some(i=>paired(g,i)))
    options.push(opt('skill:倾城','倾城 · 暗置其他角色的一张武将牌',{k:'kgQingcheng',seat}))
  return options
}

export function kingdomHuoshuiOption(g: Game, seat: number) {
  const p = g.players[seat], k = p.kingdom
  if (!k || !kingdomCanShow(g,seat) || p.flags.silenced) return []
  return (['head','deputy'] as const).filter(slot => k[slot] === '邹氏' && !p.flags.kgDisabledSlots?.includes(slot)
    && !(slot === 'head' ? k.headShown : k.deputyShown))
    .map(slot => opt('huoshui:'+slot,'祸水 · 明置邹氏',{k:'kgShow',seat,slots:[slot]}))
}

export function handleKingdomGeneral(g: Game, t: Task) {
  const { seat, to, name } = t, p = g.players[seat]
  switch (t.k) {
    case 'kgGeneral': {
      const hidden=hiddenKingdomSlot(g,seat,name)
      if (!skill(g,seat,name) && (!hidden||name==='随势')) break
      if (name==='裸衣' && p.alive) chooseCard(g,seat,name,'摸牌结束，弃一张牌令本回合杀或决斗增伤',cardsOf(g,seat),{k:'kgLuoyiPay',seat})
      if (name === '神智' && p.hand.length)
        ask(g,seat,'神智 · 弃掉全部手牌？',[opt('invoke','发动神智',{k:'kgShenzhi',seat}),opt('pass','保留手牌')])
      if (name === '淑慎') chooseSeat(g,seat,name,!p.kingdom?'令一名其他角色摸一张牌':'令一名同势力角色摸一张牌',
        !p.kingdom?others(g,seat):others(g,seat).filter(i=>hidden?knownSide(g,i)===kingdomSideOnShow(g,seat,hidden):kingdomAlly(g,seat,i)),{k:'kgShushen',seat})
      if (name === '双刃' && p.hand.length) chooseSeat(g,seat,name,'选择拼点对手',canContest(g,seat),{k:'kgShuangren',seat})
      if (name === '奋迅') chooseSeat(g,seat,name,'选择本回合距离视为一的角色',others(g,seat),{k:'kgFenxunPay',seat})
      if (name === '骁果' && g.players[to].alive) chooseCard(g,seat,name,'弃一张基本牌',p.hand.filter(id=>cardMeta[g.cards[id].name].type==='基本'),{k:'kgXiaoguo',seat,to})
      if (name === '礼让' && g.discard.includes(t.card)) chooseSeat(g,seat,name,'将'+label(g,t.card)+'交给另一人',others(g,seat),{k:'kgLirang',seat,card:t.card})
      if (name === '枭姬') push(g,{k:'lostEquip',seat})
      if (name === '行殇') push(g,{k:'forestInheritance',seat,to})
      if (name === '死谏') chooseSeat(g,seat,name,'弃置一名其他角色的一张牌',others(g,seat).filter(i=>cardsOf(g,i).length),{k:'kgSijian',seat})
      if (name === '随势' && (t.who===seat || kingdomAlly(g,seat,t.who))) {
        emit(g,{type:'skill',from:seat,label:name})
        if (t.death && g.edition==='mobile'&&p.hand.length) {
          ask(g,seat,'随势 · 同势力角色死亡，选择代价',[
            opt('lose','失去1点体力',{k:'loseHp',to:seat,n:1}),
            opt('discard','弃置全部手牌',{k:'discard',cards:p.hand.slice()}),
          ],{skill:name})
        } else if (t.death) push(g,{k:'loseHp',to:seat,n:1})
        else draw(g,seat,1)
      }
      if (name === '狂斧' && g.players[to].alive) {
        if (p.kingdom && g.edition==='mobile') {
          if(cardsOf(g,to).length)ask(g,seat,'狂斧 · 选择如何处理目标的一张牌',[
            opt('take','获得',{k:'kgKuangfuChoose',seat,to,take:true}),
            opt('discard','弃置',{k:'kgKuangfuChoose',seat,to,take:false}),
            opt('pass','放弃发动')
          ],{skill:name})
          if(hidden)bindKingdomDeclaration(g,seat,name)
          break
        }
        const options = g.players[to].equip.flatMap(card=>{
          const type = cardMeta[g.cards[card].name].type
          const choices = [opt('discard:'+card,'弃置 '+label(g,card),{k:'kgKuangfu',seat,to,card})]
          if (!p.flags.closedSlots?.includes(type)&&!p.equip.some(id=>cardMeta[g.cards[id].name].type===type))
            choices.push(opt('equip:'+card,'移入装备区 '+label(g,card),{k:'kgKuangfu',seat,to,card,equip:true}))
          return choices
        })
        if (options.length) ask(g,seat,'狂斧 · 选择目标的一件装备',[...options,opt('pass','放弃发动')])
      }
      if(hidden)bindKingdomDeclaration(g,seat,name)
      break
    }
    case 'kgShenzhi': {
      const hand = [...p.hand]
      emit(g,{type:'skill',from:seat,label:'神智'})
      if (hand.length >= p.hp) push(g,{k:'heal',from:seat,to:seat,n:1})
      for (const id of hand) discard(g,id)
      break
    }
    case 'kgLuoyiPay':
      if(skill(g,seat,'裸衣') && cardsOf(g,seat).includes(t.card)){
        discard(g,t.card)
        g.turn.luoyi=true
        emit(g,{type:'skill',from:seat,label:'裸衣'})
      }
      break
    case 'kgShushen': emit(g,{type:'skill',from:seat,to,label:'淑慎'}); draw(g,to,1); break
    case 'kgLirang':
      if (g.discard.includes(t.card)) { emit(g,{type:'skill',from:seat,to,label:'礼让'}); moveToHand(g,to,t.card) }
      break
    case 'kgSijian':
      emit(g,{type:'skill',from:seat,to,label:'死谏'})
      push(g,{k:'cardChooseFrom',name:'死谏',from:seat,to,allowJudge:false,more:1})
      break
    case 'kgKuangfuChoose':
      emit(g,{type:'skill',from:seat,to,label:'狂斧'})
      push(g,{k:'cardChooseFrom',from:seat,to,name:t.take?'狂斧 · 获得':'狂斧 · 弃置',take:t.take,allowJudge:false,more:1})
      break
    case 'kgKuangfu':
      if (!g.players[to].equip.includes(t.card)) break
      emit(g,{type:'skill',from:seat,to,label:'狂斧'})
      if (t.equip) { remove(g,t.card);addToEquip(g,seat,t.card) }
      else discard(g,t.card)
      break
    case 'kgXiaoguo': {
      emit(g,{type:'skill',from:seat,to,label:'骁果'})
      const options = equipment(g,to).map(id=>opt('card:'+id,'弃置 '+label(g,id)+(g.edition==='mobile'?'（令对方摸一张）':''),
        {k:'discard',card:id},...(g.edition==='mobile'?[{k:'draw',seat,n:1}]:[])))
      const damage = {k:'damage',from:seat,to,n:1,name:'骁果'}
      discard(g,t.card)
      if (options.length) ask(g,to,'骁果 · 弃装备或受伤',[...options,opt('damage','受到1点伤害',damage)])
      else push(g,damage)
      break
    }
    case 'kgFenxun': chooseCard(g,seat,'奋迅','选择弃置的牌',cardsOf(g,seat),{k:'kgFenxunTarget',seat});break
    case 'kgFenxunTarget': chooseSeat(g,seat,'奋迅','选择目标',others(g,seat),{k:'kgFenxunPay',seat,card:t.card});break
    case 'kgFenxunPay':
      if(t.card!=null)discard(g,t.card)
      g.turn.fenxunTo=to
      emit(g,{type:'skill',from:seat,to,label:'奋迅'});break
    case 'kgXiongyi': {
      p.flags.kingdomXiongyi=true
      emit(g,{type:'skill',from:seat,label:'雄异'})
      const counts = new Map<string,number>()
      for (const i of order(g,seat)) {
        const side = knownSide(g,i)
        if (side) counts.set(side,(counts.get(side)??0)+1)
        if (i===seat || kingdomAlly(g,seat,i)) draw(g,i,3)
      }
      if (counts.get(knownSide(g,seat))===Math.min(...counts.values())) push(g,{k:'heal',from:seat,to:seat,n:1})
      break
    }
    case 'kgQingcheng': chooseCard(g,seat,'倾城',g.edition==='mobile'?'选择弃置的黑色牌':'选择弃置的装备牌',qingchengCards(g,seat),{k:'kgQingchengTarget',seat});break
    case 'kgQingchengTarget': chooseSeat(g,seat,'倾城','选择已明置主副将的角色',others(g,seat).filter(i=>paired(g,i)&&i!==t.first),{k:'kgQingchengSlot',seat,card:t.card,first:t.first});break
    case 'kgQingchengSlot': {
      const k = g.players[to].kingdom!
      ask(g,seat,'倾城 · 选择要暗置的武将',(['head','deputy'] as const).map(slot=>
        opt(slot,k[slot],{k:'kgHide',seat,to,slot,card:t.card,first:t.first})))
      break
    }
    case 'kgHide': {
      const target=g.players[to], k=target.kingdom!
      if (!k.headShown || !k.deputyShown) break
      if(t.first==null){
        const twice=g.edition==='mobile'&&equipment(g,seat).includes(t.card)
        discard(g,t.card)
        if(twice&&others(g,seat).some(i=>i!==to&&paired(g,i)))push(g,{k:'kgQingchengTarget',seat,first:to})
      }
      const hidden=t.slot==='head'?k.head:k.deputy
      if(t.slot==='head')k.headShown=false;else k.deputyShown=false
      const active=kingdomHero(k.headShown?k.head:k.deputy,k.edition)!
      target.hero=active.name;target.gender=active.gender
      emit(g,{type:'skill',from:seat,to,label:'倾城 · 暗置'+hidden});log(g,'倾城暗置了'+target.name+'的'+hidden+'。')
      if (hidden==='周泰' && target.hp<=0) push(g,{k:'kgDyingAnnounce',original:{k:'dying',to,from:null,savers:order(g,g.active),kingdomDying:true}})
      break
    }
    case 'kgShuangren':
      push(g,{k:'fireContestStart',name:'双刃',seat,to,after:{k:'kgShuangrenResult',seat,to}})
      break
    case 'kgShuangrenResult': {
      if (!t.won) {
        if(p.kingdom&&g.edition==='mobile')g.turn.kgOnlySelf=seat
        else g.turn.kingdomEndPlay=true
        break
      }
      const targets=others(g,seat).filter(i=>(i===to||(p.kingdom?kingdomAlly(g,to,i):g.players[to].faction===g.players[i].faction))&&canSlash(g,seat,i,[],true))
      chooseSeat(g,seat,'双刃','指定杀的目标',targets,{k:'kgShuangrenSlash',seat},false)
      break
    }
    case 'kgShuangrenSlash':
      push(g,{k:'slash',from:seat,to,name:'杀',physicals:[],black:false})
      break
    case 'kgYijiLook': {
      const ids: number[]=[]
      for(let i=0;i<2;i++){
        const id=takeTop(g)
        if(id!==undefined){ids.push(id);g.table.push(id)}
      }
      rememberLook(g,seat,ids,'遗计')
      push(g,{k:'kgYijiSelect',seat,ids})
      break
    }
    case 'kgLuoshenEnd':
      addToHand(g,seat,...(p.flags.kgLuoshenReserve??[]))
      delete p.flags.kgLuoshenReserve
      break
    case 'kgYijiSelect':
      if(t.ids.length){
        const options=t.ids.map((card:number)=>opt('card:'+card,label(g,card),{...t,k:'kgYijiTo',card}))
        ask(g,seat,'遗计 · 选择一张待分配的牌',options,{skill:'遗计',revealed:t.ids})
        g.decision!.privateToActor=true
      }
      break
    case 'kgYijiTo':
      ask(g,seat,'遗计 · 选择获得者',order(g,seat).map(to=>opt('target:'+to,g.players[to].name,
        {k:'moveHand',to,card:t.card},{k:'kgYijiSelect',seat,ids:t.ids.filter((id:number)=>id!==t.card)})))
      g.decision!.privateToActor=true
      break
    default:return false
  }
  return true
}
