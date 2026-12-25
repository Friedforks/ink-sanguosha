import {weizhong} from './mobile-campaign'
import { inAttackRange, distance, playable, canSlash } from '../cards'
import { phaseDrawCount } from './mountain-gods'
import { assaultSlash, handleFameWarriors, isFameWarrior, wineForbidden } from './limit-fame-warriors'
import { handleLimitFameSupport, setFameFace } from './limit-fame-support'
import { chooseCards, chooseSeats, chooseZone, others } from './picks'
import { ruleFor } from '../military'
import { reveal } from '../reveals'
import { targetResult } from '../resolution'
import { rememberLook } from '../match-memory'
import { ask, discard, draw, effectiveSuit, emit, label, log, moveToHand, opt, order, push, random, red, remove, skill, skillSourceId, takeTop } from '../shared'
import type { Game, Option, Task } from '../types'

const possession=(g:Game,s:number)=>[...g.players[s].hand,...g.players[s].equip]
const factions=(g:Game)=>new Set(g.players.filter(p=>p.alive).map(p=>p.faction)).size
const slash=(name:string)=>['杀','火杀','雷杀'].includes(name)
const isEquip=(g:Game,id:number)=>!['基本','锦囊','延时'].includes(ruleFor(g.cards[id].name).type)
const usable=(g:Game,seat:number,s:string)=>skill(g,seat,s)&&!g.turn.mobileUsed?.[s]
const announce=(g:Game,seat:number,name:string,to?:number)=>emit(g,{type:'skill',from:seat,to,label:name})
function mark(g:Game,seat:number,s:string,to?:number){(g.turn.mobileUsed??={})[s]=true;announce(g,seat,s,to)}
function offer(g:Game,seat:number,s:string,next:Task,pass?:Task) {
  ask(g,seat,'是否发动'+s+'？',[opt('invoke','发动'+s,next),opt('pass','放弃发动',...(pass?[pass]:[]))],{skill:s})
}
function top(g:Game,n:number) {
  const cards:number[]=[]
  for(let i=0;i<n;i++){const id=takeTop(g);if(id===undefined)break;g.table.push(id);cards.push(id)}
  return cards
}
function isTrickDamage(t:Task){return !!t.name && ['锦囊','延时'].includes(ruleFor(t.name)?.type)}
export function identityResponse(g:Game,t:Task):Option[] {
  if(g.mode==='kingdoms')return []
  const p=g.players[t.seat]
  if(!p?.alive)return []
  const out:Option[]=[]
  if(t.name==='桃'&&t.dyingSeat===t.seat&&!wineForbidden(g,t.seat)&&skill(g,t.seat,'酒诗')&&!p.flags.flipped)
    out.push(opt('skill:酒诗','酒诗 · 翻面用酒自救',{k:'fameWineRescue',seat:t.seat,req:t}))
  if(p.hero!=='界于禁'&&p.flags.mobileScepter?.length&&skill(g,t.seat,'节钺')&&['闪','无懈可击'].includes(t.name)&&g.turn.xiongluanTo!==t.seat&&g.turn.btOath?.[t.seat]===undefined)
    for(const card of p.hand.filter(id=>red(g,id,t.seat)===(t.name==='闪')))
      out.push(opt('scepter:'+card,'节钺 · '+label(g,card),{k:'payResponse',req:t,ids:[card],skill:'节钺'}))
  return out
}
export function identityLimitBonus(g:Game,seat:number) {
  if(g.mode==='kingdoms')return 0
  return (skill(g,seat,'宗室')?factions(g):0)+(skill(g,seat,'权计')?(g.players[seat].flags.mobilePower?.length??0):0)
    +(skill(g,seat,'巨贾')?g.players[seat].maxHp:0)
    +(skill(g,seat,'辟撰')?(g.players[seat].flags.mobileBooks?.length??0):0)
}
export function identityDiscarded(g:Game,id:number,source?:number) {
  if(g.mode==='kingdoms')return
  if(source===undefined||g.cards[id].suit!=='梅花')return
  for(const seat of order(g,g.active).reverse())if(seat!==source&&skill(g,seat,'落英'))push(g,{k:'fameClub',seat,card:id})
}
export function identityEquipLoss(g:Game,seat:number) {
  if(g.mode==='kingdoms')return
  if(skill(g,seat,'旋风')&&!g.stack.some(t=>t.k==='fameWhirlwind'&&t.seat===seat&&t.movementTrigger))
    push(g,{k:'fameWhirlwind',seat,movementTrigger:true})
}
export function fameStart(g:Game,seat:number) {
  const p=g.players[seat]
  if(p.flags.mobileScepter?.length){const ids=p.flags.mobileScepter.splice(0);for(const id of ids)moveToHand(g,seat,id)}
  if(skill(g,seat,'自立')&&!p.flags.mobileAwake&&(p.flags.huishiReady==='自立'||p.flags.mobilePower?.length>=3))push(g,{k:'fameAwake',seat})
  if(skill(g,seat,'秘计')&&p.hp<p.maxHp)push(g,{k:'fameSecret',seat})
  if(skill(g,seat,'当先'))push(g,{k:'fameExtra',seat})
}
export function fameOptions(g:Game,seat:number) {
  const p=g.players[seat],out:Option[]=[]
  const add=(s:string,kind:string,ok:boolean)=>{if(ok&&usable(g,seat,s))out.push(opt('skill:'+s,s,{k:kind,seat}))}
  add('酒诗','fameWine',!p.flags.flipped&&playable(g,seat,'酒',[]))
  add('散谣','fameRumor',!!possession(g,seat).length)
  add('安恤','fameRelief',others(g,seat).some(a=>others(g,seat).some(b=>g.players[a].hand.length>g.players[b].hand.length)))
  add('弓骑','fameBow',!!possession(g,seat).length)
  add('解烦','fameAid',!p.flags.mobileAidUsed)
  add('排异','fameExpel',!!p.flags.mobilePower?.length)
  add('明策','fameStrategy',p.hand.some(id=>slash(g.cards[id].name)||isEquip(g,id))||p.equip.length>0)
  add('眩惑','fameDazzle',p.hero!=='界法正'&&p.hand.some(id=>effectiveSuit(g,seat,id)==='红桃'))
  add('陷阵','fameDuel',p.hand.length>0&&others(g,seat).some(i=>g.players[i].hand.length&&!skill(g,i,'谦节')))
  return out
}
function intercepted(g:Game,t:Task):boolean {
  if(t.fameChecked===t.k)return false
  const steps:Task[]=[], seat:number=t.seat,to:number=t.to,from:number|undefined=t.from
  const p=g.players[seat],v=g.players[to]
  switch(t.k){
    case 'turnPreparation':
      if(p.hand.length>p.hp && skill(g,seat,'宗室') && skillSourceId(g,seat,'宗室')==='mobile:identity:372'){
        g.turn.jieZongshiUnlimited=true
        announce(g,seat,'宗室')
      }
      if(p.hero==='界曹植'&&!p.flags.jieChengzhang&&skill(g,seat,'成章'))steps.push({k:'jieAwaken',seat})
      break
    case 'endPhase':
      if(!p.alive)break
      if(skill(g,seat,'举荐')&&possession(g,seat).some(id=>ruleFor(g.cards[id].name).type!=='基本'))steps.push({k:'fameRecommend',seat})
      if(skill(g,seat,'节钺')){
        if(p.hero==='界于禁'&&possession(g,seat).length)steps.push({k:'jieScepter',seat})
        else if(p.hero!=='界于禁'&&p.hand.length)steps.push({k:'fameScepter',seat})
      }
      if(skill(g,seat,'秘计')&&p.hp<p.maxHp)steps.push({k:'fameSecret',seat})
      if(skill(g,seat,'醇醪')&&!p.flags.mobileBrews?.length&&p.hand.some(id=>slash(g.cards[id].name)))steps.push({k:'fameBrew',seat,cards:[]})
      break
    case 'drawPhase':
      if(!p.alive||g.turn.skipDraw)break
      if(p.hero==='界法正'&&skill(g,seat,'眩惑')&&others(g,seat).length){
        g.phase='摸牌阶段'
        const options=others(g,seat).map(to=>opt('target:'+to,'令'+g.players[to].name+'摸两张',{k:'jieDazzleDraw',seat,to}))
        options.push(opt('pass','正常摸牌',{...t,fameChecked:t.k}))
        ask(g,seat,'是否以眩惑替代摸牌？',options,{skill:'眩惑'});return true
      }
      for(const [name,kind] of [['父魂','fameSouls'],['将驰','fameRider'],['自守','fameGuard']])if(skill(g,seat,name)){
        if(name==='父魂'&&skillSourceId(g,seat,name)==='mobile:identity:137')continue
        g.phase='摸牌阶段';offer(g,seat,name,{k:kind,seat},{...t,fameChecked:t.k});return true
      }
      break
    case 'damage':
      if(!v.alive)break
      if(!t.raidBonus&&!t.chain&&!t.transferred&&t.name==='杀'&&from!=null&&isFameWarrior(g,from,'界徐盛')&&skill(g,from,'破军')
        &&v.hand.length<=g.players[from].hand.length&&v.equip.length<=g.players[from].equip.length){
        t.raidBonus=true;t.n=(t.n??1)+1;announce(g,from,'破军',to)
      }
      if(from!=null&&skill(g,from,'绝情')){
        announce(g,from,'绝情',to);push(g,{k:'loseHp',to,n:t.n??1,playId:t.playId,targetKey:t.targetKey});return true
      }
      if(isTrickDamage(t)&&(skill(g,to,'无言')||from!=null&&skill(g,from,'无言'))){
        announce(g,skill(g,to,'无言')?to:from!,'无言');targetResult(g,t.playId,t.targetKey,'prevented','无言防止锦囊伤害',to);return true
      }
      if(from!=null&&from!==to&&skill(g,from,'制蛮')){
        offer(g,from,'制蛮',{k:'fameControl',seat:from,to,playId:t.playId,targetKey:t.targetKey},{...t,fameChecked:t.k});return true
      }
      if(from!=null&&from!==to&&t.name==='杀'&&!t.chain&&distance(g,from,to)===1&&skill(g,from,'潜袭')){
        offer(g,from,'潜袭',{k:'judge',seat:from,then:{k:'fameAmbushResult',seat:from,to,damage:{...t,fameChecked:t.k}}},{...t,fameChecked:t.k});return true
      }
      if(from!=null&&t.name==='杀'&&t.physicals?.length&&t.physicals.every((id:number)=>red(g,id,from))&&skill(g,to,'耀武'))
        steps.push({k:'fameMight',seat:to,from})
      else if(t.name==='杀'&&v.hero==='界华雄'&&skill(g,to,'耀武'))
        steps.push({k:'skillEvent',seat:to,name:'耀武'},{k:'draw',seat:to,n:1})
      break
    case 'afterDamage':
      if(g.turn.mobileFires?.[t.playId])g.turn.mobileFires[t.playId].hit=true
      if(!v.alive)break
      if(skill(g,to,'酒诗')&&v.flags.flipped&&t.wineWasFaceDown!==false)steps.push({k:'fameSober',seat:to})
      if(skill(g,to,'伤逝'))steps.push({k:'mobileShangshi',seat:to})
      if(skill(g,to,'权计'))for(let n=0;n<t.n;n++)steps.push({k:'famePower',seat:to})
      if(from!=null&&g.players[from].alive&&skill(g,to,'恩怨')){
        if(v.hero==='界法正')for(let n=0;n<t.n;n++)steps.push({k:'jieGrudge',seat:to,source:from})
        else if(from!==to)steps.push({k:'fameGrudge',seat:to,from})
      }
      if(g.active!==to&&skill(g,to,'智迟'))(g.turn.mobileSlow??={})[to]=true
      break
    case 'heal': {
      const n=v.alive?Math.max(0,Math.min(t.n,v.maxHp-v.hp)):0
      if(n&&v.hero!=='界法正'&&from!=null&&from!==to&&skill(g,to,'恩怨')){push(g,{...t,fameChecked:t.k},{k:'draw',seat:from,n});return true}
      break
    }
    case 'loseHp':
      if(v.alive&&skill(g,to,'伤逝')){push(g,{...t,fameChecked:t.k},{k:'mobileShangshi',seat:to});return true}
      break
    case 'dying':
      if(v.hp<=0&&skill(g,to,'伏枥')&&!v.flags.mobileStall)steps.push({k:'fameStallOffer',seat:to})
      if(v.hp<=0&&v.alive&&!wineForbidden(g,to))for(const i of order(g,g.active))if(skill(g,i,'醇醪')&&g.players[i].flags.mobileBrews?.length)
        steps.push({k:'fameBrewRescue',seat:i,to})
      break
    case 'rejudge':
      if(skill(g,seat,'贞烈')){
        offer(g,seat,'贞烈',{k:'fameReplace',seat,original:t.card,resume:{...t,fameChecked:t.k}},{...t,fameChecked:t.k});return true
      }
      break
    case 'judged':
      if(g.cards[t.card].suit==='梅花')for(const i of others(g,seat))if(skill(g,i,'落英'))push(g,{k:'fameClub',seat:i,card:t.card})
      break
    case 'cardSlashDefend':case 'cardEffect':
      if(g.turn.mobileSlow?.[to]&&skill(g,to,'智迟')&&(t.k==='cardSlashDefend'||ruleFor(t.name)?.type==='锦囊')){
        announce(g,to,'智迟');targetResult(g,t.playId,t.targetKey,'prevented','智迟令该牌无效',to);return true
      }
      break
    case 'cardSelect':
      if(t.name==='杀'&&skill(g,t.from,'疬火')&&!t.lihuoOffered&&!t.nature&&(!t.chosen||!t.chosen.length)){
        const base={...t,lihuoOffered:true}
        ask(g,t.from,'疬火 · 选择杀的属性',[opt('fire','转为火杀',{...base,nature:'fire',lihuo:true}),opt('normal','保持普通杀',base)],{skill:'疬火'})
        return true
      }
      break
    case 'slash':case 'cardFollowTargets': {
      if(t.fameFollowOffered||!g.players[t.to]?.alive||!skill(g,t.from,'疬火')||t.nature==='thunder')break
      const targets=t.targets??[t.to],max=(t.k==='cardFollowTargets'?3:1)+1
      const fire={...t,k:'fameFireTargets',nature:'fire',targets,max,halberd:t.k==='cardFollowTargets',lihuo:!t.nature}
      if(t.nature==='fire')push(g,fire)
      else ask(g,t.from,'疬火 · 选择杀的属性',[opt('fire','转为火杀',fire),opt('normal','保持普通杀',{...t,fameFollowOffered:true})],{skill:'疬火'})
      return true
    }
    case 'cardCommit':case 'cardFollowCommit':
      if(t.lihuo){
        announce(g,t.from,'疬火')
        const id=(g.playSerial??g.lastPlay?.seq??0)+1
        ;(g.turn.mobileFires??={})[id]={seat:t.from,hit:false}
      }
      break
    case 'useFinish':{
      const bill=g.turn.mobileFires?.[t.playId]
      if(bill){
        delete g.turn.mobileFires[t.playId]
        if(bill.hit&&g.players[bill.seat]?.alive)push(g,{k:'loseHp',to:bill.seat,n:1})
      }
      break
    }
    case 'packAfterDiscard':
      if(skill(g,seat,'旋风')&&Math.max(g.turn.phaseDiscards?.length??0,g.turn.whirlDiscards??0)>=2)steps.push({k:'fameWhirlwind',seat})
      break
    case 'forestBurial':
      if(g.players[t.to].hero==='步练师'&&!g.players[t.to].flags.silenced)
        steps.push({k:'fameMemory',seat:t.to,killer:from})
      delete v.flags.kuangbiSources
      for(const zone of ['mobilePower','mobileScepter','mobileArmy','mobileBrews','mobileGrain','mobileFeng','mobileKuangbi','mobileBooks']){
        const ids=v.flags[zone] as number[]|undefined
        if(ids?.length){delete v.flags[zone];for(const id of ids)discard(g,id)}
      }
      break
    case 'nextTurn':
      for(const i of order(g,g.active))if(g.players[i].flags.mobileArmy?.length){
        const ids=g.players[i].flags.mobileArmy.splice(0);for(const id of ids)moveToHand(g,i,id)
        log(g,g.players[i].name+' 收回破军扣置的'+ids.length+'张牌。')
      }
      break
    case 'cardPrepareOne':
      if((isFameWarrior(g,t.strike.from,'界徐盛')||g.active===t.strike.from&&g.phase==='出牌阶段')&&skill(g,t.strike.from,'破军'))
        steps.push({k:'fameRaid',seat:t.strike.from,to:t.strike.to,remaining:g.players[t.strike.to].hp})
      break
    case 'response':
      if(t.name==='杀'&&g.turn.mobileNoSlash&&seat===g.active){push(g,...t.failure);return true}
      break
  }
  if(!steps.length)return false
  push(g,...steps,{...t,fameChecked:t.k});return true
}
export function handleFame(g:Game,t:Task):boolean {
  if(handleFameWarriors(g,t))return true
  if(g.turn.assaultPhase&&['discardPhase','fameCloseExtra','endPhase','playPhase','fameEndAssault'].includes(t.k)){
    delete g.turn.assaultPhase;delete g.turn.mobileDuelTarget;delete g.turn.mobileUseNoSlash
  }
  if(t.k==='fameEndAssault')return true
  if(t.k.startsWith('jie')&&handleLimitFameSupport(g,t))return true
  if(!t.k.startsWith('fame'))return intercepted(g,t)
  const seat:number=t.seat,to:number=t.to,p=g.players[seat]
  switch(t.k){
    case 'fameWine':
      setFameFace(g,seat,true);push(g,{k:'cardCommit',from:seat,name:'酒',costs:[],chosen:[],conversion:'酒诗'});break
    case 'fameWineRescue':
      setFameFace(g,seat,true);announce(g,seat,'酒诗');push(g,...t.req.success);break
    case 'fameSober':if(p.flags.flipped&&skill(g,seat,'酒诗'))offer(g,seat,'酒诗',{k:'fameFlipUp',seat});break
    case 'fameFlipUp':setFameFace(g,seat,false,true);announce(g,seat,'酒诗');break
    case 'fameClub':
      if(g.discard.includes(t.card)&&skill(g,seat,'落英'))offer(g,seat,'落英',{k:'moveHand',to:seat,card:t.card});break
    case 'fameRecommend':
      chooseCards(g,seat,'举荐',possession(g,seat).filter(id=>ruleFor(g.cards[id].name).type!=='基本'),{k:'fameRecommendSeat',seat});break
    case 'fameRecommendSeat':
      chooseSeats(g,seat,'举荐',others(g,seat),{k:'fameRecommendMode',seat,card:t.card});break
    case 'fameRecommendMode':
      discard(g,t.card);announce(g,seat,'举荐',to)
      ask(g,to,'举荐 · 选择收益',[opt('draw','摸两张',{k:'draw',seat:to,n:2}),opt('heal','回复一点',{k:'heal',to,from:seat,n:1}),opt('reset','复原武将牌',{k:'fameReset',seat:to})],{skill:'举荐'});break
    case 'fameReset':
      setFameFace(g,seat,false);p.flags.chained=false;emit(g,{type:'status',to:seat,label:'武将牌复原'});break
    case 'fameRumor':chooseCards(g,seat,'散谣',possession(g,seat),{k:'fameRumorSeat',seat});break
    case 'fameRumorSeat':{
      const seats=order(g,seat),max=Math.max(...seats.map(i=>g.players[i].hp))
      chooseSeats(g,seat,'散谣',seats.filter(i=>g.players[i].hp===max),{k:'fameRumorHit',seat,card:t.card});break
    }
    case 'fameRumorHit':
      mark(g,seat,'散谣',to);push(g,{k:'damage',from:seat,to,name:'散谣',n:1});discard(g,t.card);break
    case 'fameControl':
      announce(g,seat,'制蛮',to);targetResult(g,t.playId,t.targetKey,'prevented','制蛮防止伤害',to)
      chooseZone(g,seat,to,'制蛮',{k:'fameTakeZone',seat,to},'ej')
      break
    case 'fameTakeZone':
      delete g.players[to].flags.delayedAs?.[t.card];moveToHand(g,seat,t.card);break
    case 'fameRider':
      ask(g,seat,'将驰 · 调整摸牌数',[opt('more','多摸一张，本回合禁用杀',{k:'fameRiderDone',seat,more:true}),opt('less','少摸一张，本回合多杀且无距离限制',{k:'fameRiderDone',seat,more:false})],{skill:'将驰'});break
    case 'fameRiderDone':
      announce(g,seat,'将驰')
      if(t.more)g.turn.mobileNoSlash=true
      else {g.turn.mobileLongSlash=true;g.turn.moreSlashes=(g.turn.moreSlashes??0)+1}
      draw(g,seat,phaseDrawCount(g,seat,t.more?3:1));break
    case 'fameGuard':
      announce(g,seat,'自守');g.turn.mobileOnlySelf=true;draw(g,seat,phaseDrawCount(g,seat,2+factions(g)));break
    case 'fameExtra':
      if(skillSourceId(g,seat,'当先')==='mobile:identity:370'){
        const slashes=g.discard.filter(id=>slash(g.cards[id].name))
        if(slashes.length)moveToHand(g,seat,slashes[Math.floor(random(g)*slashes.length)])
      }
      announce(g,seat,'当先');g.phase='出牌阶段';delete g.turn.mobileUsed
      push(g,{k:'play',seat},{k:'fameCloseExtra',seat});break
    case 'fameCloseExtra':
      g.phase='准备阶段';g.turn.slashes=0;g.turn.usedSlashDuringPlay=false;delete g.turn.mobileUsed;break
    case 'fameStallOffer':
      if(p.hp<=0&&p.alive)offer(g,seat,'伏枥',{k:'fameStall',seat});break
    case 'fameStall':
      p.flags.mobileStall=true;announce(g,seat,'伏枥');push(g,{k:'heal',from:seat,to:seat,n:Math.max(0,factions(g)-p.hp)},{k:'fameFlip',seat,onlyHighest:skillSourceId(g,seat,'伏枥')==='mobile:identity:370'});break
    case 'fameFlip':
      if(t.onlyHighest && others(g,seat).some(i=>g.players[i].hp>=p.hp))break
      setFameFace(g,seat,!p.flags.flipped);emit(g,{type:'status',to:seat,label:p.flags.flipped?'翻面':'翻回正面'});break
    case 'famePower':if(skill(g,seat,'权计'))offer(g,seat,'权计',{k:'famePowerDraw',seat});break
    case 'famePowerDraw':
      draw(g,seat,1);chooseCards(g,seat,'权计',p.hand,{k:'fameStore',seat,zone:'mobilePower'},false);break
    case 'fameStore':
      if(remove(g,t.card)!==false)(p.flags[t.zone]??=[]).push(t.card)
      break
    case 'fameAwake':{
      announce(g,seat,'自立');p.flags.mobileAwake=true
      const opts=[opt('draw','摸两张',{k:'draw',seat,n:2},{k:'fameGainExpel',seat})]
      if(p.hp<p.maxHp)opts.push(opt('heal','回复一点',{k:'heal',from:seat,to:seat,n:1},{k:'fameGainExpel',seat}))
      ask(g,seat,'自立 · 觉醒',opts,{skill:'自立'});break
    }
    case 'fameGainExpel':
      p.maxHp=Math.max(0,p.maxHp-1);p.hp=Math.min(p.hp,p.maxHp)
      if(p.maxHp===0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
      else (p.flags.gainedSkills??=[]).push('排异')
      break
    case 'fameExpel':chooseCards(g,seat,'排异',p.flags.mobilePower??[],{k:'fameExpelSeat',seat});break
    case 'fameExpelSeat':chooseSeats(g,seat,'排异',order(g,seat),{k:'fameExpelPay',seat,card:t.card});break
    case 'fameExpelPay':
      mark(g,seat,'排异',to);p.flags.mobilePower=p.flags.mobilePower.filter((id:number)=>id!==t.card)
      discard(g,t.card);draw(g,to,2)
      if(g.players[to].hand.length>p.hand.length)push(g,{k:'damage',from:seat,to,n:1,name:'排异'})
      break
    case 'fameSouls': {
      const cards=top(g,2);announce(g,seat,'父魂');reveal(g,'show','父魂',cards,{seat})
      if(cards.length===2&&red(g,cards[0])!==red(g,cards[1]))g.turn.granted=[...new Set([...(g.turn.granted??[]),'武圣','咆哮'])]
      for(const id of cards)moveToHand(g,seat,id);break
    }
    case 'fameAmbushResult':
      if(effectiveSuit(g,seat,t.card)==='红桃')push(g,t.damage)
      else {const v=g.players[to];v.maxHp=Math.max(0,v.maxHp-1);v.hp=Math.min(v.hp,v.maxHp);announce(g,seat,'潜袭',to)
        weizhong(g,to)
        targetResult(g,t.damage.playId,t.damage.targetKey,'prevented','潜袭改为扣减体力上限',to)
        if(v.maxHp===0)push(g,{k:'forestDeath',to,from:null,direct:true})
        else if(v.hp<=0)push(g,{k:'dying',to,from:null,savers:order(g,g.active)})}
      break
    case 'fameMight':{
      const options=[opt('draw','摸一张',{k:'draw',seat:t.from,n:1})]
      if(g.players[t.from].hp<g.players[t.from].maxHp)options.push(opt('heal','回复一点体力',{k:'heal',from:t.from,to:t.from,n:1}))
      announce(g,seat,'耀武',t.from);ask(g,t.from,'耀武 · 选择收益',options,{skill:'耀武'});break
    }
    case 'fameReplace':{
      const cards=top(g,1);if(!cards.length){push(g,t.resume);break}
      const id=cards[0];discard(g,t.original);announce(g,seat,'贞烈')
      reveal(g,'replace','贞烈',cards,{seat,group:t.resume.group});push(g,{...t.resume,card:id});break
    }
    case 'fameSecret':offer(g,seat,'秘计',{k:'judge',seat,then:{k:'fameSecretDraw',seat}});break
    case 'fameSecretDraw':{
      if(red(g,t.card,seat))break
      const ids=top(g,p.maxHp-p.hp);if(!ids.length)break
      rememberLook(g,seat,ids,'秘计');chooseSeats(g,seat,'秘计',order(g,seat),{k:'fameSecretGive',seat,ids},false);break
    }
    case 'fameSecretGive':for(const id of t.ids)moveToHand(g,to,id);break
    case 'fameRelief':{
      const othersHere=others(g,seat)
      chooseSeats(g,seat,'安恤',othersHere.filter(i=>othersHere.some(j=>g.players[i].hand.length>g.players[j].hand.length)),{k:'fameReliefOther',seat});break
    }
    case 'fameReliefOther':chooseSeats(g,seat,'安恤',others(g,seat).filter(i=>g.players[i].hand.length<g.players[to].hand.length),{k:'fameReliefCard',seat,rich:to});break
    case 'fameReliefCard':
      chooseCards(g,t.rich,'安恤',g.players[t.rich].hand,{k:'fameReliefGive',seat,to,rich:t.rich},false);break
    case 'fameReliefGive':{
      mark(g,seat,'安恤',to);moveToHand(g,to,t.card)
      if(g.players[to].hand.length!==g.players[t.rich].hand.length)break
      const options=[opt('draw','摸一张',{k:'draw',seat,n:1}),opt('pass','放弃')]
      if(p.hp<p.maxHp)options.push(opt('heal','回复一点',{k:'heal',from:seat,to:seat,n:1}))
      ask(g,seat,'安恤 · 手牌数已相同',options,{skill:'安恤'});break
    }
    case 'fameMemory':
      chooseSeats(g,seat,'追忆',order(g,seat).filter(i=>i!==t.killer),{k:'fameMemoryGive',seat});break
    case 'fameMemoryGive':
      announce(g,seat,'追忆',to);push(g,{k:'draw',seat:to,n:3},{k:'heal',from:seat,to,n:1});break
    case 'fameStrategy':
      chooseCards(g,seat,'明策',possession(g,seat).filter(id=>slash(g.cards[id].name)||isEquip(g,id)),{k:'fameStrategyWho',seat});break
    case 'fameStrategyWho':chooseSeats(g,seat,'明策',others(g,seat),{k:'fameStrategyThird',seat,card:t.card});break
    case 'fameStrategyThird':{
      mark(g,seat,'明策',to);moveToHand(g,to,t.card)
      const seats=order(g,to).filter(i=>canSlash(g,to,i))
      if(seats.length)chooseSeats(g,seat,'明策',seats,{k:'fameStrategyMode',seat,giver:to},false)
      else draw(g,to,1)
      break
    }
    case 'fameStrategyMode':
      ask(g,t.giver,'明策 · 选择收益',[opt('draw','摸一张',{k:'draw',seat:t.giver,n:1}),opt('slash','向'+g.players[to].name+'用杀',{k:'slash',from:t.giver,to,name:'杀',physicals:[],black:false})],{skill:'明策'});break
    case 'fameDazzle':chooseCards(g,seat,'眩惑',p.hand.filter(id=>effectiveSuit(g,seat,id)==='红桃'),{k:'fameDazzleWho',seat});break
    case 'fameDazzleWho':chooseSeats(g,seat,'眩惑',others(g,seat),{k:'fameDazzleTake',seat,card:t.card});break
    case 'fameDazzleTake':
      mark(g,seat,'眩惑',to);moveToHand(g,to,t.card)
      chooseZone(g,seat,to,'眩惑',{k:'fameDazzleGive',seat,owner:to},'he');break
    case 'fameDazzleGive':
      moveToHand(g,seat,t.card);chooseSeats(g,seat,'眩惑',order(g,seat).filter(i=>i!==t.owner),{k:'moveHand',card:t.card},false);break
    case 'fameGrudge':{
      const options=g.players[t.from].hand.filter(id=>effectiveSuit(g,t.from,id)==='红桃').map(id=>opt('card:'+id,'交 '+label(g,id),{k:'moveHand',to:seat,card:id}))
      options.push(opt('lose','失去一点体力',{k:'loseHp',to:t.from,n:1}));ask(g,t.from,'恩怨 · 交红桃手牌或失去体力',options,{skill:'恩怨'});break
    }
    case 'fameScepter':chooseCards(g,seat,'节钺',p.hand,{k:'fameScepterWho',seat});break
    case 'fameScepterWho':chooseSeats(g,seat,'节钺',others(g,seat),{k:'fameScepterDemand',seat,card:t.card});break
    case 'fameScepterDemand':{
      discard(g,t.card);announce(g,seat,'节钺',to)
      const options=possession(g,to).map(id=>opt('card:'+id,'放置一张牌 '+label(g,id),{k:'fameStore',seat,card:id,zone:'mobileScepter'}))
      options.push(opt('decline','不放置，由于禁弃一张牌',{k:'fameScepterStrip',seat,to}))
      ask(g,to,'节钺 · 选择给牌或拒绝',options,{skill:'节钺'});break
    }
    case 'fameScepterStrip':chooseZone(g,seat,to,t.reason??'节钺',{k:'discard'},'he');break
    case 'fameWhirlwind':{
      const candidates=others(g,seat).filter(i=>possession(g,i).length)
      if(candidates.length)chooseSeats(g,seat,'旋风',candidates,{k:'fameWhirlChoose',seat,remaining:t.remaining??2},t.remaining===undefined)
      break
    }
    case 'fameWhirlChoose':chooseZone(g,seat,to,'旋风',{k:'fameWhirlPay',seat,remaining:t.remaining},'he');break
    case 'fameWhirlPay':
      if(t.remaining>1)push(g,{k:'fameWhirlwind',seat,remaining:t.remaining-1})
      announce(g,seat,'旋风',to);discard(g,t.card);break
    case 'fameRaid':{
      if(t.remaining>0&&possession(g,to).length)
        chooseZone(g,seat,to,'破军',{k:'fameRaidTake',seat,to,remaining:t.remaining},'he',true)
      break
    }
    case 'fameRaidTake':
      if(remove(g,t.card)!==false){
        ;(g.players[to].flags.mobileArmy??=[]).push(t.card)
        emit(g,{type:'skill',from:seat,to,label:'破军',amount:1})
      }
      if(t.remaining>1)push(g,{k:'fameRaid',seat,to,remaining:t.remaining-1});break
    case 'fameBow':chooseCards(g,seat,'弓骑',possession(g,seat),{k:'fameBowPay',seat});break
    case 'fameBowPay':
      mark(g,seat,'弓骑');g.turn.mobileUnlimitedRange=true
      if(isEquip(g,t.card)&&others(g,seat).some(i=>possession(g,i).length))push(g,{k:'fameBowSeat',seat})
      discard(g,t.card);break
    case 'fameBowSeat':chooseSeats(g,seat,'弓骑',others(g,seat).filter(i=>possession(g,i).length),{k:'fameScepterStrip',seat,reason:'弓骑'});break
    case 'fameAid':chooseSeats(g,seat,'解烦',order(g,seat),{k:'fameAidQueue',seat});break
    case 'fameAidQueue':{
      announce(g,seat,'解烦',to);p.flags.mobileAidUsed=true
      const eligible=order(g,g.active).filter(i=>i!==to&&inAttackRange(g,i,to))
      push(g,...eligible.map(owner=>({k:'fameAidOne',seat:owner,to})));break
    }
    case 'fameAidOne':{
      if(!p.alive||!g.players[to].alive)break
      const options=possession(g,seat).filter(id=>ruleFor(g.cards[id].name).type==='武器').map(id=>opt('card:'+id,'弃 '+label(g,id),{k:'discard',card:id}))
      options.push(opt('draw','令'+g.players[to].name+'摸一张',{k:'draw',seat:to,n:1}))
      ask(g,seat,'解烦 · 弃武器或令其摸牌',options,{skill:'解烦'});break
    }
    case 'fameDuel':
      chooseSeats(g,seat,'陷阵',others(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节')),{k:'fameDuelStart',seat});break
    case 'fameDuelStart':
      mark(g,seat,'陷阵',to);push(g,{k:'fireContestPick',seat,to,name:'陷阵',picker:seat,after:{k:'fameDuelResult',seat,to}});break
    case 'fameDuelResult':
      if(isFameWarrior(g,seat,'界高顺')){
        g.turn.assaultPhase=true
        if(assaultSlash(g,seat,t.first))g.turn.assaultKeepSlash=true
      }
      if(t.won)g.turn.mobileDuelTarget=to
      else g.turn.mobileUseNoSlash=true
      break
    case 'fameBrew':{
      const cards:number[]=t.cards
      const options=p.hand.filter(id=>slash(g.cards[id].name)&&!cards.includes(id)).map(id=>opt('card:'+id,'存 '+label(g,id),{...t,cards:[...cards,id]}))
      options.push(cards.length?opt('done','存入选中的杀',{k:'fameBrewStore',seat,cards}):opt('pass','放弃'))
      ask(g,seat,'醇醪 · 选择酿酒用的杀',options,{skill:'醇醪',selectedCards:cards});break
    }
    case 'fameFireTargets': {
      const valid=order(g,g.active).filter(i=>!t.targets.includes(i)&&canSlash(g,t.from,i))
      const commit={...t,k:'cardFollowCommit'}
      if(t.targets.length>=t.max||!valid.length)push(g,commit)
      else ask(g,t.from,'疬火 · 选择额外目标或确认',[
        ...valid.map(i=>opt('seat:'+i,g.players[i].name,{...t,targets:[...t.targets,i]})),
        opt('confirm','确认目标',commit)],{skill:'疬火'})
      break
    }
    case 'fameBrewStore':
      for(const id of t.cards){remove(g,id);(p.flags.mobileBrews??=[]).push(id)}
      announce(g,seat,'醇醪');break
    case 'fameBrewRescue':
      if(g.players[to].alive&&g.players[to].hp<=0&&p.flags.mobileBrews?.length)
        chooseCards(g,seat,'醇醪',p.flags.mobileBrews,{k:'fameBrewDrink',seat,to})
      break
    case 'fameBrewDrink':
      p.flags.mobileBrews=p.flags.mobileBrews.filter((id:number)=>id!==t.card)
      discard(g,t.card);announce(g,seat,'醇醪',to)
      emit(g,{type:'card',from:to,to,label:'酒'});push(g,{k:'heal',from:to,to,n:1});break
    default:return false
  }
  return true
}

