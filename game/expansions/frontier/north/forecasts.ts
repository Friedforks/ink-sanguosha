import { distance } from '../../../cards'
import { ask,discard,draw,label,moveToHand,opt,order,push,red,remove,takeTop } from '../../../shared'
import type { Game } from '../../../types'
import { chooseCard,chooseSeat,offer,targetsOf } from '../../choices'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { pile,selectMany,slash,storeCards } from '../west/core'
import { announce,atPhase,payable } from './tools'
import { category } from './envoys'

function reserve(g:Game,seat:number,name:string,n:number){
  for(let i=0;i<n;i++){
    const id=takeTop(g)
    if(id==null)break
    storeCards(g,seat,name,[id])
  }
}
type Prediction={card:number;to:number;n:number}
function decidePrediction(g:Game,card:number,to:number){
  for(let seat=0;seat<g.players.length;seat++){
    const predictions:Prediction[]|undefined=g.players[seat].flags.northPredictions
    if(!predictions?.length)continue
    const index=predictions.findIndex(x=>x.card===card)
    if(index<0)continue
    const [guess]=predictions.splice(index,1)
    if(guess.to===to&&owns(g,seat,607,'精策'))push(g,{k:'skillEvent',seat,name:'精策'},{k:'draw',seat,n:guess.n})
  }
}
const predictions:FrontierRules={
  gain(g,seat,ids){
    if(!g.players.some(p=>p.flags.northPredictions?.length))return
    for(const id of ids)decidePrediction(g,id,seat)
  },
  inDiscard(g,_,id){decidePrediction(g,id,-1)},
  handle(g,t){
    const {seat,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':
        if(owns(g,seat,607,'精策')&&!pile(g,seat,'精策').length&&!g.turn.northPredicted){
          p.flags.northPredictions=[]
          g.turn.northPredicted=true
          reserve(g,seat,'精策',3)
          announce(g,seat,'精策')
        }
        return false
      case 'nextTurn':
        return owns(g,seat,607,'精策')&&!!pile(g,seat,'精策').length&&atPhase(g,t,{k:'northPredictCard',seat,guesses:[]})
      case 'northPredictCard':{
        const guesses:Prediction[]=t.guesses
        const rest=pile(g,seat,'精策').filter(id=>!guesses.some(x=>x.card===id))
        if(!rest.length){
          const overflow:number[]=[]
          for(const {card,n} of guesses){
            remove(g,card)
            const position=g.pile.length+1-3*n
            if(position<0)overflow.unshift(card)
            else g.pile.splice(position,0,card)
          }
          g.pile.unshift(...overflow)
          p.flags.northPredictions=guesses
          announce(g,seat,'精策')
          return true
        }
        chooseCard(g,seat,'精策','选择放回第 '+(3*(guesses.length+1))+' 位的牌',rest,{...t,k:'northPredictOwner'},false)
        if(g.decision)g.decision.privateToActor=true
        return true
      }
      case 'northPredictOwner':
        ask(g,seat,'精策 · 谁会获得'+label(g,card)+'？',[...order(g,seat),-1].map(to=>
          opt(to===-1?'none':'target:'+to,to===-1?'无人获得':g.players[to].name,
            {k:'northPredictCard',seat,guesses:[...t.guesses,{card,to,n:t.guesses.length+1}]})),{skill:'精策'})
        g.decision!.privateToActor=true
        return true
    }
    return false
  },
  status(g,seat,privateView,add){
    const hints:Prediction[]=g.players[seat].flags.northPredictions??[]
    if(privateView&&hints.length)add({id:'north-guesses',label:'精策',value:hints.length,detail:hints.map(({card,to})=>label(g,card)+' → '+(to===-1?'无人':g.players[to].name)).join('、')})
  }
}

