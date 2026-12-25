import { addToDiscard } from '../shared'
import {rememberLook} from '../match-memory'
import {setFameFace} from './limit-fame-support'
import {addToHand,ask,discard,emit,label,log,opt,order, nextSeat,push,random,remove,skill,takeTop} from '../shared'
import type {Game,Option,Task} from '../types'

// 2010 print FAQ, pp. 15–16. https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149#page=15
const others=(g:Game,seat:number)=>order(g,nextSeat(g,seat)).filter(i=>i!==seat)
const target=(g:Game,seats:number[],next:(i:number)=>Task)=>seats.map(i=>opt('target:'+i,g.players[i].name,next(i)))
const decline=()=>opt('pass','放弃发动')
const stars=(g:Game,seat:number):number[]=>g.players[seat].flags.stars??[]
function use(g:Game,seat:number,name:string,to?:number,targets?:number[]){
  emit(g,{type:'skill',from:seat,to,targets,label:name})
  log(g,g.players[seat].name+' 发动'+name+(to===undefined?'':' → '+g.players[to].name)+'。')
}
export function clearWeather(g:Game,seat:number){
  for(const p of g.players)for(const key of ['fogFrom','galeFrom']){
    if(p.flags[key]?.includes(seat))p.flags[key]=p.flags[key].filter((i:number)=>i!==seat)
  }
}
export function onGodDeath(g:Game,seat:number){
  clearWeather(g,seat)
  const p=g.players[seat]
  if(p.flags.stars){addToDiscard(g,undefined,...p.flags.stars);p.flags.stars=[]}
}
export function divineBattleDamage(g:Game,from:number|null,to:number,n:number){
  for(const i of [from,to]){
    if(i!==null&&skill(g,i,'狂暴')){
      g.players[i].flags.rage=(g.players[i].flags.rage??0)+n
      emit(g,{type:'skill',from:i,label:'狂暴',amount:n})
    }
  }
}
export function divineWeather(g:Game,t:Task,n:number){
  const p=g.players[t.to]
  if(t.nature!=='thunder'&&p.flags.fogFrom?.length){emit(g,{type:'status',to:t.to,label:'大雾防止伤害'});return 0}
  return n+(t.nature==='fire'?(p.flags.galeFrom?.length??0):0)
}
export function fireForestGodOptions(g:Game,seat:number):Option[]{
  const p=g.players[seat],list:Option[]=[]
  if(skill(g,seat,'业炎')&&!p.flags.infernoUsed)list.push(opt('skill:业炎','业炎 · 本局限一次',{k:'godsInferno',seat}))
  if(skill(g,seat,'无前')&&p.flags.rage>=2)list.push(opt('skill:无前','无前 · 消耗两枚暴怒',{k:'godsAssault',seat}))
  if(skill(g,seat,'神愤')&&!g.turn.godFury&&p.flags.rage>=6)list.push(opt('skill:神愤','神愤 · 消耗六枚暴怒',{k:'godsFury',seat}))
  return list
}
function spendStars(g:Game,seat:number,ids:number[]){
  g.players[seat].flags.stars=stars(g,seat).filter(i=>!ids.includes(i))
  addToDiscard(g,undefined,...ids)
}
export function handleFireForestGod(g:Game,t:Task):boolean{
  const {seat,to,name}=t,p=g.players[seat]
  switch(t.k){
    case 'godsFirstStars':{
      p.flags.stars=[]
      for(let i=0;i<7;i++){const id=takeTop(g);if(id!==undefined)p.flags.stars.push(id)}
      rememberLook(g,seat,p.flags.stars,'七星');
      push(g,{k:'godsStarSwap',seat,give:[],take:[]});break
    }
    case 'godsStarSwap':{
      const gives:number[]=t.give,takes:number[]=t.take
      if(!p.alive||!p.hand.length||!stars(g,seat).length)break
      const choosingStar=gives.length>takes.length
      const candidates=choosingStar?stars(g,seat).filter(i=>!takes.includes(i)):p.hand.filter(i=>!gives.includes(i))
      const apply={...t,k:'godsSwapApply'}
      if(!choosingStar&&takes.length&&(candidates.length===0||takes.length===stars(g,seat).length)){push(g,apply);break}
      const opts=candidates.map(id=>opt('card:'+id,label(g,id),choosingStar?{...t,take:[...takes,id]}:{...t,give:[...gives,id]}))
      if(!choosingStar&&takes.length)opts.push(opt('done','确认交换'+takes.length+'张',apply))
      opts.push(opt('pass','保留原牌'))
      ask(g,seat,'七星 · '+(choosingStar?'选择获得的一张星':'选择要换成星的一张手牌'),opts,
        {skill:'七星',selectedCards:[...gives,...takes]});break
    }
    case 'godsSwapApply':{
      const sets=new Set<number>(t.take)
      const old=stars(g,seat).filter(i=>!sets.has(i))
      for(const id of t.give)remove(g,id)
      p.flags.stars=[...old,...t.give];addToHand(g,seat,...t.take)
      log(g,p.name+' 用七星交换了'+t.take.length+'张牌。');break
    }
    case 'godsWeather':{
      if(!p.alive||!stars(g,seat).length)break
      const ids:number[]=t.ids??[],chosen:number[]=t.chosen??[]
      const paying=t.paying??true
      if(paying){
        const opts=stars(g,seat).filter(i=>!ids.includes(i)).map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id],paying:false}))
        opts.push(decline());ask(g,seat,name+' · 选择一张星作为代价',opts,{skill:name,selectedCards:ids,selectedSeats:chosen})
      }else{
        const commit={...t,k:'godsWeatherApply'}
        if(ids.length===chosen.length){
          if(t.batch||name==='狂风'||ids.length===stars(g,seat).length||chosen.length===order(g,seat).length){push(g,commit);break}
          ask(g,seat,'大雾 · 确认目标或继续消耗星',[
            opt('done','确认大雾',commit),opt('more','追加一张星',{...t,paying:true}),decline()],{skill:name,selectedCards:ids,selectedSeats:chosen});break
        }
        ask(g,seat,name+' · 选择一名角色',[...target(g,order(g,seat).filter(i=>!chosen.includes(i)),i=>({...t,chosen:[...chosen,i]})),decline()],
          {skill:name,selectedCards:ids,selectedSeats:chosen})
      }break
    }
    case 'godsWeatherApply':
      spendStars(g,seat,t.ids);use(g,seat,name,undefined,t.chosen)
      for(const i of t.chosen){const key=name==='狂风'?'galeFrom':'fogFrom';(g.players[i].flags[key]??=[]).push(seat);emit(g,{type:'status',from:seat,to:i,label:name})}
      break
    case 'godsMusic':{
      if(!p.alive||g.turn.qinyinAsked)break
      g.turn.qinyinAsked=true
      const effects=(heal:boolean)=>[
        {k:'skillEvent',seat,name:'琴音'},...order(g,seat).map(to=>heal?{k:'heal',from:seat,to,n:1}:{k:'loseHp',to,n:1}),{k:'discardLimit',seat},
      ]
      ask(g,seat,'琴音 · 可令所有角色回复或失去1点体力',[
        opt('heal','全体回复1点',...effects(true)),opt('lose','全体失去1点',...effects(false)),decline()],{skill:'琴音'});break
    }
    case 'godsInferno':{
      const opts=[opt('small','小业炎 · 每人至多1点',{k:'godsInfernoTargets',seat,ids:[],picks:[],big:false})]
      if(p.hp>=3&&new Set(p.hand.map(id=>g.cards[id].suit)).size===4)
        opts.push(opt('big','大业炎 · 弃四色手牌各一张并失去3点体力',{k:'godsInfernoCosts',seat,ids:[]}))
      ask(g,seat,'业炎 · 选择火焰伤害的分配方式',[...opts,opt('cancel','取消')],{skill:'业炎'});break
    }
    case 'godsInfernoCosts':{
      const ids:number[]=t.ids,used=new Set(ids.map(id=>g.cards[id].suit))
      if(ids.length===4){push(g,{k:'godsInfernoTargets',seat,ids,picks:[],big:true});break}
      ask(g,seat,'大业炎 · 选择四种花色各一张手牌',[
        ...p.hand.filter(i=>!used.has(g.cards[i].suit)).map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]})),
        opt('cancel','取消')],{skill:'业炎',selectedCards:ids});break
    }
    case 'godsInfernoTargets':{
      const picks:number[]=t.picks,unique=new Set(picks),commit={...t,k:'godsBurn'}
      if(picks.length===3){push(g,commit);break}
      const valid=order(g,seat).filter(i=>t.big?(picks.length<2||unique.size===1||unique.has(i)):!unique.has(i))
      const opts=target(g,valid,i=>({...t,picks:[...picks,i]}))
      if(picks.length&&(!t.big||unique.size<picks.length))opts.push(opt('done','确认已分配伤害',commit))
      opts.push(opt('cancel','取消'))
      ask(g,seat,'业炎 · 每点火焰伤害选择一人，当前已分配'+picks.length+'点',opts,{skill:'业炎',selectedCards:t.ids,selectedSeats:picks});break
    }
    case 'godsBurn':{
      const victims=order(g,seat).filter(i=>t.picks.includes(i))
      p.flags.infernoUsed=true;use(g,seat,'业炎',undefined,victims)
      const hits=victims.map(to=>({k:'damage',from:seat,to,name:'业炎',nature:'fire',n:t.picks.filter((i:number)=>i===to).length}))
      push(g,...(t.big?[{k:'loseHp',to:seat,n:3}]:[]),...hits)
      for(const id of t.ids)discard(g,id);break
    }
    case 'godsReturn':{
      const list=others(g,seat).filter(i=>{const a=g.players[i];return a.hand.length+a.equip.length+a.judge.length>0})
      if(!list.length||!p.alive)break
      ask(g,seat,'归心 · 从其他角色各获得一张牌，再翻面',[
        opt('invoke','发动归心',{k:'skillEvent',seat,name:'归心'},...list.map(to=>({k:'godsReturnCard',seat,to})),{k:'godsFlip',seat}),decline()],{skill:'归心'});break
    }
    case 'godsReturnCard':{
      const victim=g.players[to]
      if(!p.alive||!victim.alive)break
      const opts=[...victim.equip,...victim.judge].map(id=>opt('visible:'+id,label(g,id),{k:'moveHand',to:seat,card:id}))
      if(victim.hand.length)opts.unshift(opt('hand','随机取得一张手牌',{k:'forestBlindTake',seat,to}))
      if(opts.length)ask(g,seat,'归心 · 从'+victim.name+'的牌区获得一张牌',opts,{skill:'归心'});break
    }
    case 'godsFlip':
      if(p.alive){setFameFace(g,seat,!p.flags.flipped);emit(g,{type:'status',to:seat,label:p.flags.flipped?'翻至背面':'翻回正面'})}break
    case 'godsRash':
      if(p.alive){use(g,seat,'无谋')
        if(!p.flags.rage){push(g,{k:'loseHp',to:seat,n:1});break}
        ask(g,seat,'无谋 · 使用普通锦囊须支付代价',[opt('rage','移去一枚暴怒',{k:'godsPayRage',seat}),opt('hp','失去1点体力',{k:'loseHp',to:seat,n:1})],{skill:'无谋'})
      }break
    case 'godsPayRage':p.flags.rage--;break
    case 'godsAssault':
      ask(g,seat,'无前 · 指定一名角色，本回合其防具失效且你获得无双',[...target(g,others(g,seat),to=>({k:'godsAssaultCommit',seat,to})),opt('cancel','取消')],{skill:'无前'});break
    case 'godsAssaultCommit':
      use(g,seat,'无前',to);p.flags.rage-=2;(g.turn.noArmor??=[]).push(to);(g.turn.granted??=[]).push('无双');break
    case 'godsFury':{
      const list=others(g,seat)
      g.turn.godFury=true;p.flags.rage-=6;use(g,seat,'神愤',undefined,list)
      push(g,...list.map(to=>({k:'damage',from:seat,to,n:1,name:'神愤'})),
        ...list.map(to=>({k:'godsStripEquip',seat:to})),...list.map(to=>({k:'godsStripHand',seat:to})),{k:'godsFlip',seat})
      break
    }
    case 'godsStripEquip':if(p.alive)for(const id of [...p.equip])discard(g,id);break
    case 'godsStripHand':
      if(!p.alive)break
      if(p.hand.length<=4){for(const id of [...p.hand])discard(g,id);break}
      push(g,{k:'forestPickCards',seat,name:'神愤',n:4,handOnly:true,ids:[],next:{k:'forestDiscardBatch'}});break
    default:return false
  }
  return true
}
