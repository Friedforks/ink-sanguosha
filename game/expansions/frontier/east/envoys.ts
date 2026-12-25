import type {Game,Task} from '../../../types'
import {ask,discard,draw,label,log,moveToHand,opt,order,push,red} from '../../../shared'
import {reveal} from '../../../reveals'
import {cardsOf,chooseCard,chooseSeat,offer,targetsOf} from '../../choices'
import {chooseZone} from '../../picks'
import {jileiLocked} from '../../mobile-council'
import type {FrontierRules} from '../contract'
import {owns} from '../helpers'
import {areas,arrange,canDiscard,cardKind,isSlash,mark,precede,randomFrom,selectCards,spend,survey,used} from './common'

const nonBasic=(g:Game,seat:number)=>cardsOf(g,seat).filter(id=>cardKind(g,id)!=='基本')
const categories=(g:Game,ids:number[])=>new Set(ids.map(i=>cardKind(g,i))).size
const specialTrick=(g:Game,seat:number,ids:number[])=>ids.length===1&&!!g.players[seat].flags.eastPrayer?.includes(ids[0])&&owns(g,seat,302,'祈禳')
const mayRescue=(g:Game,seat:number)=>g.players[seat].hp>0&&g.players[seat].flags.eastAidRound!==g.round&&owns(g,seat,334,'挽危')
const available=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>cardsOf(g,i).length)
function startPlay(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(!p.alive||used(g,'东使时机')||t.eastEnvoyStart)return false
  if(!owns(g,seat,305,'揖让')&&!owns(g,seat,373,'急盟')&&!owns(g,seat,395,'善檄'))return false
  spend(g,'东使时机')
  const jobs:Task[]=[]
  if(owns(g,seat,305,'揖让')&&nonBasic(g,seat).length)jobs.push({k:'eastYield',seat})
  if(owns(g,seat,373,'急盟')&&available(g,seat).length)jobs.push({k:'eastTreaty',seat})
  if(owns(g,seat,395,'善檄'))jobs.push({k:'eastLetter',seat})
  return precede(g,t,'eastEnvoyStart',jobs)
}
function dyingWindows(g:Game,t:Task){
  const {to}=t
  if(t.eastEnvoyDying||!g.players[to]?.alive||g.players[to].hp>0)return false
  const jobs:Task[]=[]
  for(const seat of order(g,g.active)){
    if(seat===to){
      if(owns(g,seat,334,'约俭')&&canDiscard(g,seat).length>=2)jobs.push({k:'eastFrugal',seat})
      continue
    }
    if(owns(g,seat,305,'招祸')&&g.players[seat].maxHp>1)jobs.push({k:'eastCalamity',seat})
    if(mayRescue(g,seat))jobs.push({k:'eastRescueOffer',seat,to})
  }
  return precede(g,t,'eastEnvoyDying',jobs)
}
function charity(g:Game,t:Task){
  const {seat}=t,p=g.players[seat]
  if(!p.alive||g.turn.skipDraw||t.eastCharity)return false
  if(p.flags.eastModesty!=null&&owns(g,seat,335,'礼让')){
    mark(g,seat,'礼让')
    delete p.flags.eastModesty
    log(g,p.name+' 移去谦，跳过摸牌阶段。')
    return true
  }
  const jobs=targetsOf(g,seat).filter(i=>g.players[i].flags.eastModesty==null&&owns(g,i,335,'礼让'))
    .map(i=>({k:'eastCharityOffer',seat:i,to:seat}))
  return precede(g,t,'eastCharity',jobs)
}
function charityTake(g:Game,seat:number,ids:number[],picks:number[]=[]){
  const options=ids.filter(i=>g.discard.includes(i)&&!picks.includes(i))
    .map(i=>opt('card:'+i,label(g,i),{k:'eastCharityTake',seat,ids,picks:[...picks,i]}))
  if(!options.length||picks.length===2){
    if(picks.length)push(g,{k:'moveHand',to:seat,cards:picks})
    return
  }
  options.push(picks.length?opt('done','只取一张',{k:'moveHand',to:seat,cards:picks}):opt('pass','放弃'))
  ask(g,seat,'礼让 · 取得至多两张弃牌',options,{skill:'礼让',selectedCards:picks})
}
function helperCards(g:Game,seat:number){
  const asName=(id:number)=>isSlash(g.cards[id].name)?'杀':g.cards[id].name
  const held=new Set(g.players[seat].hand.map(asName))
  return g.pile.filter(i=>cardKind(g,i)==='基本'&&!held.has(asName(i)))
}

