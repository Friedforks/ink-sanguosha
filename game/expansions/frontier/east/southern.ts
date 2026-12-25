import type {Game,Task} from '../../../types'
import {addToEquip,ask,discard,draw,effectiveSuit,label,moveToHand,opt,order,push,remove} from '../../../shared'
import {acquiredGear,canSlash,inAttackRange,playable,targets} from '../../../cards'
import {reveal} from '../../../reveals'
import {targetResult} from '../../../resolution'
import {cardsOf,chooseCard,chooseSeat,targetsOf} from '../../choices'
import {disabled} from '../../thunder'
import {wineForbidden} from '../../limit-fame-warriors'
import {pile,storeCards} from '../west/core'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {changeOne} from './contests'
import {canDiscard,cardKind,mark,ownPhase,precede,randomFrom,selectCards,slashTargets,spend,typeOf,used} from './common'

const isOffense=(name:string)=>['杀','火杀','雷杀','火攻','决斗','南蛮入侵','万箭齐发','闪电','水淹七军','水淹七军·国'].includes(name)
const hasGrace=(g:Game,seat:number)=>!g.turn.eastGraceOff?.[seat]&&owns(g,seat,424,'芳踪')
const wen=(g:Game,seat:number,name:'椎锋'|'冲坚')=>owns(g,seat,420,name)&&g.players[seat].faction===(name==='椎锋'?'魏':'吴')
const tigerCount=(g:Game,seat:number)=>g.players.filter(v=>v.alive&&v.faction===g.players[seat].flags.eastTigerSide).length
const shell=(g:Game,seat:number)=>canDiscard(g,seat).filter(i=>cardKind(g,i)==='装备')
const lendTo=(g:Game,seat:number,id:number)=>targetsOf(g,seat).filter(i=>
  !disabled(g,i,typeOf(g,id))&&!g.players[i].equip.some(j=>typeOf(g,j)===typeOf(g,id)))
