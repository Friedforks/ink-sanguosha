import { ruleFor } from '../military'
import { reveal } from '../reveals'
import { ask, discard, effectiveSuit, emit, label, log, moveToHand, opt, push, random, red, remove, skill, takeTop } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf, offeredCards } from './choices'
import { jileiLocked } from './mobile-council'
import { chooseCards, chooseSeats, chooseZone, others } from './picks'

const event=(seat:number,name:string,to?:number):Task=>({k:'skillEvent',seat,name,to})
const black=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>!red(g,id,seat)&&!jileiLocked(g,seat,id))
const donors=(g:Game,seat:number)=>others(g,seat).filter(i=>cardsOf(g,i).length)

export function archiveOptions(g:Game,seat:number,options:Option[]) {
  if(g.active!==seat||g.phase!=='出牌阶段')return
  if(skill(g,seat,'匡弼')&&!g.turn.mobileUsed?.匡弼&&donors(g,seat).length)
    options.push(opt('skill:匡弼','匡弼 · 由一名角色暂存一至三张牌',{k:'mobileKuangbi',seat}))
  if(skill(g,seat,'断发')&&black(g,seat).length){
    const cap=g.players[seat].maxHp-(g.turn.duanfaCount??0)
    if(cap>0)options.push(opt('skill:断发','断发 · 还可弃'+cap+'张黑色牌并摸等量牌',{k:'mobileArchivePick',seat,cap,name:'断发',picked:[]}))
  }
}

export function archiveUse(g:Game,from:number,name:string,targets:number[],ids:number[],before:Task[],after:Task[]){
  if(g.edition!=='mobile'||g.mode==='kingdoms'||!ids.length)return
  if(ids.length===1&&effectiveSuit(g,from,ids[0])==='黑桃'){
    const eligible=(seat:number)=>(g.players[seat].flags.mobileBooks?.length??0)<4&&skill(g,seat,'辟撰')
    if(eligible(from))before.push({k:'mobileBizhuan',seat:from})
    const actual=name==='借刀杀人'?targets.slice(0,1):targets
    for(const seat of new Set(actual))if(seat!==from&&eligible(seat))before.push({k:'mobileBizhuan',seat})
  }
  if(g.active===from&&g.phase==='出牌阶段'&&!g.turn.mobileUsed?.亦算&&skill(g,from,'亦算')&&
    ['锦囊','延时'].includes(ruleFor(name).type))after.push({k:'mobileYisuan',seat:from,ids})
}

export function archivePrepare(g:Game,seat:number){
  const p=g.players[seat]
  if(skill(g,seat,'狼袭'))push(g,{k:'mobileLangxi',seat})
  if(p.flags.mobileFeng?.length&&skill(g,seat,'推锋')){
    const cards:number[]=p.flags.mobileFeng.splice(0)
    for(const card of cards)discard(g,card,'move')
    g.turn.moreSlashes=(g.turn.moreSlashes??0)+cards.length
    g.turn.tuifengBonus=(g.turn.tuifengBonus??0)+cards.length
    push(g,event(seat,'推锋'),{k:'draw',seat,n:cards.length*2})
  }
}

function archivePick(g:Game,t:Task){
  const {seat,name,cap,from}=t
  const picked:number[]=t.card==null?t.picked:[...t.picked,t.card]
  const pool=(name==='断发'?black(g,seat):cardsOf(g,seat)).filter(id=>!picked.includes(id))
  const done={k:'mobileArchivePay',seat,name,picked,from}
  if(!pool.length||picked.length>=cap){if(picked.length)push(g,done);return}
  const options=pool.map(card=>opt('card:'+card,label(g,card),{...t,picked,card}))
  if(picked.length)options.push(opt('done','完成选择',done))
  if(name==='断发')options.push(opt('pass','取消发动'))
  ask(g,seat,name+(name==='断发'?' · 选择要弃置的黑色牌':' · 暂存一至三张牌到'+g.players[from].name),options,{skill:name,selectedCards:picked})
  g.decision!.privateToActor=true
}

