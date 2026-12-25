import { canSlash,inAttackRange } from '../../../cards'
import { ask,discard,draw,label,moveToHand,opt,order,push,red } from '../../../shared'
import type { Game,Task } from '../../../types'
import { cardsOf,chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { announce,atPhase,inPlay,payable,select,spend,spent } from './tools'
import { kindOf,randomOne } from './envoys'

const rivals=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>g.players[i].hp>=g.players[seat].hp)
const field=(g:Game,seat:number)=>[...g.players[seat].equip,...g.players[seat].judge]
const challenge:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,596,'悖逆')&&!spent(g,seat,'悖逆')&&rivals(g,seat).length)
      opts.push(opt('skill:悖逆','悖逆',{k:'northRebel',seat}))
  },
  loss(g,seat,_,zone){
    if(g.active===seat&&zone!=='judge'&&owns(g,seat,596,'定法'))g.turn.northLoss=(g.turn.northLoss??0)+1
  },
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'northRebel':
        chooseSeat(g,seat,'悖逆','选择体力不低于你的一人',rivals(g,seat),{k:'northRebelSide',seat})
        return true
      case 'northRebelSide':
        ask(g,seat,'悖逆 · 谁摸两张牌？',[
          ...[seat,to].map(target=>opt('draw:'+target,g.players[target].name,{k:'northRebelDraw',seat,to,target})),
          opt('pass','取消')],{skill:'悖逆',selectedSeats:[to]})
        return true
      case 'northRebelDraw':
        spend(g,seat,'悖逆')
        announce(g,seat,'悖逆',to)
        push(g,{k:'draw',seat:t.target,n:2},{k:'northRebelAnswer',from:t.target===seat?to:seat,to:t.target})
        return true
      case 'northRebelAnswer':{
        if(!g.players[from].alive||!g.players[to].alive)return true
        const opts=[]
        if(canSlash(g,from,to,[],true))opts.push(opt('slash','视为对其使用杀',{k:'slash',from,to,conversion:'悖逆'}))
        if(field(g,to).length)opts.push(opt('take','获得一张场上的牌',{k:'northRebelTake',from,to}))
        if(opts.length)ask(g,from,'悖逆 · 选择如何应对',opts,{skill:'悖逆',selectedSeats:[to]})
        return true
      }
      case 'northRebelTake':
        chooseCard(g,from,'悖逆','获得装备区或判定区的一张牌',field(g,to),{k:'northRebelReceive',from,to},false)
        return true
      case 'northRebelReceive':
        if(field(g,to).includes(card)){
          delete g.players[to].flags.delayedAs?.[card]
          moveToHand(g,from,card)
        }
        return true
      case 'packAfterDiscard':
        return g.turn.northLoss>=4&&owns(g,seat,596,'定法')&&atPhase(g,t,{k:'northEnforce',seat})
      case 'northEnforce':{
        const opts=order(g,seat).filter(i=>payable(g,i).length).map(to=>opt('target:'+to,'弃置'+g.players[to].name+'的牌',{k:'northEnforceCount',seat,to}))
        if(p.hp<p.maxHp)opts.unshift(opt('heal','回复一点体力',{k:'skillEvent',seat,name:'定法'},{k:'heal',from:seat,to:seat,n:1}))
        if(opts.length)ask(g,seat,'定法 · 选择回复或弃牌对象',[...opts,opt('pass','放弃')],{skill:'定法'})
        return true
      }
      case 'northEnforceCount':
        if(to===seat)select(g,seat,'定法',payable(g,seat),1,2,{k:'northEnforceSelf',seat})
        else ask(g,seat,'定法 · 弃置几张牌？',[
          ...[1,2].filter(n=>payable(g,to).length>=n).map(more=>opt('discard:'+more,'弃置'+more+'张',{k:'skillEvent',seat,to,name:'定法'},
            {k:'cardChooseFrom',from:seat,to,name:'定法',allowJudge:false,more})),opt('pass','放弃')],{skill:'定法'})
        return true
      case 'northEnforceSelf':
        announce(g,seat,'定法',seat)
        for(const id of t.picked)discard(g,id)
        return true
    }
    return false
  }
}

