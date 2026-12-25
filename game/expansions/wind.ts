import {blockedResponse} from './frontier'
import {reveal,revealUse} from '../reveals'
import {setFameFace} from './limit-fame-support'
import {rememberLook} from '../match-memory'
import { cardMeta } from '../catalog'
import { canSlash, playable } from '../cards'
import { bindKingdomDeclaration, hiddenKingdomSlot } from '../kingdoms'
import {moveToHand, ask, discard, draw, effectiveSuit, emit, label, log, opt, order, nextSeat, push, remove, skill, takeTop } from '../shared'
import { targetResult } from '../resolution'
import type { Game, Option, Task } from '../types'

const event=(seat:number,name:string,to?:number)=>({k:'skillEvent',seat,name,to})
const decline=()=>opt('pass','放弃发动')
const enabled=(g:Game,seat:number,name:string)=>skill(g,seat,name)

export function windOptions(g:Game,seat:number):Option[] {
  const result:Option[]=[], p=g.players[seat]
  if(enabled(g,seat,'攻心') && !g.turn.windInspect && order(g,seat).some(i=>i!==seat&&g.players[i].hand.length))
    result.push(opt('skill:攻心','攻心 · 查看一名角色的手牌',{k:'windInspectPick',seat}))
  if(enabled(g,seat,'蛊惑') && p.hand.length)
    result.push(opt('skill:蛊惑','蛊惑 · 扣牌并声明',{k:'windBluffCard',seat}))
  if(p.faction==='群' && !g.turn.windTribute && p.hand.some(id=>['闪','闪电'].includes(g.cards[id].name)) &&
    order(g,seat).some(i=>i!==seat && enabled(g,i,'黄天')))
    result.push(opt('skill:黄天','黄天 · 向主公交牌',{k:'windTribute',seat}))
  return result
}

export function windResponse(g:Game,t:Task):Option[] {
  if(!enabled(g,t.seat,'蛊惑')||!g.players[t.seat].hand.some(id=>!blockedResponse(g,t.seat,t.name,[id])))return []
  const options=[opt('guhuo','蛊惑 · 声明'+(t.name==='杀'?'普通杀':t.name),{k:'windBluffCard',seat:t.seat,req:t})]
  if(t.name==='杀') {
    for(const declared of ['火杀','雷杀']) {
      if(g.cards.some(card=>card.name===declared))
        options.push(opt('guhuo:'+declared,'蛊惑 · 声明'+declared,{k:'windBluffCard',seat:t.seat,req:t,declared}))
    }
  }
  if(t.name==='桃'&&t.dyingSeat===t.seat)
    options.push(opt('guhuo:酒','蛊惑 · 声明酒自救',{k:'windBluffCard',seat:t.seat,req:{...t,name:'酒'},retry:t}))
  return options
}

export function bluff(g:Game,seat:number,id:number,name:string,success:Task,failure?:Task) {
  if(!g.players[seat].hand.includes(id)) {if(failure)push(g,failure);return}
  remove(g,id);g.table.push(id)
  emit(g,{type:'skill',from:seat,label:'蛊惑'})
  const targets:number[]=success.chosen||[]
  log(g,g.players[seat].name+' 发动蛊惑，声明'+name+(targets.length?'，指定'+targets.map(i=>g.players[i].name).join('、'):'')+'。')
  push(g,{k:'windQuestion',seat,id,name,success,failure,askers:order(g,g.active).filter(i=>i!==seat&&g.players[i].hp>0),doubters:[]})
}

export function windPreDamage(g:Game,t:Task,n:number) {
  if(t.windPassed)return false
  const hidden=hiddenKingdomSlot(g,t.to,'天香')
  if(!hidden && !enabled(g,t.to,'天香'))return false
  const hearts=g.players[t.to].hand.filter(id=>effectiveSuit(g,t.to,id)==='红桃'||hidden&&g.cards[id].suit==='黑桃')
  if(!hearts.length || order(g,t.to).length<2) return false
  ask(g,t.to,'天香 · 可弃一张红桃手牌转移此伤害',[
    ...hearts.map(id=>opt('card:'+id,label(g,id),{k:'windPerfumePick',seat:t.to,id,damage:t,n})),
    opt('pass','承受伤害',{...t,windPassed:true})],{skill:'天香'})
  if(hidden)g.decision!.privateToActor=true
  return true
}

export function wounds(g:Game,seat:number):number[] { return g.players[seat].flags.windWounds||[] }
export function survivesWounds(g:Game,seat:number) {
  const p=g.players[seat],ids=wounds(g,seat)
  return enabled(g,seat,'不屈') && ids.length>0 && ids.length>=1-p.hp && new Set(ids.map(id=>g.cards[id].rank)).size===ids.length
}
export function windDying(g:Game,original:Task) {
  const seat:number=original.to
  if(!enabled(g,seat,'不屈')&&!hiddenKingdomSlot(g,seat,'不屈'))return false
  ask(g,seat,'不屈 · 是否翻开牌作为「创」？',[
    opt('invoke','发动不屈',event(seat,'不屈'),{k:'windWound',seat,original}),opt('pass','进入濒死',{k:'windEnterDying',original})],{skill:'不屈'})
  bindKingdomDeclaration(g,seat,'不屈')
  return true
}