function exchange(g:Game,seat:number,give:number[],take:number[]){
  const books:number[]=g.players[seat].flags.mobileBooks
  const hand=offeredCards(g,seat).filter(id=>!give.includes(id))
  const rest=books.filter(id=>!take.includes(id))
  const next={k:'mobileBookPair',seat,give,take}
  if(give.length>take.length){
    chooseCards(g,seat,'通博',rest,next,false)
    g.decision!.privateToActor=true
    return
  }
  const done={...next,k:'mobileBookSwap'}
  if(!hand.length||!rest.length){push(g,done);return}
  const options=hand.map(card=>opt('card:'+card,label(g,card),{...next,card}))
  if(give.length)options.push(opt('done','交换所选牌',done))
  options.push(opt('pass','取消交换'))
  ask(g,seat,'通博 · 选择换入的牌和等量的书',options,{skill:'通博',selectedCards:[...give,...take],revealed:books})
  g.decision!.privateToActor=true
}

export function handleArchives(g:Game,t:Task):boolean {
  const {seat,to,card,from,picked}=t
  const p=g.players[seat]
  switch(t.k){
    case 'mobileTuifeng':{
      const legal=cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
      if(skill(g,seat,'推锋')&&legal.length){
        chooseCards(g,seat,'推锋',legal,{k:'mobileStoreFeng',seat})
        g.decision!.privateToActor=true
      }
      break
    }
    case 'mobileStoreFeng':
      if(jileiLocked(g,seat,card)||remove(g,card)===false)break
      ;(p.flags.mobileFeng??=[]).push(card)
      emit(g,{type:'skill',from:seat,label:'推锋'})
      break
    case 'mobileKuangbi':
      chooseSeats(g,seat,'匡弼',donors(g,seat),{k:'mobileKuangbiAsk',seat})
      break
    case 'mobileKuangbiAsk':
      (g.turn.mobileUsed??={}).匡弼=true
      push(g,event(seat,'匡弼',to),{k:'mobileArchivePick',name:'匡弼',seat:to,from:seat,cap:3,picked:[]})
      break
    case 'mobileArchivePick':archivePick(g,t);break
    case 'mobileArchivePay':
      if(t.name==='匡弼'){
        const transferred=picked.filter((id:number)=>remove(g,id)!==false)
        ;(g.players[from].flags.mobileKuangbi??=[]).push(...transferred)
        if(transferred.length)(g.players[from].flags.kuangbiSources??=[]).push({from:seat,n:transferred.length})
      }else{
        g.turn.duanfaCount=(g.turn.duanfaCount??0)+picked.length
        push(g,event(seat,'断发'),{k:'discard',cards:picked},{k:'draw',seat,n:picked.length})
      }
      break
    case 'mobileKuangbiReturn':{
      const gifts:{from:number,n:number}[]=p.flags.kuangbiSources??[]
      delete p.flags.kuangbiSources
      for(const id of p.flags.mobileKuangbi.splice(0))moveToHand(g,seat,id)
      push(g,event(seat,'匡弼'),...gifts.map(x=>({k:'draw',seat:x.from,n:x.n})))
      break
    }
    case 'mobileBizhuan':
      if(skill(g,seat,'辟撰')&&(p.flags.mobileBooks?.length??0)<4&&(g.pile.length||g.discard.length))
        ask(g,seat,'辟撰 · 是否将牌堆顶一张收为书？',[opt('yes','发动辟撰',{k:'mobileBookAdd',seat}),opt('pass','放弃发动')],{skill:'辟撰'})
      break
    case 'mobileBookAdd':{
      const id=takeTop(g)
      if(id!=null){
        ;(p.flags.mobileBooks??=[]).push(id)
        emit(g,{type:'skill',from:seat,label:'辟撰'})
      }
      break
    }
    case 'mobileTongbo':
      if(skill(g,seat,'通博')&&p.flags.mobileBooks?.length&&offeredCards(g,seat).length)
        ask(g,seat,'通博 · 是否交换等量的书？',[opt('yes','发动通博',{k:'mobileBookPair',seat,give:[],take:[]}),opt('pass','放弃发动')],{skill:'通博'})
      break
    case 'mobileBookPair':
      if(card!=null)(t.give.length===t.take.length?t.give:t.take).push(card)
      exchange(g,seat,t.give,t.take)
      break
    case 'mobileBookSwap':{
      const books:number[]=p.flags.mobileBooks
      const supplied=offeredCards(g,seat)
      if(t.give.length!==t.take.length||!t.give.every((id:number)=>supplied.includes(id))||!t.take.every((id:number)=>books.includes(id)))break
      for(const id of t.give)remove(g,id)
      for(const id of t.take){books.splice(books.indexOf(id),1);moveToHand(g,seat,id)}
      books.push(...t.give)
      emit(g,{type:'skill',from:seat,label:'通博',amount:t.take.length})
      if(new Set(books.map(id=>g.cards[id].suit)).size===4){
        reveal(g,'show','通博',books,{seat})
        push(g,{k:'mobileBookGive',seat})
      }
      break
    }
    case 'mobileBookGive':
      if(p.alive&&p.flags.mobileBooks?.length&&others(g,seat).length)
        chooseCards(g,seat,'通博',p.flags.mobileBooks,{k:'mobileBookRecipient',seat},false)
      break
    case 'mobileBookRecipient':chooseSeats(g,seat,'通博',others(g,seat),{k:'mobileBookTransfer',seat,card},false);break
    case 'mobileBookTransfer':
      p.flags.mobileBooks.splice(p.flags.mobileBooks.indexOf(card),1)
      moveToHand(g,to,card)
      push(g,event(seat,'通博',to),{k:'mobileBookGive',seat})
      break
    case 'mobileLangxi':{
      const candidates=others(g,seat).filter(i=>g.players[i].hp<=p.hp)
      if(skill(g,seat,'狼袭')&&candidates.length)chooseSeats(g,seat,'狼袭',candidates,{k:'mobileLangxiRoll',seat})
      break
    }
    case 'mobileLangxiRoll':{
      const n=Math.floor(random(g)*3)
      emit(g,{type:'skill',from:seat,to,label:'狼袭',amount:n})
      log(g,p.name+' 的狼袭掷出 '+n+' 点。')
      if(n)push(g,{k:'damage',from:seat,to,n,name:'狼袭'})
      break
    }
    case 'mobileYisuan':
      if(g.active===seat&&g.phase==='出牌阶段'&&skill(g,seat,'亦算')&&!g.turn.mobileUsed?.亦算&&t.ids.every((id:number)=>g.discard.includes(id)))
        ask(g,seat,'亦算 · 减一点体力上限取回'+t.ids.map((id:number)=>label(g,id)).join('、')+'？',[
          opt('yes','发动亦算',{k:'mobileYisuanPay',seat,ids:t.ids}),opt('pass','放弃发动')],{skill:'亦算',revealed:t.ids})
      break
    case 'mobileYisuanPay':
      (g.turn.mobileUsed??={}).亦算=true
      emit(g,{type:'skill',from:seat,label:'亦算'})
      p.hp=Math.min(p.hp,--p.maxHp)
      if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
      else for(const id of t.ids)moveToHand(g,seat,id)
      break
    case 'mobileYoudi':
      if(skill(g,seat,'诱敌')&&p.hand.length&&others(g,seat).length)chooseSeats(g,seat,'诱敌',others(g,seat),{k:'mobileYoudiBlind',seat})
      break
    case 'mobileYoudiBlind':
      emit(g,{type:'skill',from:seat,to,label:'诱敌'})
      chooseZone(g,to,seat,'诱敌',{k:'mobileYoudiDiscard',seat,enemy:to},'h')
      break
    case 'mobileYoudiDiscard':{
      const steps:Task[]=[{k:'discard',card}]
      if(red(g,card,seat))steps.push({k:'draw',seat,n:1})
      if(!['杀','火杀','雷杀'].includes(g.cards[card].name))steps.push({k:'mobileYoudiTake',seat,to:t.enemy})
      push(g,...steps)
      break
    }
    case 'mobileYoudiTake':
      if(p.alive&&g.players[to].alive&&cardsOf(g,to).length)chooseZone(g,seat,to,'诱敌',{k:'mobileYoudiGain',seat},'he')
      break
    case 'mobileYoudiGain':moveToHand(g,seat,card);break
    default:return false
  }
  return true
}
