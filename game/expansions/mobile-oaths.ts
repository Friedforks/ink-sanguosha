import type {Game,Option,Task} from '../types'
import {ask,discard,emit,label,moveToHand,opt,order,push,skill,skillSourceId,takeTop} from '../shared'
import {rememberLook} from '../match-memory'
import {chooseSeats,chooseZone,others} from './picks'
import {jileiLocked} from './mobile-council'
import {currentPlay,targetResult} from '../resolution'

const event=(seat:number,name:string,to?:number)=>({k:'skillEvent',seat,name,to})
const draw=(seat:number)=>({k:'draw',seat,n:1})
const heal=(seat:number)=>({k:'heal',from:seat,to:seat,n:1})
const gain=(g:Game,seat:number,...names:string[])=>{
  const f=g.players[seat].flags
  f.gainedSkills=[...new Set([...(f.gainedSkills??[]),...names])]
}
export const mou=(g:Game,seat:number,name:string)=>skill(g,seat,name)&&skillSourceId(g,seat,name)==='mobile:identity:571'
export const usableStars=(g:Game,seat:number):number[]=>g.players[seat].flags.mouFate==='success'&&mou(g,seat,'观星')?g.players[seat].flags.stars??[]:[]
export function mouRound(g:Game){
  for(const seat of order(g,g.active).reverse()){
    if(!mou(g,seat,'看破'))continue
    const f=g.players[seat].flags
    f.kanpo=[]
    if((f.kanpoUsed??0)<4)push(g,{k:'mobileKanpo',seat,names:[]})
  }
}
export function kanpoWindow(g:Game,from:number,name:string,normal:Task[],cancel:Task[],playId?:number){
  const queue=order(g,g.active).filter(i=>i!==from&&g.players[i].flags.kanpo?.includes(name)&&mou(g,i,'看破'))
  return queue.length?[{k:'mobileKanpoAsk',queue,from,name,normal,cancel,playId}]:normal
}
export function oathsOptions(g:Game,seat:number,options:Option[]){
  if(mou(g,seat,'火计')&&!g.turn.mobileUsed?.火计&&others(g,seat).length)
    options.push(opt('skill:火计','火计 · 选择同势力受伤者',{k:'mobileMouFire',seat}))
}
export function failOath(g:Game,seat:number){
  const f=g.players[seat].flags
  if(!f.mouFate&&mou(g,seat,'火计')){
    f.mouFate='failed'
    emit(g,{type:'status',to:seat,label:'火计使命失败'})
  }
  if(!f.shiFate&&skill(g,seat,'忠傲')){
    f.shiFate='failed'
    gain(g,seat,'困奋')
    emit(g,{type:'skill',from:seat,label:'忠傲'})
    emit(g,{type:'status',to:seat,label:'使命失败，失去壮誓，获得困奋'})
  }
}
export function oathKill(g:Game,seat:number){
  const p=g.players[seat],f=p.flags,z=g.turn.zhuangshi
  if(f.shiFate||!skill(g,seat,'忠傲'))return
  f.shiFate='success'
  emit(g,{type:'skill',from:seat,label:'忠傲'})
  emit(g,{type:'status',to:seat,label:'使命成功，狂骨升级'})
  if(g.active!==seat||g.phase!=='出牌阶段'||!z)return
  if(z.used<z.hp)push(g,p.hp<p.maxHp?heal(seat):draw(seat))
  if(z.used<z.cards)push(g,draw(seat))
}
export function oathBudget(g:Game,seat:number,kind:'hp'|'cards'){
  const z=g.turn.zhuangshi
  return !!(z&&g.active===seat&&g.phase==='出牌阶段'&&z.used<z[kind])
}
export function oathUse(g:Game,seat:number,playId?:number){
  if(!g.turn.zhuangshi||seat!==g.active||g.phase!=='出牌阶段')return
  if(playId!==undefined&&oathBudget(g,seat,'cards'))(g.turn.fuqi??={})[playId]=order(g,seat)
  g.turn.zhuangshi.used++
}
export function oathDamage(g:Game,t:Task){
  const {from,to}=t
  if(!t.yinzhan&&t.name==='杀'&&!t.chain&&from!=null&&skill(g,from,'饮战')){
    const a=g.players[from],b=g.players[to]
    t.yinzhan={bonus:a.hp<=b.hp,take:a.hand.length<=b.hand.length}
    if(t.yinzhan.bonus||t.yinzhan.take)emit(g,{type:'skill',from,to,label:'饮战'})
    if(t.yinzhan.bonus)t.n=(t.n??1)+1
  }
  if(!t.mouChecked&&mou(g,to,'空城')&&mou(g,to,'观星')){
    const n=usableStars(g,to).length
    t.mouChecked=true
    emit(g,{type:'skill',from:to,label:'空城'})
    if(n){
      push(g,{k:'judge',seat:to,then:{k:'mobileMouJudge',seat:to,damage:t,n,judgeName:'空城'}})
      return true
    }
    t.n=(t.n??1)+1
  }
  return false
}
export function oathHit(g:Game,t:Task,n:number){
  const {from,to,playId}=t
  if(from==null||!g.players[from].alive)return
  if(t.nature==='fire'&&from!==to&&mou(g,from,'火计')){
    const f=g.players[from].flags
    f.mouDamage=(f.mouDamage??0)+n
  }
  if(t.yinzhan?.take&&!t.chain){
    const task={k:'mobileYinzhan',seat:from,to,both:t.yinzhan.bonus}
    const idx=playId==null?-1:g.stack.findLastIndex(t=>t.k==='useFinish'&&t.playId===playId)
    if(idx<0)push(g,task)
    else g.stack.splice(idx,0,task)
  }
}
export function handleOaths(g:Game,t:Task):boolean{
  const {seat,to,name,card}=t,p=g.players[seat],f=p?.flags
  switch(t.k){
    case 'mobileJiuyuan':{
      const lord=order(g,seat).find(i=>i!==seat&&skill(g,i,'救援')&&skillSourceId(g,i,'救援')==='mobile:identity:235'&&g.players[i].hp<p.hp)
      if(lord==null||p.faction!=='吴'){push(g,t.heal);break}
      ask(g,seat,'救援 · 将自己的桃改为治疗主公？',[
        opt('invoke','主公回复一点，你摸一张',event(lord,'救援',seat),{...t.heal,to:lord,n:1},draw(seat)),
        opt('pass','自己回复',t.heal)],{skill:'救援',selectedSeats:[lord]})
      break
    }
    case 'mobileKanpo':{
      const names:string[]=t.names,left=4-(f.kanpoUsed??0)-names.length
      const pool=[...new Set(Object.values(g.cards).map(c=>c.name==='火杀'||c.name==='雷杀'?'杀':c.name))]
        .filter(n=>!f.kanpoLast?.includes(n)&&!names.includes(n))
      if(!left||!pool.length){push(g,{k:'mobileKanpoSave',seat,names});break}
      ask(g,seat,'看破 · 尚可记录'+left+'个牌名 '+names.join('、'),[
        ...pool.map(n=>opt('name:'+n,n,{...t,names:[...names,n]})),
        ...(names.length?[opt('done','完成记录',{k:'mobileKanpoSave',seat,names})]:[]),
        opt('pass','本轮不记录')],{skill:'看破'})
      g.decision!.privateToActor=true
      break
    }
    case 'mobileKanpoSave':
      if(t.names.length){
        f.kanpo=[...t.names];f.kanpoLast=t.names;f.kanpoUsed=(f.kanpoUsed??0)+t.names.length
        emit(g,{type:'skill',from:seat,label:'看破'})
      }
      break
    case 'mobileKanpoAsk':{
      const [i,...queue]=t.queue
      if(i==null){push(g,...t.normal);break}
      ask(g,i,'看破 · 消耗记录令'+g.players[t.from].name+'的'+name+'无效？',[
        opt('invoke','消耗记录并摸一张',{...t,k:'mobileKanpoStop',seat:i}),
        opt('pass','保留记录',{...t,queue})],{skill:'看破'})
      g.decision!.privateToActor=true
      break
    }
    case 'mobileKanpoStop':
      f.kanpo=f.kanpo.filter((n:string)=>n!==name)
      if(t.playId!=null)for(const x of currentPlay(g,t.playId)?.targets??[])targetResult(g,t.playId,x.key,'prevented','看破令牌无效')
      push(g,event(seat,'看破',t.from),draw(seat),...t.cancel)
      break
    case 'mobileMouFire':chooseSeats(g,seat,'火计',others(g,seat),{k:'mobileMouBurn',seat});break
    case 'mobileMouBurn':{
      ;(g.turn.mobileUsed??={}).火计=true
      const targets=others(g,seat).filter(i=>g.players[i].faction===g.players[to].faction)
      emit(g,{type:'skill',from:seat,to,targets,label:'火计'})
      push(g,...targets.map(to=>({k:'damage',from:seat,to,nature:'fire',name:'火计',n:1})))
      break
    }
    case 'mobileMouPrepare':{
      if(!f.mouFate&&mou(g,seat,'火计')&&f.mouDamage>=g.players.length){
        f.mouFate='success';delete f.kanpo
        gain(g,seat,'观星','空城')
        emit(g,{type:'status',to:seat,label:'火计使命成功，获得观星、空城'})
      }
      if(!mou(g,seat,'观星'))break
      for(const id of [...(f.stars??[])])discard(g,id,'move')
      f.stars=[]
      const n=Math.max(0,7-3*(f.mouGazes??0))
      f.mouGazes=(f.mouGazes??0)+1
      for(let j=0;j<n;j++){const id=takeTop(g);if(id!=null)f.stars.push(id)}
      rememberLook(g,seat,f.stars,'观星')
      emit(g,{type:'skill',from:seat,label:'观星'})
      push(g,{k:'mobileMouStars',seat,chosen:[]})
      break
    }
    case 'mobileMouStars':{
      const chosen:number[]=t.chosen,ids=usableStars(g,seat).filter(i=>!chosen.includes(i))
      if(!ids.length){push(g,{k:'mobileMouTop',seat,chosen});break}
      ask(g,seat,'观星 · 按摸取顺序选择要置顶的星',[
        ...ids.map(id=>opt('card:'+id,label(g,id),{...t,chosen:[...chosen,id]})),
        opt('done',chosen.length?'置顶所选星':'全部保留',{k:'mobileMouTop',seat,chosen})],{skill:'观星',selectedCards:chosen})
      g.decision!.privateToActor=true
      break
    }
    case 'mobileMouTop':
      if(t.chosen.length){
        g.turn.mouTop=true
        f.stars=f.stars.filter((i:number)=>!t.chosen.includes(i))
        g.pile.push(...[...t.chosen].reverse())
      }
      break
    case 'mobileMouJudge':
      if((t.judgeRank??g.cards[card].rank)<=t.n)t.damage.mouReduce=true
      push(g,t.damage)
      break
    case 'mobileZhuangshi':{
      const ids:number[]=t.ids
      const pool=p.hand.filter(i=>!ids.includes(i)&&!jileiLocked(g,seat,i))
      const options=pool.map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]}))
      if(ids.length)options.push(opt('done','仅弃置'+ids.length+'张手牌',{k:'mobileOathPay',seat,ids,hp:0}))
      for(let hp=1;hp<=p.hp;hp++)options.push(opt('hp:'+hp,(ids.length?'弃置'+ids.length+'张手牌并':'')+'失去'+hp+'点体力',{k:'mobileOathPay',seat,ids,hp}))
      options.push(opt('pass',f.shiFate?'放弃发动':'不发动，忠傲失败',{k:'mobileOathPass',seat}))
      ask(g,seat,'壮誓 · 先选择任意手牌，再选失去体力数',options,{skill:'壮誓',selectedCards:ids})
      break
    }
    case 'mobileOathPass':failOath(g,seat);break
    case 'mobileOathPay':
      g.turn.zhuangshi={cards:t.ids.length,hp:t.hp,used:0}
      emit(g,{type:'skill',from:seat,label:'壮誓'})
      if(t.hp)push(g,{k:'loseHp',to:seat,n:t.hp,name:'壮誓'})
      for(const id of t.ids)discard(g,id)
      break
    case 'mobileYinzhan':
      if(!p.alive)break
      if(t.both)push(g,heal(seat))
      if(g.players[to].alive)chooseZone(g,seat,to,'饮战',{...t,k:'mobileYinzhanTake'},'he')
      break
    case 'mobileYinzhanTake':
      discard(g,card)
      if(t.both&&g.discard.includes(card))moveToHand(g,seat,card)
      break
    case 'mobileShiBone':{
      if(!skill(g,seat,'狂骨'))break
      const opts=[opt('draw','摸一张',event(seat,'狂骨'),draw(seat))]
      if(p.hp<p.maxHp)opts.push(opt('heal','回复一点',event(seat,'狂骨'),heal(seat)))
      if(f.shiFate==='success')for(const id of [...p.hand,...p.equip].filter(id=>!jileiLocked(g,seat,id)))
        opts.push(opt('card:'+id,'背水 · 弃'+label(g,id)+'，回复、摸牌并增加出杀次数',{k:'mobileShiBack',seat,card:id}))
      ask(g,seat,'狂骨 · 选择收益',[...opts,opt('pass','放弃发动')],{skill:'狂骨'})
      break
    }
    case 'mobileShiBack':
      if(g.active===seat&&g.phase==='出牌阶段')g.turn.moreSlashes=(g.turn.moreSlashes??0)+1
      push(g,event(seat,'狂骨'),heal(seat),draw(seat))
      discard(g,card)
      break
    default:return false
  }
  return true
}
