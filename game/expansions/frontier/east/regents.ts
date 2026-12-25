import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,moveToHand,opt,order,push,red,shuffled,skill,swapSeats} from '../../../shared'
import {identityHero,playableMobileHeroes} from '../../../catalog'
import {ruleFor} from '../../../military'
import {targetResult} from '../../../resolution'
import {reveal} from '../../../reveals'
import {chooseSeat,offer,targetsOf} from '../../choices'
import {grant,off,revoke} from '../west/core'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {areas,chooseMany,distribute,mark,precede,spend,survey,typeOf,used} from './common'

const books={龙印:'火计',凤印:'连环'} as const
type Book=keyof typeof books
const stamps:Book[]=['龙印','凤印']
const lordNames=['若愚','制霸','立军','伪帝','护驾','激将','救援','血裔','颂威','暴虐','黄天','兴衰','诏缚','勤王','归命']
const lordOnly=(s:{name:string;description:string})=>lordNames.includes(s.name)||s.description.startsWith('主公技')
const hasStamp=(g:Game,seat:number,book:Book)=>g.players[seat].flags.eastBooks?.[book]!=null
const both=(g:Game,seat:number)=>stamps.every(b=>hasStamp(g,seat,b))
const holders=(g:Game,owner:number,book:Book)=>order(g,owner).filter(i=>g.players[i].flags.eastBooks?.[book]===owner)
const giftable=(g:Game,owner:number)=>stamps.filter(book=>holders(g,owner,book).length)
const spyOwner=(g:Game,id?:number)=>order(g,g.active).find(i=>{
  const spy=g.players[i].flags.eastSpy
  return !!spy&&(id==null||spy.card===id)
})
const spyTargets=(g:Game,seat:number)=>order(g,seat).filter(i=>g.players[i].hand.length)
const eligible=(g:Game,seat:number)=>owns(g,seat,388,'劝封')&&!g.players[seat].flags.eastFealty

