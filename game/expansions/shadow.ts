import {curseUse} from './mobile-stratagems'
import {campaignUse} from './mobile-campaign'
import {councilUse} from './mobile-council'
import {archiveUse} from './mobile-archives'
import {reveal} from '../reveals'
import {rememberLook} from '../match-memory'
import { inAttackRange } from '../cards'
import { ruleFor } from '../military'
import { ask, discard, draw, emit, label, log, opt, order, push, random, red, remove, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf, chooseCard, chooseSeat, giveCard, offer, targetsOf } from './choices'
import { mobileCardActivity } from './mobile-card-activity'

const fx=(g:Game,seat:number,name:string,to?:number,targets?:number[])=>emit(g,{type:'skill',from:seat,to,targets,label:name})
const kind=(name:string)=>{const t=ruleFor(name)?.type;return t==='基本'?'基本':t==='锦囊'||t==='延时'?'锦囊':'装备'}
const group=(g:Game,id:number)=>kind(g.cards[id].name)
const inRange=(g:Game,a:number,b:number)=>inAttackRange(g,a,b)
const refill=(g:Game,seat:number)=>draw(g,seat,Math.max(0,4-g.players[seat].hand.length))
const tagged=(g:Game,seat:number,name:string)=>!!g.players[seat].flags[name]
const flip=(g:Game,seat:number,name:string)=>{g.players[seat].flags[name]=!tagged(g,seat,name);fx(g,seat,name)}
const maxOthers=(g:Game,seat:number)=>{
  const ids=targetsOf(g,seat)
  return ids.filter(i=>g.players[i].hand.length===Math.max(...ids.map(j=>g.players[j].hand.length)))
}
const matchingRen=(g:Game,s:number)=>g.players[s].flags.ren==null?[]:cardsOf(g,s).filter(id=>red(g,id,s)===red(g,g.players[s].flags.ren,s))
function armyTargets(g:Game,seat:number,removed?:number) {
  const p=g.players[seat]
  const hand=p.hand.length-(removed!==undefined&&p.hand.includes(removed)?1:0)
  const equip=p.equip.length-(removed!==undefined&&p.equip.includes(removed)?1:0)
  return targetsOf(g,seat).flatMap(to=>[
    ...(g.players[to].hand.length>hand?[{to,mode:'give'}]:[]),
    ...(g.players[to].equip.length>equip?[{to,mode:'drop'}]:[]),
  ])
}
export function shadowOptions(g:Game,seat:number):Option[]{
  const p=g.players[seat], opts:Option[]=[]
  for(const [name,available] of [
    ['成略',true],['飞军',cardsOf(g,seat).some(id=>armyTargets(g,seat,id).length)],
    ['审时',!tagged(g,seat,'审时')&&cardsOf(g,seat).length>0],
    ['贞良',!tagged(g,seat,'贞良')&&targetsOf(g,seat).some(i=>inRange(g,seat,i)&&matchingRen(g,seat).length>=Math.max(1,Math.abs(p.hp-g.players[i].hp)))],
  ] as const)if(available&&skill(g,seat,name)&&!g.turn[name])opts.push(opt('skill:'+name,name,{k:'shadowActive',seat,name}))
  return opts
}
export function shadowTarget(g:Game,from:number,to:number){
  if(from===to)return true
  if(g.turn.noTarget?.some((p:number[])=>p[0]===from&&p[1]===to))return false
  return !(skill(g,from,'掣政')&&g.active===from&&g.phase==='出牌阶段'&&!inRange(g,to,from))
}
export function shadowUnlimited(g:Game,from:number,ids:number[]) {
  return g.active===from&&ids.length===1&&g.turn.freeSuits?.includes(g.cards[ids[0]].suit)
}
export function shadowUse(g:Game,from:number,name:string,targets:number[],ids:number[],respondOnly=false) {
  const before=mobileCardActivity(g,from,ids,respondOnly),after:Task[]=[]
  if(!respondOnly&&g.edition==='mobile'&&skill(g,from,'急袭')){
    const seen=g.turn.shiTargets??={}
    seen[from]=[...new Set([...(seen[from]??[]),...targets.filter(i=>i!==from)])]
  }
  if(!respondOnly)curseUse(g,from,ids,before)
  if(!respondOnly)campaignUse(g,from,name,targets,before)
  councilUse(g,from,name,ids,!respondOnly,before)
  if(!respondOnly)archiveUse(g,from,name,targets,ids,before,after)
  if(g.active===from&&g.phase==='出牌阶段')g.turn.phaseUses=(g.turn.phaseUses??0)+1
  if(skill(g,from,'奇制')&&g.active===from&&kind(name)!=='装备')before.push({k:'shadowOdd',seat:from,targets})
  for(const to of targets){
    if(to===from)continue
    if(skill(g,to,'荐降'))before.push({k:'shadowRecommend',seat:to})
    if(name==='杀'){
      if(skill(g,to,'拒战')&&!tagged(g,to,'拒战'))before.push({k:'shadowRefuse',seat:to,to:from,offense:false})
      if(skill(g,from,'拒战')&&tagged(g,from,'拒战'))before.push({k:'shadowRefuse',seat:from,to,offense:true})
    }
  }
  if(skill(g,from,'恃才')){
    const types:string[]=(g.turn.firstTypes??={})[from]??=[]
    g.turn.firstTypes[from]=types
    if(!types.includes(kind(name))){types.push(kind(name));if(ids.length)after.push({k:'shadowTalent',seat:from,ids})}
  }
  if(name==='杀'&&g.players[from].faction==='吴'&&g.active===from&&g.phase==='出牌阶段'){
    const lord=targetsOf(g,from).find(i=>skill(g,i,'立军'))
    if(lord!==undefined&&ids.length)after.push({k:'shadowLord',seat:from,to:lord,ids})
  }
  return {before,after}
}
export function shadowCardEnd(g:Game,seat:number,name:string,ids:number[]) {
  if(skill(g,seat,'贞良')&&g.active!==seat&&tagged(g,seat,'贞良')&&g.players[seat].flags.ren!=null&&kind(name)===group(g,g.players[seat].flags.ren)&&ids.some(i=>g.discard.includes(i)))
    push(g,{k:'shadowCharity',seat})
}
export function shadowHurt(g:Game,t:Task) {
  if(skill(g,t.to,'审时')&&tagged(g,t.to,'审时')&&t.from!=null&&t.from!==t.to&&g.players[t.from].alive&&cardsOf(g,t.to).length)push(g,{k:'shadowReview',seat:t.to,to:t.from})
}
export function shadowDrawSkip(g:Game,seat:number,t:Task) {
  if(skill(g,seat,'整论')&&!g.players[seat].flags.oranges&&!t.shadowPassed){
    offer(g,seat,'整论',[{k:'shadowOrange',seat}],[{...t,shadowPassed:true}]);return true
  }
  return false
}
export function shadowEnd(g:Game,seat:number) {
  if(skill(g,seat,'明任')&&g.players[seat].hand.length)push(g,{k:'shadowRen',seat,optional:true})
  if(skill(g,seat,'进趋'))push(g,{k:'shadowAdvance',seat})
}
function takeOther(g:Game,seat:number,to:number,name:string,next:Task){
  const other=g.players[to]
  const opts=other.equip.map(card=>opt('equip:'+card,label(g,card),{...next,card}))
  if(other.hand.length)opts.unshift(opt('hand','随机一张手牌',{...next,hidden:true}))
  if(opts.length)ask(g,seat,name+' · 选择牌',opts,{skill:name})
}
function payment(g:Game,t:Task) {
  const {seat,name}=t,p=g.players[seat],selected:number[]=t.ids??[]
  const pool=(name==='贞良'?matchingRen(g,seat):p.hand).filter(id=>!selected.includes(id))
  if(selected.length>=t.n||!pool.length){push(g,{...t,k:'shadowPaid',ids:selected});return}
  chooseCard(g,seat,name,'选择第 '+(selected.length+1)+' 张牌',pool,{...t,k:'shadowAdd',ids:selected},false)
}
function kuizhu(g:Game,t:Task) {
  const selected:number[]=t.chosen??[], living=order(g,t.seat)
  const spent=t.mode==='hurt'?selected.reduce((sum,i)=>sum+g.players[i].hp,0):selected.length
  const open=living.filter(i=>!selected.includes(i))
  const fits=(ids:number[],n:number):boolean=>n===0||(n>0&&ids.length>0&&(fits(ids.slice(1),n)||fits(ids.slice(1),n-g.players[ids[0]].hp)))
  const choices=open.filter(i=>t.mode==='draw'?spent<t.n:fits(open.filter(j=>j!==i),t.n-spent-g.players[i].hp))
  const opts=choices.map(to=>opt('target:'+to,g.players[to].name,{...t,chosen:[...selected,to]}))
  if((t.mode==='draw'&&selected.length>0)||spent===t.n)opts.push(opt('done','结算选中角色',{...t,k:'shadowPunish',chosen:selected}))
  opts.push(opt('pass','放弃'))
  ask(g,t.seat,'溃诛 · 已选 '+spent+' / '+t.n,opts,{skill:'溃诛',selectedSeats:selected})
}
export function handleShadow(g:Game,t:Task):boolean {
  const {seat,to,card,name}=t,p=g.players[seat]
  switch(t.k){
    case 'shadowActive':
      if(name==='成略'){
        g.turn[name]=true;const yin=tagged(g,seat,name);flip(g,seat,name);draw(g,seat,yin?2:1)
        push(g,{...t,k:'shadowPayment',n:yin?1:2})
      }else if(name==='飞军')chooseCard(g,seat,name,'选弃置代价',cardsOf(g,seat).filter(id=>armyTargets(g,seat,id).length),{...t,k:'shadowArmy'})
      else if(name==='审时')chooseCard(g,seat,name,'选择交出的牌',cardsOf(g,seat),{...t,k:'shadowGiveTo'})
      else chooseSeat(g,seat,name,'选择贞良目标',targetsOf(g,seat).filter(i=>inRange(g,seat,i)&&matchingRen(g,seat).length>=Math.max(1,Math.abs(p.hp-g.players[i].hp))),{...t,k:'shadowZhen'})
      break
    case 'shadowZhen':push(g,{...t,k:'shadowPayment',n:Math.max(1,Math.abs(p.hp-g.players[to].hp))});break
    case 'shadowPayment':payment(g,t);break
    case 'shadowAdd':push(g,{...t,k:'shadowPayment',ids:[...t.ids,card]});break
    case 'shadowPaid':{
      const ids:number[]=t.ids
      for(const id of ids)discard(g,id)
      if(name==='成略')g.turn.freeSuits=[...new Set(ids.map(id=>g.cards[id].suit))]
      if(name==='贞良'){g.turn[name]=true;flip(g,seat,name);push(g,{k:'damage',from:seat,to,n:1,name})}break
    }
    case 'shadowArmy':{
      const targets=armyTargets(g,seat,card)
      const opts=[...new Set(targets.map(x=>x.to))].map(to=>{
        const modes=targets.filter(x=>x.to===to).map(x=>x.mode)
        const next=modes.length===1?{...t,k:'shadowArmyTake',to,mode:modes[0]}:{...t,k:'shadowArmyMode',to,modes}
        return opt('target:'+to,g.players[to].name+' · '+g.players[to].hero,next)
      })
      ask(g,seat,'飞军 · 选择目标',[...opts,opt('pass','取消')],{skill:'飞军',selectedCards:[card]});break
    }
    case 'shadowArmyMode':{
      const opts=(t.modes as string[]).map(mode=>opt(mode,mode==='give'?'令其交给你一张牌':'令其弃置一张装备牌',{...t,k:'shadowArmyTake',mode}))
      ask(g,seat,'飞军 · 选择效果',[...opts,opt('back','重选目标',{...t,k:'shadowArmy'})],{skill:'飞军',selectedCards:[card],selectedSeats:[to]});break
    }
    case 'shadowArmyTake':{
      g.turn.飞军=true;discard(g,card);fx(g,seat,'飞军',to)
      push(g,{k:'shadowArmyReward',seat,to})
      const ids=t.mode==='give'?cardsOf(g,to):cardsOf(g,to).filter(id=>group(g,id)==='装备')
      chooseCard(g,to,'飞军',t.mode==='give'?'交给发动者一张牌':'弃置一张装备牌',ids,{...t,k:'shadowArmyFinish'},false);break
    }
    case 'shadowArmyFinish':if(t.mode==='give')giveCard(g,card,seat);else discard(g,card);break
    case 'shadowArmyReward':{
      const used:number[]=p.flags.armyTargets??=[]
      if(!used.includes(to)){used.push(to);p.flags.armyTargets=used;if(skill(g,seat,'兵略')){fx(g,seat,'兵略');draw(g,seat,2)}}break
    }
    case 'shadowGiveTo':chooseSeat(g,seat,'审时','交给手牌最多的一名其他角色',maxOthers(g,seat),{...t,k:'shadowOfferGift'});break
    case 'shadowOfferGift':g.turn.审时=true;flip(g,seat,'审时');giveCard(g,card,to);push(g,{k:'damage',from:seat,to,n:1,name:'审时',reviewGift:seat});break
    case 'shadowReward':chooseSeat(g,seat,'审时','令一人将手牌补至四张',order(g,seat),{...t,k:'shadowRefill'});break
    case 'shadowRefill':refill(g,to);break
    case 'shadowReview':offer(g,seat,'审时',[{...t,k:'shadowSee'}]);break
    case 'shadowSee':{
      const ids:number[]=g.players[to].hand
      rememberLook(g,seat,ids,'审时 · '+g.players[to].name)
      ask(g,seat,'审时 · 对方手牌：'+(ids.map(id=>label(g,id)).join('、')||'无')+'。选择交出的牌',cardsOf(g,seat).map(card=>opt('card:'+card,label(g,card),{...t,k:'shadowStoreGift',card})),{skill:'审时',revealed:ids});break
    }
    case 'shadowStoreGift':flip(g,seat,'审时');giveCard(g,card,to);(g.turn.reviewGifts??=[]).push({seat,to,card});break
    case 'shadowRecommend':{
      const live=order(g,seat),min=Math.min(...live.map(i=>g.players[i].hand.length))
      chooseSeat(g,seat,'荐降','令最少手牌者摸一张',live.filter(i=>g.players[i].hand.length===min),{...t,k:'shadowGiveDraw',name:'荐降'});break
    }
    case 'shadowGiveDraw':fx(g,seat,name,to);draw(g,to,1);break
    case 'shadowOdd':chooseSeat(g,seat,'奇制','选择未成为此牌目标的角色',order(g,seat).filter(i=>!t.targets.includes(i)&&cardsOf(g,i).length),{...t,k:'shadowOddCard'});break
    case 'shadowOddCard':
      if(to===seat)chooseCard(g,seat,'奇制','弃自己一张牌',cardsOf(g,seat),{...t,k:'shadowOddDone'},false)
      else takeOther(g,seat,to,'奇制',{...t,k:'shadowOddDone'});break
    case 'shadowOddDone':{
      const hand=g.players[to].hand,id=t.hidden?hand[Math.floor(random(g)*hand.length)]:card
      if(id!==undefined){discard(g,id);draw(g,to,1);g.turn.odd=(g.turn.odd??0)+1;fx(g,seat,'奇制',to)}break
    }
    case 'shadowAdvance':offer(g,seat,'进趋',[{k:'draw',seat,n:2},{k:'shadowTrim',seat}]);break
    case 'shadowTrim':push(g,{k:'packDiscard',seat,name:'进趋',handOnly:true,n:Math.max(0,p.hand.length-(g.turn.odd??0))});break
    case 'shadowRefuse':
      if(tagged(g,seat,'拒战')===t.offense&&(!t.offense||cardsOf(g,to).length))offer(g,seat,'拒战',[{...t,k:'shadowBlock'}]);break
    case 'shadowBlock':
      flip(g,seat,'拒战');(g.turn.noTarget??=[]).push(t.offense?[seat,to]:[to,seat])
      if(t.offense)takeOther(g,seat,to,'拒战',{...t,k:'shadowSteal'})
      else{draw(g,seat,1);draw(g,to,1)}break
    case 'shadowSteal':{
      const h=g.players[to].hand,id=t.hidden?h[Math.floor(random(g)*h.length)]:card
      if(id!==undefined)giveCard(g,id,seat);break
    }
    case 'shadowOrange':p.flags.oranges=(p.flags.oranges??0)+1;break
    case 'shadowGiftOrange':{
      const opts=[opt('lose','失去1点体力',{...t,k:'shadowOrangeTo',lose:true})]
      if(p.flags.oranges)opts.push(opt('give','移去一枚橘',{...t,k:'shadowOrangeTo',lose:false}))
      ask(g,seat,'遗礼 · 选择赠橘的代价',[...opts,opt('pass','放弃')],{skill:'遗礼'});break
    }
    case 'shadowOrangeTo':chooseSeat(g,seat,'遗礼','选择获橘的角色',targetsOf(g,seat),{...t,k:'shadowGrow'});break
    case 'shadowGrow':fx(g,seat,'遗礼',to);if(t.lose)push(g,{k:'loseHp',to:seat,n:1},{k:'shadowOrange',seat:to});else{p.flags.oranges--;push(g,{k:'shadowOrange',seat:to})}break
    case 'shadowTalent':{
      const ids=(t.ids as number[]).filter(id=>g.cards[id].suit!=='无花色'&&(g.discard.includes(id)||p.equip.includes(id)||g.table.includes(id)))
      if(ids.length)offer(g,seat,'恃才',[{...t,k:'shadowStack',ids}]);break
    }
    case 'shadowStack':{
      const moved=(t.ids as number[]).filter(id=>g.cards[id].suit!=='无花色'&&remove(g,id)!==false)
      if(moved.length){g.pile.push(...moved);draw(g,seat,1)}
      break
    }
    case 'shadowLord':{
      const ids=(t.ids as number[]).filter(id=>g.discard.includes(id)||g.table.includes(id))
      if(ids.length)offer(g,seat,'立军',[{...t,k:'shadowDonate',ids}]);break
    }
    case 'shadowDonate':for(const id of t.ids)giveCard(g,id,to);offer(g,to,'立军',[{k:'draw',seat,n:1}]);break
    case 'shadowRen':chooseCard(g,seat,'明任',t.optional?'替换武将牌上的任':'将一张手牌作为任',p.hand,{...t,k:'shadowPutRen'},!!t.optional);break
    case 'shadowPutRen':{
      const old=p.flags.ren;remove(g,card);if(old!=null)giveCard(g,old,seat);p.flags.ren=card;p.flags.renFaceDown=false;fx(g,seat,'明任')
      reveal(g,'show','明任',old==null?[card]:[old,card],{seat,captions:old==null?['置为任']:['收回手牌','新任']})
      log(g,p.name+' 以 '+label(g,card)+' 为任'+(old==null?'':'，收回 '+label(g,old))+'。');break
    }
    case 'shadowCharity':chooseSeat(g,seat,'贞良','令一名角色摸一张',order(g,seat),{...t,k:'shadowCharityDone'});break
    case 'shadowCharityDone':flip(g,seat,'贞良');draw(g,to,1);break
    case 'shadowFinishResponse':shadowCardEnd(g,seat,name,t.ids);break
    case 'shadowBudget':{
      const far=targetsOf(g,seat).filter(i=>!inRange(g,i,seat))
      if((g.turn.phaseUses??0)<far.length)chooseSeat(g,seat,'掣政','弃置攻击范围内没有你的角色一张牌',far.filter(i=>cardsOf(g,i).length>0),{...t,k:'shadowBudgetDiscard'},false)
      break
    }
    case 'shadowBudgetDiscard':fx(g,seat,'掣政',to);push(g,{k:'cardChooseFrom',from:seat,to,allowJudge:false,name:'掣政'});break
    case 'shadowPunishMode':ask(g,seat,'溃诛 · 弃牌数 '+t.n,[opt('draw','令至多'+t.n+'人各摸一张',{...t,k:'shadowPickGroup',mode:'draw'}),opt('hurt','对体力之和为'+t.n+'的角色造成伤害',{...t,k:'shadowPickGroup',mode:'hurt'}),opt('pass','放弃')],{skill:'溃诛'});break
    case 'shadowPickGroup':kuizhu(g,t);break
    case 'shadowPunish':
      fx(g,seat,'溃诛',undefined,t.chosen);if(t.mode==='draw')for(const i of t.chosen)draw(g,i,1)
      else push(g,...(t.chosen as number[]).map(to=>({k:'damage',from:seat,to,n:1,name:'溃诛'})),...(t.chosen.length>1?[{k:'damage',from:null,to:seat,n:1,name:'溃诛'}]:[]));break
    default:return false
  }
  return true
}
