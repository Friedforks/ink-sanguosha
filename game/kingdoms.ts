import { isKingdomPair, isPerfectPair, kingdomHero, kingdomHeroesForEdition, kingdomPairHp, kingdomSkillAt } from './kingdoms-catalog'
export {kingdomSkillAt} from './kingdoms-catalog'
import { ask, discard, draw, emit, log, opt, order, push, random, shuffled } from './shared'
import {targetResult} from './resolution'
import {skill} from './shared'
import { rememberLook } from './match-memory'
import type { Game, Option, Player, Task } from './types'

type Slot = 'head' | 'deputy'
const slots: Slot[] = ['head', 'deputy']
const slotName = {head:'主将',deputy:'副将'} as const
export function kingdomCanShow(g:Game,seat:number) {
  const active=g.players[g.active]
  return g.active===seat||!active.alive||active.flags.silenced||!kingdomSkills(active).some(s=>s.name==='祸水')
}
const shown = (p:Player, slot:Slot) => slot === 'head' ? p.kingdom?.headShown : p.kingdom?.deputyShown

export function kingdomSkills(p: Player, onlyShown = true) {
  if (!p.kingdom) return []
  return slots.flatMap(slot => !p.flags.kgDisabledSlots?.includes(slot)&&!p.flags.kgRemovedSlots?.includes(slot)&&(!onlyShown || shown(p,slot))
    ? (kingdomHero(p.kingdom![slot],p.kingdom!.edition)?.skills??[]).filter(s=>kingdomSkillAt(s,slot)) : [])
}

export function hiddenKingdomSlot(g:Game,seat:number,name:string) {
  const p=g.players[seat],k=p?.kingdom
  if(!k||!p.alive||p.flags.silenced||!kingdomCanShow(g,seat))return undefined
  if(g.turn.orderSilent?.[seat]&&!kingdomSkills(p,false).some(s=>s.name===name&&s.description.includes('锁定技')))return undefined
  return slots.find(slot=>!p.flags.kgRemovedSlots?.includes(slot)&&!shown(p,slot)&&!p.flags.kgDisabledSlots?.includes(slot)&&kingdomHero(k[slot],k.edition)?.skills.some(s=>s.name===name&&kingdomSkillAt(s,slot)))
}

export function kingdomView(p:Player, known:boolean) {
  const pair=p.kingdom
  if(!pair)return undefined
  const head=(known||pair.headShown)&&!p.flags.kgRemovedSlots?.includes('head')
  const deputy=(known||pair.deputyShown)&&!p.flags.kgRemovedSlots?.includes('deputy')
  return {...(pair.edition?{edition:pair.edition,
      ...(head?{headId:kingdomHero(pair.head,pair.edition)?.heroId}:{}),
      ...(deputy?{deputyId:kingdomHero(pair.deputy,pair.edition)?.heroId}:{})}:{}),
    head:head?pair.head:null, deputy:deputy?pair.deputy:null,
    headShown:pair.headShown,deputyShown:pair.deputyShown}
}

/** Keep a pending choice private and reveal the general only with a legal, committed action. */
export function bindKingdomDeclaration(g:Game,seat:number,name:string,accept:(o:Option)=>boolean=()=>true) {
  const slot=hiddenKingdomSlot(g,seat,name), d=g.decision
  if(!slot||!d||d.seat!==seat)return
  d.privateToActor=true
  for(const choice of d.options){
    if(['pass','cancel'].includes(choice.id)||!accept(choice))continue
    choice.label='明置'+slotName[slot]+' · '+choice.label
    choice.next.unshift({k:'kgShow',seat,slots:[slot]})
  }
}

