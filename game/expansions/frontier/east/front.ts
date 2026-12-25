import type {Game,Task} from '../../../types'
import {ask,discard,draw,effectiveSuit,label,moveToHand,opt,order,push,remove,takeTop} from '../../../shared'
import {playable} from '../../../cards'
import {targetResult} from '../../../resolution'
import {reveal} from '../../../reveals'
import {offeredCards,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {addArmor} from '../armor'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {areas,canDiscard,chooseMany,event,mark,ownPhase,precede,spend,typeOf,used} from './common'

const hearts=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>g.players[seat].hand.includes(i)&&effectiveSuit(g,seat,i)==='红桃')
const lordTargets=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>areas(g,i).length)
const grudge=(g:Game,seat:number,to:number)=>owns(g,seat,391,'讨灭')&&g.players[seat].flags.eastGrudge===to
const unarmedArcher=(g:Game,seat:number)=>owns(g,seat,444,'烈弓')&&!g.players[seat].equip.some(i=>typeOf(g,i)==='武器')
const basic=['杀','火杀','雷杀','酒','桃']
const asBasic=(g:Game,seat:number,id:number)=>basic.filter(name=>playable(g,seat,name,[id]))
const stepsCards=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>asBasic(g,seat,i).length)
function perfume(g:Game,t:Task){
  if(t.eastPerfume||!owns(g,t.to,311,'天香'))return false
  const seat=t.to,ids=hearts(g,seat)
  if(!ids.length||!targetsOf(g,seat).length)return false
  const next={...t,eastPerfume:true}
  ask(g,seat,'天香 · 弃一张红桃手牌，防止伤害',[
    ...ids.map(card=>opt('card:'+card,label(g,card),{k:'eastPerfumeChoose',seat,card,next})),
    opt('pass','承受伤害',next),
  ],{skill:'天香'})
  return true
}
function chooseSuit(g:Game,t:Task){
  if(t.judgeSuit||effectiveSuit(g,t.seat,t.card)!=='红桃')return false
  const seat=order(g,g.active).find(i=>owns(g,i,311,'红颜')||owns(g,i,578,'红颜'))
  if(seat==null)return false
  ask(g,seat,'红颜 · 指定'+g.players[t.seat].name+'的判定花色',['红桃','方块','黑桃','梅花'].map(judgeSuit=>
    opt('suit:'+judgeSuit,judgeSuit,event(seat,'红颜',t.seat),{...t,judgeSuit})),{skill:'红颜',revealed:[t.card]})
  return true
}
function suppress(g:Game,t:Task){
  const {from,to}=t
  if(t.eastSuppress||from==null||from===to||t.n<1||!g.players[to].alive||!grudge(g,from,to))return false
  const next={...t,eastSuppress:true}
  const options=[opt('extra','增加一点伤害',event(from,'讨灭',to),{...next,n:t.n+1})]
  if(areas(g,to).length){
    options.push(opt('take','取一张牌并可交给别人',{k:'eastPursuePick',seat:from,to,next}))
    options.push(opt('both','背水 · 移除标记，执行两项',{k:'eastPursuePick',seat:from,to,both:true,
      next:{...next,n:t.n+1,eastNoMark:true}}))
  }
  ask(g,from,'讨灭 · 对有标记者造成伤害',options,{skill:'讨灭',selectedSeats:[to]})
  return true
}
function appoint(g:Game,t:Task){
  if(t.eastGrudgeCheck||t.from==null||t.from===t.to||!g.players[t.to].alive||!g.players[t.from].alive)return false
  const steps:Task[]=[]
  for(const [seat,to] of [[t.from,t.to],[t.to,t.from]]){
    if(t.eastNoMark&&seat===t.from)continue
    if(owns(g,seat,391,'讨灭')&&!grudge(g,seat,to))steps.push({k:'eastPursueMark',seat,to})
  }
  return precede(g,t,'eastGrudgeCheck',steps)
}
function recordSuit(g:Game,seat:number,suit:string){
  const suits:string[]=g.players[seat].flags.eastQuiver??=[]
  if(!suits.includes(suit))suits.push(suit)
}
function drawBow(g:Game,t:Task){
  if(t.eastDrawBow)return false
  const s=t.strike,{from,to}=s
  if(!owns(g,from,444,'烈弓')||t.group.targets.length!==1)return false
  const next={...t,eastDrawBow:true},suits:string[]=[...(g.players[from].flags.eastQuiver??[])]
  if(!suits.length)return false
  ask(g,from,'烈弓 · 展示'+(suits.length-1)+'张，目标不可用'+suits.join('、')+'响应',[
    opt('invoke','发动烈弓',{k:'eastOpenBow',seat:from,to,next,suits}),
    opt('pass','保留花色',next),
  ],{skill:'烈弓',selectedSeats:[to]})
  return true
}
function openBow(g:Game,t:Task){
  const {seat,to,suits,next}=t,s=next.strike
  mark(g,seat,'烈弓',to)
  const shown:number[]=[]
  for(let i=1;i<suits.length;i++){
    const id=takeTop(g)
    if(id==null)break
    g.table.push(id)
    shown.push(id)
  }
  if(shown.length)reveal(g,'show','烈弓',shown,{seat})
  const bonus=shown.filter(id=>suits.includes(g.cards[id].suit)).length
  ;(g.turn.eastFired??={})[s.playId]={seat,to,suits}
  push(g,{...next,strike:{...s,soulBonus:(s.soulBonus??0)+bonus}})
  for(const id of shown)discard(g,id,'move')
}
function learn(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(t.eastStudy||!owns(g,seat,445,'兴学'))return false
  const n=p.flags.fameXingxue?p.maxHp:p.hp
  return n>0&&precede(g,t,'eastStudy',[{k:'eastStudy',seat,n,advanced:!!p.flags.fameXingxue}])
}
function startingArmor(g:Game){
  for(const seat of order(g,g.active))if(owns(g,seat,492,'渐营')&&!g.players[seat].flags.eastJuSetup){
    const p=g.players[seat]
    // The revised 2/3 printing keeps the normal lord HP bonus.
    p.flags.eastJuSetup=true
    p.hp=p.maxHp-1
    addArmor(g,seat,3)
  }
}
export const frontRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,445,'宴诛')&&!used(g,'宴诛')&&lordTargets(g,seat).length)
      out.push(opt('skill:宴诛','宴诛 · 取牌或获得全部装备',{k:'eastBanquet',seat}))
    if(owns(g,seat,492,'渐营')&&!used(g,'渐营')&&stepsCards(g,seat).length)
      out.push(opt('skill:渐营','渐营 · 转为基本牌',{k:'eastGradual',seat}))
  },
  response(g,t,out){
    const {seat,name}=t
    if(ownPhase(g,seat)&&!used(g,'渐营')&&owns(g,seat,492,'渐营')&&['杀','闪','桃'].includes(name)&&!t.respondOnly)
      for(const id of canDiscard(g,seat))if(!t.handLocked||g.players[seat].equip.includes(id))
        out.push(opt('jianying:'+id,'渐营 · '+label(g,id)+' 作'+name,{k:'payResponse',req:t,ids:[id],skill:'渐营'}))
    const lock=g.turn.eastFired?.[t.playId]
    if(!lock||lock.to!==seat||name!=='闪')return
    for(let i=out.length-1;i>=0;i--){
      const ids=out[i].next.find(v=>v.k==='payResponse')?.ids
      if(ids?.length===1&&lock.suits.includes(effectiveSuit(g,seat,ids[0])))out.splice(i,1)
    }
  },
  use(g,c){
    if(c.respondOnly||c.ids.length!==1)return
    if(owns(g,c.from,444,'烈弓'))recordSuit(g,c.from,effectiveSuit(g,c.from,c.ids[0]))
    for(const i of c.targets)if(i!==c.from&&owns(g,i,444,'烈弓'))recordSuit(g,i,effectiveSuit(g,c.from,c.ids[0]))
  },
  distance(g,from,to){
    if(from===to||!owns(g,to,391,'据辽'))return 0
    return Math.max(0,new Set(g.players.filter(v=>v.alive).map(v=>v.faction)).size-1)
  },
  inRange:(g,from,to)=>grudge(g,from,to)||grudge(g,to,from),
  death(g,seat){
    delete g.players[seat].flags.eastGrudge
    for(const p of g.players)if(p.flags.eastGrudge===seat)delete p.flags.eastGrudge
  },
  defend:perfume,
  status(g,seat,_,add){
    const f=g.players[seat].flags
    for(const [sourceSeat,p] of g.players.entries())if(p.flags.eastGrudge===seat&&grudge(g,sourceSeat,seat))
      add({id:'eastGrudge',label:'讨灭',sourceSeat,value:p.name,detail:'你与标记者互在对方攻击范围内。其攻击你时可能增伤或取牌。'})
    if(f.eastQuiver?.length)add({id:'eastQuiver',label:'烈弓',value:f.eastQuiver.join('、'),detail:'发动时决定亮牌数量、增伤和禁用花色。'})
  },
  handle(g,t){
    const {seat,to,from,card,next}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':startingArmor(g);return false
      case 'judged':return chooseSuit(g,t)
      case 'damage':return suppress(g,t)
      case 'afterDamage':return appoint(g,t)
      case 'endPhase':return learn(g,t)
      case 'cardPrepareOne':return drawBow(g,t)
      case 'cardCommit':case 'slash':
        if(t.nature&&t.name==='杀'&&unarmedArcher(g,from))delete t.nature
        if(t.conversion==='渐营'&&t.costs?.length===1&&!t.eastAsSuit){
          t.eastAsSuit=true
          spend(g,'渐营')
          if(g.turn.jianying?.suit){
            ;(g.turn.judgeAs??={})[t.costs[0]]=g.turn.jianying.suit
            push(g,t,{k:'judgeSuitEnd',card:t.costs[0]})
            return true
          }
        }
        return false
      case 'payResponse':
        if(t.req.name==='杀'&&unarmedArcher(g,t.req.seat))t.asNormal=true
        if(t.skill==='渐营'&&!t.eastAsSuit){
          spend(g,'渐营')
          if(g.turn.jianying?.suit){
            ;(g.turn.judgeAs??={})[t.ids[0]]=g.turn.jianying.suit
            push(g,{...t,eastAsSuit:true},{k:'judgeSuitEnd',card:t.ids[0]})
            return true
          }
        }
        return false
      case 'useFinish':{
        const fired=g.turn.eastFired?.[t.playId]
        if(fired){
          delete g.players[fired.seat].flags.eastQuiver
          delete g.turn.eastFired[t.playId]
        }
        return false
      }
      case 'eastPerfumeChoose':{
        const options=[]
        for(const i of targetsOf(g,seat)){
          const job={k:'eastPerfumeSend',seat,to:i,card,next}
          options.push(opt('damage:'+i,g.players[i].name+' · 受伤后摸牌',job))
          options.push(opt('loss:'+i,g.players[i].name+' · 失去体力后得牌',{...job,loss:true}))
        }
        options.push(opt('pass','取消',next))
        ask(g,seat,'天香 · 选择人和效果',options,{skill:'天香',selectedCards:[card]})
        break
      }
      case 'eastPerfumeSend':
        mark(g,seat,'天香',to)
        targetResult(g,next.playId,next.targetKey,'prevented','天香防止伤害',seat)
        if(t.loss)push(g,{k:'loseHp',to,n:1,name:'天香'},{k:'eastPerfumeGift',to,card})
        else push(g,{k:'damage',from:next.from,to,n:1,name:'天香'},{k:'eastPerfumeDraw',to})
        discard(g,card)
        break
      case 'eastPerfumeDraw':
        if(g.players[to].alive)draw(g,to,Math.min(5,g.players[to].maxHp-g.players[to].hp))
        break
      case 'eastPerfumeGift':
        if(g.players[to].alive&&g.discard.includes(card))moveToHand(g,to,card)
        break
      case 'eastPursueMark':
        if(p.alive&&g.players[to].alive)offer(g,seat,'讨灭',[{k:'eastPursueSet',seat,to}])
        break
      case 'eastPursueSet':p.flags.eastGrudge=to;break
      case 'eastPursuePick':
        if(t.both)delete p.flags.eastGrudge
        mark(g,seat,'讨灭',to)
        push(g,next)
        chooseZone(g,seat,to,'讨灭',{k:'eastPursueGive',seat})
        break
      case 'eastPursueGive':
        push(g,{k:'eastPursuePass',seat,card})
        moveToHand(g,seat,card)
        break
      case 'eastPursuePass':
        if(p.alive&&p.hand.includes(card))chooseSeat(g,seat,'讨灭','可以交给另一人',targetsOf(g,seat),{k:'moveHand',card})
        break
      case 'eastOpenBow':openBow(g,t);break
case 'eastBanquet':
        chooseSeat(g,seat,'宴诛','令一人作出选择',lordTargets(g,seat),{k:'eastBanquetChoice',seat})
        break
      case 'eastBanquetChoice':{
        mark(g,seat,'宴诛',to)
        spend(g,'宴诛')
        const options=[opt('take','让其取一张牌',{k:'eastBanquetTake',seat,to})]
        if(g.players[to].equip.length)options.push(opt('all','交出全部装备，令其失去宴诛',{k:'eastBanquetAll',seat,to}))
        if(options.length===1)push(g,...options[0].next)
        else ask(g,to,'宴诛 · 交出哪些牌',options,{skill:'宴诛'})
        break
      }
      case 'eastBanquetTake':
        chooseZone(g,seat,to,'宴诛',{k:'eastTakeLinked',seat})
        break
      case 'eastBanquetAll':
        p.flags.fameXingxue=true
        for(const id of [...g.players[to].equip])moveToHand(g,seat,id)
        break
      case 'eastStudy':
        chooseMany(g,seat,'兴学',order(g,seat),1,t.n,{...t,k:'eastStudyStart'})
        break
      case 'eastStudyStart':
        mark(g,seat,'兴学')
        push(g,...order(g,seat).filter(i=>t.seats.includes(i)).flatMap(i=>[
          {k:'draw',seat:i,n:1},{k:'eastStudyPlace',seat:i,seats:t.seats,advanced:t.advanced},
        ]))
        break
      case 'eastStudyPlace':
        if(p.alive)chooseCard(g,seat,'兴学','选择一张牌',offeredCards(g,seat),{...t,k:'eastStudyRoute'},false)
        break
      case 'eastStudyRoute':{
        const put={k:'eastTopCommit',seat,card}
        const others=targetsOf(g,seat).filter(i=>t.seats.includes(i))
        if(!t.advanced||!others.length){push(g,put);break}
        ask(g,seat,'兴学 · 置顶或交给另一入选者',[
          opt('top','置顶',put),
          ...others.map(i=>opt('target:'+i,'交给'+g.players[i].name,{k:'moveHand',to:i,card})),
        ],{skill:'兴学',selectedCards:[card]})
        break
      }
      case 'eastGradual':
        chooseCard(g,seat,'渐营','以一张牌转为基本牌',stepsCards(g,seat),{k:'eastGradualPick',seat})
        break
      case 'eastGradualPick':
        ask(g,seat,'渐营 · 转化为何种基本牌',[
          ...asBasic(g,seat,card).map(name=>opt('as:'+name,name,{k:'cardSelect',from:seat,costs:[card],chosen:[],name,conversion:'渐营'})),
          opt('pass','取消'),
        ],{skill:'渐营',selectedCards:[card]})
        break
      default:return false
    }
    return true
  },
}
