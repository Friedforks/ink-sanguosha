import type { Game, Task } from '../../../types'
import { ask, draw, label, log, opt, order, push, random, shuffled, skill } from '../../../shared'
import { canSlash, distance, playable, targets } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { rememberLook } from '../../../match-memory'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules, FrontierUse } from '../contract'
import { action, before, event, pay, slash, spent, usable } from './core'
import { kind } from './campaign'
import { playableMobileHeroes } from '../../../catalog'

export const basics=['杀','火杀','雷杀','闪','桃','酒']
export const ordinary=['决斗','无中生有','顺手牵羊','过河拆桥','借刀杀人','五谷丰登','桃园结义','万箭齐发','南蛮入侵','铁索连环','火攻','无懈可击']
export const transformations=[...basics,...ordinary]
const globalCards=['南蛮入侵','万箭齐发','桃园结义','五谷丰登']
export const face=(use:FrontierUse)=>use.name==='杀'&&use.nature?(use.nature==='thunder'?'雷杀':'火杀'):use.name
export function watch(g:Game,seat:number,name:string,ids:number[],next:Task[]=[]){
  if(!ids.length){push(g,...next);return}
  rememberLook(g,seat,ids,name)
  ask(g,seat,name+' · 私人查看',[opt('ok','已查看',...next)],{skill:name,revealed:ids})
  g.decision!.privateToActor=true
}
export function randomOne<T>(g:Game,x:T[]):T|undefined {
  return x.length?x[Math.floor(random(g)*x.length)]:undefined
}
export function skillNames(g:Game,seat:number,skillName:string,names:string[],next:Task,optional=true){
  if(!names.length)return
  const opts=names.map(code=>opt('name:'+code,code,{...next,code}))
  if(optional)opts.push(opt('pass','取消'))
  ask(g,seat,skillName+' · 选择牌名',opts,{skill:skillName})
}
export function asCard(from:number,card:number|number[],name:string,conversion:string,extra={}):Task{
  return {k:'cardSelect',from,name,chosen:[],costs:typeof card==='number'?[card]:card,conversion,...extra}
}
function nearest(g:Game,s:number){
  const seats=others(g,s)
  const d=Math.min(...seats.map(i=>distance(g,s,i)))
  return seats.filter(i=>distance(g,s,i)===d)
}
const chaos=(g:Game,s:number)=>owns(g,s,224,'滔乱')&&!g.turn.westRebel?.[s]&&
  !g.players.some(q=>q.hp<=0&&q.alive)
