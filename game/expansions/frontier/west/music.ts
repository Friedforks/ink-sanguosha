import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, skill } from '../../../shared'
import { chooseCard, chooseSeat, offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, pay, selectMany, spent, usable } from './core'

const strings=(g:Game,s:number,name:string)=>others(g,s).filter(i=>name==='清弦'||!g.players[s].flags.westEchoes?.includes(i))
const boardCards=(g:Game)=>order(g,g.active).flatMap(i=>[...g.players[i].equip,...g.players[i].judge])
function compare(g:Game,s:number,to:number){
  const x=g.players[s].equip.length,y=g.players[to].equip.length
  if(y<x)push(g,{k:'heal',from:s,to,n:1})
  else if(y===x)draw(g,to,1)
  else push(g,{k:'loseHp',to,n:1,name:'清弦'})
}
export const music:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    for(const name of ['清弦','残韵'])if(skill(g,s,name)&&!spent(g,name)&&p.hp>0&&usable(g,s).length&&strings(g,s,name).length)
      action(opts,s,name,'按装备数比较回复、摸牌或失去体力','westStrings')
  },
  death(g,seat,killer){
    if(!skill(g,seat,'绝响'))return
    const steps:Task[]=[]
    if(killer!=null&&killer!==seat&&g.players[killer].alive)
      steps.push({k:'westCodaStrip',seat:killer},{k:'loseHp',to:killer,name:'绝响',n:1})
    event(g,seat,'绝响',killer??undefined)
    push(g,...steps,{k:'westCoda',seat})
  },
  use(g,c,before,after){
    if(c.response&&c.respondTo!=null&&c.from!==c.respondTo&&owns(g,c.respondTo,231,'复难')){
      if(c.respondPlayId!=null)(g.turn.westAnswered??={})[c.respondPlayId]=true
      if(c.ids.length)before.push({k:'westReturnOffer',seat:c.respondTo,ids:c.ids})
    }
    const p=g.players[c.from]
    if(!c.respondOnly&&owns(g,c.from,231,'复难')&&p.flags.westTrained&&c.ids.some(i=>p.flags.westReturned?.includes(i))){
      p.flags.westReturned=p.flags.westReturned.filter((i:number)=>!c.ids.includes(i))
      after.push({k:'westReturnReward',seat:c.from,playId:c.playId})
    }
  },
  loss(g,s,id){
    const p=g.players[s]
    if(p.flags.westReturned?.includes(id))p.flags.westReturned=p.flags.westReturned.filter((i:number)=>i!==id)
  },
  handle(g,t){
    const {seat,to,from,name,card,selected,ids}=t,p=g.players[seat]
    switch(t.k){
      case 'westStrings':
        selectMany(g,seat,name,strings(g,seat,name),Math.min(p.hp,usable(g,seat).length),{k:'westStringsPay',seat,name},{seats:true})
        break
      case 'westStringsPay':
        selectMany(g,seat,name,usable(g,seat),selected.length,{k:'westStringsCommit',seat,name,list:selected},{min:selected.length})
        break
      case 'westStringsCommit':
        event(g,seat,name);pay(g,name)
        if(name==='残韵')(p.flags.westEchoes??=[]).push(...t.list)
        push(g,...order(g,seat).filter(i=>t.list.includes(i)).map(to=>({k:'westStringsCompare',seat,to})),
          ...(t.list.length===p.hp?[{k:'draw',seat,n:1}]:[]))
        for(const id of selected)discard(g,id)
        break
      case 'westStringsCompare':
        if(g.players[to].alive&&p.alive)compare(g,seat,to);break
      case 'westCodaStrip':
        for(const id of p.equip.slice())discard(g,id)
        break
      case 'westCoda':
        chooseSeat(g,seat,'绝响','令一名其他角色获得残韵',others(g,seat),{k:'westCodaTransfer',seat});break
      case 'westCodaTransfer':
        grant(g,to,'残韵')
        chooseCard(g,to,'绝响','弃一张场上的梅花牌并获得绝响',boardCards(g).filter(id=>g.cards[id].suit==='梅花'),{k:'westCodaGain',seat:to});break
      case 'westCodaGain':
        grant(g,seat,'绝响');discard(g,card);break
      case 'westReturnOffer':
        if(p.alive&&ids.some((id:number)=>g.table.includes(id)))offer(g,seat,'复难',[{k:'westReturnTake',seat,ids}])
        break
      case 'westReturnTake':
        for(const id of ids)if(g.table.includes(id)){
          moveToHand(g,seat,id);(p.flags.westReturned??=[]).push(id)
        }
        break
      case 'westReturnReward':
        if(p.alive&&!g.turn.westAnswered?.[t.playId])draw(g,seat,1)
        if(g.turn.westAnswered)delete g.turn.westAnswered[t.playId]
        break
      case 'endPhase':
        if(!owns(g,seat,231,'诫训'))return false
        return before(g,t,'westTrain',{k:'westTrain',seat})
      case 'westTrain':
        ask(g,seat,'诫训 · 选择花色',[
          ...['黑桃','红桃','梅花','方块'].map(suit=>{
            const n=Math.min(5,boardCards(g).filter(id=>g.cards[id].suit===suit).length)
            return opt('suit:'+suit,suit+' · 摸 '+n+' 张',{k:'westTrainWho',seat,suit,n})
          }),opt('pass','放弃')
        ],{skill:'诫训'})
        break
      case 'westTrainWho':
        chooseSeat(g,seat,'诫训','令其摸'+t.n+'张再弃牌',others(g,seat),{k:'westTrainBegin',seat,n:t.n});break
      case 'westTrainBegin':
        p.flags.westLessons=(p.flags.westLessons??0)+1;event(g,seat,'诫训',to)
        push(g,{k:'draw',seat:to,n:t.n},{k:'westTrainPay',seat,to});break
      case 'westTrainPay':
        if(g.players[to].alive)push(g,{k:'packDiscard',name:'诫训',seat:to,n:p.flags.westLessons},
          {k:'westTrainDone',seat,to,had:g.players[to].hand.length})
        break
      case 'westTrainDone':
        if(t.had&&!g.players[to].hand.length&&!p.flags.westTrained){
          p.flags.westTrained=true;event(g,seat,'复难 · 升级')
        }
        break
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    const f=g.players[s].flags
    if(f.westEchoes?.length)add({id:'westEchoes',label:'残韵',value:f.westEchoes.length,detail:'已指定过 '+f.westEchoes.map((i:number)=>g.players[i].name).join('、')})
    if(f.westLessons)add({id:'westLessons',label:'诫训',value:f.westLessons,detail:'下次令对方弃'+(f.westLessons+1)+'张。'+(f.westTrained?'复难已升级。':'')})
  }
}
