import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,opt,order,push,red,skill} from '../../../shared'
import {canSlash} from '../../../cards'
import {currentPlay,redirectTarget,targetResult} from '../../../resolution'
import {reveal} from '../../../reveals'
import {ruleFor} from '../../../military'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {movable} from '../../mountain'
import {disabled} from '../../thunder'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {askMove,canDiscard,gainMatching,isSlash,mark,movableCards,precede,randomFrom,spend,typeOf,used} from './common'

const otherHands=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节'))
const freshHands=(g:Game,seat:number)=>g.players[seat].hand.filter(i=>g.turn.eastFresh?.[seat]?.includes(i))
const freeSlots=(g:Game,seat:number)=>['武器','防具','+1马','-1马','宝物'].filter(type=>
  !disabled(g,seat,type)&&!g.players[seat].equip.some(i=>typeOf(g,i)===type)&&g.pile.some(i=>typeOf(g,i)===type))
const canArm=(g:Game,seat:number)=>order(g,seat).filter(i=>freeSlots(g,i).length)
const unassigned=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[seat].flags.eastSidi?.[i]==null)
const handCosts=(g:Game,s:number)=>canDiscard(g,s).filter(i=>g.players[s].hand.includes(i))

/** Keep target changes attached to the actual play, including nested response windows. */
export function changeOne(g:Game,playId:number,to:number,reason:string,replacement?:number){
  const play=currentPlay(g,playId),row=play?.targets.find(t=>t.seat===to)
  if(!row)return
  const states=g.turn.eastChanges??={}
  ;(states[playId]??={})[to]={replacement,reason}
  if(replacement!=null)redirectTarget(g,playId,to,replacement)
  else{
    targetResult(g,playId,row.key,'prevented',reason+'取消目标',to)
    if(play?.name==='酒'&&to===g.active)g.turn.wine=Math.max(0,(g.turn.wine??0)-1)
  }
}
function adjustTarget(g:Game,t:Task){
  const changes=g.turn.eastChanges?.[t.playId]
  if(!changes||t.eastApplied)return false
  if(t.k==='cardSlashGroup'){
    t.eastApplied=true
    t.targets=t.targets.flatMap((i:number)=>changes[i]?changes[i].replacement==null?[]:[changes[i].replacement]:[i])
    return !t.targets.length
  }
  const to=t.k==='cardEquip'?t.from:t.to
  if(!changes[to])return false
  const replaced=changes[to].replacement
  if(replaced==null)return true
  t.eastApplied=true
  t.to=replaced
  if(t.k==='cardCounter')t.yes=t.yes.map((v:Task)=>v.to===to?{...v,to:replaced,eastApplied:true}:v)
  return false
}
function prepareCourt(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],steps:Task[]=[]
  if(t.eastContests||!p.alive)return false
  if(p.flags.eastTug){
    delete p.flags.eastTug
    g.turn.skipPlay=true
    g.turn.eastTug=true
  }
  if(owns(g,seat,421,'奉节'))steps.push({k:'eastFestival',seat})
  if(owns(g,seat,422,'直辩')&&p.hand.length)steps.push({k:'eastJudgeDebate',seat})
  return precede(g,t,'eastContests',steps)
}
function playCourt(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],steps:Task[]=[]
  if(t.eastContests||!p.alive||used(g,'东辩时机'))return false
  if(!owns(g,seat,411,'明伐')&&!owns(g,seat,428,'雅俊'))return false
  spend(g,'东辩时机')
  if(p.flags.eastOpen!=null){
    const card=p.flags.eastOpen
    delete p.flags.eastOpen
    if(p.hand.includes(card))steps.push({k:'eastStartDuel',seat,card,name:'明伐'})
  }
  if(owns(g,seat,428,'雅俊')&&freshHands(g,seat).length&&otherHands(g,seat).length)steps.push({k:'eastTalent',seat})
  return precede(g,t,'eastContests',steps)
}
function endCourt(g:Game,t:Task){
  if(t.eastContests||!g.players[t.seat].alive)return false
  const jobs:Task[]=[]
  for(const seat of order(g,t.seat)){
    const p=g.players[seat],to=p.flags.eastFestival
    if(seat===t.seat&&owns(g,seat,411,'明伐')&&p.hand.length)jobs.push({k:'eastOpenShow',seat})
    if(to!=null&&g.players[to]?.alive&&owns(g,seat,421,'奉节'))jobs.push({k:'eastFestivalAdjust',seat,to})
  }
  return precede(g,t,'eastContests',jobs)
}
function oppress(g:Game,t:Task){
  const s=t.strike,{to,from,card}=s
  if(t.eastImperious||!owns(g,to,422,'御严')||g.players[from].hp<=g.players[to].hp||s.physicals?.length!==1||
    !isSlash(g.cards[card].name)||g.turn.eastConverted?.[s.playId])return false
  const next={...t,eastImperious:true}
  mark(g,to,'御严',from)
  const deny={...next,strike:{...s,eastImperious:true}}
  const options=cardsOf(g,from).filter(id=>g.cards[id].rank>g.cards[card].rank)
    .map(id=>opt('card:'+id,'交出 '+label(g,id),{k:'moveHand',to,card:id},next))
  if(!options.length)push(g,deny)
  else ask(g,from,'御严 · 交出一张点数更高的牌，或取消此目标',[...options,opt('pass','取消目标',deny)],{skill:'御严'})
  return true
}
function debateRewards(g:Game,t:Task){
  const {seat,to}=t,p=g.players[seat]
  if(!t.won){push(g,{k:'loseHp',to:seat,n:1});return}
  const ids=[...g.players[to].equip,...g.players[to].judge].filter(i=>movable(g,to,i).includes(seat))
  const options=[]
  if(p.hp<p.maxHp)options.push(opt('heal','回复一点',{k:'heal',from:seat,to:seat,n:1}))
  for(const id of ids){
    const move={k:'mountMoveCommit',seat,to:seat,owner:to,card:id}
    options.push(opt('card:'+id,'移入 '+label(g,id),move))
    if(p.hp<p.maxHp)options.push(opt('both:'+id,'跳过摸牌，移入'+label(g,id)+'并回复',{k:'eastSkipNext',seat},move,{k:'heal',from:seat,to:seat,n:1}))
  }
  if(options.length)ask(g,seat,'直辩 · 选择拼点胜利的收益',[...options,opt('pass','放弃')],{skill:'直辩'})
}
function acceptSurvey(g:Game,seat:number,to:number){
  const p=g.players[seat],v=g.players[to]
  if(!v.alive||!p.alive||!v.hand.length||skill(g,to,'谦节'))return false
  return p.flags.eastInviteRound!==g.round&&owns(g,seat,421,'请决')
}
export const contestsRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,403,'引裾')&&!used(g,'引裾'))
      out.push(opt('skill:引裾','引裾 · 令他人选择跳阶段或出杀',{k:'eastTug',seat}))
    if(owns(g,seat,411,'戎备')&&!p.flags.eastArm&&canArm(g,seat).length)
      out.push(opt('skill:戎备','戎备 · 补足一人的装备',{k:'eastArsenal',seat}))
    if(owns(g,seat,428,'尊嫡')&&!used(g,'尊嫡')&&handCosts(g,seat).length)
      out.push(opt('skill:尊嫡','尊嫡 · 弃手牌判定助人',{k:'eastHonorHeir',seat}))
  },
  drawBonus:(g,seat)=>Number(owns(g,seat,428,'雅俊')),
  limit:(g,seat)=>seat===g.active&&g.turn.eastTalentLost?-1:0,
  contestBonus:(g,seat,id)=>g.turn.eastOpenCard===id&&owns(g,seat,411,'明伐')?2:0,
  prohibit:(g,from,to)=>from===g.active&&from!==to&&!!g.turn.eastOpenLost,
  loss(g,seat,id,zone){
    if(zone==='hand'&&g.players[seat].flags.eastOpen===id)delete g.players[seat].flags.eastOpen
  },
  use(g,c,before,after){
    if(c.respondOnly)return
    const {from,playId,targets}=c,sole=targets.length===1?targets[0]:undefined
    if(c.conversion&&c.name==='杀'&&playId!=null)(g.turn.eastConverted??={})[playId]=true
    if(sole!=null&&sole!==from&&playId!=null){
      if(owns(g,sole,403,'持节'))before.push({k:'eastSeal',seat:sole,playId})
      if(g.players[sole].hp>0&&g.players[sole].hp<g.players[from].hp)
        for(const seat of order(g,g.active))if(seat!==from&&seat!==sole&&owns(g,seat,421,'请决'))
          before.push({k:'eastInvite',seat,from,to:sole,playId})
    }
    if(ruleFor(c.name)?.type==='延时')return
    for(const [seat,p] of g.players.entries()){
      const guess=p.flags.eastSidi?.[from]
      if(guess==null)continue
      delete p.flags.eastSidi[from]
      if(sole===guess&&owns(g,seat,435,'司敌')&&playId!=null)
        before.push({k:'eastEnemyHit',seat,to:sole,from,playId})
    }
    if(owns(g,from,435,'司敌'))after.push({k:'eastEnemy',seat:from})
  },
  death(g,seat){
    delete g.players[seat].flags.eastSidi
    for(const p of g.players)if(p.flags.eastSidi)
      for(const key of Object.keys(p.flags.eastSidi))if(Number(key)===seat||p.flags.eastSidi[key]===seat)delete p.flags.eastSidi[key]
  },
  status(g,seat,privateView,add){
    const f=g.players[seat].flags
    if(f.eastTug||g.active===seat&&g.turn.eastTug)add({id:'eastTug',label:'引裾',tone:'negative',detail:'跳过下一次出牌和弃牌。'})
    if(f.eastOpen!=null)add({id:'eastOpen',label:'明伐',value:label(g,f.eastOpen),detail:'下次出牌阶段开始可用此牌拼点。'})
    if(f.eastFestival!=null)add({id:'eastFestival',label:'奉节',value:g.players[f.eastFestival].name,detail:'每个结束阶段按该角色体力调整手牌数。'})
    if(privateView&&f.eastSidi&&Object.keys(f.eastSidi).length)add({id:'eastSidi',label:'司敌',detail:Object.keys(f.eastSidi).map(k=>g.players[Number(k)].name+' → '+g.players[f.eastSidi[k]].name).join('，')})
  },
  handle(g,t){
    const {seat,to,from,card,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'startTurn':
        delete p.flags.eastFestival
        return false
      case 'turnPreparation':return prepareCourt(g,t)
      case 'play':return playCourt(g,t)
      case 'endPhase':return endCourt(g,t)
      case 'discardPhase':return g.active===seat&&!!g.turn.eastTug
      case 'drawPhase':
        if(!p.flags.eastSkipNext||g.turn.skipDraw)return false
        delete p.flags.eastSkipNext
        return true
      case 'cardPrepareOne':return oppress(g,t)
      case 'cardSlashDefend':
        if(!t.eastImperious)return false
        targetResult(g,t.playId,t.targetKey,'prevented','御严取消杀',to)
        return true
      case 'useFinish':
        if(g.turn.eastChanges)delete g.turn.eastChanges[playId]
        if(g.turn.eastConverted)delete g.turn.eastConverted[playId]
        return false
      case 'cardSlashGroup':case 'cardInstallDelayed':case 'cardCounter':case 'cardEquip':case 'heal':case 'duel':return adjustTarget(g,t)
      case 'eastTug':
        chooseSeat(g,seat,'引裾','指定一名其他角色',targetsOf(g,seat),{k:'eastTugCommit',seat})
        break
      case 'eastTugCommit':{
        spend(g,'引裾')
        mark(g,seat,'引裾',to)
        const skip={k:'eastTugSkip',seat:to}
        if(canSlash(g,to,seat,[],true))push(g,{k:'response',name:'杀',seat:to,from:seat,useSlashTo:seat,ignoreSlashDistance:true,prompt:'引裾 · 对其出杀，否则下回合跳过出牌和弃牌',
          success:[{k:'cardFollowSlash',from:to,to:seat}],failure:[skip]})
        else push(g,skip)
        break
      }
      case 'eastTugSkip':p.flags.eastTug=true;break
      case 'eastSeal':
        if(!g.turn.eastSeal?.[seat]&&p.alive)offer(g,seat,'持节',[{k:'eastSealJudge',seat,playId}])
        break
      case 'eastSealJudge':
        ;(g.turn.eastSeal??={})[seat]=true
        push(g,{k:'judge',seat,then:{k:'eastSealResult',seat,playId,judgeName:'持节'}})
        break
      case 'eastSealResult':
        if(card!=null&&(t.judgeRank??g.cards[card].rank)>6)changeOne(g,playId,seat,'持节')
        break
      case 'eastOpenShow':
        chooseCard(g,seat,'明伐','亮出下回合的拼点牌',p.hand,{k:'eastOpenSet',seat})
        break
      case 'eastOpenSet':
        mark(g,seat,'明伐')
        reveal(g,'show','明伐',[card],{seat})
        p.flags.eastOpen=card
        break
      case 'eastTalent':
        chooseCard(g,seat,'雅俊','用本回合新得的手牌拼点',freshHands(g,seat),{k:'eastStartDuel',seat,name:'雅俊'})
        break
      case 'eastStartDuel':
        chooseSeat(g,seat,t.name,'与谁拼点',otherHands(g,seat),{...t,k:'eastStartCompare'})
        break
      case 'eastStartCompare':
        if(!p.hand.includes(card)||!g.players[to].hand.length)break
        mark(g,seat,t.name,to)
        if(t.name==='明伐')g.turn.eastOpenCard=card
        push(g,{k:'fireContestPick',name:t.name,seat,to,picker:to,first:card,after:{k:'eastCompareResult',name:t.name,seat,to}})
        break
      case 'eastCompareResult':
        delete g.turn.eastOpenCard
        if(t.name==='明伐'){
          if(!t.won){g.turn.eastOpenLost=true;g.turn.mobileOnlySelf=true;break}
          push(g,{k:'eastRank',seat,rank:g.cards[t.first].rank-1})
          if(g.players[to].alive)chooseZone(g,seat,to,'明伐',{k:'eastTakeLinked',seat},'he')
        }else if(t.won)chooseCard(g,seat,'雅俊','选择一张拼点牌置顶',[t.first,t.second].filter(i=>g.discard.includes(i)),{k:'eastTopCommit',seat})
        else g.turn.eastTalentLost=true
        break
      case 'eastRank':gainMatching(g,seat,i=>g.cards[i].rank===t.rank);break
      case 'eastArsenal':
        chooseSeat(g,seat,'戎备','为谁补足空置装备栏',canArm(g,seat),{k:'eastArsenalStart',seat})
        break
      case 'eastArsenalStart':
        p.flags.eastArm=true
        mark(g,seat,'戎备',to)
        push(g,...freeSlots(g,to).map(type=>({k:'eastEquipType',seat:to,type})))
        break
      case 'eastEquipType':{
        if(!p.alive||!freeSlots(g,seat).includes(t.type))break
        const id=randomFrom(g,g.pile.filter(i=>typeOf(g,i)===t.type))
        if(id!=null)push(g,{k:'cardCommit',from:seat,costs:[id],chosen:[],name:g.cards[id].name})
        break
      }
      case 'eastHonorHeir':
        chooseCard(g,seat,'尊嫡','弃一张手牌并判定',handCosts(g,seat),{k:'eastHeirWho',seat})
        break
      case 'eastHeirWho':
        chooseSeat(g,seat,'尊嫡','指定受益者',order(g,seat),{k:'eastHeirJudge',seat,card})
        break
      case 'eastHeirJudge':
        spend(g,'尊嫡')
        mark(g,seat,'尊嫡',to)
        push(g,{k:'judge',seat,then:{k:'eastHeirResult',seat,to,judgeName:'尊嫡'}})
        discard(g,card)
        break
      case 'eastHeirResult':
        if(card==null||!g.players[to].alive)break
        if(!red(g,card,seat))draw(g,to,3)
        else if(movableCards(g).length)askMove(g,to,'尊嫡',true)
        break
      case 'eastFestival':
        chooseSeat(g,seat,'奉节','指定一人作为参照',targetsOf(g,seat),{k:'eastFestivalSet',seat},false)
        break
      case 'eastFestivalSet':
        mark(g,seat,'奉节',to)
        p.flags.eastFestival=to
        break
      case 'eastFestivalAdjust':{
        if(!p.alive||!g.players[to].alive)break
        const hp=Math.max(0,g.players[to].hp)
        if(p.hand.length<hp)draw(g,seat,Math.max(0,Math.min(4,hp)-p.hand.length))
        else if(p.hand.length>hp)push(g,{k:'packDiscard',seat,n:p.hand.length-hp,name:'奉节',handOnly:true})
        break
      }
      case 'eastInvite':
        if(acceptSurvey(g,seat,from))offer(g,seat,'请决',[{k:'draw',seat,n:1},{...t,k:'eastInviteContest'}])
        break
      case 'eastInviteContest':
        p.flags.eastInviteRound=g.round
        if(p.hand.length&&g.players[from].hand.length)
          push(g,{k:'fireContestPick',seat,picker:seat,to:from,name:'请决',after:{...t,k:'eastInviteResult'}})
        break
      case 'eastInviteResult':
        changeOne(g,playId,to,'请决',t.won?undefined:seat)
        break
      case 'eastJudgeDebate':
        chooseSeat(g,seat,'直辩','选择拼点目标',otherHands(g,seat),{k:'eastJudgeChallenge',seat})
        break
      case 'eastJudgeChallenge':
        push(g,{k:'fireContestStart',seat,to,name:'直辩',after:{k:'eastJudgeRewards',seat,to}})
        break
      case 'eastJudgeRewards':debateRewards(g,t);break
      case 'eastSkipNext':p.flags.eastSkipNext=true;break
      case 'eastEnemy':
        if(!p.alive)break
        chooseSeat(g,seat,'司敌','秘密指定谁的下张牌',unassigned(g,seat),{k:'eastEnemyGuess',seat})
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastEnemyGuess':
        chooseSeat(g,seat,'司敌','预测其唯一目标',order(g,seat),{k:'eastEnemySet',seat,source:to})
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastEnemySet':
        ;(p.flags.eastSidi??={})[t.source]=to
        break
      case 'eastEnemyHit':
        if(!p.alive)break
        mark(g,seat,'司敌',to)
        if(to===seat)draw(g,seat,1)
        else ask(g,seat,'司敌 · 预测命中',[
          opt('cancel-card','取消此牌，无人濒死时伤害使用者',{...t,k:'eastEnemyCancel'}),
          opt('draw','摸两张',{k:'draw',seat,n:2}),
        ],{skill:'司敌'})
        break
      case 'eastEnemyCancel':
        changeOne(g,playId,to,'司敌')
        if(!g.players.some(v=>v.alive&&v.hp<=0))push(g,{k:'damage',from:seat,to:from,name:'司敌',n:1})
        break
      default:return false
    }
    return true
  },
}
