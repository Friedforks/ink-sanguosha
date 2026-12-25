import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,log,moveToHand,opt,order,push,shuffled,takeTop} from '../../../shared'
import {canSlash,targets} from '../../../cards'
import {ruleFor,toggleChain} from '../../../military'
import {cardsOf,chooseCard,chooseSeat,targetsOf} from '../../choices'
import {movable} from '../../mountain'
import {chooseZone} from '../../picks'
import {pile,storeCards} from '../west/core'
import {owns} from '../helpers'
import type {FrontierRules} from '../contract'
import {canDiscard,chooseBatch,chooseMany,mark,movableCards,precede,returnTop,spend,survey,typeOf,used} from './common'

const matching={卧龙:'卧龙诸葛亮',凤雏:'庞统',水镜:'司马徽',玄剑:'徐庶'}
type Relic=keyof typeof matching
const relics=Object.keys(matching) as Relic[]
const isPresent=(g:Game,name:string)=>g.players.some(p=>p.alive&&p.hero===name)
const hungry=(g:Game,to:number)=>g.players[to].judge.some(i=>(g.players[to].flags.delayedAs?.[i]??g.cards[i].name)==='兵粮寸断')
const hermit=(g:Game,seat:number)=>owns(g,seat,312,'隐世')
const reliefTargets=(g:Game,seat:number,source:number)=>targetsOf(g,seat).filter(i=>i!==source&&
  canDiscard(g,i).some(id=>canSlash(g,i,source,[id])))