const supplyCosts=(g:Game,seat:number)=>payable(g,seat).filter(id=>g.players[seat].hand.includes(id))
const sand:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,609,'急御')&&!g.turn.northRelief?.waiting&&supplyCosts(g,seat).length)
      opts.push(opt('skill:急御','急御',{k:'northSupply',seat}))
  },
  use(g,c){
    const current=g.turn.northRelief
    if(!current?.waiting||!inPlay(g,c.from)||c.respondOnly||!current.ids.length)return
    current.ids=current.ids.filter((id:number)=>!c.ids.includes(id))
    if(!current.ids.length&&current.count<3)current.waiting=false
  },
  endPlay(g,seat,steps){
    if(!g.players[seat].flags.northSand&&owns(g,seat,609,'灌沙')&&cardsOf(g,seat).length)steps.push({k:'northSand',seat})
  },
  limit(g,seat){return seat===g.active?g.turn.northSandLimit??0:0},
  handle(g,t){
    const {seat,card}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        if(!t.northEntered)delete g.turn.northRelief
        return false
      case 'northSupply':
        chooseCard(g,seat,'急御','弃一张手牌，随机取得另两类牌',supplyCosts(g,seat),{k:'northSupplyPay',seat})
        return true
      case 'northSupplyPay':{
        if(!supplyCosts(g,seat).includes(card))return true
        const ids:number[]=[]
        g.turn.northRelief={waiting:true,ids,count:(g.turn.northRelief?.count??0)+1}
        announce(g,seat,'急御')
        discard(g,card)
        for(const group of ['基本','锦囊','装备'])if(group!==kindOf(g,card)){
          const picked=randomOne(g,[...g.pile,...g.discard].filter(id=>kindOf(g,id)===group))
          if(picked!=null){ids.push(picked);moveToHand(g,seat,picked)}
        }
        return true
      }
      case 'northSand':{
        const n=cardsOf(g,seat).length
        if(n&&g.pile.filter(id=>kindOf(g,id)==='基本').length>=n)offer(g,seat,'灌沙',[{k:'northExchangeSand',seat}])
        return true
      }
      case 'northExchangeSand':{
        const old=cardsOf(g,seat),names=new Set<string>()
        p.flags.northSand=true
        for(const id of old)discard(g,id,'move')
        for(let i=0;i<old.length;i++){
          const id=randomOne(g,g.pile.filter(id=>kindOf(g,id)==='基本'))
          if(id==null)break
          names.add(g.cards[id].name)
          moveToHand(g,seat,id)
        }
        g.turn.northSandLimit=names.size
        return true
      }
    }
    return false
  },
  status(g,seat,privateView,add){
    if(seat!==g.active)return
    if(g.turn.northSandLimit)add({id:'north-sand',label:'灌沙',tone:'positive',value:g.turn.northSandLimit,detail:'本回合手牌上限增加。'})
    const current=g.turn.northRelief
    if(privateView&&current?.ids.length)add({id:'north-relief',label:'急御',tone:'positive',value:current.ids.length,detail:'待使用的牌为'+current.ids.map((id:number)=>label(g,id)).join('、')+'。'})
  },
}