function updateBooks(g:Game,seat:number){
  const f=g.players[seat].flags,granted:string[]=f.eastGrants??=[]
  for(const [name,active] of [['火计',hasStamp(g,seat,'龙印')],['连环',hasStamp(g,seat,'凤印')],['业炎',both(g,seat)]] as const){
    if(active&&!granted.includes(name)&&!skill(g,seat,name,true)){
      granted.push(name)
      grant(g,seat,name)
      if(name==='业炎')delete f.infernoUsed
    }
    if(!active&&granted.includes(name)){
      granted.splice(granted.indexOf(name),1)
      revoke(g,seat,name)
    }
  }
}
function giveStamp(g:Game,seat:number,from:number|undefined,to:number,book:Book){
  if(!g.players[to].alive)return
  if(from!=null){
    delete g.players[from].flags.eastBooks?.[book]
    updateBooks(g,from)
  }
  ;(g.players[to].flags.eastBooks??={})[book]=seat
  updateBooks(g,to)
  mark(g,seat,'荐杰',to)
}
function allowBook(g:Game,seat:number,name:string){
  const book=stamps.find(b=>books[b]===name)
  return !!book&&hasStamp(g,seat,book)&&g.players[seat].flags.eastGrants?.includes(name)
}
function countBook(g:Game,seat:number,name?:string){
  if(!name||!allowBook(g,seat,name))return
  const counts=(g.turn.eastBookUses??={})[seat]??={}
  counts[name]=(counts[name]??0)+1
}
function regentPrepare(g:Game,t:Task){
  const {seat}=t,p=g.players[seat],steps:Task[]=[]
  if(t.eastRegentStart||!p.alive)return false
  if(owns(g,seat,313,'荐杰')&&!p.flags.eastFirstBooks&&targetsOf(g,seat).length>=2){
    p.flags.eastFirstBooks=true
    g.turn.eastFirstBooks=seat
    steps.push({k:'eastFirstBooks',seat})
  }
  if(owns(g,seat,387,'擅立')&&!p.flags.eastCrowned&&p.flags.eastShift&&p.flags.eastScouted?.length>=2)
    steps.push({k:'eastCrown',seat})
  return precede(g,t,'eastRegentStart',steps)
}
function crown(g:Game,seat:number,to:number){
  const unique=new Map<string,{name:string;source:string|undefined;description:string}>()
  for(const hero of playableMobileHeroes)for(const s of hero.skills){
    if(lordOnly(s)&&!unique.has(s.name)&&!skill(g,to,s.name,true))unique.set(s.name,{name:s.name,source:hero.heroId,description:s.description})
  }
  const pool=shuffled(g,[...unique.values()]).slice(0,3)
  if(pool.length)ask(g,seat,'擅立 · 为'+g.players[to].name+'授予一项主公技',pool.map(({name,source,description})=>
    opt('steal:'+name,name+' · '+description,{k:'eastCrownGrant',seat,to,name,source})),{skill:'擅立',selectedSeats:[to]})
}
function scout(g:Game,seat:number,to:number){
  const ids=g.players[to].hand.slice()
  if(!ids.length||spyOwner(g)!=null)return
  spend(g,'景略')
  mark(g,seat,'景略',to)
  ask(g,seat,'景略 · 秘密标记一张手牌',ids.map(card=>opt('card:'+card,label(g,card),
    {k:'eastSpyMark',seat,to,card})),{skill:'景略',selectedSeats:[to],revealed:ids})
  g.decision!.privateToActor=true
}
function collectSpy(g:Game,seat:number,card:number){
  if(!g.players[seat].alive)return
  reveal(g,'show','景略',[card],{seat})
  moveToHand(g,seat,card)
  mark(g,seat,'景略')
}
function watchDamage(g:Game,t:Task){
  if(t.from==null||t.eastJudgeWatch||!g.players[t.to].alive)return false
  const owners=order(g,g.active).filter(i=>g.players[i].flags.eastHongyi===t.from&&owns(g,i,388,'弘仪'))
  if(!owners.length)return false
  push(g,{k:'eastHongyiJudge',owners,next:{...t,eastJudgeWatch:true}})
  return true
}
function fealty(g:Game,seat:number,to:number|undefined){
  if(!eligible(g,seat))return
  const p=g.players[seat]
  p.flags.eastFealty=true
  if(to!=null){
    const fallen=g.players[to]
    off(g,seat,'弘仪')
    delete p.flags.eastHongyi
    const printed=identityHero(fallen.hero,g.edition,fallen.heroId)
    for(const s of printed?.skills??[])if(!lordOnly(s)&&!skill(g,seat,s.name,true)){
      grant(g,seat,s.name)
      ;(p.flags.frSources??={})[s.name]=fallen.heroId
    }
  }
  p.maxHp+=to!=null?1:2
  push(g,{k:'heal',to:seat,from:seat,n:to!=null?1:4})
}
export const regentsRules:FrontierRules={
  options(g,seat,out){
    const p=g.players[seat]
    if(owns(g,seat,313,'荐杰')&&p.flags.eastFirstBooks&&g.turn.eastFirstBooks!==seat&&!used(g,'荐杰')&&giftable(g,seat).length)
      out.push(opt('skill:荐杰','荐杰 · 转移一个印',{k:'eastTransferBook',seat}))
    for(let i=out.length-1;i>=0;i--){
      const step=out[i].next[0],name=step?.conversion??(step?.k==='militaryRecast'?step.skill:null)
      if(name&&allowBook(g,seat,name)&&g.turn.eastBookUses?.[seat]?.[name]>=3)out.splice(i,1)
    }
    if(owns(g,seat,387,'败移')&&p.hp<p.maxHp&&!p.flags.eastShift&&targetsOf(g,seat).length>=2)
      out.push(opt('skill:败移','败移 · 交换另两人座次',{k:'eastShift',seat}))
    if(owns(g,seat,387,'景略')&&!used(g,'景略')&&spyOwner(g)==null&&spyTargets(g,seat).length)
      out.push(opt('skill:景略','景略 · 标记死士牌',{k:'eastScout',seat}))
    if(owns(g,seat,388,'弘仪')&&!used(g,'弘仪'))out.push(opt('skill:弘仪','弘仪 · 指定伤害来源',{k:'eastHongyi',seat}))
  },
  use(g,c){
    if(c.respondOnly)return
    countBook(g,c.from,c.conversion)
    for(const id of c.ids){
      const seat=spyOwner(g,id)
      if(seat==null)continue
      const f=g.players[seat].flags
      if(f.eastSpy.to===c.from&&owns(g,seat,387,'景略')){
        g.turn.frontierCancel={from:c.from,playId:c.playId,name:c.name,reason:'景略令此牌无效'}
        mark(g,seat,'景略',c.from)
      }
      delete f.eastSpy
    }
  },
  inDiscard(g,_,card){
    const seat=spyOwner(g,card)
    if(seat==null)return
    delete g.players[seat].flags.eastSpy
    if(owns(g,seat,387,'景略'))push(g,{k:'eastCollectSpy',seat,card})
  },
  beforeHp(g,t,n){
    if(t.nature&&!t.chain&&g.players[t.to].flags.chained)
      t.eastChainSurvey=1+g.players.filter(p=>p.alive&&p.flags.chained).length
    return n
  },
  defend(g,t){
    const p=g.players[t.to]
    if(!owns(g,t.to,313,'隐士')||stamps.some(b=>hasStamp(g,t.to,b))||p.equip.some(i=>typeOf(g,i)==='防具'))return false
    if(!t.nature&&!['锦囊','延时'].includes(ruleFor(t.name)?.type))return false
    mark(g,t.to,'隐士')
    targetResult(g,t.playId,t.targetKey,'prevented','隐士防止伤害',t.to)
    return true
  },
  death(g,fallen){
    const steps:Task[]=[]
    for(const book of stamps){
      const seat=g.players[fallen].flags.eastBooks?.[book]
      if(seat!=null&&seat!==fallen&&owns(g,seat,313,'荐杰'))steps.push({k:'eastBookDeath',seat,book,fallen})
    }
    for(const seat of targetsOf(g,fallen))if(eligible(g,seat))steps.push({k:'eastFealty',seat,to:fallen})
    push(g,...steps)
  },
  status(g,seat,privateView,add){
    const f=g.players[seat].flags
    for(const book of stamps)if(hasStamp(g,seat,book))add({id:'eastBook'+book,label:book,sourceSeat:f.eastBooks[book],detail:'拥有'+books[book]+'，两印齐全可使用业炎。'})
    if(f.eastRoyalSeal)add({id:'eastRoyalSeal',label:'擅立',detail:'已获主公技'+f.eastRoyalSeal+'和专属玉玺表情。'})
    if(f.eastSpy)add({id:'eastSpy',label:'景略',detail:privateView?'已标记'+g.players[f.eastSpy.to].name+'的'+label(g,f.eastSpy.card):'场上有一张死士牌。'})
    for(const i of order(g,seat))if(g.players[i].flags.eastHongyi===seat)
      add({id:'eastHongyi'+i,label:'弘仪',sourceSeat:i,detail:'造成伤害时判定，直到'+g.players[i].name+'下回合开始。'})
  },
  handle(g,t){
    const {seat,to,card,from,next,book}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':return regentPrepare(g,t)
      case 'startTurn':
        delete p.flags.eastHongyi
        return false
      case 'militaryRecast':
        countBook(g,seat,t.skill)
        return false
      case 'godsBurn':
        if(both(g,seat)){
          delete p.flags.eastBooks
          updateBooks(g,seat)
        }
        return false
      case 'afterDamage':
        if(!t.eastChainSurvey||t.chain)return false
        return precede(g,t,'eastChainRead',order(g,g.active).filter(i=>owns(g,i,313,'称好')).map(i=>({k:'eastChainBooks',seat:i,n:t.eastChainSurvey})))
      case 'eastChainBooks':
        if(owns(g,seat,313,'称好'))offer(g,seat,'称好',[{k:'eastChainRead',seat,n:t.n}])
        break
      case 'eastChainRead':
        distribute(g,seat,'称好',survey(g,seat,t.n,'称好'))
        break
      case 'eastFirstBooks':
        chooseSeat(g,seat,'荐杰','授予龙印',targetsOf(g,seat),{k:'eastDragonBook',seat},false)
        break
      case 'eastDragonBook':
        giveStamp(g,seat,undefined,to,'龙印')
        chooseSeat(g,seat,'荐杰','授予凤印',targetsOf(g,seat).filter(i=>i!==to),{k:'eastGiveBook',seat,book:'凤印'},false)
        break
      case 'eastTransferBook':{
        const choices=giftable(g,seat).map(b=>{
          const holder=holders(g,seat,b)[0]
          return opt('book:'+b,b+' · '+g.players[holder].name,{k:'eastMoveBook',seat,book:b,from:holder})
        })
        ask(g,seat,'荐杰 · 选择要转移的印',[...choices,opt('pass','取消')],{skill:'荐杰'})
        break
      }
      case 'eastBookDeath':case 'eastMoveBook':
        if(p.alive)chooseSeat(g,seat,'荐杰','将'+book+'转交给谁',order(g,seat).filter(i=>i!==from&&!hasStamp(g,i,book)),
          {k:'eastGiveBook',seat,book,from:from??t.fallen,paid:t.k==='eastMoveBook'})
        break
      case 'eastGiveBook':
        if(t.paid)spend(g,'荐杰')
        giveStamp(g,seat,from,to,book)
        break
      case 'eastShift':
        chooseMany(g,seat,'败移',targetsOf(g,seat),2,2,{k:'eastShiftSwap',seat})
        break
      case 'eastShiftSwap':
        if(swapSeats(g,t.seats[0],t.seats[1])){
          p.flags.eastShift=true
          mark(g,seat,'败移',t.seats[0]);mark(g,seat,'败移',t.seats[1])
        }
        break
      case 'eastScout':
        chooseSeat(g,seat,'景略','查看哪一人的手牌',spyTargets(g,seat),{k:'eastSpy',seat})
        break
      case 'eastSpy':scout(g,seat,to);break
      case 'eastSpyMark':
        p.flags.eastSpy={to,card}
        p.flags.eastScouted=[...new Set([...(p.flags.eastScouted??[]),to])]
        break
      case 'nextTurn':{
        const owner=spyOwner(g)
        if(owner==null||t.eastSpyReturn||!owns(g,owner,387,'景略'))return false
        const f=g.players[owner].flags,tag=f.eastSpy
        if(tag.to!==seat||!areas(g,seat).includes(tag.card))return false
        delete f.eastSpy
        push(g,{k:'eastCollectSpy',seat:owner,card:tag.card,from:seat},{...t,eastSpyReturn:true})
        return true
      }
      case 'eastCollectSpy':
        if(from!=null?areas(g,from).includes(card):g.discard.includes(card))collectSpy(g,seat,card)
        break
      case 'eastCrown':
        p.flags.eastCrowned=true
        p.maxHp--;p.hp=Math.min(p.hp,p.maxHp)
        mark(g,seat,'擅立')
        if(p.maxHp<=0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
        else chooseSeat(g,seat,'擅立','选择一人获得主公技',order(g,seat),{k:'eastCrownChoose',seat},false)
        break
      case 'eastCrownChoose':crown(g,seat,to);break
      case 'eastCrownGrant':{
        const f=g.players[to].flags
        f.eastRoyalSeal=t.name
        f.frLord=true
        grant(g,to,t.name)
        ;(f.frSources??={})[t.name]=t.source
        mark(g,seat,'擅立',to)
        break
      }
      case 'eastHongyi':
        chooseSeat(g,seat,'弘仪','选择一名其他角色',targetsOf(g,seat),{k:'eastHongyiSet',seat})
        break
      case 'eastHongyiSet':
        spend(g,'弘仪')
        p.flags.eastHongyi=to
        mark(g,seat,'弘仪',to)
        break
      case 'damage':return watchDamage(g,t)
      case 'militaryChainHit':delete t.eastJudgeWatch;return false
      case 'eastHongyiJudge':
        if(!t.owners.length)push(g,next)
        else{
          mark(g,t.owners[0],'弘仪',next.from)
          push(g,{k:'judge',seat:next.from,then:{k:'eastHongyiResult',seat:next.from,owners:t.owners.slice(1),next,judgeName:'弘仪'}})
        }
        break
      case 'eastHongyiResult':
        if(card!=null&&red(g,card,seat))draw(g,next.to,1)
        else next.n=(next.n??1)-1
        if(next.n<=0)targetResult(g,next.playId,next.targetKey,'prevented','弘仪减少伤害',next.to)
        else push(g,{k:'eastHongyiJudge',owners:t.owners,next})
        break
      case 'dying':
        if(t.eastFealtyAsked||!eligible(g,to)||g.players[to].hp>0)return false
        offer(g,to,'劝封',[{k:'eastFealtyGain',seat:to},{...t,eastFealtyAsked:true}],[{...t,eastFealtyAsked:true}])
        return true
      case 'eastFealty':
        if(eligible(g,seat))offer(g,seat,'劝封',[{k:'eastFealtyGain',seat,to}])
        break
      case 'eastFealtyGain':fealty(g,seat,to);break
      default:return false
    }
    return true
  },
}
