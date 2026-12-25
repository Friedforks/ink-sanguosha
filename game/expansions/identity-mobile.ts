import { canSwapEquipment, swapEquipment } from '../shared'
import {skillSourceId} from '../shared'
import {handleOaths,oathsOptions} from './mobile-oaths'
import {curseLoss,handleStratagems,stratagemOptions} from './mobile-stratagems'
import {handleAmbush} from './mobile-ambush'
import {inkOptions,inkSlash,inkDamage,inkAfterDamage,inkDeath,handleInk} from './ink-demons'
import {handleDebate,debateSlash,debateStrike} from './mobile-debate'
import {campaignDeath,campaignPrepare,handleCampaign,offerLimu} from './mobile-campaign'
import {handleCouncil,offerDingpin} from './mobile-council'
import { fameOptions, fameStart, handleFame } from './identity-fame'
import { handleMobileAlliance, offerShameng } from './mobile-alliance'
import { handleMobileAid, offerMobileAid } from './mobile-aid'
import { handleProvisions, offerProvisions, provisionEnd } from './mobile-provisions'
import { archiveOptions, handleArchives } from './mobile-archives'
import { handleWaterwheel, waterwheelOptions } from './mobile-waterwheel'
import { offerStorm, handleStorm, stormEnd, stormStart } from './mobile-storm'
import { handleSage, payZuoxing, sageOptions, sagePrepare } from './mobile-sage'
import { handleFortune, stratagemPrepare, stratagemDamage } from './mobile-fortune'
import { handleMobileAwakenings } from './mobile-awakenings'
import { handleMobileCardActivity } from './mobile-card-activity'
import { handleMobileSupport } from './mobile-support'
import { handleMobileAssault, mobileAssaultDamage, mobileDodgeSteps } from './mobile-assault'
import { breakthroughOptions, handleBreakthrough } from './mobile-breakthrough'
import { fame2015Options, fame2015Intercept, fame2015StartTurn, handleFame2015 } from './fame-2015'
export { identityResponse, identityLimitBonus, identityDiscarded, identityEquipLoss } from './identity-fame'
import { acquiredGear, distance, playable } from '../cards'
import { ruleFor } from '../military'
import { qiceTricks } from '../derived-card-rules'
import { reveal } from '../reveals'
import { ask, discard, draw, emit, label, moveToHand, opt, order, push, red, remove, skill } from '../shared'
import { chooseCards, chooseSeats, chooseZone } from './picks'
import type { Game, Option, Task } from '../types'