const opposite=(g:Game,from:number,first:number)=>cardsOf(g,from).filter(id=>red(g,id,from)!==red(g,first,from))
const assistance:FrontierRules={
  options(g,seat,opts){
    if(owns(g,seat,614,'助国')&&!spent(g,seat,'助国'))opts.push(opt('skill:助国','助国',{k:'northAid',seat}))
  },
  handle(g,t){
    const {seat,to,from}=t,p=g.players[seat],other=g.players[to]
    switch(t.k){
      case 'dying':{
        if(!other.alive||other.hp>0)return false
        const source=order(g,g.active).find(i=>!t.northSaving?.includes(i)&&g.players[i].flags.northRescueRound!==g.round&&owns(g,i,614,'谙达'))
        if(source==null)return false
        offer(g,source,'谙达',[{k:'northSave',seat:source,to,from}])
        push(g,{...t,northSaving:[...(t.northSaving??[]),source]})
        return true
      }
      case 'northSave':{
        p.flags.northRescueRound=g.round
        const rescue={k:'heal',from:seat,to,n:1}
        const cards=from!=null&&from!==to&&g.players[from]?.alive?cardsOf(g,from):[]
        if(!cards.length||!opposite(g,from,cards[0]).length)push(g,rescue)
        else ask(g,from,'谙达 · 给濒死者红黑牌各一张，或令其回复一点体力',[
          ...cards.map(first=>opt('card:'+first,label(g,first),{k:'northSavePair',from,to,first})),
          opt('heal','令其回复一点体力',rescue)],{skill:'谙达'})
        return true
      }
      case 'northSavePair':
        chooseCard(g,from,'谙达','选另一种颜色的牌',opposite(g,from,t.first),{...t,k:'northGivePair'},false)
        return true
      case 'northGivePair':
        for(const id of [t.first,t.card])moveToHand(g,to,id)
        return true
      case 'northAid':
        chooseSeat(g,seat,'助国','令一人调整手牌数量',order(g,seat),{k:'northBalanceHand',seat})
        return true
      case 'northBalanceHand':{
        spend(g,seat,'助国')
        announce(g,seat,'助国',to)
        const need=Math.min(other.maxHp,5)-other.hand.length
        if(need<=0)push(g,{k:'packDiscard',seat:to,name:'助国',n:-need,handOnly:true},{k:'heal',from:seat,to,n:1})
        else {
          const got=draw(g,to,need)
          if(!got.length)push(g,{k:'heal',from:seat,to,n:1})
          else push(g,{k:'northAidStrike',seat,to})
        }
        return true
      }
      case 'northAidStrike':
        if(p.alive&&other.alive&&order(g,to).every(i=>g.players[i].hand.length<=other.hand.length))
          chooseSeat(g,seat,'助国','可令'+other.name+'对一人使用杀',targetsOf(g,to).filter(i=>canSlash(g,to,i,[],true)),{k:'northAidSlash',from:to})
        return true
      case 'northAidSlash':
        push(g,{k:'response',name:'杀',seat:from,useSlashTo:to,ignoreSlashDistance:true,prompt:'助国 · 是否对'+other.name+'使用杀？',
          success:[{k:'cardFollowSlash',from,to}],failure:[]})
        return true
    }
    return false
  }
}

