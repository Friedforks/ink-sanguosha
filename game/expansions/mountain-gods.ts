import { blockedResponse,frontierBonus } from "./frontier"
import { canSlash, playable } from '../cards'
import { ask, effectiveSuit, emit, label, opt, push, reduceMaxHp, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf } from './choices'
import { chooseCards, chooseZone } from './picks'
import { usesMobileGodZhaoyun } from '../god-zhaoyun-version'

const souls:Record<string,string>={红桃:'桃',方块:'杀',梅花:'闪',黑桃:'无懈可击'}
const soulTitle=(name:string)=>name==='杀'?'火杀':name

export function soulCost(g:Game,seat:number) {
  if(usesMobileGodZhaoyun(g))return {min:1,max:2}
  const hp=Math.max(1,g.players[seat].hp)
  return {min:hp,max:hp}
}
function soulCandidates(g:Game,seat:number,name:string,req?:Task) {
  return cardsOf(g,seat).filter(id=>souls[effectiveSuit(g,seat,id)]===name&&
    !(req?.handLocked&&g.players[seat].hand.includes(id))&&(!req||!blockedResponse(g,seat,name,[id])))
}
function payable(g:Game,seat:number,name:string,ids:number[],req?:Task) {
  if(req)return req.useSlashTo===undefined||canSlash(g,seat,req.useSlashTo,ids)
  return playable(g,seat,name,ids)
}
function canComplete(g:Game,seat:number,name:string,ids:number[],remaining:number[],req?:Task):boolean{
  const {min,max}=soulCost(g,seat)
  if(ids.length>=min&&payable(g,seat,name,ids,req))return true
  return ids.length<max&&remaining.length>=min-ids.length&&remaining.some((id,i)=>canComplete(g,seat,name,[...ids,id],remaining.slice(i+1),req))
}
export function soulOptions(g:Game,seat:number,req?:Task):Option[]{
  if(!skill(g,seat,'龙魂'))return []
  const choices=req?[req.name]:['杀','桃']
  const {min,max}=soulCost(g,seat),quantity=min===max?String(min):min+'至'+max
  return choices.flatMap(name=>{
    const pool=soulCandidates(g,seat,name,req)
    return canComplete(g,seat,name,[],pool,req)?
      [opt('longhun:'+name,'龙魂 · '+soulTitle(name)+'（'+quantity+'张）',{k:'mountSoul',seat,name,ids:[],req})]:[]
  })
}
export function jilueSource(g:Game,seat:number,name:string) {
  const p=g.players[seat]
  return p?.flags.gainedSkills?.includes('极略')&&p.flags.endurance>0&&['鬼才','放逐','集智','制衡'].includes(name)
}
export function spendJilue(g:Game,data:{type:string;from?:number;label:string}) {
  if(data.type!=='skill'||data.from===undefined||!jilueSource(g,data.from,data.label))return
  g.players[data.from].flags.endurance--
}
export function mountGodOptions(g:Game,seat:number):Option[]{
  const options=soulOptions(g,seat)
  if(skill(g,seat,'极略')&&g.players[seat].flags.endurance>0&&!g.turn.jilueKill)options.push(opt('skill:极略','极略 · 本回合获得完杀',{k:'mountPerfect',seat}))
  return options
}
export function phaseDrawCount(g:Game,seat:number,base:number){
  const p=g.players[seat]
  const orange=p.flags.oranges>0&&g.players.some((_,i)=>skill(g,i,'怀橘'))?1:0
  const openingPenalty=(g.mode==='duel1v1'||g.mode==='team2v2')&&g.turns===1&&seat===g.competition?.first?1:0
  return Math.max(0,base-openingPenalty+orange+frontierBonus(g,'drawBonus',seat)+(!usesMobileGodZhaoyun(g)&&skill(g,seat,'绝境')?Math.max(0,p.maxHp-p.hp):0))
}
export function mountGodPrepare(g:Game,seat:number){
  const p=g.players[seat]
  if(skill(g,seat,'拜印')&&!p.flags.拜印&&(p.flags.huishiReady==='拜印'||p.flags.endurance>=4)){
    p.flags.拜印=true
    emit(g,{type:'skill',from:seat,label:'拜印'})
    if(reduceMaxHp(g,seat))(p.flags.gainedSkills??=[]).push('极略')
  }
}
export function handleMountainGod(g:Game,t:Task):boolean{
  const {seat,name,ids,req}=t,p=g.players[seat]
  switch(t.k){
    case 'mountSoul':{
      const {min,max}=soulCost(g,seat)
      const canPay=ids.length>=min && ids.length<=max && payable(g,seat,name,ids,req)
      const rest=soulCandidates(g,seat,name,req).filter(id=>!ids.includes(id))
      const available=ids.length>=max?[]:rest.filter(id=>canComplete(g,seat,name,[...ids,id],rest.filter(j=>j!==id),req))
      if(canPay&&(t.finish||!available.length)){
        const enhanced=usesMobileGodZhaoyun(g)&&ids.length===2
        const soulBonus=enhanced&&(name==='杀'||name==='桃')?1:0
        if(req)push(g,{k:'payResponse',req,ids,skill:'龙魂',soulNature:name==='杀'?'fire':undefined,soulBonus,
          soulDiscard:enhanced&&(name==='闪'||name==='无懈可击')})
        else push(g,{k:'cardSelect',from:seat,name,costs:ids,chosen:[],conversion:'龙魂',nature:name==='杀'?'fire':undefined,soulBonus})
        break
      }
      const opts=available.map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]}))
      if(canPay)opts.push(opt('done','使用已选的'+ids.length+'张牌',{...t,finish:true}))
      opts.push(opt('cancel','返回',...(req?[req]:[])))
      ask(g,seat,'龙魂 · '+soulTitle(name)+'，'+(min===max?'选择第 '+(ids.length+1)+' / '+max+' 张同花色牌':'选择一至两张同花色牌'),opts,{skill:'龙魂',selectedCards:ids});break
    }
    case 'mountSoulDiscard':
      if(!p.alive||!g.players[g.active].alive)break
      if(seat===g.active)chooseCards(g,seat,'龙魂',cardsOf(g,seat),{k:'discard'},false)
      else chooseZone(g,seat,g.active,'龙魂',{k:'discard'},'he')
      break
    case 'mountPerfect':p.flags.endurance--;g.turn.jilueKill=true;(g.turn.granted??=[]).push('完杀');emit(g,{type:'skill',from:seat,label:'极略 · 完杀'});break
    case 'mountConsecutive':{
      const killers:number[]=t.killers
      if(!killers.length){push(g,t.next);break}
      const [actor,...rest]=killers
      const resume={...t,killers:rest}
      if(!skill(g,actor,'连破')){push(g,resume);break}
      ask(g,actor,'连破 · 是否在此回合结束后获得一个额外回合？',[
        opt('invoke','额外回合',{k:'skillEvent',seat:actor,name:'连破'},{k:'mountRecordExtra',seat:actor},resume),
        opt('pass','放弃',resume)],{skill:'连破'});break
    }
    case 'mountRecordExtra':(g.turn.extraQueue??=[]).push(seat);break
    default:return false
  }
  return true
}