const originalKingdomIds=new Set([15,16,17,18,19,20,21,35,50,82,1,2,3,4,6,7,36,37,47,46,53,8,13,25,30,38,44,49,55,22,23,24,32,40,39,48,57,316,319].map(id=>'mobile:kingdoms:'+id))
export function startKingdomDraft(g:Game) {
  // The classic online draft gives each seat four private candidates, including a legal pair.
  const pool=shuffled(g,kingdomHeroesForEdition(g.edition).filter(h=>!g.seasonPool?.heroes.includes(h.name)&&
    (g.edition!=='mobile'||g.poolRevision===2||originalKingdomIds.has(h.heroId??''))))
  const pairs:typeof pool[]=[]
  if(g.seasonPool?.heroes.length||g.edition==='mobile'){
    // Reserve a legal pair for every seat before dealing filler candidates.
    for(let i=0;i<g.players.length;i++){
      const index=pool.findIndex(a=>pool.some(b=>isKingdomPair(a.name,b.name)))
      const a=pool.splice(index,1)[0],b=pool.splice(pool.findIndex(b=>isKingdomPair(a.name,b.name)),1)[0]
      pairs.push([a,b])
    }
  }
  for(const player of g.players) {
    const pair=pairs.shift()
    const hand=pair?shuffled(g,[...pair,...pool.splice(0,2)]):pool.splice(0,4)
    if(!hand.some(a=>hand.some(b=>isKingdomPair(a.name,b.name)))) {
      const ix=pool.findIndex(h=>hand.slice(0,3).some(a=>isKingdomPair(a.name,h.name)))
      if(ix<0)throw new Error('国战选将池中缺少可配对的武将')
      const replacement=pool.splice(ix,1,hand[3])[0];hand[3]=replacement
    }
    player.flags.kingdomDraft=hand.map(h=>h.name)
    rememberLook(g,g.players.indexOf(player),player.flags.kingdomDraft,'国战候选武将')
  }
  g.active=Math.floor(random(g)*g.players.length)
  g.kingdomFirst=g.active
  push(g,...order(g,g.active).map(seat=>({k:'kgDraft',seat})),{k:'kgDeal'},{k:'startTurn',seat:g.active})
}

function draft(g:Game,seat:number,head?:string) {
  const candidates:string[]=g.players[seat].flags.kingdomDraft
  const legal=candidates.filter(name=>head?isKingdomPair(head,name):candidates.some(b=>isKingdomPair(name,b)))
  ask(g,seat,head?'国战 · 为'+head+'选择同势力副将':'国战 · 选择主将',legal.map(name=>{
    const h=kingdomHero(name,g.edition)!
    return opt('kgHero:'+name,name+' · '+h.faction+' · '+h.skills.map(s=>s.name).join('、'),head?
      {k:'kgPair',seat,head,deputy:name}:{k:'kgDraft',seat,head:name})
  }))
  g.decision!.privateToActor=true
}

export function kingdomWinner(g:Game) {
  const alive=g.players.filter(p=>p.alive)
  if(alive.length&&alive.every(p=>p.role&&p.role===alive[0].role))g.winner=alive[0].role
}

export function kingdomSideOnShow(g:Game,seat:number,slot:Slot) {
  const p=g.players[seat]
  if(p.role)return p.role
  const side=kingdomHero(p.kingdom![slot],p.kingdom!.edition)!.faction
  return g.players.filter(other=>other.role===side).length+1>g.players.length/2?'野心家·'+(seat+1)+'号':side
}

export function showKingdom(g:Game,seat:number,revealSlots:Slot[],death=false) {
  const p=g.players[seat], k=p.kingdom
  if(!k||(!death&&!kingdomCanShow(g,seat)))return
  const newly=revealSlots.filter(slot=>!shown(p,slot))
  if(!newly.length)return
  const first=!k.headShown&&!k.deputyShown
  for(const slot of newly) {
    if(slot==='head')k.headShown=true;else k.deputyShown=true
    emit(g,{type:'skill',from:seat,label:'明置'+slotName[slot]+' · '+k[slot]})
  }
  const principal=kingdomHero(k.headShown&&!p.flags.kgRemovedSlots?.includes('head')?k.head:k.deputy,k.edition)!
  if(first) {
    p.role=kingdomSideOnShow(g,seat,k.headShown?'head':'deputy')
    p.faction=p.role.startsWith('野心家')?'野心家':p.role
  }
  p.gender=principal.gender
  p.hero=principal.name
  log(g,p.name+' 明置'+newly.map(slot=>slotName[slot]+'「'+k[slot]+'」').join('、')+'，势力为'+p.role+'。')
  if(death)return
  const rewards:Task[]=[]
  if(k.edition==='mobile')for(const slot of newly){
    if(p.flags.kgDisabledSlots?.includes(slot)||p.flags.silenced)continue
    if(k[slot]==='甘宁'&&!p.flags.kgFenweiShown){
      p.flags.kgFenweiShown=true
      rewards.push({k:'kg24Fenwei',seat})
    }
    if(k[slot]==='糜夫人')rewards.push({k:'kg24Guixiu',seat})
  }
  if(!g.kingdomFirstReveal){g.kingdomFirstReveal=true;rewards.push({k:'kgReward',seat,reason:'首亮',n:2})}
  if(k.headShown&&k.deputyShown&&!p.flags.kgBothRewarded&&!p.flags.kgRemovedSlots?.length){
    p.flags.kgBothRewarded=true
    if(kingdomPairHp(k.head,p.flags.kgOriginalDeputy??k.deputy,k.edition)%1)
      rewards.push({k:'kgReward',seat,reason:'半阴阳鱼',n:1})
    if(!p.flags.kgOriginalDeputy&&isPerfectPair(k.head,k.deputy))rewards.push({k:'kgReward',seat,reason:'珠联璧合',n:2})
  }
  push(g,...rewards,{k:'kgCheck'})
}