const retreatCosts=(g:Game,seat:number)=>canDiscard(g,seat).filter(id=>cardKind(g,id)==='基本')
const outfits=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].equip.length)
function southernStart(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],steps:Task[]=[]
  if(t.eastSouthPrepare||!p.alive)return false
  if(p.flags.eastTuition)steps.push({k:'eastTuitionDraw',seat})
  if(p.flags.eastCampCount&&owns(g,seat,415,'固营'))steps.push({k:'eastCampCost',seat})
  if(owns(g,seat,416,'邀虎')&&p.flags.eastTigerRound!==g.round)steps.push({k:'eastTigerSide',seat})
  for(const i of targetsOf(g,seat))if(owns(g,i,424,'嬉战'))steps.push({k:'eastPlayFight',seat:i,to:seat})
  if(owns(g,seat,416,'据土'))steps.push({k:'eastSoil',seat})
  return precede(g,t,'eastSouthPrepare',steps)
}
function welcomeTiger(g:Game,t:Task){
  if(used(g,'西川邀虎检查')||t.eastTigerCheck)return false
  const {seat}=t
  const steps=targetsOf(g,seat).filter(i=>owns(g,i,416,'邀虎')&&g.players[i].flags.eastTigerSide===g.players[seat].faction&&pile(g,i,'生').length)
    .map(i=>({k:'eastTigerGive',seat:i,to:seat}))
  if(!steps.length)return false
  spend(g,'西川邀虎检查')
  return precede(g,t,'eastTigerCheck',steps)
}
function enemyChallenge(g:Game,t:Task){
  const {seat,to}=t
  if(!g.players[to].alive||!owns(g,seat,420,'却敌'))return
  if((g.turn.eastRepel?.[seat]??0)>=1+(g.turn.eastRevenge?.[seat]??0))return
  const take=g.players[to].hand.length>0,costs=retreatCosts(g,seat),opts=[]
  if(take)opts.push(opt('take','获得一张手牌',{...t,k:'eastRepelResolve',take:true}))
  if(costs.length){
    opts.push(opt('damage','弃一张基本牌，本次伤害加一',{...t,k:'eastRepelCost'}))
    if(take)opts.push(opt('both','背水 · 减一点体力上限，执行两项',{...t,k:'eastRepelCost',take:true}))
  }
  if(opts.length)ask(g,seat,'却敌 · '+g.players[to].name,[...opts,opt('pass','放弃')],{skill:'却敌',selectedSeats:[to]})
}
function resolveEnemy(g:Game,t:Task){
  const {seat,to,card}=t,p=g.players[seat]
  const m=g.turn.eastRepel??={}
  m[seat]=(m[seat]??0)+1
  mark(g,seat,'却敌',to)
  if(card!=null){
    ;(g.turn.eastRepelHit??={})[t.playId]=to
    discard(g,card)
  }
  if(t.take){
    const id=randomFrom(g,g.players[to].hand)
    if(id!=null)moveToHand(g,seat,id)
    if(card!=null){
      p.maxHp--;p.hp=Math.min(p.hp,p.maxHp)
      if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
    }
  }
}
function southernDamage(g:Game,t:Task){
  if(t.playId==null||t.eastWenDamage||t.chain)return false
  if(g.turn.eastChiselIds?.[t.playId]===t.to&&t.name==='决斗'){
    g.turn.eastChiselOff=true
    targetResult(g,t.playId,t.targetKey,'prevented','椎锋防止伤害',t.to)
    return true
  }
  if(g.turn.eastRepelHit?.[t.playId]===t.to)t.n=(t.n??1)+1
  t.eastWenDamage=true
  return false
}
function southernHit(g:Game,t:Task){
  const {from,to}=t
  if(t.eastSouthHit||!g.players[to].alive)return false
  const steps:Task[]=[]
  if(from!=null&&t.playId!=null&&g.turn.eastChargeIds?.[t.playId]===from&&g.players[from].alive&&g.players[to].equip.length)
    steps.push({k:'eastChargeLoot',seat:from,to,n:t.n})
  if(owns(g,to,448,'抵诽')&&!g.turn.eastRebut?.[to]){
    const suit=t.card!=null&&(!t.physicals||t.physicals.length===1)?effectiveSuit(g,from??-1,t.card):null
    steps.push({k:'eastRebut',seat:to,suit})
  }
  return precede(g,t,'eastSouthHit',steps)
}
function camp(g:Game,t:Task){
  const {seat,card}=t,p=g.players[seat]
  if(!p.alive||!g.discard.includes(card)||g.turn.eastCamp?.[seat]||t.batch)return
  ;(g.turn.eastCamp??={})[seat]=true
  p.flags.eastCampCount=(p.flags.eastCampCount??0)+1
  mark(g,seat,'固营',g.active)
  const reclaim={k:'eastCampReturn',seat,card}
  if(!g.players[g.active]?.alive||!cardsOf(g,g.active).length)push(g,reclaim)
  else ask(g,g.active,'固营 · 令'+p.name+'收回失牌或随机给其一张',[
    opt('give','随机给牌',{k:'eastCampRandom',seat}),
    opt('return','让其收回'+label(g,card),reclaim),
  ],{skill:'固营'})
}
function chooseFight(g:Game,seat:number,to:number){
  const effects={黑桃:'对方用酒',红桃:'你用无中生有',梅花:'对其用铁索连环',方块:'对其用火杀'}
  ask(g,seat,'嬉战 · 弃牌并关闭本回合芳踪，或失去体力',[
    ...canDiscard(g,seat).flatMap(card=>{
      const suit=effectiveSuit(g,seat,card)
      return suit==='无花色'?[]:[opt('card:'+card,label(g,card)+' · '+effects[suit],{k:'eastPlayFightUse',seat,to,card})]
    }),
    opt('hp','失去一点体力',{k:'skillEvent',seat,to,name:'嬉战'},{k:'loseHp',to:seat,n:1,name:'嬉战'}),
  ],{skill:'嬉战'})
}
function teach(g:Game,seat:number){
  const p=g.players[seat],suits=[...new Set(p.hand.map(i=>effectiveSuit(g,seat,i)))]
  ask(g,seat,'严教 · 选择交出的全部同花色手牌',[
    ...suits.map(suit=>opt('suit:'+suit,suit+' · '+p.hand.filter(i=>effectiveSuit(g,seat,i)===suit).length+' 张',{k:'eastTuitionWho',seat,suit})),
    opt('pass','取消'),
  ],{skill:'严教'})
  g.decision!.privateToActor=true
}
export const southernRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,415,'睦阵')){
      if(!used(g,'睦阵赠牌')&&cardsOf(g,seat).length>=2&&outfits(g,seat).length)
        out.push(opt('skill:睦阵:give','睦阵 · 交两张牌换装备',{k:'eastFormation',seat}))
      if(!used(g,'睦阵置装')&&shell(g,seat).some(i=>lendTo(g,seat,i).length))
        out.push(opt('skill:睦阵:equip','睦阵 · 为别人装备，取手牌',{k:'eastFormationEquip',seat}))
    }
    if(wen(g,seat,'椎锋')&&(g.turn.eastChisel??0)<2&&!g.turn.eastChiselOff&&targets(g,seat,'决斗',[]).length)
      out.push(opt('skill:椎锋','椎锋 · 失去一点体力并决斗',{k:'eastChisel',seat}))
    if(wen(g,seat,'冲坚'))for(const id of shell(g,seat)){
      if(playable(g,seat,'酒',[id]))out.push(opt('chargeWine:'+id,'冲坚 · '+label(g,id)+' 作酒',{k:'cardCommit',from:seat,name:'酒',costs:[id],chosen:[],conversion:'冲坚'}))
      if(playable(g,seat,'杀',[id])&&slashTargets(g,seat,true,[id]).length)
        out.push(opt('chargeSlash:'+id,'冲坚 · '+label(g,id)+' 作杀',{k:'cardSelect',from:seat,name:'杀',costs:[id],chosen:[],conversion:'冲坚'}))
    }
    if(owns(g,seat,448,'严教')&&p.hand.length&&!used(g,'严教'))
      out.push(opt('skill:严教','严教 · 交出同花色手牌并造成伤害',{k:'eastTuition',seat}))
  },
  response(g,t,out){
    if(!wen(g,t.seat,'冲坚')||!['杀','桃'].includes(t.name))return
    const wine=t.name==='桃'
    if(wine&&(t.dyingSeat!==t.seat||wineForbidden(g,t.seat)))return
    for(const id of shell(g,t.seat)){
      if(t.handLocked&&g.players[t.seat].hand.includes(id))continue
      if(!wine&&t.useSlashTo!=null&&!canSlash(g,t.seat,t.useSlashTo,[id],true))continue
      out.push(opt('charge:'+id,'冲坚 · '+label(g,id)+' 作'+(wine?'酒':'杀'),{k:'payResponse',req:wine?{...t,name:'酒'}:t,ids:[id],skill:'冲坚'}))
    }
  },
  use(g,c,before,after){
    const {from,name,ids,playId,targets}=c
    if(from!==g.active&&ids.length===1&&owns(g,from,415,'固营')&&!g.turn.eastCamp?.[from])
      after.push({k:'eastCamp',seat:from,card:ids[0]})
    if(c.respondOnly||playId==null)return
    if(name==='杀'||name==='决斗'){
      if(targets.length===1&&targets[0]!==from&&owns(g,from,420,'却敌'))
        before.push({k:'eastRepel',seat:from,to:targets[0],playId})
      if(c.conversion==='椎锋')(g.turn.eastChiselIds??={})[playId]=from
      if(c.conversion==='冲坚')(g.turn.eastChargeIds??={})[playId]=from
    }
    if(name==='南蛮入侵'&&g.players.some((_,i)=>owns(g,i,424,'象阵'))){
      ;(g.turn.eastElephants??={})[playId]={}
      for(const i of order(g,g.active))if(owns(g,i,424,'象阵')){
        if(targets.includes(i))before.push({k:'eastElephantBlock',seat:i,playId})
        after.push({k:'eastElephantDraw',seat:i,playId})
      }
    }
    if(isOffense(name)&&ownPhase(g,from))
      for(const i of targets)if(g.turn.eastTigerTax?.[i]===from)before.push({k:'eastTigerTax',seat:from,to:i,playId})
  },
  event(g,e){
    if(e.type==='damage'&&e.from!=null&&e.playId!=null&&g.turn.eastElephants?.[e.playId])g.turn.eastElephants[e.playId].source=e.from
  },
  discarded(g,seat,id){
    if(seat==null||seat===g.active||g.turn.eastCamp?.[seat]||!owns(g,seat,415,'固营'))return
    const pending=g.stack.at(-1)
    if(pending?.k==='eastCamp'&&pending.seat===seat)pending.batch=true
    else push(g,{k:'eastCamp',seat,card:id})
  },
  limit:(g,seat)=>owns(g,seat,416,'怀璧')&&(g.players[seat].role==='主公'||g.players[seat].flags.frLord)?tigerCount(g,seat):0,
  freeRange:(g,seat,_to,name,ids)=>name==='杀'&&ids.length===1&&wen(g,seat,'冲坚')&&cardKind(g,ids[0])==='装备',
  prohibit(g,from,to,name){
    if(from===to||!isOffense(name))return false
    return (hasGrace(g,from)&&ownPhase(g,from)||hasGrace(g,to))&&inAttackRange(g,from,to)
  },
  endPlay(g,seat,steps){
    if(g.turn.eastTigerTax||g.turn.eastChisel||g.turn.eastChiselOff)steps.push({k:'eastSoilEnd',seat})
  },
  death(g,seat,killer){
    if(killer!=null&&killer!==seat&&owns(g,killer,420,'仇决'))push(g,{k:'eastVengeance',seat:killer})
  },
  status(g,seat,_,add){
    const f=g.players[seat].flags
    if(f.eastTigerSide)add({id:'eastTigerSide',label:'邀虎',value:f.eastTigerSide,detail:'该势力有'+tigerCount(g,seat)+'人。每名成员出牌阶段开始时领取生并选择出杀或接受约束。'})
    if(f.eastTuition)add({id:'eastTuition',label:'严教',value:f.eastTuition,detail:'下个回合开始补摸这些牌。'})
    if(f.eastCampCount)add({id:'eastCampCount',label:'固营',value:f.eastCampCount,detail:'下一准备阶段弃置这些数量的牌。'})
    if(g.turn.eastGraceOff?.[seat])add({id:'eastGraceOff',label:'芳踪失效',detail:'持续到本回合结束。'})
    if(g.turn.eastTigerTax?.[seat]!=null)add({id:'eastTigerTax',label:'邀虎',value:g.players[g.turn.eastTigerTax[seat]].name,detail:'其用伤害牌指定你时须给你两张牌，否则取消目标。'})
  },
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':{
        if(t.eastWenSide)return false
        const steps=order(g,g.active).filter(i=>owns(g,i,420,'却敌')&&!g.players[i].flags.eastWenSide)
          .map(seat=>({k:'eastWenSide',seat}))
        return precede(g,t,'eastWenSide',steps)
      }
      case 'turnPreparation':return southernStart(g,t)
      case 'play':return welcomeTiger(g,t)
      case 'endPhase':
        if(hasGrace(g,seat)&&!t.eastFlower)return precede(g,t,'eastFlower',[{k:'eastFlowerRefill',seat}])
        return false
      case 'damage':return southernDamage(g,t)
      case 'afterDamage':return southernHit(g,t)
      case 'cardPrepareOne':
        if(g.turn.eastChargeIds?.[t.strike.playId]===t.strike.from)t.strike.ignoreArmor=true
        return false
      case 'useFinish':
        if(g.turn.eastChiselIds)delete g.turn.eastChiselIds[t.playId]
        if(g.turn.eastChargeIds)delete g.turn.eastChargeIds[t.playId]
        if(g.turn.eastRepelHit)delete g.turn.eastRepelHit[t.playId]
        if(g.turn.eastElephants)delete g.turn.eastElephants[t.playId]
        return false