export const envoysRules:FrontierRules={
  options(g,seat,out){
    if(mayRescue(g,seat)&&targetsOf(g,seat).some(i=>g.players[i].hp<g.players[i].maxHp))
      out.push(opt('skill:挽危','挽危 · 令另一人回血，失去自身当前体力',{k:'eastRescueTarget',seat}))
    if(owns(g,seat,395,'七哀')&&!used(g,'七哀')&&nonBasic(g,seat).length)
      out.push(opt('skill:七哀','七哀 · 给出一张非基本牌，请对方选择回血或摸牌',{k:'eastLament',seat}))
  },
  equip(g,seat){
    if(owns(g,seat,302,'祈禳'))push(g,{k:'eastPrayer',seat})
  },
  loss(g,seat,id,zone){
    const f=g.players[seat].flags
    if(zone==='hand'&&f.eastPrayer)f.eastPrayer=f.eastPrayer.filter((i:number)=>i!==id)
  },
  discarded(g,seat,id){
    if(seat===g.active&&g.phase==='弃牌阶段'&&g.turn.eastCharity)
      (g.turn.eastCharityDrops??=[]).push(id)
  },
  freeRange:(g,from,_to,_name,costs)=>specialTrick(g,from,costs),
  exempt:(g,seat,id)=>owns(g,seat,302,'羽化')&&cardKind(g,id)!=='基本',
  limit(g,seat){
    const p=g.players[seat]
    if(owns(g,seat,334,'约俭'))return p.maxHp-p.hp
    return owns(g,seat,302,'羽化')?p.hand.filter(i=>cardKind(g,i)!=='基本').length:0
  },
  drawBonus:(g,seat)=>g.active===seat?g.turn.eastCharity??0:0,
  use(g,c,before){
    if(c.respondOnly)return
    if(specialTrick(g,c.from,c.ids)&&!c.conversion&&g.cards[c.ids[0]].name===c.name)
      before.push({k:'draw',seat:c.from,n:1})
    for(const to of new Set(c.targets))if(g.players[to].hp<g.players[c.from].hp&&owns(g,to,305,'义襄'))
      before.push({k:'eastHelp',seat:to})
  },
  event(g,e){
    if(e.type!=='heal'||e.to==null||g.players[e.to].hp<1)return
    for(const seat of order(g,g.active).reverse())if(g.players[seat].flags.eastLetter===e.to&&owns(g,seat,395,'善檄'))
      push(g,{k:'eastLetterDue',seat,to:e.to})
  },
  death(g,seat){
    delete g.players[seat].flags.eastLetter
    delete g.players[seat].flags.eastModesty
    for(const p of g.players)if(p.flags.eastLetter===seat)delete p.flags.eastLetter
  },
  status(g,seat,privateView,add){
    const f=g.players[seat].flags
    if(privateView&&f.eastPrayer?.length)add({id:'eastPrayer',label:'祈禳',value:f.eastPrayer.length,detail:'不限距离，使用时摸一张。'+f.eastPrayer.map((i:number)=>label(g,i)).join('，')})
    if(f.eastModesty!=null)add({id:'eastModesty',label:'谦',detail:'名仕生效，下个摸牌阶段跳过并移除此标记。'})
    for(const [i,p] of g.players.entries())if(p.flags.eastLetter===seat)
      add({id:'eastLetter'+i,label:'檄',tone:'negative',detail:'回复体力后若脱离濒死，交给'+p.name+'两张牌或失去一点体力。'})
  },
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'play':return startPlay(g,t)
      case 'drawPhase':return charity(g,t)
      case 'dying':return dyingWindows(g,t)
      case 'endPhase':
        if(!p.alive||!owns(g,seat,302,'羽化')||p.hand.length<=p.hp)return false
        return precede(g,t,'eastFeather',[{k:'eastFeather',seat}])
      case 'discardPhase':
        if(!p.alive||!owns(g,seat,373,'率言')||p.hand.length<=1||!available(g,seat).length)return false
        return precede(g,t,'eastShow',[{k:'eastShow',seat}])
      case 'packAfterDiscard':{
        if(t.eastCharity||!g.turn.eastCharityDrops?.length)return false
        const jobs=targetsOf(g,seat).filter(i=>g.players[i].flags.eastModesty===seat&&owns(g,i,335,'礼让'))
          .map(i=>({k:'eastCharityTake',seat:i,ids:[...g.turn.eastCharityDrops]}))
        delete g.turn.eastCharityDrops
        return precede(g,t,'eastCharity',jobs)
      }
      case 'afterDamage':
        if(from==null||!g.players[from]?.alive||g.players[to].flags.eastModesty==null||!owns(g,to,335,'名仕'))return false
        return precede(g,t,'eastRepute',[{k:'eastRepute',seat:to,to:from}])
      case 'eastPrayer':
        if(p.alive&&g.pile.some(i=>cardKind(g,i)==='锦囊'))offer(g,seat,'祈禳',[{k:'eastPrayerGain',seat}])
        break
      case 'eastPrayerGain':{
        const id=randomFrom(g,g.pile.filter(i=>cardKind(g,i)==='锦囊'))
        if(id===undefined)break
        moveToHand(g,seat,id)
        ;(p.flags.eastPrayer??=[]).push(id)
        break
      }
      case 'eastFeather':{
        mark(g,seat,'羽化')
        arrange(g,seat,'羽化',survey(g,seat,categories(g,p.hand),'羽化'))
        break
      }
      case 'eastYield':
        chooseSeat(g,seat,'揖让','交出全部非基本牌并调整体力上限',targetsOf(g,seat).filter(i=>g.players[i].maxHp>p.maxHp),{k:'eastYieldCommit',seat})
        break
      case 'eastYieldCommit':{
        const ids=nonBasic(g,seat),n=categories(g,ids)
        if(!ids.length||g.players[to].maxHp<=p.maxHp)break
        mark(g,seat,'揖让',to)
        for(const id of ids)moveToHand(g,to,id)
        p.maxHp=g.players[to].maxHp
        push(g,{k:'heal',from:seat,to:seat,n})
        break
      }
      case 'eastHelp':
        if(p.alive&&!g.turn.eastHelp?.[seat]&&helperCards(g,seat).length)offer(g,seat,'义襄',[{k:'eastHelpGain',seat}])
        break
      case 'eastHelpGain':{
        const id=randomFrom(g,helperCards(g,seat))
        ;(g.turn.eastHelp??={})[seat]=true
        if(id!==undefined)moveToHand(g,seat,id)
        break
      }
      case 'eastCalamity':
        if(p.alive&&p.maxHp>1){
          const n=p.maxHp-1
          mark(g,seat,'招祸')
          p.maxHp=1
          p.hp=Math.min(1,p.hp)
          draw(g,seat,n)
        }
        break
      case 'eastRescueTarget':
        chooseSeat(g,seat,'挽危','选择需要回复体力的角色',targetsOf(g,seat).filter(i=>g.players[i].hp<g.players[i].maxHp),{k:'eastRescue',seat})
        break
      case 'eastRescueOffer':
        if(mayRescue(g,seat)&&g.players[to].hp<=0&&g.players[to].alive)
          ask(g,seat,'挽危 · 救助'+g.players[to].name+'，随后自己失去现有体力？',[
            opt('invoke','救助',{k:'eastRescue',seat,to}),opt('pass','放弃'),
          ],{skill:'挽危'})
        break
      case 'eastRescue':
        if(mayRescue(g,seat)&&g.players[to].alive){
          mark(g,seat,'挽危',to)
          p.flags.eastAidRound=g.round
          push(g,{k:'heal',from:seat,to,n:Math.max(p.hp+1,1-g.players[to].hp)},{k:'loseHp',to:seat,n:p.hp})
        }
        break
      case 'eastFrugal':
        if(p.hp<=0&&p.alive)selectCards(g,seat,'约俭',canDiscard(g,seat),2,{k:'eastFrugalPay',seat})
        break
      case 'eastFrugalPay':
        if(t.picks.every((id:number)=>canDiscard(g,seat).includes(id))){
          mark(g,seat,'约俭')
          push(g,{k:'discard',cards:t.picks},{k:'heal',from:seat,to:seat,n:1})
        }
        break
      case 'eastCharityOffer':
        if(p.alive&&p.flags.eastModesty==null)
          offer(g,seat,'礼让',[{k:'eastCharityGive',seat,to}])
        break
      case 'eastCharityGive':
        p.flags.eastModesty=to
        g.turn.eastCharity=(g.turn.eastCharity??0)+2
        break
      case 'eastCharityTake':charityTake(g,seat,t.ids,t.picks);break
      case 'eastRepute':
        chooseCard(g,to,'名仕','弃置区域内的一张牌',areas(g,to).filter(i=>!jileiLocked(g,to,i)),{k:'eastReputePay',seat,to},false)
        break
      case 'eastReputePay':
        mark(g,seat,'名仕',to)
        push(g,red(g,card,to)?{k:'heal',from:seat,to:seat,n:1}:{k:'eastReputeGain',seat,card})
        discard(g,card)
        break
      case 'eastReputeGain':
        if(p.alive&&g.discard.includes(card))moveToHand(g,seat,card)
        break
      case 'eastTreaty':
        chooseSeat(g,seat,'急盟','取得其一张牌，再交还等于体力的牌',available(g,seat),{k:'eastTreatyTake',seat})
        break
      case 'eastTreatyTake':
        chooseZone(g,seat,to,'急盟',{k:'eastTreatyReceive',seat},'he',true)
        break
      case 'eastTreatyReceive':
        mark(g,seat,'急盟',to)
        push(g,{k:'eastTreatyReturn',seat,to})
        moveToHand(g,seat,card)
        break
      case 'eastTreatyReturn':{
        const ids=cardsOf(g,seat)
        if(p.alive&&g.players[to].alive)selectCards(g,seat,'急盟',ids,Math.min(ids.length,Math.max(0,p.hp)),{k:'eastTreatyGive',seat,to},[],false)
        break
      }
      case 'eastTreatyGive':
        for(const id of t.picks)if(cardsOf(g,seat).includes(id))moveToHand(g,to,id)
        break
      case 'eastShow':
        chooseSeat(g,seat,'率言','展示手牌，令谁交给你一张牌',available(g,seat),{k:'eastShowHand',seat})
        break
      case 'eastShowHand':
        mark(g,seat,'率言',to)
        reveal(g,'show','率言',[...p.hand],{seat})
        chooseCard(g,to,'率言','交给'+p.name+'一张牌',cardsOf(g,to),{k:'moveHand',to:seat},false)
        break
      case 'eastLetter':
        chooseSeat(g,seat,'善檄','将檄交给一名其他角色',targetsOf(g,seat),{k:'eastLetterGive',seat})
        break
      case 'eastLetterGive':
        mark(g,seat,'善檄',to)
        p.flags.eastLetter=to
        break
      case 'eastLetterDue':{
        if(!p.alive||!g.players[to].alive||g.players[to].hp<1)break
        mark(g,seat,'善檄',to)
        const ids=cardsOf(g,to)
        const lose={k:'loseHp',to,n:1}
        if(ids.length<2)push(g,lose)
        else ask(g,to,'善檄 · 交给'+p.name+'两张牌，或失去一点体力',[
          opt('give','交给两张牌',{k:'eastLetterSelect',seat,to}),opt('lose','失去一点体力',lose),
        ],{skill:'善檄'})
        break
      }
      case 'eastLetterSelect':
        selectCards(g,to,'善檄',cardsOf(g,to),2,{k:'eastTreatyGive',seat:to,to:seat},[],false)
        break
      case 'eastLament':
        chooseCard(g,seat,'七哀','交出哪张非基本牌',nonBasic(g,seat),{k:'eastLamentTarget',seat})
        break
      case 'eastLamentTarget':
        chooseSeat(g,seat,'七哀','谁将接收此牌并选择收益',targetsOf(g,seat),{k:'eastLamentGive',seat,card})
        break
      case 'eastLamentGive':
        if(!nonBasic(g,seat).includes(card)||!g.players[to].alive)break
        spend(g,'七哀')
        mark(g,seat,'七哀',to)
        push(g,{k:'eastLamentReward',seat,to})
        moveToHand(g,to,card)
        break
      case 'eastLamentReward':{
        if(!p.alive||!g.players[to].alive)break
        const options=[opt('draw','令其摸两张',{k:'draw',seat,n:2})]
        if(p.hp<p.maxHp)options.push(opt('heal','令其回复一点',{k:'heal',from:to,to:seat,n:1}))
        ask(g,to,'七哀 · 为'+p.name+'选择一项收益',options,{skill:'七哀'})
        break
      }
      default:return false
    }
    return true
  },
}
