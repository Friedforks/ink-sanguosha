import {weizhong} from './expansions/mobile-campaign'
import {reveal} from './reveals'
import {setFameFace,noteFazhengGain} from './expansions/limit-fame-support'
import {bindKingdomDeclaration} from './kingdoms'
import {canSlash,distance} from './cards'
import {moveToHand,addToHand,ask,discard,draw,effectiveSuit,emit,label,log,opt,order, nextSeat,push,random,remove,skill,takeTop} from './shared'
import {phaseDrawCount} from './expansions/mountain-gods';
import type {Game,Option,Task} from './types'

const payable=(g:Game,i:number)=>[...g.players[i].hand,...g.players[i].equip]
const others=(g:Game,i:number)=>order(g,nextSeat(g,i)).filter(j=>j!==i)
const targets=(g:Game,seats:number[],next:(i:number)=>Task)=>seats.map(i=>opt('target:'+i,g.players[i].name,next(i)))
const pass=()=>opt('pass','放弃发动')
const cancel=()=>opt('cancel','取消选择')
function show(g:Game,seat:number,name:string,to?:number){
  emit(g,{type:'skill',from:seat,to,label:name})
  log(g,g.players[seat].name+' 发动'+name+(to===undefined?'':' → '+g.players[to].name)+'。')
}
function give(g:Game,ids:number[],to:number){for(const id of ids){moveToHand(g,to,id)}}
const gifts=(seat:number,name:string,n:number,next:Task,handOnly=false,canCancel=false):Task=>({k:'forestPickCards',seat,name,n,next,handOnly,canCancel,ids:[]})
function exchangePartners(g:Game,seat:number,first:number){
  return others(g,seat).filter(j=>j!==first&&Math.abs(g.players[j].hand.length-g.players[first].hand.length)<=payable(g,seat).length)
}
export function forestOptions(g:Game,seat:number):Option[]{
  const opts:Option[]=[]
  if(skill(g,seat,'缔盟')&&!g.turn.dimeng&&others(g,seat).some(i=>exchangePartners(g,seat,i).length))
    opts.push(opt('skill:缔盟','缔盟',{k:'forestAlliance',seat}))
  if(skill(g,seat,'乱武')&&!g.players[seat].flags.chaosUsed)
    opts.push(opt('skill:乱武','乱武 · 本局限一次',{k:'forestChaosStart',seat}))
  return opts
}
function canUseBlade(g:Game,from:number,to:number) {
  const source=g.players[from], target=g.players[to]
  return from!==to && source.alive && target.alive && source.hand.length>0 && target.hand.length>0 &&
    skill(g,from,'烈刃') && !skill(g,to,'谦节')
}
export function forestSourceDamage(g:Game,t:Task){
  const from:number|null=t.from,to:number=t.to
  if(from==null||!g.players[from]?.alive)return
  const lord=order(g,g.active).find(i=>i!==from&&skill(g,i,'暴虐'))
  if(t.name==='杀'&&canUseBlade(g,from,to))
    push(g,{k:'forestBlade',seat:from,to})
  if(lord!==undefined&&g.players[from].faction==='群')push(g,{k:'forestTyrant',seat:from,to:lord})
}
export function forestDraw(g:Game,seat:number):boolean{
  const p=g.players[seat]
  const s=skill(g,seat,'好施')?'好施':skill(g,seat,'再起')&&p.hp<p.maxHp?'再起':''
  if(!s)return false
  ask(g,seat,s==='好施'?'好施 · 摸四张，超过五张则赠与手牌最少者一半':'再起 · 展示牌堆顶牌，红桃回血，其余收入手牌',
    [opt('invoke','发动'+s,{k:s==='好施'?'forestCharity':'forestRise',seat}),opt('pass','正常摸两张牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})],{skill:s})
  return true
}
export function handleForest(g:Game,t:Task):boolean{
  const {seat,to,name}=t,p=g.players[seat]
  switch(t.k){
    case 'forestPickCards':{
      const all:number[]=t.handOnly?p.hand:payable(g,seat),ids:number[]=t.ids
      if(ids.length>=t.n||ids.length===all.length){push(g,{...t.next,ids});break}
      const choices=all.filter(i=>!ids.includes(i)).map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]}))
      if(t.canCancel)choices.push(cancel())
      ask(g,seat,name+' · 选择'+Math.min(t.n,all.length)+'张牌（已选'+ids.length+'张）',choices,{skill:name,selectedCards:ids});break
    }
    case 'forestElephant':{
      const receiver=order(g,g.active).find(i=>i!==t.from&&skill(g,i,'巨象'))
      if(receiver!==undefined&&g.table.includes(t.card)){show(g,receiver,'巨象');give(g,[t.card],receiver)}
      break
    }
    case 'forestRise':{
      show(g,seat,'再起');const ids:number[]=[]
      for(let i=0;i<p.maxHp-p.hp;i++){const id=takeTop(g);if(id===undefined)break;ids.push(id);g.table.push(id)}
      log(g,'再起展示 '+ids.map(i=>label(g,i)).join('、')+'。')
      const hearts=ids.filter(i=>g.cards[i].suit==='红桃')
      reveal(g,'show','再起',ids,{seat,captions:ids.map(i=>hearts.includes(i)?'回复体力':'收入手牌')})
      for(const id of hearts)discard(g,id)
      give(g,ids.filter(i=>!hearts.includes(i)),seat)
      if(hearts.length)push(g,{k:'heal',from:seat,to:seat,n:hearts.length})
      break
    }
    case 'forestBlade':
      // Earlier queued effects (e.g. 三尖两刃刀) can spend the last hand card.
      if(!canUseBlade(g,seat,to))break
      ask(g,seat,'烈刃 · 是否与受伤者拼点？',[opt('invoke','发动烈刃',{k:'skillEvent',seat,to,name:'烈刃'},
        {k:'fireContestPick',seat,to,picker:seat,name:'烈刃',after:{k:'forestBladeTake',seat,to}}),pass()],{skill:'烈刃'})
      break
    case 'forestBladeTake':{
      if(!t.won||!p.alive||!g.players[to].alive)break
      const target=g.players[to],options=target.equip.map(id=>opt('equip:'+id,label(g,id),{k:'moveHand',to:seat,card:id}))
      if(target.hand.length)options.unshift(opt('hand','随机获得一张手牌',{k:'forestBlindTake',seat,to}))
      if(options.length)ask(g,seat,'烈刃 · 获得拼点对手的一张牌',options,{skill:'烈刃'})
      break
    }
    case 'forestBlindTake':{
      const h=g.players[to].hand
      if(h.length)give(g,[h[Math.floor(random(g)*h.length)]],seat);break
    }
    case 'forestExile':{
      if(p.alive)ask(g,seat,p.kingdom&&g.edition==='mobile'?'放逐 · 翻转另一人武将牌，然后令其摸'+(p.maxHp-p.hp)+'张牌':'放逐 · 令另一人摸'+(p.maxHp-p.hp)+'张牌，然后翻面',[
        ...targets(g,others(g,seat),to=>({k:'forestFlip',seat,to,n:p.maxHp-p.hp})),pass()],{skill:'放逐'})
      bindKingdomDeclaration(g,seat,'放逐')
      break
    }
    case 'forestFlip':
      show(g,seat,'放逐',to)
      if(p.kingdom&&g.edition==='mobile'){
        setFameFace(g,to,!g.players[to].flags.flipped)
        draw(g,to,Math.max(0,p.maxHp-p.hp))
      }else{
        draw(g,to,p.kingdom?Math.max(0,p.maxHp-p.hp):t.n)
        setFameFace(g,to,!g.players[to].flags.flipped)
      }
      emit(g,{type:'status',to,label:g.players[to].flags.flipped?'翻至背面':'翻至正面'});break
    case 'forestInheritance':{
      const ids=payable(g,to)
      if(ids.length&&p.alive)ask(g,seat,'行殇 · 获得阵亡角色的全部手牌和装备？',[
        opt('invoke','获得全部手牌和装备',{k:'skillEvent',seat,to,name:'行殇'},{k:'moveHand',to:seat,cards:ids}),pass()],{skill:'行殇'})
      bindKingdomDeclaration(g,seat,'行殇')
      break
    }
    case 'forestPraise':
      if(p.alive&&g.players[to].alive)ask(g,seat,'颂威 · 是否令主公摸一张牌？',[
        opt('invoke','令主公摸一张',{k:'skillEvent',seat,to,name:'颂威'},{k:'draw',seat:to,n:1}),pass()],{skill:'颂威'});break
    case 'forestSoul':{
      const n=p.maxHp-p.hp
      if(n>0&&p.alive)ask(g,seat,'英魂 · 选择一名其他角色',[
        ...targets(g,others(g,seat),to=>({k:'forestSoulChoice',seat,to,n})),pass()],{skill:'英魂'})
      break
    }
    case 'forestSoulChoice':{
      const effects=(drawN:number,discardN:number)=>[
        {k:'skillEvent',seat,to,name:'英魂'},{k:'draw',seat:to,n:drawN},
        gifts(to,'英魂',discardN,{k:'forestDiscardBatch'}),
      ]
      ask(g,seat,'英魂 · 选择'+g.players[to].name+'执行的效果',[
        opt('draw-many','摸'+t.n+'张，再弃1张',...effects(t.n,1)),
        opt('discard-many','摸1张，再弃'+t.n+'张',...effects(1,t.n))],{skill:'英魂',selectedSeats:[to]});break
    }
    case 'forestDiscardBatch':for(const id of t.ids)discard(g,id);break
    case 'forestCharity':{
      show(g,seat,'好施');draw(g,seat,phaseDrawCount(g,seat,4+(t.extra??0)))
      if(p.hand.length>5&&others(g,seat).length){
        const people=others(g,seat),min=Math.min(...people.map(i=>g.players[i].hand.length))
        ask(g,seat,'好施 · 选择其他角色中手牌最少的一人',targets(g,people.filter(i=>g.players[i].hand.length===min),
          to=>gifts(seat,'好施',Math.floor(p.hand.length/2),{k:'forestGive',to},true)),{skill:'好施'})
      }break
    }
    case 'forestGive':give(g,t.ids,to);break
    case 'forestAlliance':{
      const first=t.first as number|undefined
      const people=first===undefined?others(g,seat).filter(i=>exchangePartners(g,seat,i).length):exchangePartners(g,seat,first)
      ask(g,seat,'缔盟 · 选择交换手牌的第'+(first===undefined?'一':'二')+'人',[
        ...targets(g,people,other=>first===undefined?{...t,first:other}:gifts(seat,'缔盟',Math.abs(g.players[first].hand.length-g.players[other].hand.length),
          {k:'forestExchange',seat,first,other},false,true)),cancel()],{skill:'缔盟',selectedSeats:first===undefined?[]:[first]})
      break
    }
    case 'forestExchange':{
      const a=g.players[t.first],b=g.players[t.other],ah=[...a.hand],bh=[...b.hand]
      g.turn.dimeng=true;show(g,seat,'缔盟',t.first)
      for(const id of t.ids)discard(g,id)
      for(const id of [...ah,...bh])remove(g,id)
      addToHand(g,t.first,...bh);addToHand(g,t.other,...ah)
      noteFazhengGain(g,t.first,t.other,bh.length);noteFazhengGain(g,t.other,t.first,ah.length)
      log(g,a.name+' 与 '+b.name+' 交换了手牌。');break
    }
    case 'forestDecay':{
      if(g.active===seat&&g.turn.jieJiuchiSafe)break
      if(!p.alive||!others(g,seat).some(i=>g.players[i].hp<p.hp))break
      show(g,seat,'崩坏')
      ask(g,seat,'崩坏 · 选择失去体力或减少体力上限',[
        opt('hp','失去1点体力',{k:'loseHp',to:seat,n:1}),opt('max','减1点体力上限',{k:'forestMaxHp',seat})],{skill:'崩坏'});break
    }
    case 'forestMaxHp':
      p.maxHp--;p.hp=Math.min(p.hp,p.maxHp);log(g,p.name+' 的体力上限减少1。')
      weizhong(g,seat)
      if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null});break
    case 'forestTyrant':
      if(p.alive&&g.players[to].alive)ask(g,seat,'暴虐 · 是否为主公进行判定？',[
        opt('invoke','判定，黑桃令主公回血',{k:'skillEvent',seat,to,name:'暴虐'},{k:'judge',seat,then:{k:'forestTyrantResult',to,seat}}),pass()],{skill:'暴虐'});break
    case 'forestTyrantResult':
      if(effectiveSuit(g,seat,t.card)==='黑桃')push(g,{k:'heal',from:seat,to,n:1});break
    case 'forestChaosStart':
      p.flags.chaosUsed=true;show(g,seat,'乱武')
      push(g,...others(g,seat).map(i=>({k:'forestChaos',seat:i,chaosOwner:seat})));break
    case 'forestChaos':{
      if(!p.alive)break
      const nearest=Math.min(...others(g,seat).map(i=>distance(g,seat,i)))
      const valid=others(g,seat).filter(i=>distance(g,seat,i)===nearest&&canSlash(g,seat,i))
      const loss={k:'loseHp',to:seat,n:1,chaosOwner:t.chaosOwner}
      if(!valid.length){push(g,loss);break}
      ask(g,seat,'乱武 · 对最近的一人使用杀，或失去1点体力',[
        ...targets(g,valid,to=>({k:'response',seat,name:'杀',useSlashTo:to,success:[{k:'cardFollowSlash',from:seat,to}],failure:[loss]})),
        opt('pass','失去1点体力',loss)],{skill:'乱武'});break
    }
    default:return false
  }
  return true
}
