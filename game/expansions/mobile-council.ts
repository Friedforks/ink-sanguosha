import { frontier } from './frontier'
import { cardMeta } from '../catalog'
import { ask, discard, draw, effectiveSuit, emit, label, moveToHand, opt, order, push, red, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { setFameFace } from './limit-fame-support'
import { chooseCards, chooseSeats, others } from './picks'
import { cardsOf, offer } from './choices'
import { phaseDrawCount } from './mountain-gods'

const categories={basic:'基本',trick:'锦囊',equip:'装备'}
function category(name:string){
  const type=cardMeta[name]?.type
  return type==='基本'?'基本':type==='锦囊'||type==='延时'?'锦囊':'装备'
}
export function jileiLocked(g:Game,seat:number,id:number){
  // Unprinted siege engines are never legal voluntary costs. An opponent may
  // still try to move one, in which case the shared movement guard wears it.
  if(g.cards[id]?.suit==='无花色')return true
  return g.players[seat].hand.includes(id)&&(!!g.turn.jilei?.[seat]?.includes(category(g.cards[id].name))||
    frontier(g,'handLocked').some(rule=>rule.handLocked?.(g,seat,id)))
}
function markType(g:Game,seat:number,name:string){
  if(seat!==g.active||!skill(g,seat,'定品'))return
  const types:string[]=g.turn.dingpinTypes??=[]
  const kind=category(name)
  if(!types.includes(kind))types.push(kind)
}
export function councilDiscard(g:Game,seat:number,id:number){
  if(g.edition!=='mobile'||g.mode==='kingdoms')return
  markType(g,seat,g.cards[id].name)
  if(seat!==g.active&&skill(g,seat,'明哲')&&red(g,id,seat))push(g,{k:'mobileMingzhe',seat})
}
export function councilUse(g:Game,seat:number,name:string,ids:number[],used:boolean,steps:Task[]){
  if(g.edition!=='mobile'||g.mode==='kingdoms')return
  if(seat!==g.active&&skill(g,seat,'明哲')&&ids.length&&ids.every(id=>red(g,id,seat)))
    steps.push({k:'mobileMingzhe',seat})
  if(!used||seat!==g.active)return
  markType(g,seat,name)
  if(g.phase==='出牌阶段'&&skill(g,seat,'渐营')){
    const last=g.turn.jianying
    const card=ids.length===1?g.cards[ids[0]]:undefined
    if(!card){delete g.turn.jianying;return}
    const suit=effectiveSuit(g,seat,ids[0])
    if(last&&(last.rank===card.rank||last.suit===suit))steps.push({k:'mobileJianying',seat})
    g.turn.jianying={suit,rank:card.rank}
  }
}
export function councilGain(g:Game,seat:number,ids:number[]){
  if(!g.turns||g.edition!=='mobile'||g.mode==='kingdoms'||g.turn.zishuDrawing||!skill(g,seat,'自书'))return
  if(g.active===seat)push(g,{k:'mobileZishu',seat})
  else {
    const marks=g.turn.zishuCards??={}
    marks[seat]=[...new Set([...(marks[seat]??[]),...ids])]
  }
}
export function clearZishu(g:Game){
  if(!g.turn.zishuCards)return
  for(const seat of order(g,g.active)){
    const ids:number[]=g.turn.zishuCards[seat]??[]
    const left=ids.filter(id=>g.players[seat].hand.includes(id))
    if(!left.length)continue
    emit(g,{type:'skill',from:seat,label:'自书'})
    for(const id of left)discard(g,id,'move')
  }
  delete g.turn.zishuCards
}
export function offerFaen(g:Game,to:number){
  if(g.edition!=='mobile'||g.mode==='kingdoms')return
  for(const seat of order(g,g.active).reverse())if(skill(g,seat,'法恩'))push(g,{k:'mobileFaen',seat,to})
}
function dingpinCards(g:Game,seat:number){
  return g.players[seat].hand.filter(id=>!jileiLocked(g,seat,id)&&!g.turn.dingpinTypes?.includes(category(g.cards[id].name)))
}
function wounded(g:Game,seat:number){
  return order(g,seat).filter(i=>g.players[i].hp<g.players[i].maxHp&&!g.turn.dingpinBlocked?.includes(i))
}
export function offerDingpin(g:Game,seat:number,options:Option[]){
  if(skill(g,seat,'定品')&&dingpinCards(g,seat).length&&wounded(g,seat).length)
    options.push(opt('skill:定品','定品 · 弃牌令受伤角色判定',{k:'mobileDingpin',seat}))
}
export function huanshi(g:Game,seat:number,t:Task,next:Task){
  const cards=cardsOf(g,seat).filter(id=>!jileiLocked(g,seat,id))
  if(!cards.length){push(g,next);return}
  ask(g,seat,'缓释 · 是否让判定角色查看你的手牌并替换判定？',[
    opt('invoke','发动缓释',{k:'mobileHuanshi',seat,to:t.seat,cards,next}),
    opt('pass','保留判定牌',next),
  ],{skill:'缓释',revealed:[t.card]})
}
export function handleCouncil(g:Game,t:Task):boolean {
  const {seat,to,card,name,ids}=t
  switch(t.k){
    case 'mobileDanlao':
      if(skill(g,seat,'啖酪'))ask(g,seat,'啖酪 · 是否摸一张牌并免除此锦囊的效果？',[
        opt('invoke','发动啖酪',{...t,k:'mobileDanlaoUse'}),opt('pass','放弃发动'),
      ],{skill:'啖酪'})
      break
    case 'mobileDanlaoUse':
      ;((g.turn.danlao??={})[t.playId]??=[]).push(seat)
      emit(g,{type:'skill',from:seat,label:'啖酪'})
      draw(g,seat,1)
      break
    case 'mobileJilei':
      if(skill(g,seat,'鸡肋')&&g.players[to]?.alive)
        ask(g,seat,'鸡肋 · 选择伤害来源本回合不能使用、打出或弃置的手牌类别',[
          ...Object.entries(categories).map(([id,kind])=>opt(id,kind+'牌',{k:'mobileJileiUse',seat,to,kind})),
          opt('pass','放弃发动'),
        ],{skill:'鸡肋',selectedSeats:[to]})
      break
    case 'mobileJileiUse': {
      const record=g.turn.jilei??={}
      record[to]=[...new Set([...(record[to]??[]),t.kind])]
      ;(g.turn.jileiSource??={})[to]=seat
      emit(g,{type:'skill',from:seat,to,label:'鸡肋'})
      emit(g,{type:'status',from:seat,to,label:'鸡肋 · '+t.kind})
      break
    }
    case 'mobileHuanshi': {
      const next=t.next
      ask(g,to,'缓释 · 从'+g.players[seat].name+'的手牌或装备中选一张代替判定牌',
        t.cards.map((id:number)=>opt('card:'+id,label(g,id),{k:'replaceJudge',seat,card:id,prev:next.card,
          huanshi:true,next:{...next,card:id}})),{skill:'缓释',revealed:[...t.cards,next.card]})
      g.decision!.privateToActor=true
      break
    }
    case 'mobileHongyuan': {
      const targets:number[]=t.targets
      const remaining=others(g,seat).filter(i=>!targets.includes(i))
      if(targets.length===2||!remaining.length){push(g,{k:'mobileHongyuanDraw',seat,targets});break}
      const choices=remaining.map(i=>opt('target:'+i,g.players[i].name+' · 摸一张',{...t,targets:[...targets,i]}))
      choices.push(targets.length?opt('done','只选一人',{k:'mobileHongyuanDraw',seat,targets}):
        opt('pass','正常摸牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)}))
      ask(g,seat,'弘援 · 少摸一张，选择至多两名其他角色各摸一张',choices,{skill:'弘援',selectedSeats:targets})
      break
    }
    case 'mobileHongyuanDraw':
      emit(g,{type:'skill',from:seat,targets:t.targets,label:'弘援'})
      push(g,{k:'draw',seat,n:phaseDrawCount(g,seat,1)},...t.targets.map((i:number)=>({k:'draw',seat:i,n:1})))
      break
    case 'mobileMingzhe':case 'mobileJianying':{
      const trigger=t.k==='mobileMingzhe'?'明哲':'渐营'
      if(skill(g,seat,trigger))offer(g,seat,trigger,[{k:'draw',seat,n:1}])
      break
    }
    case 'mobileZishu':
      if(skill(g,seat,'自书')){
        emit(g,{type:'skill',from:seat,label:'自书'})
        g.turn.zishuDrawing=true
        try{draw(g,seat,1)}finally{delete g.turn.zishuDrawing}
      }
      break
    case 'mobileYingyuan':
      if(skill(g,seat,'应援')&&seat===g.active&&!g.turn.yingyuan?.includes(name)&&ids.length&&
         ids.every((id:number)=>g.discard.includes(id))&&['基本','锦囊'].includes(cardMeta[name]?.type))
        chooseSeats(g,seat,'应援',others(g,seat),{...t,k:'mobileYingyuanGive'})
      break
    case 'mobileYingyuanGive':
      if(!g.turn.yingyuan?.includes(name)&&ids.every((id:number)=>g.discard.includes(id))){
        ;(g.turn.yingyuan??=[]).push(name)
        emit(g,{type:'skill',from:seat,to,label:'应援'})
        for(const id of ids)moveToHand(g,to,id)
      }
      break
    case 'mobileDingpin':
      chooseCards(g,seat,'定品',dingpinCards(g,seat),{k:'mobileDingpinPick',seat})
      break
    case 'mobileDingpinPick':
      chooseSeats(g,seat,'定品',wounded(g,seat),{k:'mobileDingpinPay',seat,card})
      break
    case 'mobileDingpinPay':
      if(dingpinCards(g,seat).includes(card)&&wounded(g,seat).includes(to)){
        emit(g,{type:'skill',from:seat,to,label:'定品'})
        push(g,{k:'judge',seat:to,then:{k:'mobileDingpinResult',seat,to,judgeName:'定品'}})
        discard(g,card)
      }
      break
    case 'mobileDingpinResult':
      if(red(g,card,to))setFameFace(g,seat,!g.players[seat].flags.flipped)
      else{
        ;(g.turn.dingpinBlocked??=[]).push(to)
        if(g.players[to].alive)draw(g,to,Math.max(0,g.players[to].maxHp-g.players[to].hp))
      }
      break
    case 'mobileFaen':
      if(skill(g,seat,'法恩')&&g.players[to].alive)ask(g,seat,'法恩 · 是否令'+g.players[to].name+'摸一张牌？',[
        opt('invoke','发动法恩',{k:'skillEvent',name:'法恩',seat,to},{k:'draw',seat:to,n:1}),
        opt('pass','放弃发动'),
      ],{skill:'法恩',selectedSeats:[to]})
      break
    default:return false
  }
  return true
}