export function handleWind(g:Game,t:Task):boolean {
  const seat:number=t.seat,p=g.players[seat]
  switch(t.k) {
    case 'windInspectPick':
      ask(g,seat,'攻心 · 选择有手牌的其他角色',order(g,nextSeat(g,seat)).filter(i=>i!==seat&&g.players[i].hand.length).map(to=>opt('target:'+to,g.players[to].name,{k:'windInspect',seat,to})),{skill:'攻心'});break
    case 'windInspect': {
      g.turn.windInspect=true;emit(g,{type:'skill',from:seat,to:t.to,label:'攻心'})
      const ids=[...g.players[t.to].hand]
      rememberLook(g,seat,ids,'攻心 · '+g.players[t.to].name)
      ask(g,seat,'攻心 · 对方的手牌：'+ids.map(id=>label(g,id)).join('、'),[opt('pass','查看完毕'),
        ...ids.filter(id=>effectiveSuit(g,t.to,id)==='红桃').map(id=>opt('card:'+id,'展示 '+label(g,id),{k:'windInspectAction',seat,to:t.to,id}))],{skill:'攻心',revealed:ids});break
    }
    case 'windInspectAction':
      reveal(g,'show','攻心',[t.id],{seat:t.to,note:p.name+' 公开选中的红桃牌'})
      log(g,'攻心展示 '+label(g,t.id)+'。')
      ask(g,seat,'攻心 · 处理展示的红桃牌',[opt('discard','弃置此牌',{k:'discard',card:t.id}),opt('top','置于牌堆顶',{...t,k:'windTop'})],{skill:'攻心',revealed:[t.id]});break
    case 'windTop':remove(g,t.id);g.pile.push(t.id);log(g,p.name+' 以攻心将 '+label(g,t.id)+' 置于牌堆顶。');break
    case 'windHunt': {
      const ids:number[]=[]
      for(let i=0;i<5;i++){const id=takeTop(g);if(id===undefined)break;ids.push(id);g.table.push(id)}
      emit(g,{type:'skill',from:seat,label:'涉猎'});log(g,'涉猎展示 '+ids.map(id=>label(g,id)).join('、')+'。')
      const group=reveal(g,'show','涉猎',ids,{seat,note:'每种花色选取一张'})
      push(g,{k:'windHuntPick',seat,ids,picked:[],group});break
    }
    case 'windHuntPick': {
      const picked:number[]=t.picked,ids:number[]=t.ids
      const suits=new Set(picked.map(id=>g.cards[id].suit))
      const allowed=ids.filter(id=>!suits.has(g.cards[id].suit))
      if(allowed.length){
        ask(g,seat,'涉猎 · 每种花色各获得一张',allowed.map(id=>opt('card:'+id,label(g,id),{...t,picked:[...picked,id]})),{skill:'涉猎',revealed:ids,selectedCards:picked});break
      }
      for(const id of ids){if(picked.includes(id)){moveToHand(g,seat,id)}else discard(g,id)}
      reveal(g,'pick','涉猎',picked,{group:t.group,seat,note:'选中的牌收入手牌，其余弃置'})
      log(g,p.name+' 涉猎获得 '+picked.map(id=>label(g,id)).join('、')+'。');break
    }
    case 'windNightmare': {
      const others=order(g,nextSeat(g,seat)).filter(i=>i!==seat)
      const max=Math.max(0,...others.map(i=>g.players[i].flags.nightmare||0))
      if(!max)break
      const targets=others.filter(i=>g.players[i].flags.nightmare===max)
      const judge=(to:number)=>({k:'judge',seat:to,then:{k:'windNightmareResult',seat,to}})
      emit(g,{type:'skill',from:seat,label:'武魂'})
      if(targets.length===1)push(g,judge(targets[0]))
      else ask(g,seat,'武魂 · 指定一名梦魇最多的角色',targets.map(to=>opt('target:'+to,g.players[to].name,judge(to))),{skill:'武魂'})
      break
    }
    case 'windNightmareResult':
      if(!['桃','桃园结义'].includes(g.cards[t.card].name))push(g,{k:'forestDeath',to:t.to,from:null,direct:true});break
    case 'windSpeed': {
      const second=t.second, again={k:second?'playPhase':'judgmentPhase',seat,windPassed:true,mountainChecked:true}
      const valid=order(g,seat).filter(i=>canSlash(g,seat,i,[],true))
      const equipment=[...p.hand,...p.equip].filter(id=>!['基本','锦囊','延时'].includes(cardMeta[g.cards[id].name].type))
      const cost=second&&!(g.mode==='kingdoms'&&g.edition==='mobile')
      if(!valid.length || cost && !equipment.length){push(g,again);break}
      const choices=cost?equipment.map(id=>opt('card:'+id,'弃置 '+label(g,id),{...t,k:'windSpeedPick',id,valid})):
        valid.map(to=>opt('target:'+to,'视为对'+g.players[to].name+'使用杀',{k:'windSpeedUse',seat,to,second}))
      ask(g,seat,cost?'神速 · 弃一张装备牌跳过出牌阶段？':second?'神速 · 跳过出牌阶段，对一人使用杀？':'神速 · 跳过判定与摸牌，对一人使用杀？',
        [...choices,opt('pass','正常进行阶段',again)],{skill:'神速'})
      if(cost){if(hiddenKingdomSlot(g,seat,'神速'))g.decision!.privateToActor=true}
      else bindKingdomDeclaration(g,seat,'神速')
      break
    }
    case 'windSpeedPick': {
      const choices=t.valid.map((to:number)=>opt('target:'+to,g.players[to].name,{...t,k:'windSpeedUse',to}))
      if(hiddenKingdomSlot(g,seat,'神速'))choices.push(opt('pass','保留装备，正常进入出牌阶段',{k:'playPhase',seat,windPassed:true,mountainChecked:true}))
      ask(g,seat,'神速 · 选择杀的目标',choices,{skill:'神速',selectedCards:[t.id]})
      bindKingdomDeclaration(g,seat,'神速');break
    }
    case 'windSpeedUse':
      if(t.second){if(t.id!=null)discard(g,t.id)}
      else {g.turn.skipDraw=true;g.turn.windSkipDraw=true}
      emit(g,{type:'skill',from:seat,to:t.to,label:'神速'})
      revealUse(g,'use',seat,'杀',[],'神速')
      push(g,{k:'slash',name:'杀',from:seat,to:t.to,ignoreDistance:true,black:false});break
    case 'windGuard':
      ask(g,seat,'据守 · 摸三张牌并翻面？',[opt('invoke','发动据守',event(seat,'据守'),{k:'draw',seat,n:3},{k:'windFlip',seat}),decline()],{skill:'据守'});break
    case 'windFlip':
      setFameFace(g,seat,!p.flags.flipped);emit(g,{type:'status',to:seat,label:p.flags.flipped?'翻至背面':'翻至正面'});break
    case 'windPerfumePick': {
      const choices=order(g,nextSeat(g,seat)).filter(i=>i!==seat)
      const options=choices.map(to=>opt('target:'+to,g.players[to].name,{...t,k:'windPerfume',to}))
      if(hiddenKingdomSlot(g,seat,'天香'))options.push(opt('pass','保持暗置，承受伤害',{...t.damage,windPassed:true}))
      ask(g,seat,'天香 · 选择承受伤害的角色',options,{skill:'天香',selectedCards:[t.id]})
      bindKingdomDeclaration(g,seat,'天香');break
    }
    case 'windPerfume': {
      if(g.cards[t.id].suit==='黑桃')emit(g,{type:'skill',from:seat,label:'红颜'})
      discard(g,t.id);emit(g,{type:'skill',from:seat,to:t.to,label:'天香'})
      targetResult(g,t.damage.playId,t.damage.targetKey,'prevented','天香转移伤害',seat)
      push(g,{...t.damage,to:t.to,n:t.n,windAmount:t.n,windPassed:false,kingdomWindow:undefined,mingshiChecked:false,ignoreArmor:false,targetKey:undefined,transferred:true},
        {k:'windPerfumeDraw',to:t.to});break
    }
    case 'windPerfumeDraw': {
      const target=g.players[t.to];if(target.alive)draw(g,t.to,target.maxHp-Math.max(0,target.hp));break
    }
    case 'windWound': {
      if(!p.alive||p.hp>0)break
      const ids=p.flags.windWounds??=[]
      const added:number[]=[]
      while(ids.length<1-p.hp){const id=takeTop(g);if(id===undefined)break;ids.push(id);added.push(id);log(g,p.name+' 的创为 '+label(g,id)+'。')}
      if(added.length)reveal(g,'show','不屈',added,{seat,note:'置于武将牌上作为「创」'})
      if(!survivesWounds(g,seat))push(g,{k:'windEnterDying',original:t.original})
      break
    }
    case 'windEnterDying':
      if(t.original.kingdomDying){push(g,{k:'kgDyingAnnounce',original:t.original});break}
      emit(g,{type:'dying',from:t.original.from??undefined,to:t.original.to,label:'濒死'})
      log(g,g.players[t.original.to].name+' 进入濒死状态。');push(g,t.original);break
    case 'windRecoverWound': {
      const ids=wounds(g,seat)
      if(!ids.length||t.n<=0)break
      if(ids.length===1||ids.length<=t.n){for(const id of [...ids])discard(g,id);break}
      ask(g,seat,'不屈 · 选择移去的一张创',ids.map(id=>opt('card:'+id,label(g,id),{k:'discard',card:id},{...t,n:t.n-1})),{skill:'不屈',revealed:[...ids]});break
    }
    case 'windLightning':
      if(p.alive)ask(g,seat,'雷击 · 可指定一人进行判定',[...order(g,seat).map(to=>opt('target:'+to,g.players[to].name,event(seat,'雷击',to),
        {k:'judge',seat:to,then:{k:'windLightningResult',seat,to}})),decline()],{skill:'雷击'});break
    case 'windLightningResult':
      if(effectiveSuit(g,t.to,t.card)==='黑桃')push(g,{k:'damage',from:seat,to:t.to,n:2,nature:'thunder',name:'雷击'});break
    case 'windTribute': {
      const cards=p.hand.filter(id=>['闪','闪电'].includes(g.cards[id].name))
      if(t.id===undefined)ask(g,seat,'黄天 · 选择交给张角的牌',cards.map(id=>opt('card:'+id,label(g,id),{...t,id})),{skill:'黄天'})
      else {
        const to=order(g,seat).find(i=>i!==seat&&enabled(g,i,'黄天'))
        if(to===undefined)break
        g.turn.windTribute=true;emit(g,{type:'skill',from:to,to:seat,label:'黄天'})
        log(g,p.name+' 向'+g.players[to].name+' 交出 '+label(g,t.id)+'。')
        moveToHand(g,to,t.id)
      }
      break
    }
    case 'windBluffCard': {
      const ids=p.hand.filter(id=>(!t.req||!blockedResponse(g,seat,t.req.name,[id]))&&(t.req?.useSlashTo===undefined||canSlash(g,seat,t.req.useSlashTo,[id])))
      const options=ids.map(id=>opt('card:'+id,label(g,id),{...t,k:'windDeclare',id}))
      options.push(opt('cancel','返回',...(t.req?[t.req]:[])))
      ask(g,seat,'蛊惑 · 选择扣置的手牌',options,{skill:'蛊惑'});break
    }
    case 'windDeclare':
      if(t.req)bluff(g,seat,t.id,t.declared??t.req.name,{k:'payResponse',req:t.req,ids:[t.id],bluffDeclaration:t.declared??t.req.name,bluffHalberd:p.hand.length===1},t.retry||t.req)
      else {
        const names=[...new Set(g.cards.map(card=>card.name))].filter(name=>['基本','锦囊'].includes(cardMeta[name].type)&&playable(g,seat,name,[t.id]))
        ask(g,seat,'蛊惑 · 声明牌名',[...names.map(name=>opt('declare:'+name,name,{k:'cardSelect',from:seat,name,costs:[t.id],chosen:[],windBluff:true})),
          opt('cancel','取消')],{skill:'蛊惑',selectedCards:[t.id]})
      }break
    case 'windQuestion': {
      const [who,...rest]=t.askers as number[]
      if(who===undefined){
        const real=g.cards[t.id], truth=real.name===t.name, accepted=!t.doubters.length||truth&&real.suit==='红桃'
        let result='无人质疑，按声明结算'
        if(t.doubters.length) {
          if(!truth) result='质疑成功，假牌作废，质疑者各摸一张牌'
          else result='质疑失败，质疑者各失去1点体力。'+(accepted?'红桃真牌生效':'真牌花色为'+real.suit+'，此牌作废')
        }
        reveal(g,'show','蛊惑',[t.id],{seat,note:'声明'+t.name+' · '+result})
        log(g,'蛊惑揭牌为 '+label(g,t.id)+'，'+result+'。')
        const responses=(t.doubters as number[]).map(i=>truth?{k:'loseHp',to:i,n:1}:{k:'draw',seat:i,n:1})
        push(g,...responses,{...t,k:'windBluffResult',accepted});break
      }
      const next={...t,askers:rest}
      if(!g.players[who].alive||g.players[who].hp<=0){push(g,next);break}
      ask(g,who,p.name+' 蛊惑声明「'+t.name+'」，是否质疑？',[
        opt('pass','不质疑',next),opt('challenge','质疑',{...next,doubters:[...t.doubters,who]})],{skill:'蛊惑'});break
    }
    case 'windBluffResult':
      if(t.accepted&&p.alive){push(g,{...t.success,alreadyRevealed:true});break}
      if(g.table.includes(t.id))discard(g,t.id)
      if(t.failure&&p.alive)push(g,t.failure)
      break
    default:return false
  }
  return true
}