case 'eastCamp':camp(g,t);break
      case 'eastCampRandom':{
        const id=randomFrom(g,cardsOf(g,g.active))
        if(id!=null)moveToHand(g,seat,id)
        break
      }
      case 'eastCampReturn':{
        if(!g.discard.includes(card))break
        moveToHand(g,seat,card)
        const use=acquiredGear(g,seat,card)
        if(use)push(g,use)
        break
      }
      case 'eastCampCost':
        push(g,{k:'packDiscard',seat,n:p.flags.eastCampCount,name:'固营'})
        delete p.flags.eastCampCount
        break
      case 'eastFormation':
        chooseSeat(g,seat,'睦阵','选择装备的主人',outfits(g,seat),{k:'eastFormationGive',seat})
        break
      case 'eastFormationGive':
        selectCards(g,seat,'睦阵',cardsOf(g,seat),2,{k:'eastFormationPaid',seat,to})
        break
      case 'eastFormationPaid':
        spend(g,'睦阵赠牌')
        mark(g,seat,'睦阵',to)
        push(g,{k:'eastFormationTake',seat,to})
        for(const id of t.picks)moveToHand(g,to,id)
        break
      case 'eastFormationTake':
        if(p.alive)chooseCard(g,seat,'睦阵','获得一张装备',g.players[to].equip,{k:'moveHand',to:seat},false)
        break
      case 'eastFormationEquip':
        chooseCard(g,seat,'睦阵','选择要置入的装备',shell(g,seat).filter(i=>lendTo(g,seat,i).length),{k:'eastFormationTo',seat})
        break
      case 'eastFormationTo':
        chooseSeat(g,seat,'睦阵','选择装备接收者',lendTo(g,seat,card),{k:'eastFormationInstall',seat,card})
        break
      case 'eastFormationInstall':
        spend(g,'睦阵置装')
        mark(g,seat,'睦阵',to)
        push(g,{k:'eastFormationHand',seat,to})
        remove(g,card);addToEquip(g,to,card)
        break
      case 'eastFormationHand':{
        const id=randomFrom(g,g.players[to].hand)
        if(id!=null&&p.alive)moveToHand(g,seat,id)
        break
      }
      case 'eastTigerSide':{
        const sides=[...new Set(order(g,seat).map(i=>g.players[i].faction))]
        ask(g,seat,'邀虎 · 选择本轮势力',sides.map(side=>opt('side:'+side,side,{k:'eastTigerSet',seat,side})),{skill:'邀虎'})
        break
      }
      case 'eastTigerSet':
        mark(g,seat,'邀虎')
        p.flags.eastTigerSide=t.side
        p.flags.eastTigerRound=g.round
        break
      case 'eastSoil':{
        const n=tigerCount(g,seat)
        mark(g,seat,'据土')
        push(g,{k:'draw',seat,n:n+1},{k:'eastSoilPick',seat,n})
        for(const id of [...pile(g,seat,'生')])moveToHand(g,seat,id)
        break
      }
      case 'eastSoilPick':
        if(p.alive&&t.n>0)selectCards(g,seat,'据土',cardsOf(g,seat),Math.min(cardsOf(g,seat).length,t.n),{k:'eastSoilStore',seat},[],false)
        break
      case 'eastSoilStore':storeCards(g,seat,'生',t.picks);break
      case 'eastTigerGive':{
        const id=randomFrom(g,pile(g,seat,'生'))
        if(id==null||!p.alive||!g.players[to].alive)break
        mark(g,seat,'邀虎',to)
        push(g,{k:'eastTigerWho',seat,to})
        moveToHand(g,to,id)
        break
      }
      case 'eastTigerWho':{
        const legal=targetsOf(g,to).filter(i=>inAttackRange(g,to,i))
        if(!legal.length)push(g,{k:'eastTigerDue',seat,to})
        else chooseSeat(g,seat,'邀虎','指定其出杀目标',legal,{k:'eastTigerOrder',seat,actor:to},false)
        break
      }
      case 'eastTigerOrder':
        push(g,{k:'response',seat:t.actor,name:'杀',from:seat,useSlashTo:to,prompt:'邀虎 · 对'+g.players[to].name+'使用杀，或本阶段攻击邀虎者须额外交牌',
          success:[{k:'cardFollowSlash',from:t.actor,to}],failure:[{k:'eastTigerDue',seat,to:t.actor}]})
        break
      case 'eastTigerDue':(g.turn.eastTigerTax??={})[seat]=to;break
      case 'eastTigerTax':{
        if(!p.alive||!g.players[to].alive)break
        if(cardsOf(g,seat).length<2){changeOne(g,t.playId,to,'邀虎');break}
        const opts=cardsOf(g,seat).filter(i=>i!==t.first).map(id=>opt('card:'+id,label(g,id),
          t.first==null?{...t,first:id}:{k:'moveHand',to,cards:[t.first,id]}))
        opts.push(opt('pass','取消这个目标',{k:'eastTigerStop',to,playId:t.playId}))
        ask(g,seat,'邀虎 · 给两张牌或取消目标',opts,{skill:'邀虎',selectedCards:t.first==null?[]:[t.first]})
        break
      }
      case 'eastTigerStop':changeOne(g,t.playId,to,'邀虎');break
      case 'eastSoilEnd':
        delete g.turn.eastTigerTax
        delete g.turn.eastChisel
        delete g.turn.eastChiselOff
        break
      case 'eastWenSide':
        ask(g,seat,'文鸯 · 选择本局势力',[
          opt('side:魏','魏 · 椎锋',{k:'eastWenChosen',seat,side:'魏'}),
          opt('side:吴','吴 · 冲坚',{k:'eastWenChosen',seat,side:'吴'}),
        ])
        break
      case 'eastWenChosen':
        p.faction=t.side
        p.flags.eastWenSide=true
        break
      case 'eastChisel':
        chooseSeat(g,seat,'椎锋','失去一点体力，选择决斗目标',targets(g,seat,'决斗',[]),{k:'eastChiselPay',seat})
        break
      case 'eastChiselPay':
        g.turn.eastChisel=(g.turn.eastChisel??0)+1
        push(g,{k:'loseHp',to:seat,n:1,name:'椎锋'},{k:'eastChiselDuel',seat,to})
        break
      case 'eastChiselDuel':
        if(p.alive&&g.players[to].alive)push(g,{k:'cardCommit',from:seat,name:'决斗',costs:[],chosen:[to],conversion:'椎锋'})
        break
      case 'eastRepel':enemyChallenge(g,t);break
      case 'eastRepelCost':
        chooseCard(g,seat,'却敌','弃置一张基本牌',retreatCosts(g,seat),{...t,k:'eastRepelResolve'})
        break
      case 'eastRepelResolve':resolveEnemy(g,t);break
      case 'eastChargeLoot':
        if(p.alive&&t.n>0&&g.players[to].equip.length)chooseCard(g,seat,'冲坚','获得对方的装备',g.players[to].equip,
          {...t,k:'eastChargeGain'},false)
        break
      case 'eastChargeGain':
        push(g,{k:'eastChargeLoot',seat,to,n:t.n-1})
        moveToHand(g,seat,card)
        break
      case 'eastVengeance':{
        if(!p.alive)break
        mark(g,seat,'仇决')
        p.maxHp++
        draw(g,seat,2)
        const m=g.turn.eastRevenge??={}
        m[seat]=(m[seat]??0)+1
        break
      }
      case 'eastPlayFight':
        if(p.alive&&g.players[to].alive)chooseFight(g,seat,to)
        break
      case 'eastPlayFightUse':{
        const suit=effectiveSuit(g,seat,card)
        ;(g.turn.eastGraceOff??={})[seat]=true
        mark(g,seat,'嬉战',to)
        push(g,{k:'eastPlayFightResolve',seat,to,suit})
        discard(g,card)
        break
      }
      case 'eastPlayFightResolve':{
        if(!p.alive||!g.players[to].alive)break
        const common={k:'cardCommit',costs:[],conversion:'嬉战'}
        if(t.suit==='黑桃'&&!wineForbidden(g,to))push(g,{...common,name:'酒',from:to,chosen:[]})
        if(t.suit==='红桃')push(g,{...common,name:'无中生有',from:seat,chosen:[]})
        if(t.suit==='梅花'&&targets(g,seat,'铁索连环',[]).includes(to))
          push(g,{...common,name:'铁索连环',from:seat,chosen:[to]})
        if(t.suit==='方块'&&canSlash(g,seat,to,[],true))
          push(g,{k:'slash',name:'杀',nature:'fire',from:seat,to,physicals:[],conversion:'嬉战'})
        break
      }
      case 'eastFlowerRefill':
        if(p.alive&&p.hand.length<order(g,seat).length){
          mark(g,seat,'芳踪')
          draw(g,seat,order(g,seat).length-p.hand.length)
        }
        break
      case 'eastElephantBlock':
        mark(g,seat,'象阵')
        changeOne(g,t.playId,seat,'象阵')
        break
      case 'eastElephantDraw':{
        const source=g.turn.eastElephants?.[t.playId]?.source
        if(p.alive&&source!=null)push(g,{k:'draw',seat,n:1},{k:'draw',seat:source,n:1})
        break
      }
      case 'eastRebut':{
        ;(g.turn.eastRebut??={})[seat]=true
        mark(g,seat,'抵诽')
        const show={k:'eastRebutShow',seat,suit:t.suit}
        const opts=[opt('draw','摸一张',{k:'draw',seat,n:1},show)]
        for(const id of canDiscard(g,seat))opts.push(opt('card:'+id,'弃置'+label(g,id),{k:'discard',card:id},show))
        ask(g,seat,'抵诽 · 调整后亮出手牌',opts,{skill:'抵诽'})
        break
      }
      case 'eastRebutShow':
        if(p.hand.length)reveal(g,'show','抵诽',p.hand.slice(),{seat})
        if(!p.hand.some(i=>effectiveSuit(g,seat,i)===t.suit))push(g,{k:'heal',from:seat,to:seat,n:1})
        break
      case 'eastTuition':teach(g,seat);break
      case 'eastTuitionWho':
        chooseSeat(g,seat,'严教','交牌并造成一点伤害',targetsOf(g,seat),{k:'eastTuitionPay',seat,suit:t.suit})
        break
      case 'eastTuitionPay':{
        const ids=p.hand.filter(i=>effectiveSuit(g,seat,i)===t.suit)
        if(!ids.length)break
        mark(g,seat,'严教',to)
        spend(g,'严教')
        p.flags.eastTuition=(p.flags.eastTuition??0)+ids.length
        push(g,{k:'damage',from:seat,to,n:1,name:'严教'})
        for(const id of ids)moveToHand(g,to,id)
        break
      }
      case 'eastTuitionDraw':
        draw(g,seat,p.flags.eastTuition)
        delete p.flags.eastTuition
        break
      default:return false
    }
    return true
  },
}
