import type {Game,Task} from '../../../types'
import {ask,discard,draw,effectiveSuit,label,log,moveToHand,opt,order,push,shuffled,skill} from '../../../shared'
import {canSlash} from '../../../cards'
import {ruleFor} from '../../../military'
import {redirectTarget} from '../../../resolution'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {askMove,canDiscard,cardKind,chooseBatch,chooseMany,distribute,isSlash,mark,movableCards,ownPhase,precede,randomFrom,returnTop,spend,survey,used} from './common'

const quick=(g:Game,seat:number)=>ownPhase(g,seat)&&g.turn.eastKuangcai!=null
const challengers=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length&&g.players[i].hp<=g.players[seat].hp&&!skill(g,i,'谦节'))
const prediction=(name:string)=>{
  const type=ruleFor(name)?.type
  return isSlash(name)?'杀':type==='基本'?name:type==='延时'||type==='锦囊'?'锦囊':'装备'
}
function prepare(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],f=p.flags
  if(t.eastLetters||!p.alive)return false
  const jobs:Task[]=[]
  if(owns(g,seat,359,'昭汉')&&(f.eastHan??0)<7)jobs.push({k:'eastHan',seat})
  if(owns(g,seat,360,'丰积')&&f.eastStock!=null&&p.hand.length>=f.eastStock)jobs.push({k:'eastStock',seat})
  if(owns(g,seat,380,'血卫'))jobs.push({k:'eastBlood',seat})
  if(f.eastPraise){
    const {to,count}=f.eastPraise
    delete f.eastPraise
    if(g.players[to].alive&&count>0&&owns(g,seat,379,'诤荐'))
      jobs.push({k:'draw',seat:to,n:Math.min(5,count,g.players[to].maxHp)})
  }
  if(f.eastPost){
    const entries=f.eastPost as {source:number;card:number}[]
    for(const source of new Set(entries.filter(e=>p.hand.includes(e.card)).map(e=>e.source)))
      if(owns(g,source,351,'遣信'))jobs.push({k:'eastPostChoice',seat,source})
    delete f.eastPost
  }
  return precede(g,t,'eastLetters',jobs)
}
function bloodGuard(g:Game,t:Task,n:number){
  if(t.eastCarried)return n
  for(const seat of order(g,g.active)){
    const f=g.players[seat].flags
    if(f.eastBlood!==t.to||!owns(g,seat,380,'血卫'))continue
    delete f.eastBlood
    mark(g,seat,'血卫',t.to,n)
    const jobs:Task[]=[{k:'damage',name:'血卫',from:t.from,to:seat,n,nature:t.nature,transferred:true,eastCarried:true}]
    if(t.from!=null&&g.players[t.from]?.alive)jobs.push({k:'damage',from:seat,to:t.from,n,name:'血卫',nature:t.nature})
    push(g,...jobs)
    return 0
  }
  return n
}
function redirect(g:Game,t:Task){
  const {from,targets}=t
  if(!targets||t.eastAid)return false
  for(const seat of targets){
    const to=g.players[seat].flags.eastPraise?.to
    if(to==null||targets.includes(to)||!owns(g,seat,379,'告援')||!canSlash(g,from,to,t.physicals??[],true))continue
    const costs=canDiscard(g,seat)
    if(!costs.length)continue
    const next={...t,eastAid:true}
    const options=costs.map(card=>opt('card:'+card,label(g,card),{k:'eastPlea',seat,to,card,next}))
    ask(g,seat,'告援 · 弃一张牌转给'+g.players[to].name,[...options,opt('pass','不转移',next)],{skill:'告援'})
    return true
  }
  return false
}
function strikeOffer(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(!p.alive||!owns(g,seat,304,'狂才'))return false
  if(g.turn.eastKuangcai>=5){
    delete g.turn.eastKuangcai
    log(g,p.name+' 狂才已摸满五张，结束出牌。')
    return true
  }
  if(used(g,'狂才时机'))return false
  spend(g,'狂才时机')
  offer(g,seat,'狂才',[{k:'eastSprint',seat}])
  push(g,t)
  return true
}
function checkLetters(g:Game,seat:number){
  if(!g.players[seat].alive)return
  const ids=survey(g,seat,3,'镇行')
  if(!ids.length)return
  const choices=ids.filter(i=>ids.every(j=>j===i||g.cards[j].suit!==g.cards[i].suit))
    .map(card=>opt('card:'+card,label(g,card),{k:'eastCalmGain',seat,ids,card}))
  if(!choices.length)choices.push(opt('continue','没有单独花色',{k:'eastCalmGain',seat,ids}))
  ask(g,seat,'镇行 · '+ids.map(i=>label(g,i)).join('，'),choices,{skill:'镇行',revealed:ids})
  g.decision!.privateToActor=true
}
function concession(g:Game,seat:number){
  if(!g.players[seat].alive)return
  const options=['基本','锦囊','装备'].filter(kind=>[...g.pile,...g.discard].some(i=>cardKind(g,i)===kind))
    .map(kind=>opt('type:'+kind,'获得一张'+kind+'牌',{k:'eastYieldType',seat,kind}))
  if(movableCards(g).length)options.push(opt('move','移动一张场上牌',{k:'eastYieldMove',seat}))
  if(options.length)ask(g,seat,'让节 · 选择一项，随后摸一张',[...options,opt('pass','放弃')],{skill:'让节'})
}
function lowerMax(g:Game,seat:number){
  const p=g.players[seat]
  p.maxHp=Math.max(0,p.maxHp-1)
  p.hp=Math.min(p.hp,p.maxHp)
  if(!p.maxHp)push(g,{k:'forestDeath',from:null,to:seat,direct:true})
}
export const lettersRules:FrontierRules={
  freeRange:(g,seat)=>quick(g,seat),
  freeUse:(g,seat)=>quick(g,seat),
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,351,'遣信')&&p.hand.length&&!used(g,'遣信'))out.push(opt('skill:遣信','遣信 · 分送至多两封信',{k:'eastPost',seat}))
    if(owns(g,seat,359,'义争')&&!used(g,'义争')&&p.hand.length&&challengers(g,seat).length)
      out.push(opt('skill:义争','义争 · 拼点取胜令对方跳过摸牌',{k:'eastDispute',seat}))
    if(owns(g,seat,360,'周旋')&&!used(g,'周旋')&&canDiscard(g,seat).length)
      out.push(opt('skill:周旋','周旋 · 预测下一张牌',{k:'eastPredict',seat}))
  },
  endPlay(g,seat,steps){
    if(quick(g,seat))steps.push({k:'eastSprintEnd'})
  },
  use(g,c,before){
    if(quick(g,c.from)&&!c.respondOnly&&g.turn.eastKuangcai<5){
      g.turn.eastKuangcai++
      before.push({k:'draw',seat:c.from,n:1})
    }
    for(const [seat,p] of g.players.entries()){
      if(p.flags.eastPraise?.to===c.from)p.flags.eastPraise.count++
      if(p.flags.eastPredict?.to!==c.from)continue
      const guess=p.flags.eastPredict.guess
      delete p.flags.eastPredict
      if(guess===prediction(c.name)&&owns(g,seat,360,'周旋'))before.push({k:'eastForesee',seat})
    }
  },
  loss(g,seat,id,zone){
    const f=g.players[seat].flags
    if(zone==='hand'&&f.eastPost)f.eastPost=f.eastPost.filter((v:{card:number})=>v.card!==id)
  },
  beforeHp:bloodGuard,
  limit(g,seat){
    if(g.active!==seat)return 0
    const p=g.players[seat]
    return (g.turn.eastStock?p.maxHp-p.hp:0)-(g.turn.eastPostPenalty??0)
  },
  death(g,seat){
    const f=g.players[seat].flags
    delete f.eastBlood
    delete f.eastPredict
    delete f.eastPraise
    for(const p of g.players){
      if(p.flags.eastPraise?.to===seat)delete p.flags.eastPraise
      if(p.flags.eastPredict?.to===seat)delete p.flags.eastPredict
      if(p.flags.eastBlood===seat)delete p.flags.eastBlood
    }
  },
  status(g,seat,privateView,add){
    const p=g.players[seat],f=p.flags
    if(quick(g,seat))add({id:'eastQuick',label:'狂才',value:5-g.turn.eastKuangcai+'秒',detail:'主动出牌时间每次减少一秒，响应时间五秒。'})
    if(privateView&&f.eastPost?.length)add({id:'eastPost',label:'信',value:f.eastPost.length,detail:'下个准备阶段仍持有信时，令发信者摸二或手牌上限减二。'+f.eastPost.map((v:{card:number})=>label(g,v.card)).join('，')})
    if(g.active===seat&&g.turn.eastPostPenalty)add({id:'eastPostCost',label:'遣信',value:-g.turn.eastPostPenalty,detail:'本回合手牌上限减少。'})
    if(f.eastSkip)add({id:'eastDispute',label:'义争',detail:'跳过下一次摸牌阶段。',tone:'negative'})
    if(privateView&&f.eastBlood!=null)add({id:'eastBlood',label:'血卫',value:g.players[f.eastBlood].name,detail:'守护至下个回合，首次受伤时生效。'})
    if(f.eastStock!=null)add({id:'eastStock',label:'丰积',value:f.eastStock,detail:'上回合结束时的手牌数。'})
    for(const [i,v] of g.players.entries()){
      if(v.flags.eastPraise?.to===seat)add({id:'eastPraise'+i,label:'诤荐',value:v.flags.eastPraise.count,detail:v.name+'的下回合开始时摸牌，至多五张且不超过体力上限。'})
      if(v.flags.eastPredict?.to===seat)add({id:'eastPredict'+i,label:'周旋',value:v.flags.eastPredict.guess,detail:v.name+'预测你接下来使用或打出的第一张牌。'})
    }
  },
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'play':return strikeOffer(g,t)
      case 'startTurn':
        delete p.flags.eastBlood
        return false
      case 'turnPreparation':return prepare(g,t)
      case 'cardSlashGroup':return redirect(g,t)
      case 'drawPhase':
        if(!p.alive||!p.flags.eastSkip||g.turn.skipDraw)return false
        delete p.flags.eastSkip
        log(g,p.name+' 因义争跳过摸牌。')
        return true
      case 'discardPhase':
      case 'playPhase':
        if(g.active===seat)delete g.turn.eastKuangcai
        return false
      case 'packAfterDiscard':{
        const ids:number[]=g.turn.phaseDiscards??[]
        if(t.eastSword||!owns(g,seat,304,'舌剑')||ids.length<2||new Set(ids.map(i=>effectiveSuit(g,seat,i))).size!==ids.length)return false
        return precede(g,t,'eastSword',[{k:'eastTongue',seat}])
      }
      case 'dying':
        if(t.eastScold||!g.players[to].alive||g.players[to].hp>0||from==null||!g.players[from]?.alive||!owns(g,to,380,'烈斥'))return false
        mark(g,to,'烈斥',from)
        return precede(g,t,'eastScold',[{k:'packDiscard',seat:from,name:'烈斥',n:1}])
      case 'afterDamage':{
        if(t.eastLetters||!g.players[to].alive)return false
        const jobs:Task[]=[]
        if(owns(g,to,351,'镇行'))jobs.push({k:'eastCalm',seat:to})
        if(owns(g,to,359,'让节'))for(let i=0;i<t.n;i++)jobs.push({k:'eastConcede',seat:to})
        return precede(g,t,'eastLetters',jobs)
      }
      case 'endPhase':{
        if(t.eastLetters||!p.alive)return false
        const jobs:Task[]=[]
        if(owns(g,seat,351,'镇行'))jobs.push({k:'eastCalm',seat})
        if(owns(g,seat,379,'诤荐'))jobs.push({k:'eastPraise',seat})
        return precede(g,t,'eastLetters',jobs)
      }
      case 'nextTurn':
        if(owns(g,seat,360,'丰积'))p.flags.eastStock=p.hand.length
        return false
      case 'eastSprint':g.turn.eastKuangcai=0;break
      case 'eastSprintEnd':delete g.turn.eastKuangcai;break
      case 'eastTongue':
        chooseSeat(g,seat,'舌剑','弃置一人的一张牌',targetsOf(g,seat).filter(i=>cardsOf(g,i).length),{k:'eastTongueDiscard',seat})
        break
      case 'eastTongueDiscard':
        mark(g,seat,'舌剑',to)
        chooseZone(g,seat,to,'舌剑',{k:'discard'},'he')
        break
      case 'eastPost':
        chooseBatch(g,seat,'遣信',p.hand,1,Math.min(2,targetsOf(g,seat).length),{k:'eastPostWho',seat})
        break
      case 'eastPostWho':
        chooseMany(g,seat,'遣信',targetsOf(g,seat),t.picks.length,t.picks.length,{k:'eastPostSend',seat,ids:t.picks})
        break
      case 'eastPostSend':{
        if(!t.ids.every((i:number)=>p.hand.includes(i)))break
        spend(g,'遣信')
        const cards=shuffled<number>(g,t.ids)
        for(const [n,i] of t.seats.entries()){
          mark(g,seat,'遣信',i)
          moveToHand(g,i,cards[n])
          ;(g.players[i].flags.eastPost??=[]).push({source:seat,card:cards[n]})
        }
        break
      }
      case 'eastPostChoice':
        ask(g,seat,'遣信 · 你仍有'+g.players[t.source].name+'的信',[
          opt('draw','令发信者摸两张',{k:'draw',seat:t.source,n:2}),
          opt('limit','本回合手牌上限减二',{k:'eastPostLimit'}),
        ],{skill:'遣信'})
        break
      case 'eastPostLimit':g.turn.eastPostPenalty=(g.turn.eastPostPenalty??0)+2;break
      case 'eastCalm':
        offer(g,seat,'镇行',[{k:'eastCalmLook',seat}])
        break
      case 'eastCalmLook':checkLetters(g,seat);break
      case 'eastCalmGain':
        if(card!=null&&g.table.includes(card))moveToHand(g,seat,card)
        returnTop(g,t.ids)
        break
      case 'eastHan':
        mark(g,seat,'昭汉')
        p.flags.eastHan=(p.flags.eastHan??0)+1
        if(p.flags.eastHan<=4){p.maxHp++;push(g,{k:'heal',from:seat,to:seat,n:1})}
        else lowerMax(g,seat)
        break
      case 'eastConcede':concession(g,seat);break
      case 'eastYieldType':{
        const ids=[...g.pile,...g.discard].filter(i=>cardKind(g,i)===t.kind)
        const id=randomFrom(g,ids)
        mark(g,seat,'让节')
        push(g,{k:'draw',seat,n:1})
        if(id!==undefined)moveToHand(g,seat,id)
        break
      }
      case 'eastYieldMove':
        mark(g,seat,'让节')
        push(g,{k:'draw',seat,n:1})
        askMove(g,seat,'让节')
        break
      case 'eastDispute':
        chooseSeat(g,seat,'义争','与体力不高于你的人拼点',challengers(g,seat),{k:'eastDisputeChoice',seat})
        break
      case 'eastDisputeChoice':
        spend(g,'义争')
        push(g,{k:'fireContestStart',seat,to,name:'义争',after:{k:'eastDisputeFinish',seat,to}})
        break
      case 'eastDisputeFinish':
        if(t.won)g.players[to].flags.eastSkip=true
        else lowerMax(g,seat)
        break
      case 'eastPredict':
        chooseCard(g,seat,'周旋','选择弃置的牌',canDiscard(g,seat),{k:'eastPredictWho',seat})
        break
      case 'eastPredictWho':
        chooseSeat(g,seat,'周旋','预测谁的下一张牌',targetsOf(g,seat),{k:'eastPredictWhat',seat,card})
        break
      case 'eastPredictWhat':{
        const options=['杀','闪','桃','酒','锦囊','装备'].map(guess=>opt('guess:'+guess,guess,{k:'eastPredictSet',seat,to,card,guess}))
        ask(g,seat,'周旋 · 选择基本牌名或其他类别',[...options,opt('pass','取消')],{skill:'周旋'})
        break
      }
      case 'eastPredictSet':
        spend(g,'周旋')
        mark(g,seat,'周旋',to)
        p.flags.eastPredict={to,guess:t.guess}
        discard(g,card)
        break
      case 'eastForesee':distribute(g,seat,'周旋',survey(g,seat,3,'周旋'));break
      case 'eastStock':
        mark(g,seat,'丰积')
        g.turn.eastStock=true
        draw(g,seat,2)
        break
      case 'eastPraise':
        chooseSeat(g,seat,'诤荐','请选择被荐者',order(g,seat),{k:'eastPraiseSet',seat},false)
        break
      case 'eastPraiseSet':
        mark(g,seat,'诤荐',to)
        p.flags.eastPraise={to,count:0}
        break
      case 'eastPlea':
        if(canDiscard(g,seat).includes(card)&&g.players[to].alive){
          mark(g,seat,'告援',to)
          redirectTarget(g,t.next.playId,seat,to)
          push(g,{...t.next,targets:t.next.targets.map((i:number)=>i===seat?to:i)})
          discard(g,card)
        }else push(g,t.next)
        break
      case 'eastBlood':
        chooseSeat(g,seat,'血卫','暗中选择守护者',targetsOf(g,seat),{k:'eastBloodSet',seat})
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastBloodSet':p.flags.eastBlood=to;break
      default:return false
    }
    return true
  },
}
