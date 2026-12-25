import type { Game, Task } from '../../../types'
import { identityHero } from '../../../catalog'
import { ask, discard, draw, emit, label, opt, order, push, red, remove, skill } from '../../../shared'
import { canSlash, distance, inAttackRange, playable } from '../../../cards'
import { ruleFor } from '../../../military'
import { reveal } from '../../../reveals'
import { targetResult } from '../../../resolution'
import { cardsOf, chooseCard, chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { survivesWounds } from '../../wind'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, pile, selectMany, storeCards, usable } from './core'

const adjacent=(g:Game,s:number)=>others(g,s).filter(i=>distance(g,s,i)===1)
const trapped=(g:Game,seat:number)=>others(g,seat).filter(i=>pile(g,i,'逆').length>=2&&canSlash(g,seat,i))
const guards=(g:Game,seat:number,costs:number[]=[])=>others(g,seat).filter(i=>inAttackRange(g,seat,i,costs)&&
  ((g.turn.westGuard??0)>=2||cardsOf(g,i).length>0||(g.turn.westGuard??0)===0&&g.players[i].judge.length))
const lord=(g:Game,seat:number)=>g.players[seat].role==='主公'||g.mode==='team3v3'&&(seat===1||seat===4)
const lordSkills=['若愚','制霸','立军','伪帝','护驾','激将','救援','血裔','颂威','暴虐','黄天','兴衰','诏缚','勤王','归命']
function debt(g:Game,t:Task,seat:number,to:number,reduce:boolean){
  if(g.players[to].hp<g.players[seat].hp||!owns(g,seat,62,'竭缘'))return false
  const ids=usable(g,seat,true).filter(id=>red(g,id,seat)===reduce)
  if(!ids.length)return false
  const next={...t,[reduce?'westRedDebt':'westBlackDebt']:true}
  ask(g,seat,reduce?'竭缘 · 弃一张红色手牌减少一点伤害':'竭缘 · 弃一张黑色手牌增加一点伤害',[
    ...ids.map(card=>opt('card:'+card,label(g,card),{k:'westDebt',seat,to,card,reduce,next})),
    opt('pass','放弃',next)
  ],{skill:'竭缘'})
  return true
}
function exchange(g:Game,t:Task){
  const seat=t.from,to=t.to
  if(t.westSwitch||g.competition||seat==null||seat===to||lord(g,seat)||g.players[seat].flags.westSwitched||
    !owns(g,seat,62,'焚心')||!g.players[to].alive||(!t.direct&&g.players[to].hp>0))return false
  push(g,{...t,westSwitch:true})
  offer(g,seat,'焚心',[{k:'westBurn',seat,to}])
  return true
}
function prep(g:Game,seat:number){
  const tasks:Task[]=[]
  if(lord(g,seat))for(const i of others(g,seat))
    if(skill(g,i,'妄尊'))tasks.push({k:'westUsurp',seat:i,to:seat})
  if(owns(g,seat,116,'潜袭')&&adjacent(g,seat).length)tasks.push({k:'westAmbush',seat})
  if(owns(g,seat,128,'陷嗣'))tasks.push({k:'westCapture',seat})
  return tasks
}
function ambushed(g:Game,seat:number,id:number){
  return g.turn.westAmbush?.seat===seat&&g.players[seat].hand.includes(id)&&g.turn.westAmbush.red===red(g,id,seat)
}
export const court:FrontierRules={
  options(g,seat,opts){
    for(const to of trapped(g,seat))if(playable(g,seat,'杀',[]))
      opts.push(opt('xiansi:'+to,'陷嗣 · 移去两张逆对'+g.players[to].name+'用杀',{k:'westCounter',seat,to}))
    const x=(g.turn.westGuard??0)+1
    if(owns(g,seat,131,'胆守')&&usable(g,seat).length>=x&&guards(g,seat).length)
      action(opts,seat,'胆守','弃 '+x+' 张，'+(['','弃牌','索牌','造成伤害'][x]??'双方摸两张'),'westGuard',{x})
  },
  limit(g,seat){return -(g.turn.westPride?.[seat]??0)},
  prohibit(g,from,to,name,costs){
    if(name!=='杀')return false
    return g.players.some((p,i)=>i!==to&&i!==from&&p.hand.length>p.hp&&owns(g,i,151,'同疾')&&inAttackRange(g,from,i,costs))
  },
  blocked(g,seat,_name,ids){return ids.some(id=>ambushed(g,seat,id))},
  response(g,req,opts){
    if(g.turn.westAmbush?.seat===req.seat)
      for(let i=opts.length-1;i>=0;i--)if(opts[i].next[0]?.ids?.some((id:number)=>ambushed(g,req.seat,id)))opts.splice(i,1)
    if(req.name==='杀'&&req.useSlashTo!=null&&trapped(g,req.seat).includes(req.useSlashTo))
      opts.push(opt('skill:陷嗣','陷嗣 · 移去两张逆出杀',{k:'westCounter',seat:req.seat,to:req.useSlashTo,req}))
  },
  event(g,e){
    if((e.type==='damage'||e.type==='status'&&e.label==='失去体力')&&e.to===g.active)
      g.turn.westLostLife=true
  },
  discarded(g,seat,id){
    if(seat==null||!owns(g,seat,130,'纵玄'))return
    const last=g.stack.at(-1)
    if(last?.k==='westStack'&&last.seat===seat)last.ids.push(id)
    else push(g,{k:'westStack',seat,ids:[id],movementTrigger:true})
  },
  handle(g,t){
    const {k,seat,to,card,from,selected}=t,p=g.players[seat]
    switch(k){
      case 'damage':
        if(from==null||from===to||!g.players[to].alive)return false
        return !t.westBlackDebt&&debt(g,t,from,to,false)||!t.westRedDebt&&debt(g,t,to,from,true)
      case 'westDebt':{
        event(g,seat,'竭缘',to)
        const n=(t.next.n??1)+(t.reduce?-1:1)
        if(n>0)push(g,{...t.next,n})
        else targetResult(g,t.next.playId,t.next.targetKey,'prevented','竭缘防止伤害',seat)
        discard(g,card)
        break
      }
      case 'dying':
        return t.savers.length===0&&!survivesWounds(g,to)&&exchange(g,t)
      case 'forestDeath':return exchange(g,t)
      case 'westBurn':{
        const role=p.role
        p.flags.westSwitched=true;p.role=g.players[to].role;g.players[to].role=role
        emit(g,{type:'status',from:seat,to,label:'焚心 · 交换身份'})
        break
      }
      case 'playPhase':
        delete g.turn.westGuard
        return false
      case 'turnPreparation':{
        if(t.westCourt)return false
        const steps=prep(g,seat)
        return !!steps.length&&before(g,t,'westCourt',...steps)
      }
      case 'drawPhase':
        if(g.turn.skipDraw||!owns(g,seat,63,'庸肆'))return false
        g.phase='摸牌阶段';event(g,seat,'庸肆')
        draw(g,seat,new Set(order(g,seat).map(i=>g.players[i].faction)).size)
        break
      case 'discardPhase':
        return !g.turn.skipDiscard&&owns(g,seat,63,'庸肆')&&before(g,t,'westCost',{k:'westLuxury',seat})
      case 'westLuxury':
        g.phase='弃牌阶段';event(g,seat,'庸肆')
        ask(g,seat,'庸肆 · 弃一张牌，或失去一点体力',[
          ...usable(g,seat).map(card=>opt('card:'+card,label(g,card),{k:'discard',card})),
          opt('lose','失去一点体力',{k:'loseHp',to:seat,n:1,name:'庸肆'})
        ],{skill:'庸肆'})
        break
      case 'nextTurn':
        if(!t.westSeal&&!p.flags.westAwake&&owns(g,seat,63,'觊玺')){
          t.westSeal=true
          p.flags.westCalm=g.turn.westLostLife?0:(p.flags.westCalm??0)+1
          if(p.flags.westCalm>=3){
            p.flags.westAwake=true;p.maxHp++;event(g,seat,'觊玺')
            push(g,{k:'heal',from:seat,to:seat,n:1},{k:'westSealChoose',seat},t)
            break
          }
        }
        return false
      case 'westSealChoose':
        ask(g,seat,'觊玺 · 选择觉醒所得',[
          opt('pride','获得妄尊',{k:'westSealGrant',seat}),
          opt('lord','摸两张牌，获得主公的主公技',{k:'westSealGrant',seat,regent:true})
        ],{skill:'觊玺'})
        break
      case 'westSealGrant':{
        if(!t.regent){grant(g,seat,'妄尊');break}
        draw(g,seat,2)
        const source=g.players.find((q,i)=>lord(g,i)&&(g.mode!=='team3v3'||q.role===p.role))
        if(!source)break
        const skills=identityHero(source.hero,g.edition,source.heroId)?.skills.filter(s=>lordSkills.includes(s.name)||s.description.startsWith('主公技'))??[]
        p.flags.frLord=true
        for(const s of skills){grant(g,seat,s.name);(p.flags.frSources??={})[s.name]=source.heroId}
        break
      }
      case 'westUsurp':
        offer(g,seat,'妄尊',[{k:'westPride',seat,to}]);break
      case 'westPride':
        draw(g,seat,1);(g.turn.westPride??={})[to]=(g.turn.westPride[to]??0)+1;break
      case 'westAmbush':
        offer(g,seat,'潜袭',[{k:'draw',seat,n:1},{k:'westAmbushCard',seat}]);break
      case 'westAmbushCard':
        chooseCard(g,seat,'潜袭','弃一张牌以确定禁用颜色',usable(g,seat),{k:'westAmbushColor',seat},false)
        break
      case 'westAmbushColor':
        push(g,{k:'westAmbushSeat',seat,red:red(g,card,seat)});discard(g,card);break
      case 'westAmbushSeat':
        chooseSeat(g,seat,'潜袭','本回合禁止使用或打出'+(t.red?'红':'黑')+'色手牌',adjacent(g,seat),{k:'westAmbushLock',seat,red:t.red},false)
        break
      case 'westAmbushLock':
        g.turn.westAmbush={seat:to,red:t.red,source:seat}
        emit(g,{type:'status',from:seat,to,label:'潜袭 · 禁用'+(t.red?'红':'黑')+'色手牌'})
        break
      case 'westCapture':
        selectMany(g,seat,'陷嗣',others(g,seat).filter(i=>cardsOf(g,i).length),2,{k:'westCaptives',seat},{seats:true})
        break
      case 'westCaptives':
        event(g,seat,'陷嗣')
        push(g,...selected.map((to:number)=>({k:'westCapturePick',seat,to})))
        break
      case 'westCapturePick':
        chooseZone(g,seat,to,'陷嗣',{k:'westCaptureTake',seat},'he')
        break
      case 'westCaptureTake':
        storeCards(g,seat,'逆',[card])
        reveal(g,'show','陷嗣 · 逆',[card],{seat})
        break
      case 'westCounter':{
        const ids=pile(g,to,'逆')
        if(ids.length<2)break
        if(ids.length===2)push(g,{...t,k:'westCounterPay',selected:[...ids]})
        else selectMany(g,seat,'陷嗣',ids,2,{...t,k:'westCounterPay'},{min:2})
        break
      }
      case 'westCounterPay':
        if(!selected.every((i:number)=>pile(g,to,'逆').includes(i)))break
        event(g,seat,'陷嗣',to)
        for(const id of selected)discard(g,id,'move')
        if(t.req)push(g,{k:'payResponse',req:t.req,ids:[],skill:'陷嗣'})
        else push(g,{k:'cardCommit',from:seat,name:'杀',costs:[],chosen:[to],conversion:'陷嗣'})
        break
      case 'westStack':{
        const ids=[...new Set<number>(t.ids)].filter(i=>g.discard.includes(i))
        selectMany(g,seat,'纵玄',ids,ids.length,{k:'westStackTop',seat},{prompt:'按从上到下的顺序选择'})
        break
      }
      case 'westStackTop':
        event(g,seat,'纵玄')
        for(const id of [...selected].reverse())if(g.discard.includes(id)){remove(g,id);g.pile.push(id)}
        break
      case 'endPhase':
        return owns(g,seat,130,'直言')&&before(g,t,'westSpeak',{k:'westSpeak',seat})
      case 'westSpeak':
        chooseSeat(g,seat,'直言','选择一人摸一张牌并展示',order(g,seat),{k:'westSpeakRead',seat})
        break
      case 'westSpeakRead':{
        event(g,seat,'直言',to)
        const [id]=draw(g,to,1)
        if(id==null)break
        reveal(g,'show','直言',[id],{seat:to})
        const item=g.cards[id]
        if(!['基本','锦囊','延时'].includes(ruleFor(item.name)?.type)&&g.players[to].hand.includes(id))
          push(g,{k:'cardCommit',from:to,name:item.name,chosen:[],costs:[id]},{k:'heal',from:to,to,n:1})
        break
      }
      case 'westGuard':
        selectMany(g,seat,'胆守',usable(g,seat),t.x,{k:'westGuardTo',seat,x:t.x},{min:t.x,prompt:'选择要弃置的牌'})
        break
      case 'westGuardTo':
        chooseSeat(g,seat,'胆守','选择弃牌后攻击范围内的一名角色',guards(g,seat,selected),{k:'westGuardPay',seat,x:t.x,selected})
        break
      case 'westGuardPay':
        event(g,seat,'胆守',to)
        g.turn.westGuard=t.x
        push(g,{k:'westGuardResult',seat,to,x:t.x})
        for(const id of selected)discard(g,id)
        break
      case 'westGuardResult':
        if(!g.players[to].alive)break
        if(t.x===1)chooseZone(g,seat,to,'胆守',{k:'discard'})
        else if(t.x===2)chooseCard(g,to,'胆守','选择交给对方的一张牌',cardsOf(g,to),{k:'moveHand',to:seat},false)
        else if(t.x===3)push(g,{k:'damage',from:seat,to,name:'胆守',n:1})
        else {draw(g,seat,2);draw(g,to,2)}
        break
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    const f=g.players[seat].flags
    if(g.turn.westPride?.[seat])add({id:'westPride',label:'妄尊',detail:'本回合手牌上限减少。',value:-g.turn.westPride[seat]})
    if(g.turn.westAmbush?.seat===seat)add({id:'westAmbush',label:'潜袭',detail:'本回合不能使用或打出'+(g.turn.westAmbush.red?'红':'黑')+'色手牌。',sourceSeat:g.turn.westAmbush.source})
    if(f.westCalm&&!f.westAwake)add({id:'westCalm',label:'觊玺',value:f.westCalm,detail:'连续未失去体力的己方回合数，达到三回合后觉醒。'})
  }
}