function relicEffect(g:Game,seat:number,relic:Relic){
  const enhanced=isPresent(g,matching[relic]),all=order(g,seat)
  if(relic==='卧龙'||relic==='凤雏'){
    const valid=relic==='卧龙'?all:all.filter(i=>!g.players[i].flags.chained)
    chooseMany(g,seat,'评才',valid,1,(relic==='卧龙'?1:3)+Number(enhanced),{k:'eastRelicTargets',seat,relic})
  }else if(relic==='水镜'){
    const opts=movableCards(g).filter(({owner,card})=>g.players[owner].equip.includes(card)&&(enhanced||typeOf(g,card)==='防具'))
      .map(({owner,card})=>opt('card:'+card,g.players[owner].name+' · '+label(g,card),{k:'eastMirror',seat,owner,card}))
    if(opts.length)ask(g,seat,'评才 · 水镜移动装备',[...opts,opt('pass','放弃')],{skill:'评才'})
  }else chooseSeat(g,seat,'评才','玄剑令其摸牌并回复',all,{k:'eastRelicHeal',seat,enhanced})
}
function dust(g:Game,t:Task){
  const {seat,relic,spots}=t
  if(!spots.length){relicEffect(g,seat,relic);return}
  const opts=spots.map((s:string)=>opt('wipe:'+s,'擦去'+s+'灰尘',{...t,spots:spots.filter((i:string)=>i!==s)}))
  ask(g,seat,'评才 · '+relic+'，擦净剩余 '+spots.length+' 处即可生效',[...opts,opt('pass','停止擦拭，本次无效果')],{skill:'评才'})
}
function copyPage(g:Game,t:Task){
  const {seat,ids}=t,drawn=survey(g,seat,1,'整经')
  const duplicate=drawn.length&&ids.some((i:number)=>g.cards[i].name===g.cards[drawn[0]].name)
  if(duplicate)returnTop(g,drawn)
  const pages=duplicate?ids:[...ids,...drawn]
  if(!pages.length)return
  const finish={k:'eastCloseBook',seat,ids:pages}
  if(duplicate||!drawn.length||pages.length===4){push(g,finish);return}
  ask(g,seat,'整经 · '+pages.map((i:number)=>label(g,i)).join('、')+'。同名则收卷，至多四张。',[
    opt('read','再翻一页',{...t,ids:pages}),opt('done','现在收卷',finish),
  ],{skill:'整经',revealed:pages})
  g.decision!.privateToActor=true
}
function famineTargets(g:Game,seat:number){
  return targetsOf(g,seat).filter(i=>targets(g,seat,'决斗',[]).includes(i)||
    hungry(g,i)||targets(g,seat,'兵粮寸断',[],true).includes(i))
}
function challenge(g:Game,seat:number,to:number){
  const opts=[]
  if(hungry(g,to)||targets(g,seat,'兵粮寸断',[],true).includes(to))
    opts.push(opt('grain','围城断粮',{k:'eastGuess',seat,to,plan:'grain'}))
  if(targets(g,seat,'决斗',[]).includes(to))
    opts.push(opt('drums','擂鼓进军',{k:'eastGuess',seat,to,plan:'drums'}))
  ask(g,seat,'断粮 · 秘密选择计策',[...opts,opt('cancel','放弃')],{skill:'断粮',selectedSeats:[to]})
  g.decision!.privateToActor=true
}
function guess(g:Game,t:Task){
  spend(g,'断粮')
  mark(g,t.seat,'断粮',t.to)
  ask(g,t.to,'断粮 · 选中对方的计策便可拦截',[
    opt('grain','防围城断粮',{...t,k:'eastSiegePlan',guess:'grain'}),
    opt('drums','防擂鼓进军',{...t,k:'eastSiegePlan',guess:'drums'}),
  ],{skill:'断粮'})
  g.decision!.privateToActor=true
}
function settleChallenge(g:Game,t:Task){
  const {seat,to,plan}=t,won=plan!==t.guess
  log(g,'断粮 · '+(plan==='grain'?'围城断粮':'擂鼓进军')+(won?'得计。':'被拦截。'))
  if(!won)return
  if(plan==='drums'){
    push(g,{k:'cardCommit',from:seat,name:'决斗',costs:[],chosen:[to],conversion:'断粮'})
  }else if(hungry(g,to)){
    chooseZone(g,seat,to,'断粮',{k:'eastGrainLoot',seat},'hej',false)
  }else{
    const id=takeTop(g)
    if(id==null)return
    g.table.push(id)
    if(targets(g,seat,'兵粮寸断',[id],true).includes(to))
      push(g,{k:'cardCommit',from:seat,name:'兵粮寸断',costs:[id],chosen:[to],conversion:'断粮'})
    else discard(g,id,'move')
  }
}
function threaten(g:Game,seat:number){
  const others=targetsOf(g,seat),all=others.filter(i=>hungry(g,i))
  const opts=others.filter(i=>g.players[i].hp<g.players[seat].hp).map(i=>
    opt('target:'+i,g.players[i].name+' · 体力较少',{k:'eastPress',seat,seats:[i],ids:[]}))
  if(all.length)opts.push(opt('all','所有断粮者 · '+all.length+' 人',{k:'eastPress',seat,seats:all,ids:[]}))
  if(opts.length)ask(g,seat,'势迫 · 选择施压对象',[...opts,opt('pass','放弃')],{skill:'势迫'})
}
function pressure(g:Game,t:Task){
  const {seat,seats}=t,p=g.players[seat]
  if(!p.alive)return
  const [to,...rest]=seats
  if(to==null){
    const ids=t.ids.filter((i:number)=>p.hand.includes(i))
    if(ids.length)chooseBatch(g,seat,'势迫',ids,1,ids.length,{k:'eastPressDonate',seat})
    return
  }
  const next={...t,seats:rest}
  if(!g.players[to].alive){push(g,next);return}
  mark(g,seat,'势迫',to)
  const opts=g.players[to].hand.map(i=>opt('card:'+i,'交出'+label(g,i),{k:'moveHand',to:seat,card:i},{...next,ids:[...t.ids,i]}))
  const hurt=opt('hp','受到一点伤害',{k:'damage',from:seat,to,n:1,name:'势迫'},next)
  if(opts.length)ask(g,to,'势迫 · 交一张手牌或受伤',[...opts,hurt],{skill:'势迫'})
  else push(g,...hurt.next)
}
function beginDance(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(!owns(g,seat,452,'暝眩')||used(g,'暝眩')||!p.hand.length)return false
  spend(g,'暝眩')
  return precede(g,t,'eastDanceStart',[{k:'eastDanceCards',seat}])
}
function dance(g:Game,seat:number,picks:number[]){
  const recipients=shuffled(g,targetsOf(g,seat)).slice(0,picks.length)
  const steps:Task[]=[]
  for(const [index,i] of recipients.entries()){
    mark(g,seat,'暝眩',i)
    moveToHand(g,i,picks[index])
    steps.push({k:'eastDanceReply',seat:i,to:seat})
  }
  push(g,...steps)
}
function danceReply(g:Game,seat:number,to:number){
  if(!g.players[seat].alive||!g.players[to].alive)return
  const fallback={k:'eastDanceGive',seat,to}
  if(canSlash(g,seat,to))push(g,{k:'response',seat,name:'杀',from:to,useSlashTo:to,
    prompt:'暝眩 · 对'+g.players[to].name+'使用杀，或给其一张牌并令其摸一张',
    success:[{k:'cardFollowSlash',from:seat,to}],failure:[fallback]})
  else push(g,fallback)
}
function feud(g:Game,t:Task){
  const {from,to}=t
  if(from==null||!owns(g,to,452,'陷仇')||!g.players[from].alive||!reliefTargets(g,to,from).length)return false
  return precede(g,t,'eastFeud',[{k:'eastFeudChoose',seat:to,source:from}])
}
export const scholarsRules:FrontierRules={
  options(g,seat,out){
    if(owns(g,seat,312,'评才')&&!used(g,'评才'))out.push(opt('skill:评才','评才 · 择宝拭尘',{k:'eastRelic',seat}))
    if(owns(g,seat,374,'整经')&&!used(g,'整经')&&(g.pile.length||g.discard.length))out.push(opt('skill:整经','整经 · 整理经书',{k:'eastOpenBook',seat}))
    if(owns(g,seat,441,'断粮')&&!used(g,'断粮')&&famineTargets(g,seat).length)out.push(opt('skill:断粮','断粮 · 暗选对策',{k:'eastFamine',seat}))
  },
  prohibit:(g,_,to,name)=>ruleFor(name)?.type==='延时'&&hermit(g,to),
  blocked:(g,seat,name)=>name==='闪电'&&hermit(g,seat),
  use(g,c,_,after){
    if(c.conversion==='陷仇'&&c.playId!=null){
      const who=g.turn.eastFeudSource
      delete g.turn.eastFeudSource
      if(who!=null){
        ;(g.turn.eastFeudUses??={})[c.playId]=who
        after.push({k:'eastFeudEnd',playId:c.playId})
      }
    }
  },
  handle(g,t){
    const {seat,to,card,source,playId}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        if(hermit(g,seat)){
          mark(g,seat,'隐世')
          push(g,{k:'drawPhase',seat},{k:'playPhase',seat},{k:'discardPhase',seat},{k:'nextTurn',seat})
          break
        }
        if(pile(g,seat,'经').length&&p.alive&&!t.eastClassics){
          const ids=pile(g,seat,'经').slice()
          g.turn.eastSkipJudgment=true
          g.turn.skipDraw=true
          mark(g,seat,'整经')
          push(g,...ids.map(id=>({k:'moveHand',to:seat,card:id})),{...t,eastClassics:true})
          break
        }
        return false
      case 'judgmentPhase':return !!g.turn.eastSkipJudgment||hermit(g,seat)
      case 'cardInstallDelayed':
        if(!hermit(g,to))return false
        break
      case 'play':return beginDance(g,t)
      case 'endPhase':
        if(hermit(g,seat))return true
        if(!owns(g,seat,441,'势迫'))return false
        return precede(g,t,'eastThreat',[{k:'eastThreat',seat}])
      case 'afterDamage':{
        const who=g.turn.eastFeudUses?.[playId]
        if(who!=null&&!t.chain&&g.players[who].alive){
          delete g.turn.eastFeudUses[playId]
          push(g,{k:'heal',from:who,to:who,n:1},t)
          return true
        }
        return feud(g,t)
      }
      case 'eastRelic':
        ask(g,seat,'评才 · 选择宝物，擦去三处灰尘',[
          ...relics.map(r=>opt('relic:'+r,r+(isPresent(g,matching[r])?' · 增强':''),{k:'eastStartDust',seat,relic:r})),
          opt('cancel','取消'),
        ],{skill:'评才'})
        break
      case 'eastStartDust':
        spend(g,'评才');mark(g,seat,'评才')
        dust(g,{k:'eastDust',seat,relic:t.relic,spots:['上','中','下']})
        break
      case 'eastDust':dust(g,t);break
      case 'eastRelicTargets':
        if(t.relic==='卧龙')push(g,...t.seats.map((i:number)=>({k:'damage',from:seat,to:i,n:1,nature:'fire',name:'评才'})))
        else for(const i of t.seats)if(!g.players[i].flags.chained)toggleChain(g,i)
        break
      case 'eastMirror':
        chooseSeat(g,seat,'评才','将装备移入谁的区域',movable(g,t.owner,card),{...t,k:'mountMoveCommit'},false)
        break
      case 'eastRelicHeal':
        push(g,{k:'draw',seat:to,n:1},{k:'heal',to,from:seat,n:1},...(t.enhanced?[{k:'draw',seat,n:1}]:[]))
        break
      case 'eastOpenBook':
        spend(g,'整经');mark(g,seat,'整经')
        copyPage(g,{k:'eastCopyPage',seat,ids:[]})
        break
      case 'eastCopyPage':copyPage(g,t);break
      case 'eastCloseBook':
        chooseBatch(g,seat,'整经',t.ids,1,t.ids.length,{k:'eastBookOwner',seat,ids:t.ids},[],false)
        break
      case 'eastBookOwner':
        chooseSeat(g,seat,'整经','将选中的牌置于谁的武将牌上',order(g,seat),{...t,k:'eastScribe'},false)
        if(g.decision)g.decision.privateToActor=true
        break
      case 'eastScribe':
        storeCards(g,to,'经',t.picks)
        for(const i of t.ids)if(!t.picks.includes(i))moveToHand(g,seat,i)
        mark(g,seat,'整经',to,t.picks.length)
        break
      case 'eastFamine':
        chooseSeat(g,seat,'断粮','选择对手',famineTargets(g,seat),{k:'eastChallenge',seat})
        break
      case 'eastChallenge':challenge(g,seat,to);break
      case 'eastGuess':guess(g,t);break
      case 'eastSiegePlan':settleChallenge(g,t);break
      case 'eastGrainLoot':if(card!=null)moveToHand(g,seat,card);break
      case 'eastThreat':threaten(g,seat);break
      case 'eastPress':pressure(g,t);break
      case 'eastPressDonate':
        chooseSeat(g,seat,'势迫','将选中牌转交谁',targetsOf(g,seat),{...t,k:'eastPressGift'})
        break
      case 'eastPressGift':for(const id of t.picks)if(p.hand.includes(id))moveToHand(g,to,id);break
      case 'eastDanceCards':
        chooseBatch(g,seat,'暝眩',p.hand.slice(),1,Math.min(p.hand.length,targetsOf(g,seat).length),{k:'eastDance',seat})
        break
      case 'eastDance':dance(g,seat,t.picks);break
      case 'eastDanceReply':danceReply(g,seat,to);break
      case 'eastDanceGive':
        chooseCard(g,seat,'暝眩','给对方一张牌并令其摸牌',cardsOf(g,seat),{k:'eastDanceGift',seat,to},false)
        break
      case 'eastDanceGift':
        moveToHand(g,to,card)
        draw(g,to,1)
        break
      case 'eastFeudChoose':
        chooseSeat(g,seat,'陷仇','请谁弃牌追击伤害来源',reliefTargets(g,seat,source),{k:'eastFeudCost',seat,source})
        break
      case 'eastFeudCost':
        chooseCard(g,to,'陷仇','弃一张牌，视为对'+g.players[source].name+'使用杀',
          canDiscard(g,to).filter(id=>canSlash(g,to,source,[id])),{k:'eastFeudStrike',seat,to,source})
        break
      case 'eastFeudStrike':
        mark(g,seat,'陷仇',to)
        g.turn.eastFeudSource=seat
        push(g,{k:'slash',from:to,to:source,name:'杀',physicals:[],black:false,conversion:'陷仇'})
        discard(g,card)
        break
      case 'eastFeudEnd':delete g.turn.eastFeudUses?.[playId];break
      default:return false
    }
    return true
  },
}