const targetsInReach=(g:Game,seat:number)=>targetsOf(g,seat).filter(i=>distance(g,seat,i)<=g.players[seat].hp)
function restricted(g:Game,from:number,to:number,name:string){
  return from===g.active&&g.players[from].flags.northRestriction?.[to]===g.round&&category(name)==='锦囊'
}
const frontier:FrontierRules={
  prohibit:restricted,
  changeTargets(g,t,targets){
    if(t.frontierTargets||!g.players[t.from].flags.northRestriction)return false
    const valid=targets.filter(to=>!restricted(g,t.from,to,t.name))
    if(valid.length===targets.length)return false
    push(g,{...t,frontierTargets:valid})
    return true
  },
  event(g,e){
    if(e.type==='damage'&&e.from===g.active&&e.to!=null&&owns(g,e.to,646,'攸业'))(g.turn.northHitByActive??={})[e.to]=true
  },
  handle(g,t){
    const {seat,to,from,card}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':case 'nextTurn':{
        const owner=order(g,seat).find(i=>owns(g,i,646,'定镇')&&g.players[i].flags.northTreaty!==g.round)
        if(owner==null)return false
        g.players[owner].flags.northTreaty=g.round
        push(g,{k:'northTreaty',seat:owner},t)
        return true
      }
      case 'northTreaty':
        selectMany(g,seat,'定镇',targetsInReach(g,seat),p.hp,{k:'northTreatyList',seat},{seats:true})
        return true
      case 'northTreatyList':
        push(g,...targetsOf(g,seat).filter(i=>t.selected.includes(i)).map(to=>({k:'northTreatyAsk',seat,to})))
        return true
      case 'northTreatyAsk':{
        if(!p.alive||!g.players[to].alive)return true
        announce(g,seat,'定镇',to)
        const opts=payable(g,to).filter(id=>slash(g.cards[id].name)).map(id=>opt('card:'+id,'弃置'+label(g,id),{k:'discard',card:id}))
        ask(g,to,'定镇 · 选择弃杀或本轮受限',[...opts,opt('limit','回合内不能以锦囊指定'+p.name,{k:'northRestrict',seat,to})],{skill:'定镇'})
        return true
      }
      case 'northRestrict':
        ;(g.players[to].flags.northRestriction??={})[seat]=g.round
        return true
      case 'endPhase':
        if(!p.alive)return false
        for(const owner of targetsOf(g,seat))if(owns(g,owner,646,'攸业')&&!g.turn.northHitByActive?.[owner]&&!t.northStored?.includes(owner)&&pile(g,owner,'蓄').length<5){
          push(g,{...t,northStored:[...(t.northStored??[]),owner]})
          reserve(g,owner,'蓄',1)
          announce(g,owner,'攸业')
          return true
        }
        return false
      case 'afterDamage':
        for(const actor of new Set([from,to]))if(actor!=null&&owns(g,actor,646,'攸业')&&pile(g,actor,'蓄').length)
          push(g,{k:'northAllocate',seat:actor,zone:'蓄',name:'攸业'})
        return false
    }
    return false
  },
  status(g,seat,_,add){
    const marks=g.players[seat].flags.northRestriction
    if(marks)for(const key in marks)if(marks[key]===g.round)add({id:'north-restrict-'+key,sourceSeat:+key,label:'定镇',tone:'negative',detail:'本轮自己的回合内不能以锦囊指定来源。'})
  }
}
function clearAmbush(g:Game,seat:number){
  if(!pile(g,seat,'伺锋').length)delete g.players[seat].flags.northAmbusher
}
const ambush:FrontierRules={
  use(g,c,_,after){
    if(c.respondOnly||c.from!==g.active||!pile(g,c.from,'伺锋').length)return
    const colours=new Set(c.ids.map(id=>red(g,id,c.from)))
    after.push({k:'northRemoveTrap',to:c.from,color:colours.size===1?[...colours][0]:null})
  },
  afterDeath(g,seat){
    delete g.players[seat].flags.northAmbusher
    g.players.forEach((p,i)=>{
      if(p.flags.northAmbusher!==seat)return
      for(const id of [...pile(g,i,'伺锋')])discard(g,id,'move')
      clearAmbush(g,i)
    })
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'endPhase':
        return owns(g,seat,665,'伺锋')&&targetsOf(g,seat).length>0&&atPhase(g,t,{k:'northAmbush',seat})
      case 'northAmbush':
        offer(g,seat,'伺锋',[{k:'northSetTrap',seat}])
        return true
      case 'northSetTrap':
        reserve(g,seat,'待分配的伺锋',3)
        push(g,{k:'northPickTrap',seat})
        return true
      case 'northPickTrap':
        chooseCard(g,seat,'伺锋','按放置顺序选牌',pile(g,seat,'待分配的伺锋'),{k:'northTrapRecipient',seat},false)
        if(g.decision)g.decision.privateToActor=true
        return true
      case 'northTrapRecipient':
        chooseSeat(g,seat,'伺锋','扣置给另一人',targetsOf(g,seat),{k:'northTrapGift',seat,card},false)
        return true
      case 'northTrapGift':
        if(pile(g,seat,'待分配的伺锋').includes(card)){
          storeCards(g,to,'伺锋',[card])
          g.players[to].flags.northAmbusher=seat
          announce(g,seat,'伺锋',to)
          push(g,{k:'northPickTrap',seat})
        }
        return true
      case 'northRemoveTrap':{
        const id=pile(g,to,'伺锋')[0],owner=g.players[to].flags.northAmbusher
        if(id==null||owner==null||!owns(g,owner,665,'伺锋'))return true
        announce(g,owner,'伺锋',to)
        if(red(g,id,owner)!==t.color&&g.players[to].alive)push(g,{k:'packDiscard',seat:to,n:1,name:'伺锋',handOnly:true})
        discard(g,id,'move')
        clearAmbush(g,to)
        return true
      }
      case 'nextTurn':{
        const owner=p.flags.northAmbusher
        if(owner==null||!pile(g,seat,'伺锋').length||!owns(g,owner,665,'伺锋'))return false
        return atPhase(g,t,{k:'northTrapChoice',seat:owner,to:seat})
      }
      case 'northTrapChoice':
        ask(g,seat,'伺锋 · 结算剩余的 '+pile(g,to,'伺锋').length+' 张牌',[
          opt('take','获得余牌',{k:'northTrapFinish',seat,to,take:true}),
          opt('hit','移去并对其造成一点伤害',{k:'northTrapFinish',seat,to})],{skill:'伺锋'})
        return true
      case 'northTrapFinish':
        announce(g,seat,'伺锋',to)
        if(!t.take)push(g,{k:'damage',from:seat,to,n:1,name:'伺锋'})
        for(const id of [...pile(g,to,'伺锋')])if(t.take)moveToHand(g,seat,id);else discard(g,id,'move')
        clearAmbush(g,to)
        return true
    }
    return false
  },
}
export const forecasts=[predictions,frontier,ambush]
