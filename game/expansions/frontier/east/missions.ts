import type {Game,Task} from '../../../types'
import {addToEquip,ask,discard,draw,effectiveSuit,label,moveToHand,nextSeat,opt,order,push,red,remove,skill} from '../../../shared'
import {playable} from '../../../cards'
import {targetResult} from '../../../resolution'
import {chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {wineForbidden} from '../../limit-fame-warriors'
import {jileiLocked} from '../../mobile-council'
import {contestRank} from '../../mobile-debate'
import {disabled} from '../../thunder'
import {grant,off} from '../west/core'
import {owns} from '../helpers'
import type {FrontierRules} from '../contract'
import {canDiscard,cardKind,gainMatching,isSlash,mark,ownPhase,precede,randomFrom,returnTop,spend,survey,typeOf,used,viewHand} from './common'

const talismans={黑桃:'紫微',梅花:'后土',红桃:'玉清',方块:'勾陈'}
const kinds=['基本','锦囊','装备']
const seals=(g:Game,seat:number):string[]=>g.players[seat].flags.eastSeals??[]
const hasSeal=(g:Game,seat:number,seal:string)=>owns(g,seat,349,'真仪')&&seals(g,seat).includes(seal)
const marked=(g:Game,seat:number)=>targetsOf(g,seat).filter(to=>g.players[to].flags.eastSiege===seat)
const besieger=(g:Game,seat:number)=>owns(g,seat,332,'破围')&&!g.players[seat].flags.eastSiegeEnd
const challenge=(g:Game,seat:number)=>owns(g,seat,408,'除害')&&!g.players[seat].flags.eastTrialEnd
const duels=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节'))
const fresh=(g:Game,seat:number,id:number)=>!!g.turn.eastHonors?.[seat]?.includes(id)
const brew=(g:Game,seat:number)=>owns(g,seat,408,'乡害')?g.players[seat].hand.filter(id=>cardKind(g,id)==='装备'):[]
const discardHands=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>g.players[seat].hand.includes(i))