function forecasts(g:Game,seat:number){
  const f=g.players[seat].flags
  return [0,1,2].filter(n=>f.northRound!==g.round||!f.northNumbers?.includes(n))
}
const warnings:FrontierRules={
  use(g,c){
    if(!c.respondOnly&&c.from===g.active&&g.turn.northOmen)
      for(const i of new Set(c.targets))if(g.turn.northOmen[i])g.turn.northOmen[i].hits++
  },
  loss(g,seat,id,zone){
    if(zone==='judge'||seat===g.active||!owns(g,seat,634,'恃术'))return
    ;(g.turn.northFrom??={})[id]=seat
    push(g,{k:'northForgetOrigin',id,movementTrigger:true})
  },
  inDiscard(g,_,id){delete g.turn.northFrom?.[id]},
  gain(g,seat,ids){
    if(!g.turn.northFrom)return
    for(const id of ids){
      const owner=g.turn.northFrom[id]
      delete g.turn.northFrom[id]
      if(seat!==g.active||owner==null||owner===seat||!owns(g,owner,634,'恃术'))continue
      const pending=g.stack.findLast(t=>t.k!=='northForgetOrigin')
      if(pending?.k==='northRestore'&&pending.seat===owner&&pending.to===seat)pending.ids.push(id)
      else push(g,{k:'northRestore',seat:owner,to:seat,ids:[id],movementTrigger:true})
    }
  },
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':{
        const owner=targetsOf(g,seat).find(i=>!t.northWarned?.includes(i)&&owns(g,i,634,'积戾')&&inAttackRange(g,i,seat)&&forecasts(g,i).length)
        if(owner==null)return false
        push(g,{...t,northWarned:[...(t.northWarned??[]),owner]})
        ask(g,owner,'积戾 · 暗选一个本轮未使用的数字',[
          ...forecasts(g,owner).map(n=>opt('number:'+n,String(n),{k:'northForecast',seat:owner,to:seat,n})),
          opt('pass','放弃')],{skill:'积戾'})
        g.decision!.privateToActor=true
        return true
      }
      case 'northForecast':
        if(p.flags.northRound!==g.round)p.flags.northNumbers=[]
        p.flags.northRound=g.round
        p.flags.northNumbers.push(t.n)
        ;(g.turn.northOmen??={})[seat]={n:t.n,hits:0}
        announce(g,seat,'积戾',to)
        return true
      case 'endPhase':{
        if(!p.alive||!g.turn.northOmen)return false
        const owners=targetsOf(g,seat).filter(i=>g.turn.northOmen[i]&&owns(g,i,634,'积戾'))
        if(!owners.length)return false
        const steps=owners.map(i=>({k:'northCompare',seat:i,to:seat,...g.turn.northOmen[i]}))
        delete g.turn.northOmen
        push(g,...steps,t)
        return true
      }
      case 'northCompare':
        if(!p.alive||!g.players[to].alive)return true
        announce(g,seat,'积戾',to,t.n)
        if(t.hits<t.n)draw(g,seat,4-t.n)
        else if(t.hits===t.n){
          const cards=cardsOf(g,seat),n=Math.min(t.n,cards.length)
          if(n)select(g,seat,'积戾',cards,n,n,{k:'northDeliver',to},'交给对方',false)
        }else if(canSlash(g,seat,to,[],true))offer(g,seat,'积戾',[{k:'slash',from:seat,to,conversion:'积戾'}])
        return true
      case 'northDeliver':
        for(const id of t.picked)moveToHand(g,to,id)
        return true
      case 'northForgetOrigin':
        delete g.turn.northFrom?.[t.id]
        return true
      case 'northRestore':{
        const owned=cardsOf(g,to)
        const gained:number[]=t.ids.filter((id:number)=>owned.includes(id))
        if(!gained.length||!owns(g,seat,634,'恃术')||!g.players[to].alive)return true
        const types=gained.map(id=>kindOf(g,id))
        const alternatives=owned.filter(id=>!types.includes(kindOf(g,id)))
        announce(g,seat,'恃术',to)
        ask(g,to,'恃术 · 弃置所得牌，或交给'+p.name+'一张其他类别的牌',[
          opt('discard','弃置所得牌',{k:'northReject',to,gained}),
          ...alternatives.map(card=>opt('card:'+card,label(g,card),{k:'northReturnGift',seat,to,card}))],{skill:'恃术'})
        return true
      }
      case 'northReject':
        for(const id of t.gained)if(cardsOf(g,to).includes(id))discard(g,id)
        return true
      case 'northReturnGift':
        if(cardsOf(g,to).includes(t.card))moveToHand(g,seat,t.card)
        return true
    }
    return false
  },
  status(g,seat,privateView,add){
    const omen=g.turn.northOmen?.[seat]
    if(omen)add({id:'north-omen',label:'积戾',tone:'neutral',value:omen.hits,detail:'本回合被当前行动者指定的次数。'+(privateView?'选定数字为'+omen.n+'。':'')})
  }
}
export const supplies=[challenge,sand,assistance,warnings]