function edictNames(g:Game,s:number,id:number){
  const edict=g.turn.westEdict
  if(!edict||edict.seat!==s||!owns(g,s,217,'矫诏'))return []
  return edict.flex?transformations:edict.card===id?[edict.code] as string[]:[]
}
function canEdict(g:Game,s:number,id:number,name:string){
  if(!playable(g,s,name,[id])||['无中生有','桃','酒'].includes(name))return false
  if(globalCards.includes(name))return true
  return targets(g,s,slash(name)?'杀':name,[id]).some(i=>i!==s)
}
function marks(g:Game,s:number){
  return g.players[s].flags.westPetals??0
}
const chaosNames=(g:Game,s:number,id:number)=>transformations.filter(name=>!g.players[s].flags.westChaosNames?.includes(name)&&playable(g,s,name,[id]))
function convert(g:Game,s:number,name:string,id:number){
  return name==='杀'?g.cards[id].name==='闪':name==='闪'&&slash(g.cards[id].name)
}
function replaceHero(g:Game,seat:number,id:string){
  const p=g.players[seat],f=p.flags
  const hero=playableMobileHeroes.find(h=>h.heroId===id)
  if(!hero)return
  event(g,seat,'扶汉')
  f.westRestore=true
  f.westFaded=(f.westFaded??0)+marks(g,seat);f.westPetals=0
  p.heroId=hero.heroId;p.hero=hero.name;p.faction='蜀';p.gender=hero.gender
  p.maxHp=Math.min(f.westFaded,g.players.length);p.hp=Math.min(p.hp,p.maxHp)
  log(g,p.name+' 发动扶汉，改为 '+p.hero+'，体力上限为 '+p.maxHp+'。')
  if(order(g,seat).every(i=>g.players[i].hp>=p.hp))push(g,{k:'heal',from:seat,to:seat,n:1})
}
export const edict:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,209,'芳魂')&&marks(g,s)>0)
      for(const id of usable(g,s,true))if(convert(g,s,'杀',id)&&playable(g,s,'杀',[id]))
        opts.push(opt('fanghun:'+id,'芳魂 · '+label(g,id)+'作杀',asCard(s,id,'杀','芳魂')))
    if(owns(g,s,217,'矫诏')){
      if(!spent(g,'矫诏')&&p.hand.length)action(opts,s,'矫诏','展示一张手牌','westEdictOffer')
      if(g.turn.westEdict&&usable(g,s,true).some(id=>edictNames(g,s,id).some(n=>canEdict(g,s,id,n))))
        action(opts,s,'诏令','使用矫诏转化的牌','westEdictUse')
    }
    if(chaos(g,s)&&usable(g,s).some(id=>chaosNames(g,s,id).length))
      action(opts,s,'滔乱','将一张牌当作尚未仿用的牌','westImitate')
  },
  response(g,t,opts){
    const {seat,name}=t
    if(t.handLocked)return
    const soul=marks(g,seat)>0&&owns(g,seat,209,'芳魂')
    const imitation=chaos(g,seat)&&!g.players[seat].flags.westChaosNames?.includes(name)
    if(!soul&&!imitation&&!g.turn.westEdict)return
    const asUse=!t.respondOnly&&!t.assist&&(name!=='杀'||t.useSlashTo!=null)
    for(const id of usable(g,seat)){
      const hand=g.players[seat].hand.includes(id)
      if(t.useSlashTo!=null&&!canSlash(g,seat,t.useSlashTo,[id],!!t.ignoreSlashDistance))continue
      const add=(key:string,skillName:string)=>opts.push(opt(key+':'+id,skillName+' · '+label(g,id)+'作'+name,{k:'payResponse',req:t,ids:[id],skill:skillName}))
      if(soul&&hand&&convert(g,seat,name,id))add('fanghun','芳魂')
      if(asUse&&imitation)add('taoluan','滔乱')
      if(asUse&&hand&&t.dyingSeat!==seat&&edictNames(g,seat,id).includes(name))add('jiaozhao','矫诏')
    }
  },
  changeTargets(g,t,ids){
    if(t.conversion!=='矫诏'||!ids.includes(t.from))return false
    const remaining=ids.filter(i=>i!==t.from)
    if(!remaining.length)return true
    ids.splice(0,ids.length,...remaining);t.frontierTargets=ids
    return false
  },
  use(g,c,_before,after){
    const f=g.players[c.from].flags
    if(c.conversion==='芳魂'){
      f.westPetals=Math.max(0,marks(g,c.from)-1)
      f.westFaded=(f.westFaded??0)+1
      after.push({k:'draw',seat:c.from,n:1})
    }
    if(c.conversion==='矫诏')delete g.turn.westEdict
    if(c.conversion==='滔乱'){
      ;(f.westChaosNames??=[]).push(face(c))
      after.push({k:'westChaosAsk',seat:c.from,type:ruleFor(c.name).type})
    }
  },
  handle(g,t){
    const {seat,to,from,card,code,name}=t,p=g.players[seat]
    switch(t.k){
      case 'startTurn':
        if(!owns(g,seat,209,'扶汉')||p.flags.westRestore||!marks(g,seat)&&!p.flags.westFaded)return false
        return before(g,t,'westRestoreAsked',{k:'westRestore',seat})
      case 'westRestore':
        offer(g,seat,'扶汉',[{k:'westRestoreNames',seat}]);break
      case 'westRestoreNames':{
        const list=shuffled(g,playableMobileHeroes.filter(h=>h.faction==='蜀'&&h.heroId&&!g.players.some(q=>q.heroId===h.heroId))).slice(0,5)
        if(list.length){
          ask(g,seat,'扶汉 · 替换为一名未登场蜀将',list.map(h=>opt('hero:'+h.heroId,h.name+' · '+h.skills.map(x=>x.name).join('、'),
            {k:'westRestorePick',seat,id:h.heroId})),{skill:'扶汉'})
          g.decision!.privateToActor=true
        }
        break
      }
      case 'westRestorePick':
        replaceHero(g,seat,t.id);break
      case 'afterDamage':
        if(t.westEdictAfter)return false
        if(from!=null&&from!==to&&t.name==='杀'&&owns(g,from,209,'芳魂')){
          g.players[from].flags.westPetals=marks(g,from)+1
          event(g,from,'芳魂',to)
          t.westEdictAfter=true
        }
        if(!owns(g,to,217,'殚心'))return false
        push(g,{k:'westConcern',seat:to},{...t,westEdictAfter:true});break
      case 'westConcern':
        ask(g,seat,'殚心 · 选择收益',[
          opt('draw','摸一张',{k:'skillEvent',seat,name:'殚心'},{k:'draw',seat,n:1}),
          ...((p.flags.westGrade??1)<3?[opt('up','升级矫诏',{k:'westEdictGrade',seat})]:[]),
          opt('pass','放弃')
        ],{skill:'殚心'})
        break
      case 'westEdictGrade':
        p.flags.westGrade=(p.flags.westGrade??1)+1;event(g,seat,'殚心');break
      case 'westEdictOffer':
        chooseCard(g,seat,'矫诏','展示一张手牌',p.hand,{k:'westEdictShow',seat});break
      case 'westEdictShow':
        pay(g,'矫诏');event(g,seat,'矫诏')
        reveal(g,'show','矫诏',[card],{seat})
        if(p.flags.westGrade===3)push(g,{k:'westEdictName',seat,to:seat,card})
        else chooseSeat(g,seat,'矫诏','令最近一人声明一种牌',nearest(g,seat),{k:'westEdictName',seat,card},false)
        break
      case 'westEdictName':
        skillNames(g,to,'矫诏',(p.flags.westGrade??1)>1?transformations:basics,{k:'westEdictSet',seat,to,card},false);break
      case 'westEdictSet':
        g.turn.westEdict={seat,card,code,flex:p.flags.westGrade===3}
        log(g,g.players[to].name+' 为矫诏声明 '+code+'。');break
      case 'westEdictUse':
        chooseCard(g,seat,'矫诏','选择可转化的牌',usable(g,seat,true).filter(id=>edictNames(g,seat,id).some(n=>canEdict(g,seat,id,n))),{k:'westEdictSelect',seat})
        break
      case 'westEdictSelect':
        skillNames(g,seat,'矫诏',edictNames(g,seat,card).filter(n=>canEdict(g,seat,card,n)),{k:'westEdictCommit',seat,card});break
      case 'westEdictCommit':
        push(g,asCard(seat,card,code,'矫诏'));break
      case 'westImitate':
        chooseCard(g,seat,'滔乱','选一张牌',usable(g,seat).filter(id=>chaosNames(g,seat,id).length),{k:'westImitatePick',seat});break
      case 'westImitatePick':
        skillNames(g,seat,'滔乱',chaosNames(g,seat,card),{k:'westImitateUse',seat,card});break
      case 'westImitateUse':
        push(g,asCard(seat,card,code,'滔乱'));break
      case 'westChaosAsk':
        if(p.alive)chooseSeat(g,seat,'滔乱','请求一张不同类别的牌',others(g,seat),{k:'westChaosChoose',seat,type:t.type},false)
        break
      case 'westChaosChoose':{
        const q=g.players[to]
        ask(g,to,'滔乱 · 可给'+p.name+'一张非'+t.type+'牌',[
          ...cardsOf(g,to).filter(id=>kind(g,id)!==t.type).map(id=>opt('card:'+id,label(g,id),{k:'moveHand',to:seat,card:id})),
          opt('refuse','拒绝，令其失去一点体力',{k:'westChaosRefuse',seat})
        ],{skill:'滔乱'})
        break
      }
      case 'westChaosRefuse':
        ;(g.turn.westRebel??={})[seat]=true
        push(g,{k:'loseHp',to:seat,n:1,name:'滔乱'});break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(marks(g,s)||f.westFaded)add({id:'westPetals',label:'梅影',value:marks(g,s),detail:'已移去 '+(f.westFaded??0)+' 枚，可用于扶汉。'})
    if(f.westGrade)add({id:'westGrade',label:'矫诏',value:f.westGrade,detail:'三级可自行声明并用任意手牌转化。'})
    if(g.turn.westEdict?.seat===s)add({id:'westEdict',label:'诏令',value:g.turn.westEdict.code,detail:'可转化已展示的手牌，不能对自己使用。'})
    if(f.westChaosNames?.length)add({id:'westChaosNames',label:'滔乱',value:f.westChaosNames.length,detail:'已用过 '+f.westChaosNames.join('、')+(g.turn.westRebel?.[s]?'。本回合已失效。':'。')})
  }
}
