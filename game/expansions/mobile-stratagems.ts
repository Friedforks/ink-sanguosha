import { inAttackRange } from '../cards'
import { cardMeta } from '../catalog'
import { ask, discard, draw, effectiveSuit, emit, label, opt, order, push, red, remove, skill, takeTop } from '../shared'
import type { Game, Option, Task } from '../types'
import { wineForbidden } from './limit-fame-warriors'
import { cardsOf } from './choices'
import { chooseCards, chooseSeats, others } from './picks'
import { jileiLocked } from './mobile-council'

const trick=(g:Game,id:number)=>['延时','锦囊'].includes(cardMeta[g.cards[id].name].type)
const costs=(g:Game,s:number)=>cardsOf(g,s).filter(id=>!jileiLocked(g,s,id))
const blackTricks=(g:Game,s:number)=>g.players[s].hand.filter(id=>trick(g,id)&&!red(g,id,s))
const markable=(g:Game,s:number)=>others(g,s).filter(i=>!g.players[i].flags.zhoufu)
function duwu(g:Game,s:number){
  const count=costs(g,s).length
  return others(g,s).filter(i=>inAttackRange(g,s,i)&&Math.max(1,g.players[i].hp)<=count)
}
export function stratagemOptions(g:Game,s:number,opts:Option[]){
  const add=(name:string,k:string)=>opts.push(opt('skill:'+name,name,{k,seat:s}))
  if(skill(g,s,'黩武')&&duwu(g,s).length)add('黩武','mobileDuwu')
  if(skill(g,s,'咒缚')&&!g.turn.mobileUsed?.咒缚&&g.players[s].hand.length&&markable(g,s).length)add('咒缚','mobileZhoufu')
  if(skill(g,s,'灭计')&&!g.turn.mobileUsed?.灭计&&blackTricks(g,s).length&&others(g,s).length)add('灭计','mobileMieji')
  if(skill(g,s,'焚城')&&!g.players[s].flags.fencheng&&others(g,s).length)add('焚城','mobileFencheng')
}
export function aocaiResponse(g:Game,req:Task,options:Option[]){
  if(req.seat!==g.active&&!req.aocaiTried&&['杀','闪','桃','酒'].includes(req.name)&&
     (g.pile.length||g.discard.length)&&skill(g,req.seat,'傲才'))
    options.push(opt('skill:傲才','傲才 · 私看牌堆顶两张牌',{k:'mobileAocai',seat:req.seat,req:{...req,aocaiTried:true}}))
}
function aocai(g:Game,req:Task){
  const seat=req.seat,ids:number[]=[]
  while(ids.length<2){
    const id=takeTop(g)
    if(id==null)break
    ids.push(id)
  }
  // Return both in the same order. Only a chosen card moves to the processing area.
  g.pile.push(...[...ids].reverse())
  emit(g,{type:'skill',from:seat,label:'傲才'})
  const options:Option[]=[]
  for(const id of ids){
    const name=g.cards[id].name
    const wine=req.name==='桃'&&req.dyingSeat===seat&&name==='酒'&&!wineForbidden(g,seat)
    if(name!==req.name&&!(req.name==='杀'&&['火杀','雷杀'].includes(name))&&!wine)continue
    options.push(opt('card:'+id,label(g,id),{k:'payResponse',req:wine?{...req,name:'酒'}:req,ids:[id]}))
  }
  ask(g,seat,'傲才 · 仅你可见，选择所需基本牌',[...options,opt('pass','不取牌',req)],{skill:'傲才',revealed:ids})
  g.decision!.privateToActor=true
}
export function detachCurse(g:Game,to:number){
  const mark=g.players[to].flags.zhoufu
  if(!mark)return
  delete g.players[to].flags.zhoufu
  ;(g.turn.curseRemoved??={})[to]=mark.from
  emit(g,{type:'status',from:mark.from,to,label:'咒移除'})
  return mark.card as number
}
export function curseUse(g:Game,to:number,ids:number[],steps:Task[]){
  const mark=g.players[to].flags.zhoufu
  if(mark&&ids.length===1&&effectiveSuit(g,to,ids[0])===g.cards[mark.card].suit&&skill(g,mark.from,'影兵'))
    steps.push({k:'mobileYingbing',seat:mark.from,to,card:mark.card})
}
export function curseLoss(g:Game,steps:Task[]){
  if(!g.turn.curseRemoved)return
  for(const to of order(g,g.active)){
    const seat=g.turn.curseRemoved[to]
    if(seat!=null&&skill(g,seat,'咒缚'))steps.push({k:'skillEvent',seat,to,name:'咒缚'},{k:'loseHp',to,n:1})
  }
  delete g.turn.curseRemoved
}
function pay(g:Game,t:Task){
  const {seat,name,n}=t,picked:number[]=t.picked
  const pool=costs(g,seat).filter(id=>!picked.includes(id))
  const finish={...t,k:'mobileStratagemPaid'}
  if((name!=='焚城'&&picked.length>=n)||!pool.length&&picked.length>=n){push(g,finish);return}
  const options=pool.map(id=>opt('card:'+id,label(g,id),{...t,picked:[...picked,id]}))
  if(name==='焚城'){
    if(picked.length>=n)options.push(opt('done','弃置选中的牌',finish))
    options.push(opt('fire','承受两点火焰伤害',{...finish,picked:[]}))
  }else options.push(opt('pass','取消发动'))
  ask(g,seat,name+' · 弃置'+(name==='焚城'?'至少':'')+n+'张牌',options,{skill:name,selectedCards:picked})
}
function mieji(g:Game,t:Task){
  const {seat}=t
  const legal=costs(g,seat).filter(id=>!t.second||!trick(g,id))
  if(legal.length)chooseCards(g,seat,'灭计',legal,{k:'mobileMiejiDiscard',seat,second:t.second},false)
}
export function handleStratagems(g:Game,t:Task):boolean{
  const {seat,to,card,picked}=t
  switch(t.k){
    case 'mobileAocai':aocai(g,t.req);break
    case 'mobileDuwu':
      chooseSeats(g,seat,'黩武',duwu(g,seat),{k:'mobileDuwuPick',seat})
      break
    case 'mobileDuwuPick':
      push(g,{k:'mobileStratagemPay',name:'黩武',seat,to,picked:[],n:Math.max(1,g.players[to].hp)})
      break
    case 'mobileStratagemPay':pay(g,t);break
    case 'mobileStratagemPaid':
      if(t.name==='黩武'){
        emit(g,{type:'skill',from:seat,to,label:'黩武'})
        push(g,{k:'damage',from:seat,to,n:1,name:'黩武'})
      }else{
        push(g,...(picked.length?[]:[{k:'damage',from:t.from,to:seat,n:2,nature:'fire',name:'焚城'}]),
          {k:'mobileFenchengNext',from:t.from,queue:t.queue,n:picked.length+1})
      }
      for(const id of picked)discard(g,id)
      break
    case 'mobileZhoufu':
      chooseCards(g,seat,'咒缚',g.players[seat].hand,{k:'mobileZhoufuTarget',seat})
      break
    case 'mobileZhoufuTarget':
      chooseSeats(g,seat,'咒缚',markable(g,seat),{k:'mobileZhoufuPlace',seat,card})
      break
    case 'mobileZhoufuPlace':
      ;(g.turn.mobileUsed??={}).咒缚=true
      remove(g,card)
      g.players[to].flags.zhoufu={from:seat,card,count:0}
      emit(g,{type:'skill',from:seat,to,label:'咒缚'})
      break
    case 'mobileYingbing':{
      const mark=g.players[to].flags.zhoufu
      if(mark?.card!==card||!skill(g,seat,'影兵'))break
      emit(g,{type:'skill',from:seat,to,label:'影兵'})
      draw(g,seat,1)
      if(++mark.count>=2){detachCurse(g,to);discard(g,card,'move')}
      break
    }
    case 'mobileJuece':
      if(skill(g,seat,'绝策'))chooseSeats(g,seat,'绝策',others(g,seat).filter(i=>!g.players[i].hand.length),{k:'mobileJueceHit',seat})
      break
    case 'mobileJueceHit':
      emit(g,{type:'skill',from:seat,to,label:'绝策'})
      push(g,{k:'damage',from:seat,to,name:'绝策',n:1})
      break
    case 'mobileMieji':
      chooseCards(g,seat,'灭计',blackTricks(g,seat),{k:'mobileMiejiTarget',seat})
      break
    case 'mobileMiejiTarget':
      chooseSeats(g,seat,'灭计',others(g,seat),{k:'mobileMiejiPlace',seat,card})
      break
    case 'mobileMiejiPlace':
      ;(g.turn.mobileUsed??={}).灭计=true
      emit(g,{type:'skill',from:seat,to,label:'灭计'})
      remove(g,card);g.pile.push(card)
      push(g,{k:'mobileMiejiPick',seat:to})
      break
    case 'mobileMiejiPick':mieji(g,t);break
    case 'mobileMiejiDiscard':
      if(!t.second&&!trick(g,card))push(g,{k:'mobileMiejiPick',seat,second:true})
      discard(g,card)
      break
    case 'mobileFencheng':
      ask(g,seat,'焚城 · 限定技，令其他角色依次弃牌或受到两点火焰伤害',[
        opt('invoke','发动焚城',{k:'mobileFenchengBegin',seat}),opt('pass','取消发动')
      ],{skill:'焚城'})
      break
    case 'mobileFenchengBegin':
      g.players[seat].flags.fencheng=true
      emit(g,{type:'skill',from:seat,targets:others(g,seat),label:'焚城'})
      push(g,{k:'mobileFenchengNext',from:seat,queue:others(g,seat),n:1})
      break
    case 'mobileFenchengNext':{
      const queue:number[]=t.queue.filter((i:number)=>g.players[i].alive)
      if(!queue.length)break
      const target=queue[0]
      const canPay=costs(g,target).length>=t.n
      push(g,{...t,k:canPay?'mobileStratagemPay':'mobileStratagemPaid',seat:target,name:'焚城',picked:[],queue:queue.slice(1)})
      break
    }
    default:return false
  }
  return true
}