export function kingdomBurial(g:Game,seat:number,from:number|null|undefined) {
  if(from==null||from===seat)return
  const killer=g.players[from], victim=g.players[seat]
  if(!killer.alive||!killer.role)return
  if(victim.role===killer.role){
    for(const id of [...killer.hand,...killer.equip])discard(g,id)
    log(g,killer.name+' 击杀同势力角色，弃置全部手牌和装备。')
  }else{
    const count=1+g.players.filter(p=>p.alive&&p.role===victim.role).length
    draw(g,from,count)
    log(g,killer.name+' 击杀异势力角色，摸'+count+'张牌。')
  }
}

export function kingdomRevealOptions(g:Game, seat:number, visible:Option[], build:()=>Option[]) {
  const p=g.players[seat], k=p.kingdom
  if(!k||!kingdomCanShow(g,seat))return []
  const result:Option[]=[]
  const granted=new Set(visible.map(o=>o.id))
  for(const slot of slots){
    if(shown(p,slot)||p.flags.kgDisabledSlots?.includes(slot))continue
    // Only offer a reveal when the normal rules already have a legal use of its skill.
    const flag=slot==='head'?'headShown':'deputyShown'
    let extra:Option[]
    k[flag]=true
    try { extra=build() } finally { k[flag]=false }
    const names=kingdomHero(k[slot],k.edition)!.skills.filter(s=>kingdomSkillAt(s,slot)).map(s=>s.name)
    for(const o of extra){
      const action=o.next[0]
      const rangeAction=action?.k==='cardSelect'||g.edition==='mobile'&&action?.k==='payResponse'&&action.req?.useSlashTo!=null
      const name=names.find(name=>o.label.includes(name))??(rangeAction?names.find(s=>['咆哮','马术','奇才','红颜','断粮','武圣','锋矢'].includes(s)):undefined)
      if(!name||granted.has(o.id))continue
      result.push(opt('kg:'+slot+':'+o.id,'明置'+slotName[slot]+' · '+(o.label.includes(name)?o.label:name+' · '+o.label),{k:'kgShow',seat,slots:[slot]},...o.next))
    }
  }
  return result
}

/** The original card may already have a nearby target. Offer an explicit reveal before choosing a farther one. */
export function kingdomRangeOptions(g:Game,t:Task,visible:number[],potential:()=>number[]) {
  const options:Option[]=[], p=g.players[t.from], pair=p.kingdom
  if(!pair||p.flags.silenced||!kingdomCanShow(g,t.from))return options
  const names=t.name==='杀'?['马术','武圣']:t.name==='顺手牵羊'?['马术','奇才']:t.name==='兵粮寸断'?['马术','奇才','断粮']:[]
  if(names.length&&g.edition==='mobile')names.push('锋矢')
  for(const slot of slots){
    if(shown(p,slot)||p.flags.kgDisabledSlots?.includes(slot))continue
    const name=kingdomHero(pair[slot],pair.edition)!.skills.find(s=>names.includes(s.name)&&kingdomSkillAt(s,slot))?.name
    if(!name)continue
    const flag=slot==='head'?'headShown':'deputyShown'
    pair[flag]=true
    let extra:number[]
    try{extra=potential().filter(i=>!visible.includes(i))}finally{pair[flag]=false}
    for(const to of extra)options.push(opt('kgRange:'+slot+':'+to,'明置'+slotName[slot]+' · 用'+name+'指定'+g.players[to].name,
      {k:'kgShow',seat:t.from,slots:[slot]},{...t,chosen:[...t.chosen,to]}))
  }
  return options
}

