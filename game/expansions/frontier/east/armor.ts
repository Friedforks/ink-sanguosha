import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,moveToHand,opt,order,push,red,skill} from '../../../shared'
import {attackRange,canSlash,playable,targets} from '../../../cards'
import {currentPlay,targetResult} from '../../../resolution'
import {ruleFor} from '../../../military'
import {wineForbidden} from '../../limit-fame-warriors'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {addArmor,armorCost} from '../armor'
import {grant} from '../west/core'
import type {FrontierRules,FrontierUse} from '../contract'
import {owns} from '../helpers'
import {canDiscard,cardKind,event,gainMatching,mark,ownPhase,precede,randomFrom,selectCards,slashTargets,spend,typeOf,used} from './common'

const armed=(g:Game,seat:number)=>g.players[seat].equip.some(i=>typeOf(g,i)==='武器')
const mounts=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>cardKind(g,i)==='装备')
const strong=(g:Game,seat:number)=>ownPhase(g,seat)&&!!g.turn.eastMight
const weaponPool=(g:Game)=>g.players.flatMap(p=>p.equip.filter(i=>typeOf(g,i)==='武器'))
const discardHand=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>g.players[seat].hand.includes(i))
const redSlash=(g:Game,from:number,ids:number[])=>ids?.length>0&&ids.every(id=>red(g,id,from))
const quietTrick=(name:string)=>ruleFor(name)?.type==='锦囊'&&!['火攻','决斗','南蛮入侵','万箭齐发','水淹七军','水淹七军·国','奇正相生'].includes(name)
function prepareArm(g:Game,t:Task){
  const {seat}=t,f=g.players[seat].flags
  if(t.eastArmPrepare||!g.players[seat].alive)return false
  if(owns(g,seat,436,'势敌')){
    f.eastYang=true
    mark(g,seat,'势敌')
  }
  if(!f.eastRiver&&owns(g,seat,442,'渡江')&&f.frontierArmor>=3){
    f.eastRiver=true
    grant(g,seat,'夺荆')
    ;(f.frSources??={}).夺荆='mobile:identity:442'
    mark(g,seat,'渡江')
  }
  return false
}
function endArm(g:Game,t:Task){
  if(t.eastArmEnding)return false
  const {seat}=t,p=g.players[seat]
  if(!p.alive)return false
  if(owns(g,seat,436,'势敌')){
    p.flags.eastYang=false
    mark(g,seat,'势敌')
  }
  if(p.flags.eastMightWait!=null&&p.flags.eastMightWait!==g.turns)delete p.flags.eastMightWait
  if(owns(g,seat,443,'节钺'))return precede(g,t,'eastArmEnding',[{k:'eastAegis',seat}])
  return false
}
function prepareStrike(g:Game,t:Task){
  const s=t.strike,{from,to}=s
  if(strong(g,from))s.ignoreArmor=true
  if(owns(g,from,436,'势敌')&&g.players[from].flags.eastYang&&s.black||
    owns(g,to,436,'势敌')&&!g.players[to].flags.eastYang&&redSlash(g,from,s.physicals))s.unavoidable=true
  if(t.eastJing||!skill(g,from,'夺荆')||!(g.players[from].flags.frontierArmor>0)||from===to)return false
  const next={...t,eastJing:true}
  ask(g,from,'夺荆 · 失去一点护甲，无视防具并取走一张手牌',[
    opt('invoke','发动夺荆',{k:'eastJing',seat:from,to,next}),
    opt('pass','保留护甲',next),
  ],{skill:'夺荆',selectedSeats:[to]})
  return true
}
function afterInjury(g:Game,t:Task){
  const {from,to}=t,steps:Task[]=[]
  if(t.eastArmInjury||!g.players[to].alive)return false
  const armor=t.n-(t.hpLost??t.n)
  if(armor>0&&!g.players[to].flags.frontierArmor)
    for(const seat of targetsOf(g,to))if(owns(g,seat,443,'狭援')&&g.players[seat].flags.eastAidRound!==g.round)
      steps.push({k:'eastSaveArmor',seat,to,armor})
  if(from!=null&&from!==to&&t.name==='杀'&&armed(g,to)&&g.players[from].alive&&owns(g,to,438,'异勇')){
    const ids:number[]=(t.physicals??[]).filter((i:number)=>g.table.includes(i))
    if(ids.length&&canSlash(g,to,from,ids,true))steps.push({k:'eastRiposte',seat:to,to:from,ids})
  }
  return precede(g,t,'eastArmInjury',steps)
}
function addTokens(g:Game,c:FrontierUse,after:Task[]){
  const seat=c.from,p=g.players[seat]
  const slash=c.name==='杀'
  const name=slash?'掠影':'莺舞'
  if(!owns(g,seat,440,name)||(!slash&&!quietTrick(c.name)))return
  if(ownPhase(g,seat)&&owns(g,seat,440,'掠影')){
    const usage=g.turn.eastStaves??={}
    const n=Math.min(2-(usage[name]??0),c.targets.filter(i=>!slash||i!==seat).length)
    if(n>0){
      usage[name]=(usage[name]??0)+n
      p.flags.eastRod=(p.flags.eastRod??0)+n
      mark(g,seat,name,undefined,n)
    }
  }
  after.push({k:'eastRodSpend',seat,name,slash})
}
function armorPayment(g:Game,seat:number){
  const f=g.players[seat].flags,usedA=used(g,'克己弃牌'),usedB=used(g,'克己体力')
  if(f.eastRiver&&(usedA||usedB))return []
  const options=[]
  if(!usedA&&discardHand(g,seat).length)options.push(opt('discard','弃一张手牌，获得一点护甲',{k:'eastDisciplineCost',seat}))
  if(!usedB&&g.players[seat].hp>0)options.push(opt('hp','失去一点体力，获得两点护甲',{k:'eastDisciplinePay',seat}))
  return options
}
export const armorRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,436,'骑射'))for(const id of mounts(g,seat)){
      if(playable(g,seat,'酒',[id]))out.push(opt('qishe:'+id,'骑射 · '+label(g,id)+' 作酒',{k:'cardCommit',name:'酒',from:seat,costs:[id],chosen:[],conversion:'骑射'}))
    }
    if(owns(g,seat,438,'擅械')&&!used(g,'擅械')&&(g.pile.some(i=>typeOf(g,i)==='武器')||weaponPool(g).length))
      out.push(opt('skill:擅械','擅械 · 获得一张武器',{k:'eastSeekWeapon',seat}))
    if(owns(g,seat,442,'克己')&&armorPayment(g,seat).length)
      out.push(opt('skill:克己','克己 · 以手牌或体力取得护甲',{k:'eastDiscipline',seat}))
    if(owns(g,seat,446,'扬威')&&g.players[seat].flags.eastMightWait==null&&!used(g,'扬威'))
      out.push(opt('skill:扬威','扬威 · 摸二并强化本阶段的杀',{k:'eastMightBegin',seat}))
  },
  response(g,t,out){
    const {seat,from,name}=t
    if(name==='桃'&&t.dyingSeat===seat&&owns(g,seat,436,'骑射')&&!wineForbidden(g,seat)){
      for(const id of mounts(g,seat))if(!t.handLocked||g.players[seat].equip.includes(id))
        out.push(opt('qishe:'+id,'骑射 · '+label(g,id)+' 作酒自救',{k:'payResponse',req:{...t,name:'酒'},ids:[id],skill:'骑射'}))
    }
    if(name==='桃'&&g.players[seat].hp>0&&owns(g,seat,442,'克己'))
      for(let i=out.length-1;i>=0;i--)if(out[i].next.some(s=>s.k==='payResponse'&&s.req?.name==='桃'))out.splice(i,1)
    if(name!=='闪'||from==null||!owns(g,from,438,'擅械')||!['杀','火杀','雷杀'].includes(currentPlay(g,t.playId)?.name??''))return
    const limit=2*attackRange(g,from)
    for(let i=out.length-1;i>=0;i--){
      const ids=out[i].next.find(v=>v.k==='payResponse')?.ids
      if(ids?.length!==1||g.cards[ids[0]].rank<=limit)out.splice(i,1)
    }
  },
  blocked:(g,seat,name)=>name==='桃'&&g.players[seat].hp>0&&owns(g,seat,442,'克己'),
  endPlay(g,_,steps){
    if(g.turn.eastMight||g.turn.eastJingSlash||g.turn.eastStaves)steps.push({k:'eastArmorEnd'})
  },
  limit(g,seat){
    if(owns(g,seat,436,'骑射'))return g.players[seat].equip.length
    if(owns(g,seat,442,'克己'))return g.players[seat].flags.frontierArmor??0
    return 0
  },
  distance(g,from,to){
    let n=0
    if(owns(g,from,436,'势敌')&&g.players[from].flags.eastYang)n--
    if(owns(g,to,436,'势敌')&&!g.players[to].flags.eastYang)n++
    return n
  },
  freeRange:(g,from,_,name)=>name==='杀'&&strong(g,from),
  slashBonus:(g,seat)=>Number(strong(g,seat))+(ownPhase(g,seat)?g.turn.eastJingSlash??0:0),
  freeSlash:(g,from,costs)=>g.turn.eastRiposte?.seat===from&&costs.length>0&&costs.every(i=>g.turn.eastRiposte.ids.includes(i)),
  use(g,c,_before,after){if(!c.respondOnly)addTokens(g,c,after)},
  defend(g,t,n){
    const {from,to}=t
    if(t.eastRemit||from==null||from===to||!g.players[to].equip.length||!owns(g,from,436,'义释'))return false
    const next={...t,eastRemit:true}
    ask(g,from,'义释 · 减少一点伤害，取得一件装备',[
      ...g.players[to].equip.map(card=>opt('card:'+card,label(g,card),{k:'eastRemit',seat:from,to,card,n,next})),
      opt('pass','保留伤害',next),
    ],{skill:'义释',selectedSeats:[to]})
    return true
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(owns(g,seat,436,'势敌'))add({id:'eastYang',label:'势敌',value:f.eastYang?'阳':'阴',detail:f.eastYang?'距离减一，黑杀不可响应。':'别人到你距离加一，不能响应别人的红杀。'})
    if(f.eastRod)add({id:'eastRod',label:'椎',value:f.eastRod,detail:'满两枚时，掠影或莺舞消耗两枚，摸牌并可追击。'})
    if(f.eastRiver)add({id:'eastRiver',label:'渡江',detail:'已获夺荆，克己每阶段限选一项。'})
    if(strong(g,seat))add({id:'eastMight',label:'威',detail:'本阶段多出一次杀，无距离限制且无视防具。'})
    else if(f.eastMightWait!=null)add({id:'eastMightWait',label:'扬威失效',detail:'到下一个自己的结束阶段恢复。'})
  },
  handle(g,t){
    const {seat,to,from,card,next}=t,p=g.players[seat]
    switch(t.k){
      case 'eastArmorEnd':
        delete g.turn.eastMight
        delete g.turn.eastJingSlash
        delete g.turn.eastStaves
        break
      case 'turnPreparation':return prepareArm(g,t)
      case 'endPhase':return endArm(g,t)
      case 'cardPrepareOne':return prepareStrike(g,t)
      case 'afterDamage':return afterInjury(g,t)
      case 'damage':{
        if(t.eastShowForce||t.name!=='杀'||!owns(g,to,446,'耀武'))return false
        const steps:Task[]=redSlash(g,from,t.physicals)?
          from!=null&&g.players[from].alive?[{k:'fameMight',seat:to,from}]:[]:
          [event(to,'耀武'),{k:'draw',seat:to,n:1}]
        return precede(g,t,'eastShowForce',steps)
      }
      case 'eastRemit':
        mark(g,seat,'义释',to)
        if(t.n>1)push(g,{...next,n:t.n-1})
        else targetResult(g,next.playId,next.targetKey,'prevented','义释防止伤害',to)
        if(g.players[to].equip.includes(card))moveToHand(g,seat,card)
        break
      case 'eastSeekWeapon':
        spend(g,'擅械')
        mark(g,seat,'擅械')
        if(gainMatching(g,seat,i=>typeOf(g,i)==='武器')==null){
          const id=randomFrom(g,weaponPool(g))
          if(id!=null)moveToHand(g,seat,id)
        }
        break
      case 'eastRiposte':
        if(p.alive&&g.players[to].alive&&t.ids.every((id:number)=>g.table.includes(id)))
          offer(g,seat,'异勇',[{...t,k:'eastRiposteTake'}])
        break
      case 'eastRiposteTake':
        push(g,{...t,k:'eastRiposteUse'})
        for(const id of t.ids)moveToHand(g,seat,id)
        break
      case 'eastRiposteUse':
        if(!p.alive||!t.ids.every((i:number)=>p.hand.includes(i))||!canSlash(g,seat,to,t.ids,true))break
        g.turn.eastRiposte={seat,ids:t.ids}
        push(g,{k:'cardCommit',name:'杀',from:seat,costs:t.ids,chosen:[to],conversion:'异勇',soulBonus:armed(g,to)?0:1},{k:'eastRiposteFinish'})
        break
      case 'eastRiposteFinish':delete g.turn.eastRiposte;break
case 'eastRodSpend':
        if(!p.alive||!(p.flags.eastRod>=2))break
        p.flags.eastRod-=2
        mark(g,seat,t.name)
        push(g,{k:'draw',seat,n:1},{...t,k:'eastRodUse'})
        break
      case 'eastRodUse':{
        if(!p.alive)break
        const name=t.slash?'过河拆桥':'杀'
        const ids=t.slash?targets(g,seat,name,[]):slashTargets(g,seat)
        chooseSeat(g,seat,t.name,'视为使用'+name,ids,{k:'eastRodTarget',seat,name,skill:t.name})
        break
      }
      case 'eastRodTarget':
        if(t.name==='杀')push(g,{k:'eastStrike',seat,to,name:t.skill})
        else push(g,{k:'cardCommit',name:t.name,from:seat,chosen:[to],costs:[],conversion:t.skill})
        break
      case 'eastDiscipline':
        ask(g,seat,'克己 · 选择代价',[...armorPayment(g,seat),opt('pass','放弃')],{skill:'克己'})
        break
      case 'eastDisciplineCost':
        chooseCard(g,seat,'克己','弃一张手牌',discardHand(g,seat),{k:'eastDisciplinePay',seat})
        break
      case 'eastDisciplinePay':
        mark(g,seat,'克己')
        if(card==null){
          spend(g,'克己体力')
          push(g,{k:'loseHp',to:seat,n:1,name:'克己'},{k:'eastArmorAdd',seat,n:2})
        }else{
          spend(g,'克己弃牌')
          push(g,{k:'eastArmorAdd',seat,n:1})
          discard(g,card)
        }
        break
      case 'eastArmorAdd':addArmor(g,seat,t.n);break
      case 'eastJing':{
        mark(g,seat,'夺荆',to)
        armorCost(g,seat,1)
        if(ownPhase(g,seat))g.turn.eastJingSlash=(g.turn.eastJingSlash??0)+1
        push(g,{...next,strike:{...next.strike,ignoreArmor:true}})
        const id=randomFrom(g,g.players[to].hand)
        if(id!=null)moveToHand(g,seat,id)
        break
      }
      case 'eastSaveArmor':
        if(p.alive&&g.players[to].alive&&p.flags.eastAidRound!==g.round)
          selectCards(g,seat,'狭援',discardHand(g,seat),2,{...t,k:'eastArmorRegain'})
        break
      case 'eastArmorRegain':
        mark(g,seat,'狭援',to)
        p.flags.eastAidRound=g.round
        push(g,{k:'eastArmorAdd',seat:to,n:t.armor})
        for(const id of t.picks)discard(g,id)
        break
      case 'eastAegis':
        chooseSeat(g,seat,'节钺','令一人获得一点护甲',targetsOf(g,seat),{k:'eastAegisGrant',seat})
        break
      case 'eastAegisGrant':
        mark(g,seat,'节钺',to)
        addArmor(g,to,1)
        chooseCard(g,to,'节钺','可交给'+p.name+'一张牌',cardsOf(g,to),{k:'moveHand',to:seat})
        break
      case 'eastMightBegin':
        spend(g,'扬威')
        mark(g,seat,'扬威')
        g.turn.eastMight=true
        p.flags.eastMightWait=g.turns
        draw(g,seat,2)
        break
      default:return false
    }
    return true
  },
}