const event = (seat:number, name:string, to?:number):Task => ({k:'skillEvent',seat,to,name})
const cardClass = (g:Game, id:number) => {
  const kind=ruleFor(g.cards[id].name).type
  return kind==='基本'?'基本':kind==='锦囊'||kind==='延时'?'锦囊':'装备'
}
function owned(g:Game, seat:number) { return [...g.players[seat].hand,...g.players[seat].equip] }
function used(g:Game,name:string) {return !!g.turn.mobileUsed?.[name]}
function spend(g:Game,name:string) {(g.turn.mobileUsed??={})[name]=true}
export function identityNewPlayPhase(g:Game) {
  delete g.turn.inkOrder
  if(g.active!=null&&skillSourceId(g,g.active,'制衡')==='mobile:identity:235')delete g.turn.制衡
  delete g.turn.zhuangshi
  delete g.turn.jianying
  delete g.turn.mobileUsed
  delete g.turn.duanfaCount
  delete g.turn.kannanTargets
  delete g.turn.fengpoFirst
}
function kannanTargets(g:Game,seat:number) {
  const challenged:number[]=g.turn.kannanTargets??[], p=g.players[seat]
  if(g.active!==seat||g.phase!=='出牌阶段'||!skill(g,seat,'戡难')||!p.hand.length||
    used(g,'戡难')||challenged.length>=p.hp)return []
  return order(g,seat).filter(i=>i!==seat&&!challenged.includes(i)&&g.players[i].hand.length&&!skill(g,i,'谦节'))
}
function legalEquipmentPairs(g:Game, seat:number, first:number) {
  const p=g.players[seat],a=g.players[first]
  return order(g,seat).filter(i=>canSwapEquipment(g,first,i) && (
    p.hero==='界吴国太'&&(first===seat||i===seat) || Math.abs(a.equip.length-g.players[i].equip.length)<=p.maxHp-p.hp))
}
function songTargets(g:Game, seat:number) {
  return order(g,seat).filter(i=>g.players[i].hand.length!==g.players[i].hp && !g.players[seat].flags.mobileSong?.includes(i))
}
function qiceChoices(g:Game, seat:number) {
  const hand=g.players[seat].hand
  return hand.length?qiceTricks.filter(n=>playable(g,seat,n,hand)):[]
}
export function identityMobileOptions(g:Game,seat:number):Option[] {
  if(g.mode==='kingdoms')return []
  const options:Option[]=[...breakthroughOptions(g,seat),...fameOptions(g,seat),...fame2015Options(g,seat)]
  if(g.edition==='mobile')oathsOptions(g,seat,options)
  if(g.edition==='mobile')stratagemOptions(g,seat,options)
  offerLimu(g,seat,options)
  offerDingpin(g,seat,options)
  offerShameng(g,seat,options)
  if(g.edition==='mobile')offerMobileAid(g,seat,options)
  if(g.edition==='mobile')offerProvisions(g,seat,options)
  if(g.edition==='mobile')archiveOptions(g,seat,options)
  if(g.edition==='mobile')waterwheelOptions(g,seat,options)
  if(g.edition==='mobile')sageOptions(g,seat,options)
  if(g.edition==='mobile')inkOptions(g,seat,options)
  if(g.edition==='mobile')offerStorm(g,seat,options)
  if(kannanTargets(g,seat).length)options.push(opt('skill:戡难','戡难 · 拼点，胜者下张杀增伤',{k:'mobileKannan',seat}))
  if(skill(g,seat,'甘露')&&!used(g,'甘露')&&order(g,seat).some(i=>legalEquipmentPairs(g,seat,i).length))
    options.push(opt('skill:甘露','甘露 · 交换装备区',{k:'mobileSweetFirst',seat}))
  if(skill(g,seat,'颂词')&&songTargets(g,seat).length)
    options.push(opt('skill:颂词','颂词 · 选择手牌数与体力不同的角色',{k:'mobileSong',seat}))
  if(skill(g,seat,'奇策')&&!used(g,'奇策')&&qiceChoices(g,seat).length)
    options.push(opt('skill:奇策','奇策 · 以所有手牌使用锦囊',{k:'mobileQice',seat}))
  return options
}
export function identityStartTurn(g:Game,seat:number) {
  if(g.mode==='kingdoms')return
  fameStart(g,seat)
  fame2015StartTurn(g,seat)
  if(g.players[seat].flags.mobileBrush)push(g,{k:'mobileReadBrush',seat})
  if(g.players[seat].flags.mobileKuangbi?.length)push(g,{k:'mobileKuangbiReturn',seat})
}
export function identityHandLoss(g:Game,seat:number) {
  if(g.mode==='kingdoms')return
  const p=g.players[seat]
  if(p.hand.length>=p.maxHp-p.hp || !skill(g,seat,'伤逝') ||
    g.stack.some(t=>t.k==='mobileShangshi'&&t.seat===seat))return
  // Discarding down to the limit is one loss, even if the UI submits cards
  // individually. Resolve the refill after that loss so it isn't discarded again.
  const check=g.stack.findLastIndex(t=>t.k==='discardLimit'&&t.seat===seat)
  const refill={k:'mobileShangshi',seat}
  if(check<0)push(g,refill)
  else g.stack.splice(check,0,refill)
}
function optional(g:Game,seat:number,name:string,...tasks:Task[]) {
  ask(g,seat,'是否发动'+name+'？',[opt('invoke','发动'+name,...tasks),opt('pass','放弃发动')],{skill:name})
}
function duringTask(g:Game,t:Task):boolean {
  if(t.mobileChecked===t.k)return false
  if(fame2015Intercept(g,t))return true
  const steps:Task[]=[]
  switch(t.k) {
    case 'startTurn':
      if(g.edition==='mobile')stormStart(g,t,steps)
      break
    case 'endPhase':
      if(skill(g,t.seat,'天涛')){g.phase='结束阶段';steps.push({k:'mobileTiantao',seat:t.seat})}
      if(skill(g,t.seat,'伏间')){g.phase='结束阶段';steps.push({k:'mobileFujian',seat:t.seat})}
      if(skill(g,t.seat,'设伏')&&g.players[t.seat].hand.length){g.phase='结束阶段';steps.push({k:'mobileShefu',seat:t.seat})}
      if(skill(g,t.seat,'绝策')&&order(g,t.seat).some(i=>i!==t.seat&&!g.players[i].hand.length)){g.phase='结束阶段';steps.push({k:'mobileJuece',seat:t.seat})}
      if(g.edition==='mobile')provisionEnd(g,t.seat,steps)
      if(skill(g,t.seat,'诱敌')&&g.players[t.seat].hand.length){
        g.phase='结束阶段'
        steps.push({k:'mobileYoudi',seat:t.seat})
      }
      if(skill(g,t.seat,'笔伐')&&g.players[t.seat].hand.length&&order(g,t.seat).some(i=>i!==t.seat&&!g.players[i].flags.mobileBrush))
        steps.push({k:'mobileBrushCost',seat:t.seat})
      break
    case 'dying':
      if(!g.players[t.to].alive||g.players[t.to].hp>0)break
      if(skill(g,t.to,'神霈')&&!g.players[t.to].flags.shenpeiSpent)steps.push({k:'mobileShenpei',seat:t.to})
      if(skill(g,t.to,'精械'))steps.push({k:'mobileJingxieRescue',seat:t.to})
      if(g.players[t.to].hand.length)for(const seat of order(g,g.active))
        if(skill(g,seat,'补益'))steps.push({k:'mobileBuyi',seat,to:t.to})
      break
    case 'cardSlashGroup':
      if(g.edition==='mobile'&&inkSlash(g,t))return true
      return debateSlash(g,t)
    case 'cardPrepareOne':
      switch(g.turn.inkCommands?.[t.strike.playId]){
        case '破阵':t.strike.inkPower=true;break
        case '渡江':t.strike.unavoidable=true;break
        case '焚舟':t.strike.ignoreArmor=true;break
      }
      if(debateStrike(g,t))return true
      if(skill(g,t.strike.from,'谋溃'))steps.push({k:'mobileMoukui',seat:t.strike.from,to:t.strike.to,playId:t.strike.playId,targetKey:t.strike.targetKey})
      for(const seat of order(g,g.active))if(skill(g,seat,'慷忾')&&(seat===t.strike.to||distance(g,seat,t.strike.to)<=1))
        steps.push({k:'mobileKangkai',seat,to:t.strike.to})
      break
    case 'cardDodged':
      if(!t.checkedMengjin)steps.push(...mobileDodgeSteps(g,t))
      break
    case 'damage':
      if(g.edition==='mobile')inkDamage(g,t)
      if(t.playId!=null&&g.turn.lingrenTargets?.[t.playId]===t.to&&!t.chain&&!t.transferred&&!t.lingrenApplied){
        t.lingrenApplied=true
        t.n=(t.n??1)+1
      }
      if(g.edition==='mobile'&&g.players[t.to]?.alive)mobileAssaultDamage(g,t)
      break
    case 'useFinish':
      delete g.turn.inkCommands?.[t.playId]
      delete g.turn.inkStrings?.[t.playId]
      delete g.turn.lingrenTargets?.[t.playId]
      delete g.turn.danlao?.[t.playId]
      delete g.turn.fuqi?.[t.playId]
      delete g.turn.fengpoBonus?.[t.playId]
      delete g.turn.moukui?.[t.playId]
      delete g.turn.hanyong?.[t.playId]
      break
    case 'afterDamage':
      if(g.edition==='mobile'&&t.n>0)inkAfterDamage(g,t,steps)
      if(g.edition==='mobile'&&t.n>0)stratagemDamage(g,t,steps)
      if(t.from!=null&&skill(g,t.to,'贲育'))steps.push({k:'mobileBenyu',seat:t.to,to:t.from})
      if(t.from!=null&&t.name==='杀'&&skill(g,t.to,'夺刀'))steps.push({k:'mobileDuodao',seat:t.to,to:t.from})
      if(t.from!=null&&skill(g,t.to,'鸡肋')&&g.players[t.from]?.alive)steps.push({k:'mobileJilei',seat:t.to,to:t.from})
      if(skill(g,t.to,'矢北')){
        const seen=g.turn.shibei??={}
        steps.push({k:'skillEvent',seat:t.to,name:'矢北'},{k:seen[t.to]?'loseHp':'heal',to:t.to,n:1,name:'矢北'})
        seen[t.to]=true
      }
      if(g.edition==='mobile'&&t.n>0){
        if(skill(g,t.to,'称象'))steps.push({k:'mobileChengxiang',seat:t.to})
        if(skill(g,t.to,'推锋'))for(let i=0;i<t.n;i++)steps.push({k:'mobileTuifeng',seat:t.to})
        if(skill(g,t.to,'御策'))steps.push({k:'mobileYuce',seat:t.to,from:t.from})
      }
      if(t.n>0&&t.nature==='fire'&&skill(g,t.to,'燃殇')){
        const flags=g.players[t.to].flags
        flags.ranshang=(flags.ranshang??0)+t.n
        emit(g,{type:'skill',from:t.to,label:'燃殇',amount:t.n})
      }
      if(skill(g,t.to,'横江'))for(let i=0;i<(t.n??1);i++)steps.push({k:'mobileHengjiang',seat:t.to})
      if(skill(g,t.to,'智愚'))steps.push({k:'mobileZhiyu',seat:t.to,from:t.from})
      break
    case 'turnPreparation':
      if(g.edition==='mobile')stratagemPrepare(g,t.seat,steps)
      if(g.edition==='mobile')sagePrepare(g,t.seat,steps)
      if(g.edition==='mobile')campaignPrepare(g,t.seat)
      break
    case 'nextTurn':
      if(g.edition==='mobile')stormEnd(g,t.seat,steps)
      curseLoss(g,steps)
      if(g.turn.qiluan)for(const seat of order(g,g.active))if(g.turn.qiluan[seat])steps.push({k:'mobileQiluan',seat,n:g.turn.qiluan[seat]})
      if(g.turn.hengjiang && !g.turn.hengjiangPaid && !g.turn.activeDiscarded && !g.turn.phaseDiscards?.length){
        g.turn.hengjiangPaid=true
        for(const seat of order(g,g.active))if(g.turn.hengjiang[seat])steps.push({k:'draw',seat,n:g.turn.hengjiang[seat]})
      }
      break
    case 'cardCommit':
      if(t.conversion==='借势'||t.conversion==='炽锋')spend(g,t.conversion+(t.declared??t.name))
      if(t.conversion==='奇策')spend(g,'奇策')
      if(t.conversion==='佐幸')payZuoxing(g,t.from)
      break
    case 'forestBurial': {
      if(g.edition==='mobile')inkDeath(g,t.to,steps)
      campaignDeath(g,t,steps)
      const dead=g.players[t.to].flags
      if(dead.zhoufu){discard(g,dead.zhoufu.card,'move');delete dead.zhoufu}
      if(dead.shefu){for(const id of Object.values(dead.shefu) as number[])discard(g,id,'move');delete dead.shefu}
      // A buried target can no longer reach the turn-start window.
      delete g.players[t.to].flags.kannanBonus
      delete g.players[t.to].flags.kannanSources
      const mark=g.players[t.to].flags.mobileBrush
      if(mark){delete g.players[t.to].flags.mobileBrush;discard(g,mark.card)}
      break
    }
  }
  if(!steps.length)return false
  push(g,...steps,{...t,mobileChecked:t.k})
  return true
}
export function handleIdentityMobile(g:Game,t:Task):boolean {
  if(g.mode==='kingdoms')return false
  if(g.edition==='mobile'&&t.k.startsWith('ink'))return handleInk(g,t)
  if(g.edition==='mobile'&&handleMobileAwakenings(g,t))return true
  if(handleBreakthrough(g,t))return true
  if(handleFame(g,t))return true
  if(handleFame2015(g,t))return true
  if(handleMobileAlliance(g,t))return true
  if(g.edition==='mobile' && handleMobileAid(g,t))return true
  if(g.edition==='mobile' && handleProvisions(g,t))return true
  if(g.edition==='mobile' && t.k.startsWith('mobile') && handleArchives(g,t))return true
  if(g.edition==='mobile' && t.k.startsWith('mobile') && handleWaterwheel(g,t))return true
  if(g.edition==='mobile' && t.k.startsWith('mobile') && handleFortune(g,t))return true
  if(g.edition==='mobile' && t.k.startsWith('mobile') && handleSage(g,t))return true
  if(g.edition==='mobile'&&t.k.startsWith('mobile')&&handleStorm(g,t))return true
  if(!t.k.startsWith('mobile'))return duringTask(g,t)
  if(handleOaths(g,t))return true
  if(handleMobileCardActivity(g,t))return true
  if(handleStratagems(g,t)||handleAmbush(g,t)||handleDebate(g,t))return true
  if(handleCampaign(g,t))return true
  if(handleCouncil(g,t))return true
  if(handleMobileSupport(g,t))return true
  if(handleMobileAssault(g,t))return true
  const seat:number=t.seat,to:number=t.to,p=g.players[seat]
  switch(t.k){
    case 'mobileKannan':
      chooseSeats(g,seat,'戡难',kannanTargets(g,seat),{k:'mobileKannanStart',seat})
      break
    case 'mobileKannanStart':
      if(kannanTargets(g,seat).includes(to)){
        ;(g.turn.kannanTargets??=[]).push(to)
        emit(g,{type:'skill',from:seat,to,label:'戡难'})
        push(g,{k:'fireContestPick',seat,to,picker:seat,name:'戡难',after:{k:'mobileKannanResult',seat,to}})
      }
      break
    case 'mobileKannanResult': {
      if(t.tied??(g.cards[t.first].rank===g.cards[t.second].rank))break
      if(t.won)spend(g,'戡难')
      const winner=t.won?seat:to, recipient=g.players[winner]
      if(!recipient.alive)break
      const flags=recipient.flags
      flags.kannanBonus=(flags.kannanBonus??0)+1
      ;(flags.kannanSources??=[]).push(seat)
      emit(g,{type:'status',from:seat,to:winner,label:'戡难 · 下张杀伤害+'+flags.kannanBonus})
      break
    }
    case 'mobileJingce':
      if(skill(g,seat,'精策') && g.active===seat && (g.turn.activeCardUses??0)>=p.hp)
        optional(g,seat,'精策',event(seat,'精策'),{k:'draw',seat,n:2})
      break
    case 'mobileShangshi': {
      const deficit=p.maxHp-p.hp-p.hand.length
      if(deficit>0&&skill(g,seat,'伤逝'))optional(g,seat,'伤逝',event(seat,'伤逝'),{k:'draw',seat,n:deficit})
      break
    }
    case 'mobileSweetFirst':
      chooseSeats(g,seat,'甘露',order(g,seat).filter(i=>legalEquipmentPairs(g,seat,i).length),{k:'mobileSweetSecond',seat});break
    case 'mobileSweetSecond':
      chooseSeats(g,seat,'甘露',legalEquipmentPairs(g,seat,to),{k:'mobileSwap',seat,first:to});break
    case 'mobileSwap': {
      if(!legalEquipmentPairs(g,seat,t.first).includes(to))break
      const result=swapEquipment(g,t.first,to)
      if(!result)break
      const {fromA,fromB}=result
      spend(g,'甘露')
      emit(g,{type:'skill',from:seat,to:t.first,targets:[t.first,to],swapCounts:[fromA.length,fromB.length],label:'甘露'})
      if(fromA.length)reveal(g,'show','甘露 · 转入装备区',fromA,{seat:to})
      if(fromB.length)reveal(g,'show','甘露 · 转入装备区',fromB,{seat:t.first})
      break
    }
    case 'mobileBuyi': {
      if(!skill(g,seat,'补益')||g.players[to].hp>0||!g.players[to].hand.length)break
      if(seat===to)chooseCards(g,seat,'补益',p.hand,{k:'mobileBuyiShown',seat,to})
      else chooseZone(g,seat,to,'补益',{k:'mobileBuyiShown',seat,to},'h',true)
      break
    }
    case 'mobileBuyiShown':
      reveal(g,'show','补益',[t.card],{seat:to})
      push(g,event(seat,'补益',to))
      if(cardClass(g,t.card)!=='基本')push(g,{k:'discard',card:t.card},{k:'heal',from:seat,to,n:1})
      break
    case 'mobileSong':chooseSeats(g,seat,'颂词',songTargets(g,seat),{k:'mobileSongResolved',seat});break
    case 'mobileSongResolved':
      (p.flags.mobileSong??=[]).push(to)
      push(g,event(seat,'颂词',to),g.players[to].hand.length<g.players[to].hp?{k:'draw',seat:to,n:2}:{k:'mobileDiscard',seat:to,remaining:2,name:'颂词'})
      break
    case 'mobileDiscard':
      if(t.remaining>0&&owned(g,seat).length)chooseCards(g,seat,t.name,owned(g,seat),{...t,k:'mobileDiscardPay'},false)
      break
    case 'mobileDiscardPay':
      push(g,{...t,k:'mobileDiscard',remaining:t.remaining-1});discard(g,t.card);break
    case 'mobileBrushCost':
      chooseCards(g,seat,'笔伐',p.hand,{k:'mobileBrushSeat',seat});break
    case 'mobileBrushSeat':
      chooseSeats(g,seat,'笔伐',order(g,seat).filter(i=>i!==seat&&!g.players[i].flags.mobileBrush),{k:'mobileBrushPlace',seat,card:t.card});break
    case 'mobileBrushPlace':
      remove(g,t.card)
      g.players[to].flags.mobileBrush={card:t.card,from:seat}
      emit(g,{type:'skill',from:seat,to,label:'笔伐'});break
    case 'mobileReadBrush': {
      const mark=p.flags.mobileBrush
      if(!mark)break
      if(!g.players[mark.from]?.alive){delete p.flags.mobileBrush;discard(g,mark.card);break}
      const options=p.hand.filter(id=>cardClass(g,id)===cardClass(g,mark.card)).map(id=>opt('card:'+id,'交出 '+label(g,id),
        {k:'mobileBrushResolve',seat,card:id}))
      options.push(opt('decline','移去笔伐牌，失去一点体力',{k:'mobileBrushResolve',seat}))
      ask(g,seat,'笔伐 · '+label(g,mark.card),options,{skill:'笔伐',revealed:[mark.card]})
      if(g.decision)g.decision.privateToActor=true
      break
    }
    case 'mobileBrushResolve': {
      const mark=p.flags.mobileBrush
      if(!mark)break
      delete p.flags.mobileBrush
      if(t.card==null){discard(g,mark.card);push(g,{k:'loseHp',to:seat,n:1})}
      else {moveToHand(g,mark.from,t.card);moveToHand(g,seat,mark.card)}
      break
    }
    case 'mobileKangkai':
      if(skill(g,seat,'慷忾')&&g.players[to].alive)optional(g,seat,'慷忾',event(seat,'慷忾',to),{k:'draw',seat,n:1},{k:'mobileKangkaiGift',seat,to});break
    case 'mobileKangkaiGift':
      if(seat!==to)chooseCards(g,seat,'慷忾',owned(g,seat),{k:'mobileGift',seat,to},false)
      break
    case 'mobileGift':{
      moveToHand(g,to,t.card)
      if(!g.players[to].hand.includes(t.card))break
      reveal(g,'show','慷忾',[t.card],{seat:to})
      const use=acquiredGear(g,to,t.card)
      if(use)ask(g,to,'慷忾 · 立即使用收到的装备？',[opt('equip','使用 '+label(g,t.card),use),opt('pass','留在手中')],{skill:'慷忾',revealed:[t.card]})
      break
    }
    case 'mobileQice':
      ask(g,seat,'奇策 · 选择普通锦囊',[...qiceChoices(g,seat).map(name=>opt('trick:'+name,name,{k:'cardSelect',from:seat,name,costs:[...p.hand],chosen:[],conversion:'奇策'})),opt('pass','取消')],{skill:'奇策',selectedCards:[...p.hand]})
      break
    case 'mobileZhiyu':
      optional(g,seat,'智愚',event(seat,'智愚'),{k:'draw',seat,n:1},{...t,k:'mobileZhiyuShow'});break
    case 'mobileZhiyuShow':
      if(!p.hand.length)break
      reveal(g,'show','智愚',p.hand,{seat})
      if(t.from!=null&&g.players[t.from].alive&&g.players[t.from].hand.length&&p.hand.every(id=>red(g,id,seat)===red(g,p.hand[0],seat)))
        chooseCards(g,t.from,'智愚',g.players[t.from].hand,{k:'discard'},false)
      break
    default:return false
  }
  return true
}