export function handleKingdom(g:Game,t:Task):boolean {
  if(g.mode!=='kingdoms')return false
  const seat:number=t.seat
  switch(t.k){
    case 'kgDraft':draft(g,seat,t.head);break
    case 'kgPair':{
      const p=g.players[seat]
      if(!isKingdomPair(t.head,t.deputy))throw new Error('主副将配对不合法')
      p.kingdom={...(g.edition?{edition:g.edition}:{}),head:t.head,deputy:t.deputy,headShown:false,deputyShown:false}
      p.hp=p.maxHp=Math.floor(kingdomPairHp(t.head,t.deputy,g.edition))
      rememberLook(g,seat,[t.head,t.deputy],'国战主副将');delete p.flags.kingdomDraft
      break
    }
    case 'kgDeal':{
      for(const i of order(g,g.active))draw(g,i,4)
      log(g,'各席已暗置主副将，由'+g.players[g.active].name+'先手。');break
    }
    case 'kgShow': showKingdom(g,seat,t.slots);break
    case 'kgTrickTarget':{
      const victim=g.players[t.to]
      if(!victim.alive)break
      const defenses:string[]=[]
      if(t.name==='决斗'&&!victim.hand.length)defenses.push('空城')
      if(t.name==='顺手牵羊'||t.name==='乐不思蜀')defenses.push('谦逊')
      if(t.black&&t.physicals?.length)defenses.push('帷幕')
      if(!t.checked&&defenses.some(name=>hiddenKingdomSlot(g,t.to,name))){
        push(g,{k:'kgTriggerWindow',seat:t.to,skills:defenses},{...t,checked:true});break
      }
      const guard=defenses.find(name=>skill(g,t.to,name))
      if(guard){
        emit(g,{type:'skill',from:t.to,label:guard})
        targetResult(g,t.playId,t.targetKey,'prevented',guard+'取消目标',t.to)
      }else push(g,t.effect)
      break
    }
    case 'kgCheck':kingdomWinner(g);break
    case 'kgTriggerWindow':{
      const p=g.players[seat]
      if(!p?.alive||!kingdomCanShow(g,seat)||!p.kingdom||p.flags.silenced)break
      const choices=slots.flatMap(slot=>{
        if(shown(p,slot)||p.flags.kgDisabledSlots?.includes(slot)||p.flags.kgRemovedSlots?.includes(slot))return []
        const h=kingdomHero(p.kingdom![slot],p.kingdom!.edition)!
        const names=h.skills.filter(s=>t.skills.includes(s.name)&&kingdomSkillAt(s,slot)).map(s=>s.name)
        return names.length?[opt(slot,'明置'+slotName[slot]+' · '+names.join('、'),{k:'kgShow',seat,slots:[slot]})]:[]
      })
      if(!choices.length)break
      if(choices.length===2)choices.push(opt('both','同时明置主副将',{k:'kgShow',seat,slots}))
      ask(g,seat,'发动暗将技能 · 是否明置', [...choices,opt('pass','保持暗置')])
      g.decision!.privateToActor=true
      break
    }
    case 'kgSever':{
      const target=g.players[t.to]
      if(!target?.alive||!target.kingdom)break
      if(g.edition==='mobile'){
        target.flags.kgDisabledSlots=[...slots]
        target.flags.silenced=true
        target.flags.gainedSkills=[]
        emit(g,{type:'skill',from:seat,to:t.to,label:'断肠 · 失去所有武将技能'})
        break
      }
      const labels=slots.filter(slot=>!target.flags.kgDisabledSlots?.includes(slot)).map(slot=>
        opt(slot,slotName[slot]+(shown(target,slot)?' · '+target.kingdom![slot]:''),{k:'kgSeverSlot',seat,to:t.to,slot}))
      if(labels.length)ask(g,seat,'断肠 · 选择凶手失去技能的一张武将牌',labels,{skill:'断肠'})
      break
    }
    case 'kgSeverSlot':{
      (g.players[t.to].flags.kgDisabledSlots??=[]).push(t.slot)
      emit(g,{type:'skill',from:seat,to:t.to,label:'断肠 · '+slotName[t.slot as Slot]+'失去技能'})
      break
    }
    case 'kgReward':{
      const options=[opt('draw','摸'+t.n+'张牌',{k:'draw',seat,n:t.n})]
      if(t.reason==='珠联璧合'&&g.players[seat].hp<g.players[seat].maxHp)
        options.push(opt('heal','回复1点体力',{k:'heal',from:seat,to:seat,n:1}))
      options.push(opt('pass','放弃奖励'))
      ask(g,seat,t.reason+' · 选择奖励',options);break
    }
    case 'kgPrepare':{
      const p=g.players[seat], available=slots.filter(slot=>!shown(p,slot))
      if(!available.length)break
      const options=available.map(slot=>opt(slot,'明置'+slotName[slot]+' · '+p.kingdom![slot],{k:'kgShow',seat,slots:[slot]}))
      if(available.length===2)options.push(opt('both','同时明置主副将',{k:'kgShow',seat,slots:available}))
      ask(g,seat,'准备阶段 · 是否明置武将', [...options,opt('pass','保持暗置')])
      g.decision!.privateToActor=true
      break
    }
    default:return false
  }
  return true
}
