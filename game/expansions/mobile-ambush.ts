import {kanpoWindow} from './mobile-oaths'
import { cardMeta } from '../catalog'
import { currentPlay, targetResult } from '../resolution'
import { ask, discard, emit, label, opt, order, push, remove, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { chooseCards } from './picks'
import { jileiLocked } from './mobile-council'

const normalize=(name:string)=>name==='火杀'||name==='雷杀'?'杀':name
function declarations(g:Game,seat:number){
  const records=g.players[seat].flags.shefu
  return [...new Set(Object.values(g.cards).map(c=>normalize(c.name)))].filter(name=>
    ['基本','锦囊','延时'].includes(cardMeta[name]?.type)&&records?.[name]==null)
}
// Keep the canceled and normal continuations separate. Payment, use counts and disposal
// remain outside the window, so both branches consume the card exactly once.
export function ambushWindow(g:Game,from:number,name:string,normal:Task[],cancel:Task[]=[],playId?:number):Task[]{
  if(g.edition!=='mobile'||g.mode==='kingdoms')return normal
  // An identified dead agent voids exactly this use, including a defensive card with no playId.
  // Costs, usage counts, and disposal stay in the normal caller's continuation.
  const forced=g.turn.frontierCancel
  if(forced&&forced.from===from&&forced.name===name&&forced.playId===playId){
    delete g.turn.frontierCancel
    const pending=playId!=null?currentPlay(g,playId):undefined
    if(pending)for(const row of pending.targets)targetResult(g,playId,row.key,'prevented',forced.reason,row.seat)
    return cancel
  }
  name=normalize(name)
  const queue=order(g,g.active).filter(seat=>seat!==g.active&&seat!==from&&
    g.players[seat].flags.shefu?.[name]!=null&&skill(g,seat,'设伏'))
  const next=queue.length?[{k:'mobileShefuWindow',from,name,queue,normal,cancel,playId}]:normal
  return kanpoWindow(g,from,name,next,cancel,playId)
}
function benyu(g:Game,seat:number,to:number){
  if(!skill(g,seat,'贲育')||!g.players[to]?.alive)return
  const hand=g.players[seat].hand,enemy=g.players[to].hand.length
  const n=Math.min(enemy,5)-hand.length
  const options:Option[]=[]
  if(n>0)options.push(opt('draw','摸'+n+'张牌',{k:'skillEvent',seat,name:'贲育'},{k:'draw',seat,n}))
  if(hand.filter(id=>!jileiLocked(g,seat,id)).length>enemy)options.push(opt('strike','弃至少'+(enemy+1)+'张手牌反击',
    {k:'mobileBenyuCost',seat,to,n:enemy+1,picked:[]}))
  if(options.length)ask(g,seat,'贲育 · 伤害来源有'+enemy+'张手牌',[...options,opt('pass','放弃发动')],{skill:'贲育',selectedSeats:[to]})
}
export function handleAmbush(g:Game,t:Task):boolean{
  const {seat,to,name,card}=t
  switch(t.k){
    case 'mobileCancelWine':
      if(seat===g.active)g.turn.wine=Math.max(0,(g.turn.wine??1)-1)
      else delete g.turn.zhiyiWine?.[seat]
      break
    case 'mobileShefu':
      if(skill(g,seat,'设伏')&&g.players[seat].hand.length&&declarations(g,seat).length)
        chooseCards(g,seat,'设伏',g.players[seat].hand,{k:'mobileShefuName',seat})
      break
    case 'mobileShefuName':
      ask(g,seat,'设伏 · 选择要记录的牌名',[
        ...declarations(g,seat).map(name=>opt('name:'+name,name,{k:'mobileShefuStore',seat,card,name})),
        opt('pass','取消设伏')],{skill:'设伏',selectedCards:[card]})
      g.decision!.privateToActor=true
      break
    case 'mobileShefuStore':
      remove(g,card)
      ;(g.players[seat].flags.shefu??={})[name]=card
      emit(g,{type:'skill',from:seat,label:'设伏'})
      break
    case 'mobileShefuWindow':{
      const queue:number[]=t.queue.filter((s:number)=>g.players[s].flags.shefu?.[name]!=null&&skill(g,s,'设伏'))
      if(!queue.length){push(g,...t.normal);break}
      const s=queue[0]
      ask(g,s,'设伏 · 是否令'+g.players[t.from].name+'使用的'+name+'无效？',[
        opt('invoke','移去伏兵',{k:'mobileShefuCancel',seat:s,to:t.from,name,playId:t.playId,cancel:t.cancel}),
        opt('pass','保留伏兵',{...t,queue:queue.slice(1)})],{skill:'设伏'})
      g.decision!.privateToActor=true
      break
    }
    case 'mobileShefuCancel':{
      const records=g.players[seat].flags.shefu,id=records[name]
      delete records[name]
      emit(g,{type:'skill',from:seat,to,label:'设伏'})
      if(t.playId!=null)for(const target of currentPlay(g,t.playId)?.targets??[])
        targetResult(g,t.playId,target.key,'prevented','设伏令'+name+'无效')
      discard(g,id,'move')
      push(g,...t.cancel)
      break
    }
    case 'mobileBenyu':benyu(g,seat,to);break
    case 'mobileBenyuCost':{
      const picked:number[]=t.picked
      const pool=g.players[seat].hand.filter(id=>!picked.includes(id)&&!jileiLocked(g,seat,id))
      const finish={k:'mobileBenyuStrike',seat,to,picked}
      if(!pool.length&&picked.length>=t.n){push(g,finish);break}
      const choices=pool.map(id=>opt('card:'+id,label(g,id),{...t,picked:[...picked,id]}))
      if(picked.length>=t.n)choices.push(opt('done','弃置选中的手牌',finish))
      choices.push(opt('pass','取消发动'))
      ask(g,seat,'贲育 · 弃置至少'+t.n+'张手牌',choices,{skill:'贲育',selectedCards:picked})
      break
    }
    case 'mobileBenyuStrike':
      emit(g,{type:'skill',from:seat,to,label:'贲育'})
      push(g,{k:'damage',from:seat,to,n:1,name:'贲育'})
      for(const id of t.picked)discard(g,id)
      break
    default:return false
  }
  return true
}
