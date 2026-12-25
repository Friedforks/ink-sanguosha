import type {Game,Task} from '../../../types'
import {ask,discard,draw,log,moveToHand,opt,order,push,red} from '../../../shared'
import {reveal} from '../../../reveals'
import {toggleChain} from '../../../military'
import {targetResult} from '../../../resolution'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {canDiscard,cardKind,chooseBatch,gainMatching,mark,ownPhase,precede,selectCards,slashTargets,spend,survey,used,usedKind} from './common'

const signs=['荧惑守心','荧惑守心','白虹贯日','五星连珠']
const signDetails=['下个准备阶段弃一张手牌。','下个准备阶段弃一张手牌。','下一回合少出一张杀并跳过弃牌阶段。','下一回合多摸两张并多一次出杀。']
function shield(g:Game,t:Task,n:number){
  const {to}=t
  const helper=order(g,g.active).find(i=>!t.eastProtectors?.includes(i)&&i!==to&&owns(g,i,414,'舍裔')&&
    g.players[i].hp>g.players[to].hp&&g.players[i].flags.eastProtectionRound!==g.round&&cardsOf(g,i).length>=g.players[i].hp)
  if(helper===undefined)return false
  const next={...t,eastProtectors:[...t.eastProtectors??[],helper]}
  ask(g,helper,'舍裔 · 交给'+g.players[to].name+'至少'+g.players[helper].hp+'张牌，防止'+n+'点伤害？',[
    opt('invoke','发动舍裔',{k:'eastShelter',seat:helper,to,next}),opt('pass','放弃',next),
  ],{skill:'舍裔',selectedSeats:[to]})
  return true
}
function firstPhase(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],f=p.flags
  if(!p.alive||t.eastRaid)return false
  const steps:Task[]=[]
  if(f.eastSign!=null){
    g.turn.eastSign=f.eastSign
    delete f.eastSign
    if(g.turn.eastSign<2)steps.push({k:'packDiscard',seat,n:1,handOnly:true,name:'星卜'})
  }
  if(owns(g,seat,419,'知命'))steps.push({k:'eastKnow',seat})
  if(owns(g,seat,425,'躁厉')&&f.eastRage>0)steps.push({k:'eastTemper',seat})
  return precede(g,t,'eastRaid',steps)
}
function finishPhase(g:Game,t:Task){
  const {seat}=t
  if(!g.players[seat].alive||t.eastRaid)return false
  const jobs:Task[]=[]
  if(g.turn.eastKnown>=2&&owns(g,seat,413,'博名'))jobs.push({k:'draw',seat,n:1})
  if(owns(g,seat,414,'天音'))jobs.push({k:'eastSounds',seat})
  if(owns(g,seat,419,'星卜'))jobs.push({k:'eastReadSky',seat})
  return precede(g,t,'eastRaid',jobs)
}
function recognize(g:Game,seat:number,to:number,card:number){
  const p=g.players[seat],other=g.players[to],kind=cardKind(g,card)
  if(!other.alive||!owns(g,seat,413,'恶荐')||p.flags.eastBad?.includes(to)||
    !cardsOf(g,to).some(i=>i!==card&&cardKind(g,i)===kind))return
  ;(p.flags.eastBad??=[]).push(to)
  mark(g,seat,'恶荐',to)
  const options=[opt('hurt','受到一点伤害',{k:'damage',from:seat,to,n:1,name:'恶荐'})]
  if(cardsOf(g,to).every(i=>cardKind(g,i)!==kind||canDiscard(g,to).includes(i)))
    options.push(opt('discard','展示手牌并弃光'+kind+'牌',{k:'eastKnownDiscard',seat:to,kind}))
  ask(g,to,'恶荐 · 你另有同类牌',options,{skill:'恶荐'})
}
const oldHand=(g:Game,seat:number,ids:number[])=>ownPhase(g,seat)&&owns(g,seat,425,'躁厉')&&ids.some(i=>
  g.players[seat].hand.includes(i)&&!g.turn.eastFresh?.[seat]?.includes(i))