function spendSeal(g:Game,seat:number,seal:string){
  g.players[seat].flags.eastSeals=seals(g,seat).filter(n=>n!==seal)
  mark(g,seat,'真仪')
}
function resolveSiege(g:Game,seat:number,success:boolean){
  const p=g.players[seat]
  p.flags.eastSiegeEnd=success?'成功':'失败'
  for(const v of g.players)if(v.flags.eastSiege===seat)delete v.flags.eastSiege
  mark(g,seat,'破围')
  if(success){
    grant(g,seat,'神著')
    ;(p.flags.frSources??={}).神著='mobile:identity:332'
  }else{
    push(g,{k:'heal',to:seat,from:seat,n:1-p.hp},{k:'eastSiegeDisarm',seat})
  }
}
function moveSiege(g:Game,seat:number){
  const origins=marked(g,seat)
  if(!origins.length){resolveSiege(g,seat,true);return}
  // Compute all destinations first. Moving one mark must never overwrite an unprocessed mark.
  for(const i of origins)delete g.players[i].flags.eastSiege
  for(const i of origins){
    const dest=order(g,nextSeat(g,i)).find(s=>s!==seat)
    if(dest!=null)g.players[dest].flags.eastSiege=seat
  }
}
function prepareMissions(g:Game,t:Task){
  if(t.eastMissionStart||!g.players[t.seat].alive)return false
  const seat=t.seat,source=g.players[seat].flags.eastSiege,steps:Task[]=[]
  if(besieger(g,seat))moveSiege(g,seat)
  if(source!=null&&besieger(g,source))steps.push({k:'eastSiegeAsk',seat:source,to:seat})
  if(owns(g,seat,349,'点化')&&seals(g,seat).length)steps.push({k:'eastStargazeOffer',seat})
  t.eastMissionStart=true
  return precede(g,t,'eastMissionsOffered',steps)
}
function siegeAsk(g:Game,seat:number,to:number){
  const p=g.players[seat],v=g.players[to]
  if(!v.alive||v.flags.eastSiege!==seat||!besieger(g,seat))return
  const choices=discardHands(g,seat).map(card=>opt('card:'+card,'弃'+label(g,card)+'，伤其一点',{k:'eastSiegeAct',seat,to,card}))
  if(v.hp<=p.hp&&v.hand.length)choices.push(opt('take','拿走其一张手牌',{k:'eastSiegeAct',seat,to}))
  if(choices.length)ask(g,seat,'破围 · '+v.name,[...choices,opt('pass','放弃')],{skill:'破围',selectedSeats:[to]})
}
function settleTrial(g:Game,seat:number){
  if(!challenge(g,seat)||g.players[seat].equip.length<3)return
  const p=g.players[seat]
  p.flags.eastTrialEnd='成功'
  grant(g,seat,'彰名')
  ;(p.flags.frSources??={}).彰名='mobile:identity:408'
  off(g,seat,'乡害')
  mark(g,seat,'除害')
  if(p.hp<p.maxHp)push(g,{k:'heal',to:seat,from:seat,n:p.maxHp-p.hp})
}
function enlist(g:Game,seat:number){
  const occupied=g.players[seat].equip.map(id=>typeOf(g,id))
  const item=randomFrom(g,[...g.pile,...g.discard].filter(id=>
    cardKind(g,id)==='装备'&&!occupied.includes(typeOf(g,id))&&!disabled(g,seat,typeOf(g,id))))
  if(item==null)return
  remove(g,item)
  addToEquip(g,seat,item)
  mark(g,seat,'除害')
}
function honors(g:Game,seat:number,to:number){
  const card=randomFrom(g,g.players[to].hand)
  const lost=card!=null?cardKind(g,card):undefined
  if(card!=null)discard(g,card)
  mark(g,seat,'彰名',to)
  for(const kind of kinds)if(kind!==lost){
    const id=gainMatching(g,seat,i=>cardKind(g,i)===kind,true)
    if(id!=null)((g.turn.eastHonors??={})[seat]??=[]).push(id)
  }
}
function afterMissionHit(g:Game,t:Task){
  if(t.eastMissionHit)return false
  const {from,to}=t,steps:Task[]=[]
  delete g.players[to].flags.eastSiege
  if(from!=null&&from!==to&&g.players[from].alive){
    if(g.turn.eastTrialVictim===to&&ownPhase(g,from))steps.push({k:'eastEnlist',seat:from})
    if(owns(g,from,408,'彰名')&&!g.turn.eastHonored?.[from]){
      ;(g.turn.eastHonored??={})[from]=true
      steps.push({k:'eastHonors',seat:from,to})
    }
  }
  if(t.nature&&hasSeal(g,to,'勾陈'))steps.push({k:'eastSealOffer',seat:to})
  return precede(g,t,'eastMissionHit',steps)
}
function missionDamage(g:Game,t:Task){
  const {from,to}=t
  if(t.eastBeforeTrial||from==null||!g.players[to].alive)return false
  t.eastBeforeTrial=true
  if(!t.chain&&t.playId!=null&&g.turn.eastBlaze?.[t.playId]){
    t.eastBlazeId=t.playId
    if(g.players[to].flags.chained)t.n=(t.n??1)+1
  }
  if(!hasSeal(g,from,'玉清'))return false
  ask(g,from,'真仪 · 耗玉清判定，黑色则伤害加一',[
    opt('invoke','消耗玉清',{k:'eastPureJudge',seat:from,next:t}),
    opt('pass','放弃',t),
  ],{skill:'真仪',selectedSeats:[to]})
  return true
}
function offerSeal(g:Game,t:Task){
  const seat=order(g,g.active).find(i=>hasSeal(g,i,'紫微')&&!t.eastJudges?.includes(i))
  if(seat==null)return false
  const next={...t,eastJudges:[...(t.eastJudges??[]),seat]}
  ask(g,seat,'真仪 · 耗紫微改变判定结果，实体牌不变',[
    ...['黑桃','红桃'].map(suit=>opt('suit:'+suit,suit+'五',{k:'eastAlterJudge',seat,suit,next})),
    opt('pass','保持原判',next),
  ],{skill:'真仪',selectedSeats:[t.seat],revealed:[t.card]})
  return true
}
function reorder(g:Game,t:Task){
  const {seat,ids,top}=t
  if(ids.length<=1){returnTop(g,[...top,...ids]);return}
  ask(g,seat,'点化 · 依次选择牌堆顶的牌',[
    opt('keep','其余维持原顺序',{...t,top:[...top,...ids],ids:[]}),
    ...ids.map((i:number)=>opt('top:'+i,label(g,i),{...t,top:[...top,i],ids:ids.filter((j:number)=>i!==j)})),
  ],{skill:'点化',revealed:ids})
  g.decision!.privateToActor=true
}
function fireOffer(g:Game,t:Task){
  if(t.eastFireChoice||t.nature||t.chosen?.length||t.name&&t.name!=='杀'||!owns(g,t.from,367,'疬火'))return false
  const next={...t,eastFireChoice:true}
  ask(g,t.from,'疬火 · 是否改作火杀',[
    opt('fire','改为火杀',{...next,nature:'fire',conversion:'疬火'}),
    opt('normal','保留普通杀',next),
  ],{skill:'疬火'})
  return true
}
export const missionsRules:FrontierRules={
  options(g,seat,out){
    if(challenge(g,seat)&&!used(g,'除害')&&duels(g,seat).length)out.push(opt('skill:除害','除害 · 摸牌并拼点',{k:'eastTrialSelect',seat}))
    for(const id of brew(g,seat)){
      const index=out.findIndex(o=>o.id==='card:'+id)
      if(index!==-1)out.splice(index,1)
      if(playable(g,seat,'酒',[id]))out.push(opt('card:'+id,'乡害 · '+label(g,id)+' 作酒',{k:'cardSelect',from:seat,costs:[id],chosen:[],name:'酒',conversion:'乡害'}))
    }
  },
  response(g,t,out){
    const {seat}=t
    if(t.name!=='桃'||t.dyingSeat!==seat)return
    if(hasSeal(g,seat,'后土'))for(const id of g.players[seat].hand)if(!jileiLocked(g,seat,id))
      out.push(opt('earth:'+id,'真仪 · 消耗后土并以'+label(g,id)+'作桃',{k:'payResponse',req:t,skill:'真仪',ids:[id]}))
    if(!wineForbidden(g,seat))for(const id of brew(g,seat))if(!jileiLocked(g,seat,id))
      out.push(opt('wine:'+id,'乡害 · '+label(g,id)+' 作酒自救',{k:'payResponse',req:{...t,name:'酒'},skill:'乡害',ids:[id]}))
  },
  use(g,c,_,after){
    if(c.respondOnly)return
    const seat=c.from
    if(c.playId!=null&&c.ids.length===1&&owns(g,seat,408,'彰名')&&effectiveSuit(g,seat,c.ids[0])==='梅花')
      (g.turn.unanswerable??=[]).push(c.playId)
    if(c.name!=='杀')return
    if(c.nature==='fire'&&c.playId!=null&&owns(g,seat,367,'疬火')){
      ;(g.turn.eastBlaze??={})[c.playId]={n:0}
      after.push({k:'eastBlazeEnd',seat,playId:c.playId})
    }
    if(!c.conversion&&c.ids.length===1&&isSlash(g.cards[c.ids[0]].name)&&owns(g,seat,332,'神著'))
      after.push({k:'eastBoon',seat})
  },
  equip(g,seat){settleTrial(g,seat)},
  endPlay(g,_,steps){if(g.turn.eastTrialVictim!=null)steps.push({k:'eastTrialExpire'})},
  discarded(g,seat,id){
    if(seat==null||!owns(g,seat,349,'法箓'))return
    const suit=effectiveSuit(g,seat,id)
    if(suit==='无花色')return
    const symbol=talismans[suit]
    if(!seals(g,seat).includes(symbol)){
      ;(g.players[seat].flags.eastSeals??=[]).push(symbol)
      mark(g,seat,'法箓')
    }
  },
  contestBonus:(g,seat)=>g.turn.eastExorcist===seat?4-g.players[seat].equip.length:0,
  slashBonus:(g,seat)=>g.turn.eastBoon?.[seat]??0,
  blocked:(g,seat,name)=>!!g.turn.eastBoonStop?.[seat]&&isSlash(name),
  inRange:(g,from,to)=>g.turn.eastBesieged?.[from]===to,
  exempt:fresh,
  limit(g,seat){
    const free=g.players[seat].hand.filter(id=>fresh(g,seat,id)).length
    return free-targetsOf(g,seat).filter(i=>owns(g,i,408,'乡害')).length
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    const besiegerSeat=g.turn.eastBesieged?.[seat]
    if(besiegerSeat!=null)add({id:'eastBesieged',label:'破围',sourceSeat:besiegerSeat,value:g.players[besiegerSeat].name,
      detail:'本回合该角色视为在你的攻击范围内。'})
    if(f.eastSiege!=null)add({id:'eastSiege',label:'围',detail:g.players[f.eastSiege].name+'发动破围，受伤后移除。'})
    if(f.eastSiegeEnd)add({id:'eastSiegeEnd',label:'破围',value:f.eastSiegeEnd,detail:f.eastSiegeEnd==='成功'?'已获得神著。':'失去装备，使命已结束。'})
    if(f.eastTrialEnd)add({id:'eastTrialEnd',label:'除害',value:f.eastTrialEnd,detail:f.eastTrialEnd==='成功'?'已获得彰名，乡害失效。':'拼点未赢且点数过低。'})
    if(seals(g,seat).length)add({id:'eastSeals',label:'符',value:seals(g,seat).length,detail:'真仪可用 '+seals(g,seat).join('、')})
    if(g.turn.eastBoonStop?.[seat])add({id:'eastBoonStop',label:'神著',detail:'本回合不可再使用杀。'})
  },
  handle(g,t){
    const {seat,card,from,to,next,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const i of order(g,g.active)){
          if(besieger(g,i))for(const v of targetsOf(g,i))g.players[v].flags.eastSiege=i
          if(owns(g,i,349,'法箓'))g.players[i].flags.eastSeals=Object.values(talismans)
        }
        return false
      case 'turnPreparation':return prepareMissions(g,t)
      case 'afterDamage':{
        if(!t.eastBlazeCounted&&t.eastBlazeId!=null&&g.turn.eastBlaze?.[t.eastBlazeId]){
          g.turn.eastBlaze[t.eastBlazeId].n+=t.n
          t.eastBlazeCounted=true
        }
        return afterMissionHit(g,t)
      }
      case 'militaryChainHit':
        delete t.eastBeforeTrial
        return false
      case 'damage':return missionDamage(g,t)
      case 'endPhase':
        return owns(g,seat,349,'点化')&&seals(g,seat).length>0&&precede(g,t,'eastSageEnd',[{k:'eastStargazeOffer',seat}])
      case 'cardSelect':case 'cardCommit':case 'slash':case 'cardFollowTargets':case 'cardFollowCommit':
        return fireOffer(g,t)
      case 'cardPrepareOne':{
        const hit=t.strike
        if(hit.eastVowTried||!owns(g,hit.to,332,'笃烈')||g.players[hit.from].hp<=g.players[hit.to].hp)return false
        hit.eastVowTried=true
        mark(g,hit.to,'笃烈',hit.from)
        push(g,{k:'judge',seat:hit.to,then:{k:'eastVowResult',seat:hit.to,judgeName:'笃烈',next:t}})
        break
      }
      case 'eastVowResult':
        if(card!=null&&effectiveSuit(g,seat,card)==='红桃'){
          const hit=next.strike
          push(g,{...next.group,ready:[...next.group.ready,{...hit,k:'eastVowCancel'}]})
        }else push(g,next)
        break
      case 'eastVowCancel':
        targetResult(g,playId,t.targetKey,'prevented','笃烈取消目标',to)
        break
      case 'dying':
        if(g.players[to].hp>0||!besieger(g,to))return false
        push(g,t)
        resolveSiege(g,to,false)
        break
      case 'eastSiegeDisarm':
        for(const id of p.equip.slice())discard(g,id)
        break
      case 'eastSiegeAsk':siegeAsk(g,seat,to);break
      case 'eastSiegeAct':{
        ;(g.turn.eastBesieged??={})[to]=seat
        mark(g,seat,'破围',to)
        if(card!=null){
          discard(g,card)
          push(g,{k:'damage',from:seat,to,n:1,name:'破围'})
        }else{
          const id=randomFrom(g,g.players[to].hand)
          if(id!=null)moveToHand(g,seat,id)
        }
        break
      }
      case 'eastBoon':
        if(owns(g,seat,332,'神著'))ask(g,seat,'神著 · 杀已结算',[
          opt('extra','摸一张，本回合可再用一次杀',{k:'eastBoonDraw',seat,n:1}),
          opt('rest','摸三张，本回合不能再使用杀',{k:'eastBoonDraw',seat,n:3}),
        ],{skill:'神著'})
        break
      case 'eastBoonDraw':{
        mark(g,seat,'神著')
        const b=g.turn.eastBoon??={}
        if(t.n===1)b[seat]=(b[seat]??0)+1
        else (g.turn.eastBoonStop??={})[seat]=true
        draw(g,seat,t.n)
        break
      }
      case 'judged':return offerSeal(g,t)
      case 'payResponse':
        if(t.skill==='真仪')spendSeal(g,t.req.seat,'后土')
        return false
      case 'eastAlterJudge':
        spendSeal(g,seat,'紫微')
        push(g,{...next,judgeSuit:t.suit,judgeRank:5})
        break
      case 'eastPureJudge':
        spendSeal(g,seat,'玉清')
        push(g,{k:'judge',seat,then:{k:'eastPureResult',seat,next,judgeName:'真仪'}})
        break
      case 'eastPureResult':
        if(card!=null&&!red(g,card,seat))next.n=(next.n??1)+1
        push(g,next)
        break
      case 'eastSealOffer':
        if(hasSeal(g,seat,'勾陈'))offer(g,seat,'真仪',[{k:'eastSealLoot',seat}])
        break
      case 'eastSealLoot':
        spendSeal(g,seat,'勾陈')
        for(const kind of kinds)gainMatching(g,seat,i=>cardKind(g,i)===kind,true)
        break
      case 'eastStargazeOffer':
        if(p.alive&&seals(g,seat).length)offer(g,seat,'点化',[{k:'eastReadStars',seat}])
        break
      case 'eastReadStars':
        push(g,{k:'eastStarOrder',seat,top:[],ids:survey(g,seat,seals(g,seat).length,'点化')})
        break
      case 'eastStarOrder':reorder(g,t);break
      case 'eastBlazeEnd':{
        const n=Math.floor((g.turn.eastBlaze?.[playId]?.n??0)/2)
        if(g.turn.eastBlaze)delete g.turn.eastBlaze[playId]
        if(n&&p.alive)push(g,{k:'loseHp',to:seat,n,name:'疬火'})
        break
      }
      case 'eastTrialSelect':
        chooseSeat(g,seat,'除害','选择拼点对象',duels(g,seat),{k:'eastTrialBegin',seat})
        break
      case 'eastTrialBegin':
        spend(g,'除害')
        mark(g,seat,'除害',to)
        draw(g,seat,1)
        push(g,{k:'eastTrialContest',seat,to})
        break
      case 'eastTrialContest':
        if(p.alive&&p.hand.length&&duels(g,seat).includes(to)){
          g.turn.eastExorcist=seat
          push(g,{k:'fireContestPick',seat,to,picker:seat,name:'除害',after:{k:'eastTrialResult',seat,to}})
        }
        break
      case 'eastTrialResult':{
        const score=contestRank(g,seat,t.first)
        delete g.turn.eastExorcist
        if(t.won){
          g.turn.eastTrialVictim=to
          viewHand(g,seat,to,'除害',{k:'eastTrialLoot',seat,to})
        }else if(score<=6)p.flags.eastTrialEnd='失败'
        break
      }
      case 'eastTrialLoot':
        for(const kind of new Set(g.players[to].hand.map(i=>cardKind(g,i))))
          gainMatching(g,seat,i=>cardKind(g,i)===kind,true)
        break
      case 'eastEnlist':if(p.alive)enlist(g,seat);break
      case 'eastTrialExpire':delete g.turn.eastTrialVictim;break
      case 'eastHonors':if(p.alive)honors(g,seat,to);break
      default:return false
    }
    return true
  },
}