function provoke(g:Game,seat:number){
  const n=(g.turn.eastAssault??0)+1
  const options=[opt('life','失去 '+n+' 点体力',{k:'eastAdvance',seat,n})]
  if(canDiscard(g,seat).length>=n)options.push(opt('discard','弃置 '+n+' 张牌',{k:'eastAdvance',seat,n,discard:true}))
  ask(g,seat,'峻攻 · 选择代价',[...options,opt('pass','放弃')],{skill:'峻攻'})
}
function equalStrength(g:Game,t:Task){
  const {from,to}=t.strike
  if(t.eastEqual||from===to||g.players[from].hp!==g.players[to].hp)return false
  return precede(g,t,'eastEqual',[from,to].filter(i=>owns(g,i,426,'等力')).map(seat=>({k:'eastEqual',seat})))
}
export const raidersRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,413,'博名')&&(g.turn.eastKnown??0)<2&&cardsOf(g,seat).length)
      out.push(opt('skill:博名','博名 · 赠牌（本阶段还可 '+(2-(g.turn.eastKnown??0))+' 次）',{k:'eastKnown',seat}))
    if(owns(g,seat,423,'奋命')&&!used(g,'奋命'))
      out.push(opt('skill:奋命','奋命 · 连环一人或取其一张牌',{k:'eastBind',seat}))
    if(owns(g,seat,426,'峻攻')&&!g.turn.eastAdvanceHit&&slashTargets(g,seat,true).length)
      out.push(opt('skill:峻攻','峻攻 · 远程出杀，代价 '+((g.turn.eastAssault??0)+1),{k:'eastProvoke',seat}))
  },
  defend:shield,
  gain(g,seat,ids){
    if(!owns(g,seat,425,'躁厉')&&!owns(g,seat,428,'雅俊'))return
    const map=g.turn.eastFresh??={}
    ;(map[seat]??=[]).push(...ids)
  },
  blocked:oldHandBlocked,
  response(g,req,opts){
    if(!ownPhase(g,req.seat)||!owns(g,req.seat,425,'躁厉'))return
    for(let i=opts.length-1;i>=0;i--)if(opts[i].next.some(t=>t.ids&&oldHand(g,req.seat,t.ids)))opts.splice(i,1)
  },
  drawBonus:(g,seat)=>g.active===seat&&g.turn.eastSign===3?2:0,
  slashBonus:(g,seat)=>g.active===seat?(g.turn.eastSign===3?1:g.turn.eastSign===2?-1:0)+Number(ownPhase(g,seat)&&used(g,'毅烈杀')):0,
  use(g,c){
    const f=g.players[c.from].flags
    if(owns(g,c.from,425,'躁厉')&&c.ids.some(i=>g.players[c.from].hand.includes(i)))
      f.eastRage=Math.min(4,(f.eastRage??0)+1)
    if(c.from===g.active&&!c.respondOnly&&owns(g,c.from,414,'天音'))
      (g.turn.eastSounds??={})[usedKind(c.name)]=true
    if(g.turn.eastAdvancePending===c.from&&c.name==='杀'&&!c.respondOnly){
      g.turn.eastAdvancePlay=c.playId
      delete g.turn.eastAdvancePending
    }
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    const sign=f.eastSign??(g.active===seat?g.turn.eastSign:undefined)
    if(sign!=null)add({id:'eastSign',label:'星卜',value:signs[sign],detail:signDetails[sign]})
    if(f.eastRage)add({id:'eastRage',label:'厉',value:f.eastRage,detail:'回合开始移除并弃牌换牌。超过两枚时再失去一点体力。'})
    if(g.active===seat&&g.turn.eastYilieDraw)add({id:'eastYilie',label:'毅烈',detail:'本回合杀被闪抵消后摸一张。'})
    if(g.active===seat&&g.turn.eastAssault)add({id:'eastAdvance',label:'峻攻',value:g.turn.eastAssault,detail:g.turn.eastAdvanceHit?'已命中，本回合失效。':'本回合每发动一次，后续代价加一。'})
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':return firstPhase(g,t)
      case 'playPhase':
        if(!g.turn.skipPlay)delete g.turn.eastKnown
        return false
      case 'play':
        if(!owns(g,seat,423,'毅烈')||used(g,'毅烈时机'))return false
        spend(g,'毅烈时机')
        return precede(g,t,'eastYilie',[{k:'eastYilie',seat}])
      case 'discardPhase':
        return g.active===seat&&g.turn.eastSign===2
      case 'packAfterDiscard':
        if(!p.alive||!owns(g,seat,419,'知命'))return false
        return precede(g,t,'eastKnow',[{k:'eastKnow',seat}])
      case 'endPhase':return finishPhase(g,t)
      case 'cardPrepareOne':return equalStrength(g,t)
      case 'cardDodged':
        if(t.from===g.active&&g.turn.eastYilieDraw&&owns(g,t.from,423,'毅烈'))push(g,{k:'draw',seat:t.from,n:1})
        return false
      case 'forestSourceDamage':
        if(t.playId!=null&&t.playId===g.turn.eastAdvancePlay&&t.from===g.active)g.turn.eastAdvanceHit=true
        return false
      case 'eastKnown':
        chooseCard(g,seat,'博名','选择一张牌',cardsOf(g,seat),{k:'eastKnownTo',seat})
        break
      case 'eastKnownTo':
        chooseSeat(g,seat,'博名','交给哪位角色',targetsOf(g,seat),{k:'eastKnownGift',seat,card})
        break
      case 'eastKnownGift':
        if(!cardsOf(g,seat).includes(card))break
        g.turn.eastKnown=(g.turn.eastKnown??0)+1
        mark(g,seat,'博名',to)
        push(g,{k:'eastRecognize',seat,to,card})
        moveToHand(g,to,card)
        break
      case 'eastRecognize':recognize(g,seat,to,card);break
      case 'eastKnownDiscard':
        if(p.hand.length)reveal(g,'show','恶荐',p.hand.slice(),{seat})
        for(const id of cardsOf(g,seat))if(cardKind(g,id)===t.kind)discard(g,id)
        break
      case 'eastShelter':{
        const ids=cardsOf(g,seat)
        chooseBatch(g,seat,'舍裔',ids,p.hp,ids.length,{k:'eastShelterGive',seat,to,next:t.next},[],false)
        break
      }
      case 'eastShelterGive':
        p.flags.eastProtectionRound=g.round
        mark(g,seat,'舍裔',to)
        targetResult(g,t.next.playId,t.next.targetKey,'prevented','舍裔防止伤害',to)
        for(const id of t.picks)moveToHand(g,to,id)
        break
      case 'eastSounds':
        mark(g,seat,'天音')
        for(const k of ['基本','锦囊','装备'])if(!g.turn.eastSounds?.[k])gainMatching(g,seat,i=>cardKind(g,i)===k)
        break
      case 'eastKnow':
        mark(g,seat,'知命')
        draw(g,seat,1)
        chooseCard(g,seat,'知命','可以将一张牌置顶',cardsOf(g,seat),{k:'eastTopCommit',seat})
        break
      case 'eastReadSky':
        offer(g,seat,'星卜',[{k:'eastStars',seat}])
        break
      case 'eastStars':{
        const ids=survey(g,seat,3,'星卜'),sign=ids.filter(i=>red(g,i)).length
        if(!ids.length)break
        reveal(g,'show','星卜',ids,{seat,note:signs[sign]})
        for(const id of ids)discard(g,id,'move')
        chooseSeat(g,seat,'星卜',signs[sign]+' · '+signDetails[sign],targetsOf(g,seat),{k:'eastStarsSet',seat,sign})
        break
      }
      case 'eastStarsSet':
        g.players[to].flags.eastSign=t.sign
        log(g,g.players[to].name+' 获得星卜 · '+signs[t.sign]+'。')
        break
      case 'eastYilie':
        ask(g,seat,'毅烈 · 选择收益',[
          opt('slash','此阶段多用一次杀',{k:'eastYilieSet',seat,slash:true}),
          opt('draw','本回合杀被闪抵消后摸牌',{k:'eastYilieSet',seat,draw:true}),
          opt('both','失去一点体力，取得两项',{k:'eastYilieSet',seat,slash:true,draw:true}),
          opt('pass','放弃'),
        ],{skill:'毅烈'})
        break
      case 'eastYilieSet':
        mark(g,seat,'毅烈')
        if(t.slash)spend(g,'毅烈杀')
        if(t.draw)g.turn.eastYilieDraw=true
        if(t.slash&&t.draw)push(g,{k:'loseHp',to:seat,n:1})
        break
      case 'eastBind':
        chooseSeat(g,seat,'奋命','选择体力不高于你的角色',order(g,seat).filter(i=>g.players[i].hp<=p.hp),{k:'eastBindEffect',seat})
        break
      case 'eastBindEffect':
        spend(g,'奋命')
        mark(g,seat,'奋命',to)
        if(!g.players[to].flags.chained)toggleChain(g,to)
        else if(seat===to)chooseCard(g,seat,'奋命','取一张牌',cardsOf(g,seat),{k:'moveHand',to:seat},false)
        else chooseZone(g,seat,to,'奋命',{k:'eastTakeLinked',seat},'he')
        break
      case 'eastTakeLinked':
        if(cardsOf(g,to).includes(card))moveToHand(g,seat,card)
        break
      case 'eastTemper':{
        const n=p.flags.eastRage,ids=canDiscard(g,seat)
        p.flags.eastRage=0
        mark(g,seat,'躁厉',undefined,n)
        chooseBatch(g,seat,'躁厉',ids,0,ids.length,{k:'eastTemperPay',seat,n},[],false)
        break
      }
      case 'eastTemperPay':
        push(g,{k:'discard',cards:t.picks},{k:'draw',seat,n:t.n+t.picks.length},...(t.n>2?[{k:'loseHp',to:seat,n:1}]:[]))
        break
      case 'eastProvoke':provoke(g,seat);break
      case 'eastAdvance':{
        const next={k:'eastAdvanceTarget',seat,n:t.n}
        if(t.discard)selectCards(g,seat,'峻攻',canDiscard(g,seat),t.n,next)
        else push(g,next)
        break
      }
      case 'eastAdvanceTarget':
        chooseSeat(g,seat,'峻攻','指定杀的目标',slashTargets(g,seat,true,t.picks),{k:'eastAdvancePay',seat,picks:t.picks,n:t.n})
        break
      case 'eastAdvancePay':
        mark(g,seat,'峻攻',to)
        g.turn.eastAssault=t.n
        push(g,t.picks?{k:'discard',cards:t.picks}:{k:'loseHp',to:seat,n:t.n},{k:'eastAdvanceStrike',seat,to})
        break
      case 'eastAdvanceStrike':
        if(!p.alive||!g.players[to].alive)break
        g.turn.eastAdvancePending=seat
        push(g,{k:'eastStrike',seat,to,name:'峻攻',long:true},{k:'eastAdvanceClear'})
        break
      case 'eastAdvanceClear':delete g.turn.eastAdvancePending;break
      case 'eastEqual':offer(g,seat,'等力',[{k:'draw',seat,n:1}]);break
      default:return false
    }
    return true
  },
}
function oldHandBlocked(g:Game,seat:number,_name:string,ids:number[]){return oldHand(g,seat,ids)}
